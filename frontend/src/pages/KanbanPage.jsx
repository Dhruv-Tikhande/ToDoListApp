import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, CheckSquare, Plus } from 'lucide-react';
import { taskService } from '../services/taskService';
import { tagService } from '../services/tagService';
import { useToast } from '../context/ToastContext';
import { PRIORITY_CONFIG } from '../utils/priorityUtils';
import { TAG_COLORS } from '../utils/tagColors';
import { formatDueDateTimeIST } from '../utils/dateUtils';
import TaskModal from '../components/TaskModal';

const COLUMNS = [
  { key: 'todo', title: 'To Do', accent: 'border-t-slate-400' },
  { key: 'in_progress', title: 'In Progress', accent: 'border-t-sky-500' },
  { key: 'completed', title: 'Completed', accent: 'border-t-emerald-500' },
];

export default function KanbanPage() {
  const { showToast } = useToast();
  const [tasks, setTasks] = useState([]);
  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draggedId, setDraggedId] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [defaultStatus, setDefaultStatus] = useState('todo');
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
      showToast(err.message || 'Failed to load Kanban board', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleStatusChange = async (taskId, newStatus) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.status === newStatus) return;

    try {
      const res = await taskService.updateTask(taskId, { status: newStatus });
      if (res.nextOccurrence) {
        showToast(
          `Completed! Next occurrence scheduled for ${res.nextOccurrence.dueDate}.`
        );
      } else {
        showToast(`Moved to ${COLUMNS.find((c) => c.key === newStatus)?.title}`);
      }
      await loadData();
    } catch (err) {
      showToast(err.message || 'Failed to update status', 'error');
    }
  };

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Kanban Board
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Drag cards or use the status selector to move tasks across stages.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingTask(null);
            setDefaultStatus('todo');
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          New Task
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-20 dark:border-slate-800 dark:bg-slate-900">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {COLUMNS.map((col) => {
            const colTasks = tasks.filter(
              (t) => (t.status || (t.isCompleted ? 'completed' : 'todo')) === col.key
            );

            return (
              <div
                key={col.key}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData('text/plain') || draggedId;
                  if (id) handleStatusChange(id, col.key);
                  setDraggedId(null);
                }}
                className={`flex min-h-96 flex-col rounded-2xl border border-t-4 border-slate-200 bg-slate-100/70 p-4 dark:border-slate-800 dark:bg-slate-900/60 ${col.accent}`}
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      {col.title}
                    </h2>
                    <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {colTasks.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTask(null);
                      setDefaultStatus(col.key);
                      setModalOpen(true);
                    }}
                    title={`Add task to ${col.title}`}
                    className="rounded-lg p-1 text-slate-500 hover:bg-white hover:text-indigo-600 dark:hover:bg-slate-800"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 space-y-3">
                  {colTasks.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400 dark:border-slate-700">
                      Drop tasks here
                    </div>
                  ) : (
                    colTasks.map((task) => {
                      const pri = PRIORITY_CONFIG[task.priority] || PRIORITY_CONFIG.medium;
                      const subs = task.subtasks || [];
                      const doneSubs = subs.filter((s) => s.isCompleted).length;

                      return (
                        <div
                          key={task.id}
                          draggable
                          onDragStart={(e) => {
                            setDraggedId(task.id);
                            e.dataTransfer.setData('text/plain', task.id);
                          }}
                          className="cursor-grab rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs transition hover:shadow-sm active:cursor-grabbing dark:border-slate-800 dark:bg-slate-900"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTask(task);
                                setModalOpen(true);
                              }}
                              className={`text-left text-sm font-semibold hover:text-indigo-600 dark:hover:text-indigo-400 ${
                                task.isCompleted
                                  ? 'text-slate-400 line-through'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {task.title}
                            </button>
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${pri.badgeClass}`}
                            >
                              {pri.label}
                            </span>
                          </div>

                          {task.tags?.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {task.tags.map((tg) => {
                                const cfg = TAG_COLORS[tg.color] || TAG_COLORS.indigo;
                                return (
                                  <span
                                    key={tg.id}
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${cfg.badge}`}
                                  >
                                    {tg.name}
                                  </span>
                                );
                              })}
                            </div>
                          )}

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <CalendarClock className="h-3 w-3" />
                              {task.dueAt ? formatDueDateTimeIST(task.dueAt) : 'No due date'}
                            </span>
                            {subs.length > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <CheckSquare className="h-3 w-3" />
                                {doneSubs}/{subs.length}
                              </span>
                            )}
                          </div>

                          <div className="mt-2.5 border-t border-slate-100 pt-2 dark:border-slate-800">
                            <select
                              aria-label={`Change status for ${task.title}`}
                              value={task.status || (task.isCompleted ? 'completed' : 'todo')}
                              onChange={(e) => handleStatusChange(task.id, e.target.value)}
                              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                            >
                              <option value="todo">Move to: To Do</option>
                              <option value="in_progress">Move to: In Progress</option>
                              <option value="completed">Move to: Completed</option>
                            </select>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <TaskModal
        isOpen={modalOpen}
        initialTask={editingTask}
        defaultStatus={defaultStatus}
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
