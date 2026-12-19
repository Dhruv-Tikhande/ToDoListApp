import mongoose from 'mongoose';
import FocusSession from '../models/FocusSession.js';
import Task from '../models/Task.js';
import { APP_TIMEZONE, formatKolkataDate } from '../utils/dateHelpers.js';

const serializeSession = (s) => ({
  id: s._id,
  taskId: s.task || null,
  taskTitle: s.taskTitle || '',
  mode: s.mode,
  durationMinutes: s.durationMinutes,
  startedAt: s.startedAt,
  completedAt: s.completedAt,
  createdAt: s.createdAt,
});

export const getFocusSessions = async (req, res, next) => {
  try {
    const sessions = await FocusSession.find({ user: req.user._id })
      .sort({ completedAt: -1 })
      .limit(30);

    const todayKey = formatKolkataDate(new Date());
    const todayFocusSessions = sessions.filter(
      (s) => s.mode === 'focus' && formatKolkataDate(s.completedAt) === todayKey
    );
    const todayFocusMinutes = todayFocusSessions.reduce((sum, s) => sum + s.durationMinutes, 0);

    return res.status(200).json({
      sessions: sessions.map(serializeSession),
      todayStats: {
        focusMinutes: todayFocusMinutes,
        completedFocusCount: todayFocusSessions.length,
      },
      timezone: APP_TIMEZONE,
    });
  } catch (error) {
    return next(error);
  }
};

export const createFocusSession = async (req, res, next) => {
  try {
    const { taskId = null, mode, durationMinutes, startedAt, completedAt } = req.body;

    if (!['focus', 'short_break', 'long_break'].includes(mode)) {
      return res.status(400).json({ message: 'Mode must be focus, short_break, or long_break' });
    }

    const mins = Number(durationMinutes);
    if (!Number.isFinite(mins) || mins < 1 || mins > 180) {
      return res.status(400).json({ message: 'Duration must be between 1 and 180 minutes' });
    }

    let linkedTaskId = null;
    let linkedTaskTitle = '';

    if (taskId) {
      if (!mongoose.Types.ObjectId.isValid(taskId)) {
        return res.status(400).json({ message: 'Invalid task ID format' });
      }
      const task = await Task.findOne({ _id: taskId, user: req.user._id }).select('title');
      if (!task) {
        return res.status(404).json({ message: 'Associated task not found' });
      }
      linkedTaskId = task._id;
      linkedTaskTitle = task.title;
    }

    const completed = completedAt ? new Date(completedAt) : new Date();
    const started = startedAt
      ? new Date(startedAt)
      : new Date(completed.getTime() - mins * 60 * 1000);

    if (Number.isNaN(started.getTime()) || Number.isNaN(completed.getTime())) {
      return res.status(400).json({ message: 'Invalid session timestamps' });
    }

    const session = await FocusSession.create({
      user: req.user._id,
      task: linkedTaskId,
      taskTitle: linkedTaskTitle,
      mode,
      durationMinutes: Math.round(mins),
      startedAt: started,
      completedAt: completed,
    });

    return res.status(201).json({
      message: 'Focus session recorded',
      session: serializeSession(session),
    });
  } catch (error) {
    return next(error);
  }
};
