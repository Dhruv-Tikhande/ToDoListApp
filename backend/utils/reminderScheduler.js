import cron from 'node-cron';
import Task from '../models/Task.js';
import Notification from '../models/Notification.js';
import { formatKolkataDate } from './dateHelpers.js';

const MAX_REMINDER_ATTEMPTS = 3;
const STUCK_PROCESSING_MS = 2 * 60 * 1000;

let cronTask = null;

/**
 * Processes due reminders from MongoDB using atomic claiming and stuck-lock recovery.
 * Designed to survive server restarts and prevent duplicate notifications.
 */
export const processDueReminders = async (now = new Date(), createNotificationFn = null) => {
  const staleThreshold = new Date(now.getTime() - STUCK_PROCESSING_MS);

  // 1. Recover reminders stuck in 'processing' (e.g., after a crash)
  await Task.updateMany(
    {
      'reminder.enabled': true,
      'reminder.status': 'processing',
      'reminder.processingStartedAt': { $lt: staleThreshold },
      'reminder.attempts': { $lt: MAX_REMINDER_ATTEMPTS },
    },
    {
      $set: {
        'reminder.status': 'pending',
        'reminder.processingStartedAt': null,
      },
    }
  );

  // Mark exceeded-attempt stuck records as failed
  await Task.updateMany(
    {
      'reminder.enabled': true,
      'reminder.status': 'processing',
      'reminder.processingStartedAt': { $lt: staleThreshold },
      'reminder.attempts': { $gte: MAX_REMINDER_ATTEMPTS },
    },
    {
      $set: {
        'reminder.status': 'failed',
        'reminder.processingStartedAt': null,
        'reminder.lastError': 'Exceeded maximum delivery attempts after crash recovery',
      },
    }
  );

  let processedCount = 0;

  // 2. Atomically claim and deliver each due reminder
  while (true) {
    const claimed = await Task.findOneAndUpdate(
      {
        isCompleted: false,
        'reminder.enabled': true,
        'reminder.status': 'pending',
        'reminder.remindAt': { $ne: null, $lte: now },
        'reminder.attempts': { $lt: MAX_REMINDER_ATTEMPTS },
      },
      {
        $set: {
          'reminder.status': 'processing',
          'reminder.processingStartedAt': now,
        },
        $inc: { 'reminder.attempts': 1 },
      },
      { new: true }
    );

    if (!claimed) {
      break;
    }

    try {
      const dueLabel = claimed.dueDate
        ? `${formatKolkataDate(claimed.dueDate)}${claimed.dueTime ? ` at ${claimed.dueTime} IST` : ''}`
        : 'Upcoming task';

      const payload = {
        user: claimed.user,
        task: claimed._id,
        title: `Reminder: ${claimed.title}`,
        message: `Task "${claimed.title}" is scheduled for ${dueLabel}.`,
        dueAt: claimed.dueAt || null,
      };

      if (createNotificationFn) {
        await createNotificationFn(payload, claimed);
      } else {
        await Notification.create(payload);
      }

      await Task.updateOne(
        { _id: claimed._id },
        {
          $set: {
            'reminder.status': 'sent',
            'reminder.sentAt': new Date(),
            'reminder.processingStartedAt': null,
            'reminder.lastError': '',
          },
        }
      );
      processedCount += 1;
    } catch (err) {
      const reachedMax = (claimed.reminder?.attempts || 1) >= MAX_REMINDER_ATTEMPTS;
      await Task.updateOne(
        { _id: claimed._id },
        {
          $set: {
            'reminder.status': reachedMax ? 'failed' : 'pending',
            'reminder.processingStartedAt': null,
            'reminder.lastError': err.message || 'Reminder delivery error',
          },
        }
      );
    }
  }

  return processedCount;
};

export const startReminderScheduler = () => {
  if (cronTask) return cronTask;

  // Run immediately on startup to recover missed reminders
  processDueReminders().catch((err) => {
    console.error('Initial reminder check failed:', err.message);
  });

  cronTask = cron.schedule('* * * * *', () => {
    processDueReminders().catch((err) => {
      console.error('Scheduled reminder check failed:', err.message);
    });
  });

  return cronTask;
};

export const stopReminderScheduler = () => {
  if (cronTask) {
    cronTask.stop();
    cronTask = null;
  }
};
