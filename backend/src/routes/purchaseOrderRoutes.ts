import express from 'express';
import { protect } from '../middlewares/authMiddleware';
import {
  getPurchaseOrders,
  getPurchaseOrderById,
  createPurchaseOrder,
  updatePurchaseOrderStatus,
  deletePurchaseOrder,
} from '../controllers/purchaseOrderController';

const router = express.Router();

router.route('/')
  .get(protect, getPurchaseOrders)
  .post(protect, createPurchaseOrder);

router.route('/:id')
  .get(protect, getPurchaseOrderById)
  .delete(protect, deletePurchaseOrder);

router.put('/:id/status', protect, updatePurchaseOrderStatus);

export default router;
