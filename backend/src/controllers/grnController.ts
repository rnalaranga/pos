import { Request, Response } from 'express';
import db from '../config/db';

function computeDueDate(paymentTerms?: string): string {
  const daysMap: Record<string, number> = {
    'Due on Receipt': 0,
    'Net 7': 7,
    'Net 15': 15,
    'Net 30': 30,
    'Net 45': 45,
    'Net 60': 60,
    'Net 90': 90,
  };
  const days = daysMap[paymentTerms || 'Net 30'] ?? 30;
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export const getGRNs = async (req: Request, res: Response) => {
  try {
    const [rows]: any = await db.execute(`
      SELECT g.*,
             s.company_name AS supplier_name,
             u.full_name AS user_name,
             po.po_number,
             w.name AS warehouse_name,
             (g.total_amount - COALESCE(g.paid_amount, 0)) AS balance_due
      FROM grn g
      JOIN suppliers s ON g.supplier_id = s.id
      JOIN users u ON g.user_id = u.id
      LEFT JOIN purchase_orders po ON g.po_id = po.id
      LEFT JOIN warehouses w ON g.warehouse_id = w.id
      ORDER BY g.created_at DESC
    `);
    res.json(rows);
  } catch (error) {
    console.error('getGRNs error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const createGRN = async (req: any, res: Response) => {
  const { supplier_id, reference_number, notes, items, total_amount, po_id, warehouse_id: reqWarehouseId, due_date, payment_terms } = req.body;
  const user_id = req.user.id;

  if (!items || items.length === 0) {
    return res.status(400).json({ message: 'GRN must have at least one item' });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    // Resolve warehouse
    let warehouse_id = reqWarehouseId;
    if (!warehouse_id) {
      const [warehouse]: any = await connection.execute('SELECT id FROM warehouses WHERE is_default = TRUE LIMIT 1');
      warehouse_id = warehouse.length > 0 ? warehouse[0].id : 1;
    }

    // Resolve supplier payment terms if not passed
    let finalTerms = payment_terms;
    if (!finalTerms) {
      const [supRows]: any = await connection.execute('SELECT payment_terms FROM suppliers WHERE id = ?', [supplier_id]);
      finalTerms = supRows[0]?.payment_terms || 'Net 30';
    }
    const finalDueDate = due_date || computeDueDate(finalTerms);

    // 1. Create GRN Record
    const [grnResult]: any = await connection.execute(
      `INSERT INTO grn (reference_number, supplier_id, user_id, total_amount, status, notes, po_id, warehouse_id, due_date, payment_terms)
       VALUES (?, ?, ?, ?, 'Completed', ?, ?, ?, ?, ?)`,
      [reference_number, supplier_id, user_id, total_amount, notes || null, po_id || null, warehouse_id, finalDueDate, finalTerms]
    );

    const grn_id = grnResult.insertId;

    // 2. Insert GRN Items and Update Stock and Purchase Prices
    for (const item of items) {
      const qty = parseInt(item.quantity);
      const price = Number(item.purchase_price);
      const lineTotal = item.total !== undefined ? Number(item.total) : qty * price;

      await connection.execute(
        `INSERT INTO grn_items (grn_id, product_id, quantity, purchase_price, batch_number, expiry_date, total)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          grn_id, item.product_id, qty, price,
          item.batch_number || null, item.expiry_date || null, lineTotal
        ]
      );

      // Update global stock and purchase price
      await connection.execute(
        `UPDATE products SET stock = stock + ?, purchase_price = ? WHERE id = ?`,
        [qty, price, item.product_id]
      );

      // Fetch previous warehouse balance
      const [prevWs]: any = await connection.execute(
        'SELECT stock FROM warehouse_stock WHERE product_id = ? AND warehouse_id = ? FOR UPDATE',
        [item.product_id, warehouse_id]
      );
      const previous_balance = prevWs.length > 0 ? prevWs[0].stock : 0;
      const current_balance = previous_balance + qty;

      // Update warehouse stock
      await connection.execute(
        `INSERT INTO warehouse_stock (product_id, warehouse_id, stock) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE stock = stock + ?`,
        [item.product_id, warehouse_id, qty, qty]
      );

      // Insert into stock_ledger (using live schema columns)
      await connection.execute(
        `INSERT INTO stock_ledger 
         (product_id, warehouse_id, transaction_type, reference_id, qty_in, previous_balance, current_balance, user_id, notes) 
         VALUES (?, ?, 'GRN', ?, ?, ?, ?, ?, ?)`,
        [item.product_id, warehouse_id, reference_number, qty, previous_balance, current_balance, user_id, `GRN Ref: ${reference_number}`]
      );

      // If linked to a PO, update received_qty on purchase_order_items
      if (po_id) {
        await connection.execute(
          `UPDATE purchase_order_items SET received_qty = received_qty + ? WHERE po_id = ? AND product_id = ?`,
          [qty, po_id, item.product_id]
        );
      }
    }

    // Update PO status if linked
    if (po_id) {
      const [poItems]: any = await connection.execute(
        'SELECT quantity, received_qty FROM purchase_order_items WHERE po_id = ?',
        [po_id]
      );
      const allReceived = poItems.length > 0 && poItems.every((pi: any) => Number(pi.received_qty) >= Number(pi.quantity));
      const anyReceived = poItems.some((pi: any) => Number(pi.received_qty) > 0);
      const newPoStatus = allReceived ? 'Completed' : (anyReceived ? 'Partial' : 'Approved');
      await connection.execute(
        'UPDATE purchase_orders SET status = ?, updated_at = NOW() WHERE id = ?',
        [newPoStatus, po_id]
      );
    }

    // 3. Update Supplier Outstanding Balance
    await connection.execute(
      `UPDATE suppliers SET outstanding_balance = outstanding_balance + ? WHERE id = ?`,
      [total_amount, supplier_id]
    );

    await connection.commit();
    res.status(201).json({ message: 'GRN created successfully', grn_id });
  } catch (error: any) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'Reference number already exists' });
    }
    console.error('GRN Error:', error);
    res.status(500).json({ message: 'Server error while creating GRN' });
  } finally {
    connection.release();
  }
};

export const getGRNById = async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const [grn]: any = await db.execute(`
      SELECT g.*, s.company_name as supplier_name, u.full_name as user_name, po.po_number, w.name as warehouse_name
      FROM grn g
      JOIN suppliers s ON g.supplier_id = s.id
      JOIN users u ON g.user_id = u.id
      LEFT JOIN purchase_orders po ON g.po_id = po.id
      LEFT JOIN warehouses w ON g.warehouse_id = w.id
      WHERE g.id = ?
    `, [id]);

    if (grn.length === 0) {
      return res.status(404).json({ message: 'GRN not found' });
    }

    const [items]: any = await db.execute(`
      SELECT gi.*, p.name as product_name, p.sku 
      FROM grn_items gi
      JOIN products p ON gi.product_id = p.id
      WHERE gi.grn_id = ?
    `, [id]);

    res.json({ ...grn[0], items });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};
