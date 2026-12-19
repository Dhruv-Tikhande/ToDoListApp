import mongoose from 'mongoose';
import Task from '../models/Task.js';
import {
  APP_TIMEZONE,
  formatKolkataDate,
  isTaskOverdue,
  parseKolkataDueDateTime,
} from '../utils/dateHelpers.js';

const PRIORITY_WEIGHT = { high: 3, medium: 2, low: 1 };

const serializeTask = (task, now = new Date()) => ({
  id: task._id,
  title: task.title,
  description: task.description,
  priority: task.priority,
  dueDate: formatKolkataDate(task.dueDate),
  dueTime: task.dueTime,
  dueAt: task.dueAt,
  isCompleted: task.isCompleted,
  completedAt: task.completedAt,
  isOverdue: isTaskOverdue(task, now),
  timezone: APP_TIMEZONE,
  createdAt: task.createdAt,
  updatedAt: task.updatedAt,
});

const validateObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

export const getTaskStats = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const now = new Date();

    const [total, pending, completed, overdue, upcoming, recentTasks] = await Promise.all([
      Task.countDocuments({ user: userId }),
      Task.countDocuments({ user: userId, isCompleted: false }),
      Task.countDocuments({ user: userId, isCompleted: true }),
      Task.countDocuments({ user: userId, isCompleted: false, dueAt: { $lt: now } }),
      Task.countDocuments({ user: userId, isCompleted: false, dueAt: { $gte: now } }),
      Task.find({ user: userId }).sort({ updatedAt: -1 }).limit(5),
    ]);

    return res.status(200).json({
      stats: { total, pending, completed, overdue, upcoming },
      recentActivity: recentTasks.map((t) => serializeTask(t, now)),
      timezone: APP_TIMEZONE,
    });
  } catch (error) {
    return next(error);
  }
};

export const getTasks = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { status = 'all', priority = 'all', search = '', sortBy = 'dueAt', order = 'asc' } = req.query;
    const now = new Date();

    const query = { user: userId };

    if (status === 'pending') {
      query.isCompleted = false;
    } else if (status === 'completed') {
      query.isCompleted = true;
    } else if (status === 'overdue') {
      query.isCompleted = false;
      query.dueAt = { $lt: now };
    } else if (status === 'upcoming') {
      query.isCompleted = false;
      query.dueAt = { $gte: now };
    }

    if (priority && priority !== 'all' && ['low', 'medium', 'high'].includes(priority)) {
      query.priority = priority;
    }

    if (search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      query.$or = [{ title: regex }, { description: regex }];
    }

    const sortDir = order === 'desc' ? -1 : 1;
    let tasks;

    if (sortBy === 'priority') {
      tasks = await Task.find(query).sort({ dueAt: 1 });
      tasks.sort((a, b) => (PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority]) * sortDir);
    } else {
      const allowedSortFields = ['dueAt', 'createdAt', 'updatedAt'];
      const field = allowedSortFields.includes(sortBy) ? sortBy : 'dueAt';
      tasks = await Task.find(query).sort({ [field]: sortDir });
    }

    return res.status(200).json({
      count: tasks.length,
      tasks: tasks.map((t) => serializeTask(t, now)),
      timezone: APP_TIMEZONE,
    });
  } catch (error) {
    return next(error);
  }
};

export const createTask = async (req, res, next) => {
  try {
    const { title, description = '', priority = 'medium', dueDate, dueTime } = req.body;

    if (!title?.trim()) {
      return res.status(400).json({ message: 'Task title is required' });
    }

    let parsedDue;
    try {
      parsedDue = parseKolkataDueDateTime(dueDate, dueTime);
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }

    const task = await Task.create({
      user: req.user._id,
      title: title.trim(),
      description: typeof description === 'string' ? description.trim() : '',
      priority,
      dueDate: parsedDue.dueDate,
      dueTime: parsedDue.dueTime,
      dueAt: parsedDue.dueAt,
      isCompleted: false,
      completedAt: null,
    });

    return res.status(201).json({
      message: 'Task created successfully',
      task: serializeTask(task),
    });
  } catch (error) {
    return next(error);
  }
};

export const getTaskById = async (req, res, next) => {
  try {
    if (!validateObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid task ID format' });
    }

    const task = await Task.findOne({ _id: req.params.id, user: req.user._id });
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    return res.status(200).json({ task: serializeTask(task) });
  } catch (error) {
    return next(error);
  }
};

export const updateTask = async (req, res, next) => {
  try {
    if (!validateObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid task ID format' });
    }

    const task = await Task.findOne({ _id: req.params.id, user: req.user._id });
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const { title, description, priority, dueDate, dueTime, isCompleted } = req.body;

    if (title !== undefined) {
      if (!title?.trim()) {
        return res.status(400).json({ message: 'Task title cannot be empty' });
      }
      task.title = title.trim();
    }

    if (description !== undefined) {
      task.description = typeof description === 'string' ? description.trim() : '';
    }

    if (priority !== undefined) {
      task.priority = priority;
    }

    if (dueDate !== undefined || dueTime !== undefined) {
      const nextDate = dueDate !== undefined ? dueDate : formatKolkataDate(task.dueDate);
      const nextTime = dueTime !== undefined ? dueTime : task.dueTime;
      try {
        const parsedDue = parseKolkataDueDateTime(nextDate, nextTime);
        task.dueDate = parsedDue.dueDate;
        task.dueTime = parsedDue.dueTime;
        task.dueAt = parsedDue.dueAt;
      } catch (err) {
        return res.status(400).json({ message: err.message });
      }
    }

    if (typeof isCompleted === 'boolean' && isCompleted !== task.isCompleted) {
      task.isCompleted = isCompleted;
      task.completedAt = isCompleted ? new Date() : null;
    }

    await task.save();

    return res.status(200).json({
      message: 'Task updated successfully',
      task: serializeTask(task),
    });
  } catch (error) {
    return next(error);
  }
};

export const toggleTaskCompletion = async (req, res, next) => {
  try {
    if (!validateObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid task ID format' });
    }

    const task = await Task.findOne({ _id: req.params.id, user: req.user._id });
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    task.isCompleted = !task.isCompleted;
    task.completedAt = task.isCompleted ? new Date() : null;
    await task.save();

    return res.status(200).json({
      message: task.isCompleted ? 'Task marked as complete' : 'Task reopened',
      task: serializeTask(task),
    });
  } catch (error) {
    return next(error);
  }
};

export const deleteTask = async (req, res, next) => {
  try {
    if (!validateObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid task ID format' });
    }

    const task = await Task.findOneAndDelete({ _id: req.params.id, user: req.user._id });
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    return res.status(200).json({ message: 'Task deleted successfully' });
  } catch (error) {
    return next(error);
  }
};
