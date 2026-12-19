import mongoose from 'mongoose';
import Notification from '../models/Notification.js';

const serializeNotification = (n) => ({
  id: n._id,
  taskId: n.task,
  title: n.title,
  message: n.message,
  dueAt: n.dueAt,
  isRead: n.isRead,
  isDismissed: n.isDismissed,
  createdAt: n.createdAt,
});

export const getNotifications = async (req, res, next) => {
  try {
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ user: req.user._id, isDismissed: false })
        .sort({ createdAt: -1 })
        .limit(30),
      Notification.countDocuments({ user: req.user._id, isDismissed: false, isRead: false }),
    ]);

    return res.status(200).json({
      notifications: notifications.map(serializeNotification),
      unreadCount,
    });
  } catch (error) {
    return next(error);
  }
};

export const markNotificationRead = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid notification ID format' });
    }

    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { $set: { isRead: true } },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    return res.status(200).json({ notification: serializeNotification(notification) });
  } catch (error) {
    return next(error);
  }
};

export const markAllNotificationsRead = async (req, res, next) => {
  try {
    await Notification.updateMany(
      { user: req.user._id, isDismissed: false, isRead: false },
      { $set: { isRead: true } }
    );
    return res.status(200).json({ message: 'All notifications marked as read' });
  } catch (error) {
    return next(error);
  }
};

export const dismissNotification = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid notification ID format' });
    }

    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { $set: { isDismissed: true, isRead: true } },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    return res.status(200).json({ message: 'Notification dismissed' });
  } catch (error) {
    return next(error);
  }
};
