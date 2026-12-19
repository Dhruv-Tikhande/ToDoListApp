import { useEffect, useState } from 'react';
import { Bell, CheckSquare, Plus, Repeat, Tag as TagIcon, Trash2, X } from 'lucide-react';
import { getTodayIST } from '../utils/dateUtils';
import { TAG_COLORS } from '../utils/tagColors';

export default function TaskModal({
  isOpen,
  initialTask = null,
  defaultDate = null,
  defaultStatus = 'todo',
  availableTags = [],
  onSubmit,
  onClose,
  loading = false,
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('medium');
  const [status, setStatus] = useState('todo');
  const [dueDate, setDueDate] = useState(getTodayIST());
  const [dueTime, setDueTime] = useState('18:00');

  const [selectedTagIds, setSelectedTagIds] = useState([]);
  const [subtasks, setSubtasks] = useState([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');

  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [remindDate, setRemindDate] = useState(getTodayIST());
  const [remindTime, setRemindTime] = useState('09:00');

  const [repeatEnabled, setRepeatEnabled] = useState(false);
  const [frequency, setFrequency] = useState('daily');
  const [interval, setIntervalValue] = useState(1);
  const [endDate, setEndDate] = useState('');
  const [editScope, setEditScope] = useState('this');
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      if (initialTask) {
        setTitle(initialTask.title || '');
        setDescription(initialTask.description || '');
        setPriority(initialTask.priority || 'medium');
        setStatus(initialTask.status || (initialTask.isCompleted ? 'completed' : 'todo'));
        setDueDate(initialTask.dueDate ?? '');
        setDueTime(initialTask.dueTime ?? '18:00');
        setSelectedTagIds((initialTask.tags || []).map((t) => t.id));
        setSubtasks(initialTask.subtasks || []);
        setReminderEnabled(Boolean(initialTask.reminder?.enabled));
        setRemindDate(initialTask.reminder?.remindDate || initialTask.dueDate || getTodayIST());
        setRemindTime(initialTask.reminder?.remindTime || '09:00');
        setRepeatEnabled(Boolean(initialTask.recurrence?.enabled));
        setFrequency(initialTask.recurrence?.frequency || 'daily');
        setIntervalValue(initialTask.recurrence?.interval || 1);
        setEndDate(initialTask.recurrence?.endDate || '');
        setEditScope('this');
      } else {
        setTitle('');
        setDescription('');
        setPriority('medium');
        setStatus(defaultStatus || 'todo');
        const initialDate = defaultDate === null ? getTodayIST() : defaultDate;
        setDueDate(initialDate);
        setDueTime('18:00');
        setSelectedTagIds([]);
        setSubtasks([]);
        setReminderEnabled(false);
        setRemindDate(initialDate || getTodayIST());
        setRemindTime('09:00');
        setRepeatEnabled(false);
        setFrequency('daily');
        setIntervalValue(1);
        setEndDate('');
        setEditScope('this');
      }
      setNewSubtaskTitle('');
      setError('');
    }
  }, [isOpen, initialTask, defaultDate, defaultStatus]);

  if (!isOpen) return null;

  const toggleTagSelection = (tagId) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  const handleAddSubtaskLocal = () => {
    if (!newSubtaskTitle.trim()) return;
    setSubtasks((prev) => [
      ...prev,
      {
        id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: newSubtaskTitle.trim(),
        isCompleted: false,
      },
    ]);
    setNewSubtaskTitle('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Task title is required.');
      return;
    }
    if (repeatEnabled && !dueDate) {
      setError('A due date is required when recurrence is enabled.');
      return;
    }
    if (reminderEnabled && (!remindDate || !remindTime)) {
      setError('Reminder date and time are required when reminder is enabled.');
      return;
    }

    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        priority,
        status,
        dueDate: dueDate || null,
        dueTime: dueDate ? dueTime || '23:59' : null,
        tags: selectedTagIds,
        subtasks: subtasks.map((s) => ({
          ...(s.id && !String(s.id).startsWith('temp-') ? { id: s.id } : {}),
          title: s.title,
          isCompleted: Boolean(s.isCompleted),
        })),
        reminder: reminderEnabled
          ? { enabled: true, remindDate, remindTime }
          : { enabled: false },
        recurrence: {
          enabled: repeatEnabled,
          frequency,
          interval: Number(interval) || 1,
          endDate: repeatEnabled && endDate ? endDate : null,
        },
        ...(initialTask?.recurrence?.seriesId ? { editScope } : {}),
      });
    } catch (err) {
      setError(err.message || 'Failed to save task.');
    }
  };

  const completedSubCount = subtasks.filter((s) => s.isCompleted).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {initialTask ? 'Edit Task' : 'Create New Task'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Prepare sprint review slides"
              maxLength={150}
              className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add details, links, or notes..."
              maxLength={2000}
              className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Due Date (IST)
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Due Time (IST)
              </label>
              <input
                type="time"
                value={dueTime}
                disabled={!dueDate}
                onChange={(e) => setDueTime(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          {/* Tags Selection */}
          {availableTags.length > 0 && (
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                <TagIcon className="h-3.5 w-3.5" />
                Tags
              </label>
              <div className="flex flex-wrap gap-2">
                {availableTags.map((t) => {
                  const active = selectedTagIds.includes(t.id);
                  const cfg = TAG_COLORS[t.color] || TAG_COLORS.indigo;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTagSelection(t.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900'
                          : 'opacity-65 hover:opacity-100'
                      } ${cfg.badge}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
                      {t.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Subtasks */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                <CheckSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                Subtasks
              </span>
              {subtasks.length > 0 && (
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {completedSubCount}/{subtasks.length} completed
                </span>
              )}
            </div>

            <div className="mt-2.5 flex gap-2">
              <input
                type="text"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSubtaskLocal();
                  }
                }}
                placeholder="Add a subtask step..."
                maxLength={150}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={handleAddSubtaskLocal}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>

            {subtasks.length > 0 && (
              <div className="mt-2.5 space-y-1.5">
                {subtasks.map((st, idx) => (
                  <div
                    key={st.id || idx}
                    className="flex items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 text-sm dark:bg-slate-900"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(st.isCompleted)}
                      onChange={() =>
                        setSubtasks((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, isCompleted: !item.isCompleted } : item
                          )
                        )
                      }
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                    />
                    <input
                      type="text"
                      value={st.title}
                      onChange={(e) =>
                        setSubtasks((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, title: e.target.value } : item
                          )
                        )
                      }
                      className={`flex-1 bg-transparent text-sm outline-none ${
                        st.isCompleted
                          ? 'text-slate-400 line-through'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setSubtasks((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Reminder Settings */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                <Bell className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                In-App Reminder (IST)
              </label>
              <input
                type="checkbox"
                checked={reminderEnabled}
                onChange={(e) => setReminderEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </div>

            {reminderEnabled && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                    Remind Date (IST)
                  </label>
                  <input
                    type="date"
                    value={remindDate}
                    onChange={(e) => setRemindDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                    Remind Time (IST)
                  </label>
                  <input
                    type="time"
                    value={remindTime}
                    onChange={(e) => setRemindTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Recurrence Settings */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                <Repeat className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                Repeat Task
              </label>
              <input
                type="checkbox"
                checked={repeatEnabled}
                onChange={(e) => setRepeatEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </div>

            {repeatEnabled && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                    Frequency
                  </label>
                  <select
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="custom">Custom (Days)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                    Every (Interval)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={interval}
                    onChange={(e) => setIntervalValue(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                    End Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            {initialTask?.recurrence?.seriesId && (
              <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <p className="mb-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                  Apply changes to:
                </p>
                <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-300">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="editScope"
                      value="this"
                      checked={editScope === 'this'}
                      onChange={() => setEditScope('this')}
                    />
                    This occurrence only
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="editScope"
                      value="series"
                      checked={editScope === 'series'}
                      onChange={() => setEditScope('series')}
                    />
                    All pending in series
                  </label>
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? 'Saving...' : initialTask ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
