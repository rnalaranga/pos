import { Request, Response } from 'express';
import db from '../config/db';

export const getSuppliers = async (req: Request, res: Response) => {
  try {
    const [rows]: any = await db.execute(`
      SELECT s.*,
             COUNT(CASE WHEN g.status = 'Completed' AND (g.total_amount - COALESCE(g.paid_amount, 0)) > 0.005 THEN 1 END) AS open_bills_count,
             COALESCE(SUM(CASE WHEN g.status = 'Completed' AND (g.total_amount - COALESCE(g.paid_amount, 0)) > 0.005
               AND COALESCE(g.due_date, DATE_ADD(DATE(g.created_at), INTERVAL 30 DAY)) < CURDATE()
               THEN (g.total_amount - COALESCE(g.paid_amount, 0)) ELSE 0 END), 0) AS overdue_balance
      FROM suppliers s
      LEFT JOIN grn g ON g.supplier_id = s.id
      GROUP BY s.id
      ORDER BY s.company_name ASC
    `);
    res.json(rows);
  } catch (error) {
    console.error('getSuppliers error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const createSupplier = async (req: Request, res: Response) => {
  const { company_name, contact_person, phone, email, address, payment_terms, credit_limit, tax_id, notes } = req.body;
  try {
    const [result]: any = await db.execute(
      `INSERT INTO suppliers (company_name, contact_person, phone, email, address, payment_terms, credit_limit, tax_id, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        company_name,
        contact_person || null,
        phone || null,
        email || null,
        address || null,
        payment_terms || 'Net 30',
        Number(credit_limit) || 0,
        tax_id || null,
        notes || null,
      ]
    );
    res.status(201).json({ id: result.insertId, company_name });
  } catch (error) {
    console.error('createSupplier error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const updateSupplier = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { company_name, contact_person, phone, email, address, payment_terms, credit_limit, tax_id, notes } = req.body;
  try {
    await db.execute(
      `UPDATE suppliers
       SET company_name = ?, contact_person = ?, phone = ?, email = ?, address = ?,
           payment_terms = ?, credit_limit = ?, tax_id = ?, notes = ?, updated_at = NOW()
       WHERE id = ?`,
      [
        company_name,
        contact_person || null,
        phone || null,
        email || null,
        address || null,
        payment_terms || 'Net 30',
        Number(credit_limit) || 0,
        tax_id || null,
        notes || null,
        id,
      ]
    );
    res.json({ message: 'Supplier updated successfully' });
  } catch (error) {
    console.error('updateSupplier error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const deleteSupplier = async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const [products]: any = await db.execute('SELECT id FROM products WHERE supplier_id = ? LIMIT 1', [id]);
    if (products.length > 0) {
      return res.status(400).json({ message: 'Cannot delete supplier with associated products.' });
    }
    await db.execute('DELETE FROM suppliers WHERE id = ?', [id]);
    res.json({ message: 'Supplier deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};

export const addSupplierPayment = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { amount, payment_method, reference_number, notes, grn_id, payment_date, allocations } = req.body;

  const totalAmount = Number(amount);
  if (!totalAmount || totalAmount <= 0) {
    return res.status(400).json({ message: 'Payment amount must be greater than zero' });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const payDate = payment_date || new Date().toISOString().slice(0, 10);

    if (Array.isArray(allocations) && allocations.length > 0) {
      for (const alloc of allocations) {
        const allocAmt = Number(alloc.amount);
        if (!alloc.grn_id || allocAmt <= 0) continue;

        await connection.execute(
          `INSERT INTO supplier_payments (supplier_id, payment_method, amount, reference_number, notes, grn_id, payment_date)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [id, payment_method, allocAmt, reference_number || null, notes || null, alloc.grn_id, payDate]
        );

        await connection.execute(
          `UPDATE grn
           SET paid_amount = COALESCE(paid_amount, 0) + ?,
               payment_status = CASE WHEN (COALESCE(paid_amount, 0) + ?) >= total_amount THEN 'Paid' ELSE 'Partial' END
           WHERE id = ?`,
          [allocAmt, allocAmt, alloc.grn_id]
        );
      }
    } else {
      await connection.execute(
        `INSERT INTO supplier_payments (supplier_id, payment_method, amount, reference_number, notes, grn_id, payment_date)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, payment_method, totalAmount, reference_number || null, notes || null, grn_id || null, payDate]
      );

      if (grn_id) {
        await connection.execute(
          `UPDATE grn
           SET paid_amount = COALESCE(paid_amount, 0) + ?,
               payment_status = CASE WHEN (COALESCE(paid_amount, 0) + ?) >= total_amount THEN 'Paid' ELSE 'Partial' END
           WHERE id = ?`,
          [totalAmount, totalAmount, grn_id]
        );
      }
    }

    await connection.execute(
      'UPDATE suppliers SET outstanding_balance = GREATEST(0, outstanding_balance - ?) WHERE id = ?',
      [totalAmount, id]
    );

    await connection.commit();
    res.status(201).json({ message: 'Payment recorded successfully' });
  } catch (error) {
    await connection.rollback();
    console.error('addSupplierPayment error:', error);
    res.status(500).json({ message: 'Server error' });
  } finally {
    connection.release();
  }
};

export const getSupplierLedger = async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const [rows]: any = await db.execute(`
      SELECT 
        'GRN' as type, 
        reference_number as ref, 
        total_amount as amount, 
        created_at as date,
        notes,
        id as grn_id,
        reference_number as grn_ref,
        due_date,
        payment_status
      FROM grn WHERE supplier_id = ? AND status = 'Completed'
      UNION ALL
      SELECT 
        'Payment' as type, 
        p.reference_number as ref, 
        p.amount, 
        p.created_at as date,
        p.notes,
        p.grn_id,
        g.reference_number as grn_ref,
        p.payment_date as due_date,
        p.payment_method as payment_status
      FROM supplier_payments p
      LEFT JOIN grn g ON p.grn_id = g.id
      WHERE p.supplier_id = ?
      ORDER BY date ASC
    `, [id, id]);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};

export const getSupplierBills = async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const [rows]: any = await db.execute(`
      SELECT g.*,
             po.po_number,
             COALESCE(g.due_date, DATE_ADD(DATE(g.created_at), INTERVAL 30 DAY)) AS effective_due_date,
             (g.total_amount - COALESCE(g.paid_amount, 0)) AS balance_due,
             DATEDIFF(CURDATE(), COALESCE(g.due_date, DATE_ADD(DATE(g.created_at), INTERVAL 30 DAY))) AS days_past_due
      FROM grn g
      LEFT JOIN purchase_orders po ON g.po_id = po.id
      WHERE g.supplier_id = ? AND g.status = 'Completed'
      ORDER BY g.created_at DESC
    `, [id]);
    res.json(rows);
  } catch (error) {
    console.error('getSupplierBills error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const getAPAging = async (req: Request, res: Response) => {
  try {
    const [openBills]: any = await db.execute(`
      SELECT g.id,
             g.reference_number,
             g.supplier_id,
             s.company_name AS supplier_name,
             s.payment_terms AS supplier_terms,
             g.created_at AS bill_date,
             COALESCE(g.due_date, DATE_ADD(DATE(g.created_at), INTERVAL 30 DAY)) AS due_date,
             g.total_amount,
             COALESCE(g.paid_amount, 0) AS paid_amount,
             (g.total_amount - COALESCE(g.paid_amount, 0)) AS balance_due,
             g.payment_status,
             po.po_number,
             DATEDIFF(CURDATE(), COALESCE(g.due_date, DATE_ADD(DATE(g.created_at), INTERVAL 30 DAY))) AS days_past_due
      FROM grn g
      JOIN suppliers s ON g.supplier_id = s.id
      LEFT JOIN purchase_orders po ON g.po_id = po.id
      WHERE g.status = 'Completed'
        AND (g.total_amount - COALESCE(g.paid_amount, 0)) > 0.005
      ORDER BY days_past_due DESC, g.created_at ASC
    `);

    const summary = {
      current: 0,
      days_1_30: 0,
      days_31_60: 0,
      days_61_90: 0,
      days_90_plus: 0,
      total: 0,
      billCount: openBills.length,
    };

    const supplierMap: Record<number, any> = {};

    for (const bill of openBills) {
      const bal = Number(bill.balance_due) || 0;
      const dpd = Number(bill.days_past_due) || 0;

      if (!supplierMap[bill.supplier_id]) {
        supplierMap[bill.supplier_id] = {
          supplier_id: bill.supplier_id,
          supplier_name: bill.supplier_name,
          payment_terms: bill.supplier_terms || 'Net 30',
          current: 0,
          days_1_30: 0,
          days_31_60: 0,
          days_61_90: 0,
          days_90_plus: 0,
          total: 0,
          billCount: 0,
        };
      }

      const sup = supplierMap[bill.supplier_id];
      sup.total += bal;
      sup.billCount += 1;
      summary.total += bal;

      if (dpd <= 0) {
        summary.current += bal;
        sup.current += bal;
      } else if (dpd <= 30) {
        summary.days_1_30 += bal;
        sup.days_1_30 += bal;
      } else if (dpd <= 60) {
        summary.days_31_60 += bal;
        sup.days_31_60 += bal;
      } else if (dpd <= 90) {
        summary.days_61_90 += bal;
        sup.days_61_90 += bal;
      } else {
        summary.days_90_plus += bal;
        sup.days_90_plus += bal;
      }
    }

    const bySupplier = Object.values(supplierMap).sort((a: any, b: any) => b.total - a.total);
    res.json({ summary, bySupplier, openBills });
  } catch (error) {
    console.error('getAPAging error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};
