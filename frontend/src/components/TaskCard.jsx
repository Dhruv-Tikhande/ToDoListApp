import { useState } from 'react';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Circle,
  Pencil,
  Repeat,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { PRIORITY_CONFIG } from '../utils/priorityUtils';
import { formatDueDateTimeIST } from '../utils/dateUtils';
import { TAG_COLORS } from '../utils/tagColors';

export default function TaskCard({
  task,
  onToggle,
  onEdit,
  onDelete,
  onToggleSubtask,
  busyId,
}) {
  const priorityStyle = PRIORITY_CONFIG[task.priority] || PRIORITY_CONFIG.medium;
  const isBusy = busyId === task.id;
  const [showSubtasks, setShowSubtasks] = useState(false);

  const subtasks = task.subtasks || [];
  const completedSubCount = subtasks.filter((s) => s.isCompleted).length;
  const subtaskPct = subtasks.length > 0 ? Math.round((completedSubCount / subtasks.length) * 100) : 0;

  return (
    <div
      className={`group rounded-xl border bg-white p-4 transition duration-150 hover:shadow-sm dark:bg-slate-900 ${
        task.isOverdue
          ? 'border-rose-200 dark:border-rose-900/60'
          : 'border-slate-200 dark:border-slate-800'
      } ${task.isCompleted ? 'opacity-80' : ''}`}
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => onToggle(task)}
          disabled={isBusy}
          title={task.isCompleted ? 'Reopen task' : 'Mark as complete'}
          className="mt-0.5 shrink-0 text-slate-400 transition hover:text-indigo-600 disabled:opacity-50 dark:hover:text-indigo-400"
        >
          {task.isCompleted ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-500" />
          ) : (
            <Circle className="h-5 w-5" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3
              className={`text-base font-semibold ${
                task.isCompleted
                  ? 'text-slate-400 line-through dark:text-slate-500'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {task.title}
            </h3>

            <div className="flex flex-wrap items-center gap-1.5">
              {task.status === 'in_progress' && !task.isCompleted && (
                <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700 dark:border-sky-800/60 dark:bg-sky-950/50 dark:text-sky-300">
                  In Progress
                </span>
              )}
              {task.isOverdue && (
                <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300">
                  Overdue
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${priorityStyle.badgeClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${priorityStyle.dotClass}`} />
                {priorityStyle.label}
              </span>
            </div>
          </div>

          {task.description && (
            <p className="mt-1.5 line-clamp-2 text-sm text-slate-600 dark:text-slate-400">
              {task.description}
            </p>
          )}

          {/* Tags */}
          {task.tags?.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {task.tags.map((tag) => {
                const cfg = TAG_COLORS[tag.color] || TAG_COLORS.indigo;
                return (
                  <span
                    key={tag.id}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${cfg.badge}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
                    {tag.name}
                  </span>
                );
              })}
            </div>
          )}

          {/* Subtasks progress bar */}
          {subtasks.length > 0 && (
            <div className="mt-3">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <button
                  type="button"
                  onClick={() => setShowSubtasks((prev) => !prev)}
                  className="inline-flex items-center gap-1 font-medium hover:text-indigo-600 dark:hover:text-indigo-400"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  Subtasks: {completedSubCount}/{subtasks.length}
                  {showSubtasks ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
                <span>{subtaskPct}%</span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all"
                  style={{ width: `${subtaskPct}%` }}
                />
              </div>

              {showSubtasks && (
                <div className="mt-2 space-y-1 pl-1">
                  {subtasks.map((st) => (
                    <label
                      key={st.id}
                      className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300"
                    >
                      <input
                        type="checkbox"
                        checked={st.isCompleted}
                        onChange={() => onToggleSubtask?.(task.id, st.id)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                      />
                      <span className={st.isCompleted ? 'text-slate-400 line-through' : ''}>
                        {st.title}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="h-3.5 w-3.5" />
                {task.dueAt ? `Due ${formatDueDateTimeIST(task.dueAt)} IST` : 'No due date'}
              </span>
              {task.recurrence?.enabled && (
                <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
                  <Repeat className="h-3 w-3" />
                  Repeats {task.recurrence.frequency}
                  {task.recurrence.interval > 1 ? ` (×${task.recurrence.interval})` : ''}
                </span>
              )}
              {task.reminder?.enabled && (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                  <Bell className="h-3 w-3" />
                  {task.reminder.status === 'sent'
                    ? 'Reminded'
                    : `${task.reminder.remindDate} ${task.reminder.remindTime}`}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onToggle(task)}
                disabled={isBusy}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                {task.isCompleted ? (
                  <>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reopen
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Complete
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onEdit(task)}
                disabled={isBusy}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-indigo-600 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => onDelete(task)}
                disabled={isBusy}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
