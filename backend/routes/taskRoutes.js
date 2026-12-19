import express from 'express';
import {
  getTaskStats,
  getTasks,
  createTask,
  getTaskById,
  updateTask,
  toggleTaskCompletion,
  deleteTask,
  addSubtask,
  toggleSubtask,
  deleteSubtask,
} from '../controllers/taskController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

router.get('/stats', getTaskStats);
router.route('/').get(getTasks).post(createTask);
router.route('/:id').get(getTaskById).put(updateTask).delete(deleteTask);
router.patch('/:id/toggle', toggleTaskCompletion);
router.post('/:id/subtasks', addSubtask);
router.patch('/:id/subtasks/:subtaskId', toggleSubtask);
router.delete('/:id/subtasks/:subtaskId', deleteSubtask);

export default router;
