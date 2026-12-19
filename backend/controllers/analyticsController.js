import Task from '../models/Task.js';
import FocusSession from '../models/FocusSession.js';
import { APP_TIMEZONE, formatKolkataDate } from '../utils/dateHelpers.js';

const getRangeStartDate = (range, now = new Date()) => {
  if (range === '7d') {
    return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  }
  if (range === '30d') {
    return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  }
  return null;
};

export const getAnalytics = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { range = '30d' } = req.query;
    const now = new Date();
    const startDate = getRangeStartDate(range, now);

    const taskFilter = { user: userId };
    if (startDate) {
      taskFilter.createdAt = { $gte: startDate };
    }

    const focusFilter = { user: userId, mode: 'focus' };
    if (startDate) {
      focusFilter.completedAt = { $gte: startDate };
    }

    const [tasks, focusSessions] = await Promise.all([
      Task.find(taskFilter).select('title priority isCompleted status dueAt completedAt createdAt'),
      FocusSession.find(focusFilter).select('durationMinutes completedAt mode taskTitle'),
    ]);

    const totalTasks = tasks.length;
    const completedTasks = tasks.filter((t) => t.isCompleted).length;
    const pendingTasks = tasks.filter((t) => !t.isCompleted).length;
    const overdueTasks = tasks.filter((t) => !t.isCompleted && t.dueAt && new Date(t.dueAt) < now).length;
    const completionPercentage = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    // Priority distribution
    const priorityCounts = { high: 0, medium: 0, low: 0 };
    tasks.forEach((t) => {
      if (priorityCounts[t.priority] !== undefined) {
        priorityCounts[t.priority] += 1;
      }
    });
    const priorityDistribution = [
      { name: 'High', key: 'high', count: priorityCounts.high },
      { name: 'Medium', key: 'medium', count: priorityCounts.medium },
      { name: 'Low', key: 'low', count: priorityCounts.low },
    ];

    // Daily trend (IST)
    const dayBuckets = new Map();
    const trendDays = range === '7d' ? 7 : 14;
    for (let i = trendDays - 1; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const key = formatKolkataDate(d);
      dayBuckets.set(key, { date: key, created: 0, completed: 0, focusMinutes: 0 });
    }

    tasks.forEach((t) => {
      const createdKey = formatKolkataDate(t.createdAt);
      if (createdKey && dayBuckets.has(createdKey)) {
        dayBuckets.get(createdKey).created += 1;
      }
      if (t.isCompleted && t.completedAt) {
        const compKey = formatKolkataDate(t.completedAt);
        if (compKey && dayBuckets.has(compKey)) {
          dayBuckets.get(compKey).completed += 1;
        }
      }
    });

    focusSessions.forEach((s) => {
      const fKey = formatKolkataDate(s.completedAt);
      if (fKey && dayBuckets.has(fKey)) {
        dayBuckets.get(fKey).focusMinutes += s.durationMinutes || 0;
      }
    });

    const dailyTrend = Array.from(dayBuckets.values());

    // Weekly summary (last 4 weeks)
    const weeklyMap = new Map();
    tasks.forEach((t) => {
      const d = new Date(t.createdAt);
      const weekStart = new Date(d);
      weekStart.setUTCDate(d.getUTCDate() - d.getUTCDay());
      const wkKey = formatKolkataDate(weekStart) || 'Unknown';
      if (!weeklyMap.has(wkKey)) {
        weeklyMap.set(wkKey, { week: wkKey, created: 0, completed: 0 });
      }
      weeklyMap.get(wkKey).created += 1;
      if (t.isCompleted) {
        weeklyMap.get(wkKey).completed += 1;
      }
    });
    const weeklyProductivity = Array.from(weeklyMap.values())
      .sort((a, b) => a.week.localeCompare(b.week))
      .slice(-6);

    const totalFocusMinutes = focusSessions.reduce((sum, s) => sum + (s.durationMinutes || 0), 0);
    const totalFocusSessions = focusSessions.length;

    const completionHistory = tasks
      .filter((t) => t.isCompleted && t.completedAt)
      .sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt))
      .slice(0, 10)
      .map((t) => ({
        id: t._id,
        title: t.title,
        priority: t.priority,
        completedAt: t.completedAt,
      }));

    return res.status(200).json({
      range,
      timezone: APP_TIMEZONE,
      summary: {
        totalTasks,
        completedTasks,
        pendingTasks,
        overdueTasks,
        completionPercentage,
        totalFocusMinutes,
        totalFocusSessions,
      },
      priorityDistribution,
      dailyTrend,
      weeklyProductivity,
      completionHistory,
    });
  } catch (error) {
    return next(error);
  }
};
