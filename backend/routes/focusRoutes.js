import express from 'express';
import { getFocusSessions, createFocusSession } from '../controllers/focusController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);
router.route('/').get(getFocusSessions).post(createFocusSession);

export default router;
