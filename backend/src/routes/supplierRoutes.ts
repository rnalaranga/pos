import express from 'express';
import { protect, adminOnly } from '../middlewares/authMiddleware';
import {
  getSuppliers,
  createSupplier,
  updateSupplier,
  deleteSupplier,
  addSupplierPayment,
  getSupplierLedger,
  getSupplierBills,
  getAPAging,
} from '../controllers/supplierController';

const router = express.Router();

router.get('/ap-aging', protect, getAPAging);

router.route('/')
  .get(protect, getSuppliers)
  .post(protect, createSupplier);

router.route('/:id')
  .put(protect, updateSupplier)
  .delete(protect, adminOnly, deleteSupplier);

router.post('/:id/payments', protect, addSupplierPayment);
router.get('/:id/ledger', protect, getSupplierLedger);
router.get('/:id/bills', protect, getSupplierBills);

export default router;
