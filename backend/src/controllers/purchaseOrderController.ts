import { Request, Response } from 'express';
import db from '../config/db';

export const getPurchaseOrders = async (req: Request, res: Response) => {
  try {
    const [rows]: any = await db.execute(`
      SELECT po.*,
        s.company_name AS supplier_name,
        s.payment_terms AS supplier_terms,
        u.full_name AS user_name,
        COUNT(poi.id) AS item_count,
        COALESCE(SUM(poi.quantity), 0) AS total_qty,
        COALESCE(SUM(poi.received_qty), 0) AS total_received_qty
      FROM purchase_orders po
      JOIN suppliers s ON po.supplier_id = s.id
      JOIN users u ON po.user_id = u.id
      LEFT JOIN purchase_order_items poi ON po.id = poi.po_id
      GROUP BY po.id
      ORDER BY po.created_at DESC
    `);
    res.json(rows);
  } catch (error) {
    console.error('getPurchaseOrders error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const getPurchaseOrderById = async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const [pos]: any = await db.execute(`
      SELECT po.*, s.company_name AS supplier_name, s.phone AS supplier_phone,
             s.email AS supplier_email, s.address AS supplier_address,
             s.payment_terms AS supplier_terms, u.full_name AS user_name
      FROM purchase_orders po
      JOIN suppliers s ON po.supplier_id = s.id
      JOIN users u ON po.user_id = u.id
      WHERE po.id = ?
    `, [id]);

    if (pos.length === 0) {
      return res.status(404).json({ message: 'Purchase Order not found' });
    }

    const [items]: any = await db.execute(`
      SELECT poi.*, p.name AS product_name, p.sku, p.unit, p.stock AS current_stock
      FROM purchase_order_items poi
      JOIN products p ON poi.product_id = p.id
      WHERE poi.po_id = ?
    `, [id]);

    res.json({ ...pos[0], items });
  } catch (error) {
    console.error('getPurchaseOrderById error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const createPurchaseOrder = async (req: any, res: Response) => {
  const { supplier_id, po_number, expected_date, status, notes, items } = req.body;
  const user_id = req.user.id;

  if (!supplier_id || !items || items.length === 0) {
    return res.status(400).json({ message: 'Supplier and at least one item are required' });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const finalPoNumber = po_number || `PO-${Date.now()}`;
    const totalAmount = items.reduce((sum: number, item: any) => sum + Number(item.quantity) * Number(item.purchase_price), 0);

    const [poResult]: any = await connection.execute(
      `INSERT INTO purchase_orders (po_number, supplier_id, user_id, expected_date, total_amount, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [finalPoNumber, supplier_id, user_id, expected_date || null, totalAmount, status || 'Pending', notes || null]
    );

    const poId = poResult.insertId;

    for (const item of items) {
      const qty = Number(item.quantity);
      const price = Number(item.purchase_price);
      await connection.execute(
        `INSERT INTO purchase_order_items (po_id, product_id, quantity, received_qty, purchase_price, total)
         VALUES (?, ?, ?, 0, ?, ?)`,
        [poId, item.product_id, qty, price, qty * price]
      );
    }

    await connection.commit();
    res.status(201).json({ message: 'Purchase Order created successfully', po_id: poId, po_number: finalPoNumber });
  } catch (error: any) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'PO number already exists' });
    }
    console.error('createPurchaseOrder error:', error);
    res.status(500).json({ message: 'Server error while creating Purchase Order' });
  } finally {
    connection.release();
  }
};

export const updatePurchaseOrderStatus = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { status } = req.body;
  const allowed = ['Draft', 'Pending', 'Approved', 'Completed', 'Cancelled', 'Partial'];
  if (!allowed.includes(status)) {
    return res.status(400).json({ message: 'Invalid status' });
  }

  try {
    await db.execute(
      'UPDATE purchase_orders SET status = ?, updated_at = NOW() WHERE id = ?',
      [status, id]
    );
    res.json({ message: 'Purchase Order status updated' });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};

export const deletePurchaseOrder = async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const [po]: any = await db.execute('SELECT status FROM purchase_orders WHERE id = ?', [id]);
    if (po.length === 0) return res.status(404).json({ message: 'PO not found' });
    if (!['Draft', 'Cancelled'].includes(po[0].status)) {
      return res.status(400).json({ message: 'Only Draft or Cancelled POs can be deleted' });
    }
    await db.execute('DELETE FROM purchase_orders WHERE id = ?', [id]);
    res.json({ message: 'Purchase Order deleted' });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};
