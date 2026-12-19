import mongoose from 'mongoose';

const recurrenceSchema = new mongoose.Schema(
  {
    enabled: {
      type: Boolean,
      default: false,
    },
    frequency: {
      type: String,
      enum: ['daily', 'weekly', 'monthly', 'custom'],
      default: 'daily',
    },
    interval: {
      type: Number,
      default: 1,
      min: [1, 'Recurrence interval must be at least 1'],
      max: [365, 'Recurrence interval cannot exceed 365'],
    },
    endDate: {
      type: Date,
      default: null,
    },
    seriesId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    nextGenerated: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false }
);

const taskSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Task title is required'],
      trim: true,
      minlength: [1, 'Task title cannot be empty'],
      maxlength: [150, 'Task title cannot exceed 150 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
    },
    priority: {
      type: String,
      enum: {
        values: ['low', 'medium', 'high'],
        message: 'Priority must be low, medium, or high',
      },
      default: 'medium',
    },
    status: {
      type: String,
      enum: {
        values: ['todo', 'in_progress', 'completed'],
        message: 'Status must be todo, in_progress, or completed',
      },
      default: 'todo',
    },
    dueDate: {
      type: Date,
      default: null,
    },
    dueTime: {
      type: String,
      default: null,
      validate: {
        validator: (v) => v === null || v === undefined || /^([01]\d|2[0-3]):([0-5]\d)$/.test(v),
        message: 'Due time must be in HH:mm format',
      },
    },
    dueAt: {
      type: Date,
      default: null,
    },
    isCompleted: {
      type: Boolean,
      default: false,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    recurrence: {
      type: recurrenceSchema,
      default: () => ({
        enabled: false,
        frequency: 'daily',
        interval: 1,
        endDate: null,
        seriesId: null,
        nextGenerated: false,
      }),
    },
    tags: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Tag',
      },
    ],
    subtasks: [
      {
        title: {
          type: String,
          required: [true, 'Subtask title is required'],
          trim: true,
          minlength: [1, 'Subtask title cannot be empty'],
          maxlength: [150, 'Subtask title cannot exceed 150 characters'],
        },
        isCompleted: {
          type: Boolean,
          default: false,
        },
        completedAt: {
          type: Date,
          default: null,
        },
      },
    ],
    reminder: {
      enabled: { type: Boolean, default: false },
      remindAt: { type: Date, default: null },
      status: {
        type: String,
        enum: ['none', 'pending', 'processing', 'sent', 'failed'],
        default: 'none',
      },
      processingStartedAt: { type: Date, default: null },
      sentAt: { type: Date, default: null },
      attempts: { type: Number, default: 0 },
      lastError: { type: String, default: '' },
    },
  },
  {
    timestamps: true,
  }
);

taskSchema.index({ user: 1, isCompleted: 1, dueAt: 1 });
taskSchema.index({ user: 1, status: 1, dueAt: 1 });
taskSchema.index({ user: 1, priority: 1 });
taskSchema.index({ user: 1, 'recurrence.seriesId': 1 });
taskSchema.index({ user: 1, tags: 1 });
taskSchema.index({ 'reminder.enabled': 1, 'reminder.status': 1, 'reminder.remindAt': 1 });

const Task = mongoose.model('Task', taskSchema);
export default Task;
