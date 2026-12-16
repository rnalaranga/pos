import express from 'express';
import { protect } from '../middlewares/authMiddleware';
import { getInventoryHistory, getInventorySummary, adjustStock, transferStock } from '../controllers/inventoryController';

const router = express.Router();

router.get('/history', protect, getInventoryHistory);
router.get('/summary', protect, getInventorySummary);
router.post('/adjust', protect, adjustStock);
router.post('/transfer', protect, transferStock);

export default router;
