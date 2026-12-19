import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ListChecks, Plus, Search, Tag as TagIcon } from 'lucide-react';
import { taskService } from '../services/taskService';
import { tagService } from '../services/tagService';
import { useDebounce } from '../hooks/useDebounce';
import { useToast } from '../context/ToastContext';
import TaskCard from '../components/TaskCard';
import TaskModal from '../components/TaskModal';
import ConfirmModal from '../components/ConfirmModal';
import TagManagerModal from '../components/TagManagerModal';

const VIEW_META = {
  all: { title: 'All Tasks', subtitle: 'View and manage all of your personal tasks.' },
  pending: { title: 'Pending Tasks', subtitle: 'Tasks that are currently open and waiting for completion.' },
  completed: { title: 'Completed Tasks', subtitle: 'Finished tasks. You can reopen any task if needed.' },
  upcoming: { title: 'Upcoming Tasks', subtitle: 'Pending tasks with future deadlines in Asia/Kolkata (IST).' },
  overdue: { title: 'Overdue Tasks', subtitle: 'Incomplete tasks whose due date and time have passed.' },
};

export default function TasksPage() {
  const { filter = 'all' } = useParams();
  const statusFilter = VIEW_META[filter] ? filter : 'all';
  const meta = VIEW_META[statusFilter];
  const { showToast } = useToast();

  const [tasks, setTasks] = useState([]);
  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [priority, setPriority] = useState('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [sortBy, setSortBy] = useState('dueAt');
  const [order, setOrder] = useState('asc');

  const [modalOpen, setModalOpen] = useState(false);
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const fetchTags = useCallback(async () => {
    try {
      const data = await tagService.getTags();
      setTags(data.tags || []);
    } catch {
      // Ignore tag load error if offline
    }
  }, []);

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await taskService.getTasks({
        status: statusFilter,
        priority,
        tag: tagFilter,
        search: debouncedSearch,
        sortBy,
        order,
      });
      setTasks(data.tasks || []);
    } catch (err) {
      setError(err.message || 'Failed to load tasks.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priority, tagFilter, debouncedSearch, sortBy, order]);

  useEffect(() => {
    fetchTags();
  }, [fetchTags]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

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
      await fetchTasks();
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (task) => {
    setBusyId(task.id);
    setError('');
    try {
      const res = await taskService.toggleTask(task.id);
      if (res.nextOccurrence) {
        showToast(
          `Next occurrence of "${res.nextOccurrence.title}" scheduled for ${res.nextOccurrence.dueDate}.`
        );
      } else {
        showToast(res.task.isCompleted ? 'Task completed' : 'Task reopened');
      }
      await fetchTasks();
    } catch (err) {
      setError(err.message || 'Failed to update task status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleSubtask = async (taskId, subtaskId) => {
    try {
      await taskService.toggleSubtask(taskId, subtaskId);
      await fetchTasks();
    } catch (err) {
      showToast(err.message || 'Failed to toggle subtask', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await taskService.deleteTask(deleteTarget.id);
      setDeleteTarget(null);
      showToast('Task deleted');
      await fetchTasks();
    } catch (err) {
      setError(err.message || 'Failed to delete task.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {meta.title}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{meta.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTagModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <TagIcon className="h-4 w-4" />
            Manage Tags
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingTask(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            New Task
          </button>
        </div>
      </div>

      {/* Search, Filter, and Sort Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative lg:col-span-4">
          <Search className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
        </div>

        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 lg:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        >
          <option value="all">All Priorities</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        <select
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 lg:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        >
          <option value="all">All Tags</option>
          {tags.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 lg:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        >
          <option value="dueAt">Sort: Due Date</option>
          <option value="priority">Sort: Priority</option>
          <option value="createdAt">Sort: Created</option>
        </select>

        <select
          value={order}
          onChange={(e) => setOrder(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 lg:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        >
          <option value="asc">Ascending</option>
          <option value="desc">Descending</option>
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Task List */}
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
            Loading tasks...
          </div>
        </div>
      ) : tasks.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <ListChecks className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
            No tasks found
          </h3>
          <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
            {search || priority !== 'all' || tagFilter !== 'all'
              ? 'Try adjusting your search query, priority, or tag filter.'
              : 'Create your first task to get started.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingTask(null);
              setModalOpen(true);
            }}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Create Task
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              busyId={busyId}
              onToggle={handleToggle}
              onToggleSubtask={handleToggleSubtask}
              onEdit={(t) => {
                setEditingTask(t);
                setModalOpen(true);
              }}
              onDelete={(t) => setDeleteTarget(t)}
            />
          ))}
        </div>
      )}

      <TaskModal
        isOpen={modalOpen}
        initialTask={editingTask}
        availableTags={tags}
        loading={saving}
        onSubmit={handleSaveTask}
        onClose={() => {
          setModalOpen(false);
          setEditingTask(null);
        }}
      />

      <TagManagerModal
        isOpen={tagModalOpen}
        tags={tags}
        onClose={() => setTagModalOpen(false)}
        onTagsChanged={async () => {
          await fetchTags();
          await fetchTasks();
        }}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Task"
        message={`Are you sure you want to permanently delete "${deleteTarget?.title || ''}"? This action cannot be undone.`}
        confirmLabel="Delete Task"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
