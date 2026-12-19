import { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { taskService } from '../services/taskService';
import { tagService } from '../services/tagService';
import { useToast } from '../context/ToastContext';
import { getTodayIST } from '../utils/dateUtils';
import { PRIORITY_CONFIG } from '../utils/priorityUtils';
import TaskModal from '../components/TaskModal';

const pad2 = (n) => String(n).padStart(2, '0');
const toDateStr = (y, mZero, d) => `${y}-${pad2(mZero + 1)}-${pad2(d)}`;

const parseDateStr = (str) => {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const addDaysStr = (str, delta) => {
  const dt = parseDateStr(str);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return toDateStr(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export default function CalendarPage() {
  const { showToast } = useToast();
  const todayStr = getTodayIST();

  const [view, setView] = useState('month'); // 'month' | 'week' | 'day'
  const [cursorDate, setCursorDate] = useState(todayStr);
  const [tasks, setTasks] = useState([]);
  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tasksRes, tagsRes] = await Promise.all([
        taskService.getTasks({ status: 'all', sortBy: 'dueAt', order: 'asc' }),
        tagService.getTags(),
      ]);
      setTasks(tasksRes.tasks || []);
      setTags(tagsRes.tags || []);
    } catch (err) {
      showToast(err.message || 'Failed to load calendar tasks', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const tasksByDate = useMemo(() => {
    const map = new Map();
    tasks.forEach((t) => {
      if (!t.dueDate) return;
      if (!map.has(t.dueDate)) map.set(t.dueDate, []);
      map.get(t.dueDate).push(t);
    });
    return map;
  }, [tasks]);

  const unscheduledTasks = useMemo(() => tasks.filter((t) => !t.dueDate), [tasks]);

  const cursorObj = parseDateStr(cursorDate);
  const cursorYear = cursorObj.getUTCFullYear();
  const cursorMonth = cursorObj.getUTCMonth();

  const monthCells = useMemo(() => {
    const firstDayOfMonth = new Date(Date.UTC(cursorYear, cursorMonth, 1));
    const startOffset = firstDayOfMonth.getUTCDay();
    const startStr = addDaysStr(toDateStr(cursorYear, cursorMonth, 1), -startOffset);
    return Array.from({ length: 42 }, (_, idx) => {
      const dateStr = addDaysStr(startStr, idx);
      const dt = parseDateStr(dateStr);
      return {
        dateStr,
        dayNum: dt.getUTCDate(),
        inCurrentMonth: dt.getUTCMonth() === cursorMonth,
      };
    });
  }, [cursorYear, cursorMonth]);

  const weekCells = useMemo(() => {
    const dayOfWeek = cursorObj.getUTCDay();
    const sundayStr = addDaysStr(cursorDate, -dayOfWeek);
    return Array.from({ length: 7 }, (_, idx) => {
      const dateStr = addDaysStr(sundayStr, idx);
      const dt = parseDateStr(dateStr);
      return {
        dateStr,
        dayNum: dt.getUTCDate(),
        weekday: WEEKDAYS[dt.getUTCDay()],
      };
    });
  }, [cursorDate, cursorObj]);

  const handleNavigate = (dir) => {
    if (view === 'month') {
      const target = new Date(Date.UTC(cursorYear, cursorMonth + dir, 1));
      setCursorDate(toDateStr(target.getUTCFullYear(), target.getUTCMonth(), 1));
    } else if (view === 'week') {
      setCursorDate(addDaysStr(cursorDate, dir * 7));
    } else {
      setCursorDate(addDaysStr(cursorDate, dir));
    }
  };

  const headerLabel = useMemo(() => {
    if (view === 'month') return `${MONTHS[cursorMonth]} ${cursorYear}`;
    if (view === 'week') {
      return `Week of ${weekCells[0].dateStr} to ${weekCells[6].dateStr}`;
    }
    return `Day: ${cursorDate} (IST)`;
  }, [view, cursorMonth, cursorYear, weekCells, cursorDate]);

  const handleSaveTask = async (payload) => {
    setSaving(true);
    try {
      if (editingTask) {
        await taskService.updateTask(editingTask.id, payload);
        showToast('Task updated');
      } else {
        await taskService.createTask(payload);
        showToast('Task created');
      }
      setModalOpen(false);
      setEditingTask(null);
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const renderTaskPill = (task) => {
    const pri = PRIORITY_CONFIG[task.priority] || PRIORITY_CONFIG.medium;
    return (
      <button
        key={task.id}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setEditingTask(task);
          setModalOpen(true);
        }}
        className={`flex w-full items-center gap-1.5 truncate rounded-md border px-1.5 py-0.5 text-left text-[11px] font-medium transition hover:opacity-90 ${
          task.isCompleted
            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-700 line-through dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400'
            : task.isOverdue
              ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
              : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
        }`}
      >
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${pri.dotClass}`} />
        <span className="truncate">{task.title}</span>
      </button>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Calendar
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Schedule and inspect tasks by due date in Asia/Kolkata (IST).
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingTask(null);
            setSelectedDate(cursorDate);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          New Task
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleNavigate(-1)}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursorDate(todayStr)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => handleNavigate(1)}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="ml-2 text-base font-semibold text-slate-900 dark:text-white">
            {headerLabel}
          </span>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-950">
          {['month', 'week', 'day'].map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setView(mode)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                view === mode
                  ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-20 dark:border-slate-800 dark:bg-slate-900">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
        </div>
      ) : view === 'month' ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
            {WEEKDAYS.map((d) => (
              <div key={d} className="py-2.5">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800">
            {monthCells.map((cell) => {
              const dayTasks = tasksByDate.get(cell.dateStr) || [];
              const isToday = cell.dateStr === todayStr;
              return (
                <div
                  key={cell.dateStr}
                  onClick={() => {
                    setEditingTask(null);
                    setSelectedDate(cell.dateStr);
                    setModalOpen(true);
                  }}
                  className={`min-h-28 cursor-pointer p-2 transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                    !cell.inCurrentMonth ? 'bg-slate-50/50 opacity-60 dark:bg-slate-950/40' : ''
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                        isToday
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {dayTasks.length > 0 && (
                      <span className="text-[10px] text-slate-400">{dayTasks.length}</span>
                    )}
                  </div>
                  <div className="space-y-1">
                    {dayTasks.slice(0, 3).map(renderTaskPill)}
                    {dayTasks.length > 3 && (
                      <p className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
                        +{dayTasks.length - 3} more
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : view === 'week' ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
          {weekCells.map((cell) => {
            const dayTasks = tasksByDate.get(cell.dateStr) || [];
            const isToday = cell.dateStr === todayStr;
            return (
              <div
                key={cell.dateStr}
                onClick={() => {
                  setEditingTask(null);
                  setSelectedDate(cell.dateStr);
                  setModalOpen(true);
                }}
                className={`min-h-48 cursor-pointer rounded-2xl border p-3 transition hover:shadow-xs dark:bg-slate-900 ${
                  isToday
                    ? 'border-indigo-400 bg-indigo-50/20 dark:border-indigo-600'
                    : 'border-slate-200 bg-white dark:border-slate-800'
                }`}
              >
                <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {cell.weekday}
                  </span>
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                      isToday ? 'bg-indigo-600 text-white' : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {cell.dayNum}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {dayTasks.length === 0 ? (
                    <p className="text-[11px] text-slate-400">No tasks</p>
                  ) : (
                    dayTasks.map(renderTaskPill)
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <CalendarIcon className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Tasks for {cursorDate} {cursorDate === todayStr ? '(Today)' : ''}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingTask(null);
                setSelectedDate(cursorDate);
                setModalOpen(true);
              }}
              className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              + Add task on this date
            </button>
          </div>
          <div className="mt-4 space-y-2">
            {(tasksByDate.get(cursorDate) || []).length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                No tasks scheduled for {cursorDate}.
              </p>
            ) : (
              (tasksByDate.get(cursorDate) || []).map((t) => (
                <div
                  key={t.id}
                  onClick={() => {
                    setEditingTask(t);
                    setModalOpen(true);
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                >
                  <div>
                    <p
                      className={`text-sm font-medium ${
                        t.isCompleted ? 'text-slate-400 line-through' : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {t.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Due {t.dueTime || '23:59'} IST • {t.priority} priority
                    </p>
                  </div>
                  {t.isOverdue && (
                    <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                      Overdue
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Unscheduled Tasks */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Unscheduled Tasks ({unscheduledTasks.length})
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Tasks without a due date. Click any task to assign a date or edit details.
        </p>
        {unscheduledTasks.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">All tasks have scheduled due dates.</p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {unscheduledTasks.map(renderTaskPill)}
          </div>
        )}
      </div>

      <TaskModal
        isOpen={modalOpen}
        initialTask={editingTask}
        defaultDate={selectedDate}
        availableTags={tags}
        loading={saving}
        onSubmit={handleSaveTask}
        onClose={() => {
          setModalOpen(false);
          setEditingTask(null);
        }}
      />
    </div>
  );
}
