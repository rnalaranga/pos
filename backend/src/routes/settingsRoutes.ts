import express from 'express';
import { protect, adminOnly } from '../middlewares/authMiddleware';
import { getSettings, updateSettings, downloadDatabaseBackup } from '../controllers/settingsController';

const router = express.Router();

router.route('/')
  .get(getSettings)
  .post(protect, adminOnly, updateSettings);

router.get('/backup', protect, adminOnly, downloadDatabaseBackup);

export default router;
