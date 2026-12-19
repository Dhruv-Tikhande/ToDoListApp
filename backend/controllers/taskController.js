import mongoose from 'mongoose';
import Task from '../models/Task.js';
import {
  APP_TIMEZONE,
  formatKolkataDate,
  isTaskOverdue,
  parseKolkataDueDateTime,
} from '../utils/dateHelpers.js';
import {
  calculateNextOccurrenceIST,
  isWithinRecurrenceEndDate,
} from '../utils/recurrenceHelpers.js';

const PRIORITY_WEIGHT = { high: 3, medium: 2, low: 1 };
const VALID_FREQUENCIES = ['daily', 'weekly', 'monthly', 'custom'];

const serializeRecurrence = (rec) => ({
  enabled: Boolean(rec?.enabled),
  frequency: rec?.frequency || 'daily',
  interval: rec?.interval || 1,
  endDate: rec?.endDate ? formatKolkataDate(rec.endDate) : null,
  seriesId: rec?.seriesId || null,
  nextGenerated: Boolean(rec?.nextGenerated),
});

const serializeTask = (task, now = new Date()) => ({
  id: task._id,
  title: task.title,
  description: task.description,
  priority: task.priority,
  status: task.status || (task.isCompleted ? 'completed' : 'todo'),
  dueDate: task.dueDate ? formatKolkataDate(task.dueDate) : null,
  dueTime: task.dueTime || null,
  dueAt: task.dueAt || null,
  isCompleted: task.isCompleted,
  completedAt: task.completedAt,
  isOverdue: isTaskOverdue(task, now),
  recurrence: serializeRecurrence(task.recurrence),
  timezone: APP_TIMEZONE,
  createdAt: task.createdAt,
  updatedAt: task.updatedAt,
});

const validateObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const normalizeRecurrenceInput = (input, existingSeriesId = null) => {
  if (!input || !input.enabled) {
    return {
      enabled: false,
      frequency: input?.frequency && VALID_FREQUENCIES.includes(input.frequency) ? input.frequency : 'daily',
      interval: Math.max(1, Math.min(365, Number(input?.interval) || 1)),
      endDate: null,
      seriesId: existingSeriesId,
      nextGenerated: false,
    };
  }

  const frequency = VALID_FREQUENCIES.includes(input.frequency) ? input.frequency : 'daily';
  const interval = Math.max(1, Math.min(365, Number(input.interval) || 1));
  let endDate = null;

  if (input.endDate) {
    const parsedEnd = parseKolkataDueDateTime(String(input.endDate), '23:59');
    endDate = parsedEnd.dueAt;
  }

  return {
    enabled: true,
    frequency,
    interval,
    endDate,
    seriesId: existingSeriesId || new mongoose.Types.ObjectId(),
    nextGenerated: false,
  };
};

/**
 * Atomically claims next-occurrence generation so duplicate/concurrent completions
 * never create duplicate recurring tasks.
 */
const generateNextRecurringOccurrence = async (task, userId) => {
  if (!task?.recurrence?.enabled || !task.dueDate) {
    return null;
  }

  const claimed = await Task.findOneAndUpdate(
    {
      _id: task._id,
      user: userId,
      'recurrence.enabled': true,
      'recurrence.nextGenerated': { $ne: true },
    },
    { $set: { 'recurrence.nextGenerated': true } },
    { new: true }
  );

  if (!claimed) {
    return null;
  }

  const nextDue = calculateNextOccurrenceIST({
    dueDate: claimed.dueDate,
    dueTime: claimed.dueTime || '09:00',
    frequency: claimed.recurrence.frequency,
    interval: claimed.recurrence.interval,
  });

  if (!isWithinRecurrenceEndDate(nextDue.dueAt, claimed.recurrence.endDate)) {
    return null;
  }

  const nextTask = await Task.create({
    user: userId,
    title: claimed.title,
    description: claimed.description,
    priority: claimed.priority,
    status: 'todo',
    dueDate: nextDue.dueDate,
    dueTime: nextDue.dueTime,
    dueAt: nextDue.dueAt,
    isCompleted: false,
    completedAt: null,
    recurrence: {
      enabled: true,
      frequency: claimed.recurrence.frequency,
      interval: claimed.recurrence.interval,
      endDate: claimed.recurrence.endDate,
      seriesId: claimed.recurrence.seriesId || claimed._id,
      nextGenerated: false,
    },
  });

  return nextTask;
};

export const getTaskStats = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const now = new Date();

    const [total, pending, completed, overdue, upcoming, recentTasks] = await Promise.all([
      Task.countDocuments({ user: userId }),
      Task.countDocuments({ user: userId, isCompleted: false }),
      Task.countDocuments({ user: userId, isCompleted: true }),
      Task.countDocuments({ user: userId, isCompleted: false, dueAt: { $ne: null, $lt: now } }),
      Task.countDocuments({ user: userId, isCompleted: false, dueAt: { $ne: null, $gte: now } }),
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
      query.dueAt = { $ne: null, $lt: now };
    } else if (status === 'upcoming') {
      query.isCompleted = false;
      query.dueAt = { $ne: null, $gte: now };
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
    const {
      title,
      description = '',
      priority = 'medium',
      status = 'todo',
      dueDate,
      dueTime,
      recurrence,
    } = req.body;

    if (!title?.trim()) {
      return res.status(400).json({ message: 'Task title is required' });
    }

    let parsedDue = { dueDate: null, dueTime: null, dueAt: null };
    if (dueDate) {
      try {
        parsedDue = parseKolkataDueDateTime(dueDate, dueTime || '23:59');
      } catch (err) {
        return res.status(400).json({ message: err.message });
      }
    } else if (recurrence?.enabled) {
      return res.status(400).json({ message: 'Due date is required for recurring tasks' });
    }

    let normalizedRecurrence;
    try {
      normalizedRecurrence = normalizeRecurrenceInput(recurrence);
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }

    const safeStatus = ['todo', 'in_progress', 'completed'].includes(status) ? status : 'todo';
    const isCompleted = safeStatus === 'completed';

    const task = await Task.create({
      user: req.user._id,
      title: title.trim(),
      description: typeof description === 'string' ? description.trim() : '',
      priority,
      status: safeStatus,
      dueDate: parsedDue.dueDate,
      dueTime: parsedDue.dueTime,
      dueAt: parsedDue.dueAt,
      isCompleted,
      completedAt: isCompleted ? new Date() : null,
      recurrence: normalizedRecurrence,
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

    const {
      title,
      description,
      priority,
      status,
      dueDate,
      dueTime,
      isCompleted,
      recurrence,
      editScope = 'this',
    } = req.body;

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

    if (dueDate === null || dueDate === '') {
      if (recurrence?.enabled ?? task.recurrence?.enabled) {
        return res.status(400).json({ message: 'Due date is required for recurring tasks' });
      }
      task.dueDate = null;
      task.dueTime = null;
      task.dueAt = null;
    } else if (dueDate !== undefined || dueTime !== undefined) {
      const nextDate = dueDate !== undefined ? dueDate : task.dueDate ? formatKolkataDate(task.dueDate) : null;
      const nextTime = dueTime !== undefined ? dueTime : task.dueTime || '23:59';
      if (nextDate) {
        try {
          const parsedDue = parseKolkataDueDateTime(nextDate, nextTime);
          task.dueDate = parsedDue.dueDate;
          task.dueTime = parsedDue.dueTime;
          task.dueAt = parsedDue.dueAt;
        } catch (err) {
          return res.status(400).json({ message: err.message });
        }
      }
    }

    if (recurrence !== undefined) {
      if (recurrence?.enabled && !task.dueDate) {
        return res.status(400).json({ message: 'Due date is required for recurring tasks' });
      }
      try {
        const nextRec = normalizeRecurrenceInput(recurrence, task.recurrence?.seriesId || null);
        nextRec.nextGenerated = Boolean(task.recurrence?.nextGenerated);
        task.recurrence = nextRec;
      } catch (err) {
        return res.status(400).json({ message: err.message });
      }
    }

    let becameCompleted = false;
    if (status !== undefined && ['todo', 'in_progress', 'completed'].includes(status)) {
      const targetCompleted = status === 'completed';
      if (targetCompleted !== task.isCompleted) {
        becameCompleted = targetCompleted;
      }
      task.status = status;
      task.isCompleted = targetCompleted;
      task.completedAt = targetCompleted ? task.completedAt || new Date() : null;
    } else if (typeof isCompleted === 'boolean' && isCompleted !== task.isCompleted) {
      becameCompleted = isCompleted;
      task.isCompleted = isCompleted;
      task.status = isCompleted ? 'completed' : 'todo';
      task.completedAt = isCompleted ? new Date() : null;
    }

    await task.save();

    if (editScope === 'series' && task.recurrence?.seriesId) {
      const seriesUpdate = {
        title: task.title,
        description: task.description,
        priority: task.priority,
        'recurrence.enabled': task.recurrence.enabled,
        'recurrence.frequency': task.recurrence.frequency,
        'recurrence.interval': task.recurrence.interval,
        'recurrence.endDate': task.recurrence.endDate,
      };
      await Task.updateMany(
        {
          user: req.user._id,
          _id: { $ne: task._id },
          isCompleted: false,
          'recurrence.seriesId': task.recurrence.seriesId,
        },
        { $set: seriesUpdate }
      );
    }

    let nextOccurrence = null;
    if (becameCompleted) {
      const created = await generateNextRecurringOccurrence(task, req.user._id);
      if (created) nextOccurrence = serializeTask(created);
    }

    return res.status(200).json({
      message: 'Task updated successfully',
      task: serializeTask(task),
      ...(nextOccurrence && { nextOccurrence }),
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
    task.status = task.isCompleted ? 'completed' : 'todo';
    task.completedAt = task.isCompleted ? new Date() : null;
    await task.save();

    let nextOccurrence = null;
    if (task.isCompleted) {
      const created = await generateNextRecurringOccurrence(task, req.user._id);
      if (created) nextOccurrence = serializeTask(created);
    }

    return res.status(200).json({
      message: task.isCompleted ? 'Task marked as complete' : 'Task reopened',
      task: serializeTask(task),
      ...(nextOccurrence && { nextOccurrence }),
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
