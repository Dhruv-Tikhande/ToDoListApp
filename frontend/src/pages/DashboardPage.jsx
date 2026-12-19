import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  ListTodo,
  Plus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { taskService } from '../services/taskService';
import StatsCard from '../components/StatsCard';
import { formatDueDateTimeIST, formatRelativeActivityIST, getTodayIST } from '../utils/dateUtils';
import { PRIORITY_CONFIG } from '../utils/priorityUtils';

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [stats, setStats] = useState({ total: 0, pending: 0, completed: 0, overdue: 0, upcoming: 0 });
  const [recentActivity, setRecentActivity] = useState([]);
  const [upcomingTasks, setUpcomingTasks] = useState([]);
  const [overdueTasks, setOverdueTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Quick add form
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState('medium');
  const [quickDate, setQuickDate] = useState(getTodayIST());
  const [quickTime, setQuickTime] = useState('18:00');
  const [creating, setCreating] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [statsRes, upcomingRes, overdueRes] = await Promise.all([
        taskService.getStats(),
        taskService.getTasks({ status: 'upcoming', sortBy: 'dueAt', order: 'asc' }),
        taskService.getTasks({ status: 'overdue', sortBy: 'dueAt', order: 'asc' }),
      ]);
      setStats(statsRes.stats);
      setRecentActivity(statsRes.recentActivity || []);
      setUpcomingTasks((upcomingRes.tasks || []).slice(0, 4));
      setOverdueTasks((overdueRes.tasks || []).slice(0, 4));
    } catch (err) {
      setError(err.message || 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleQuickCreate = async (e) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    setCreating(true);
    setError('');
    try {
      await taskService.createTask({
        title: quickTitle.trim(),
        description: '',
        priority: quickPriority,
        dueDate: quickDate,
        dueTime: quickTime,
      });
      setQuickTitle('');
      await loadDashboard();
    } catch (err) {
      setError(err.message || 'Could not create task.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Welcome back, {user?.name?.split(' ')[0] || 'there'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Here is your personal productivity overview in Asia/Kolkata (IST).
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/tasks/all')}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
        >
          <ListTodo className="h-4 w-4" />
          Manage All Tasks
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatsCard
          title="Pending Tasks"
          value={loading ? '—' : stats.pending}
          icon={Clock}
          accentClass="bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400"
          onClick={() => navigate('/tasks/pending')}
        />
        <StatsCard
          title="Completed Tasks"
          value={loading ? '—' : stats.completed}
          icon={CheckCircle2}
          accentClass="bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400"
          onClick={() => navigate('/tasks/completed')}
        />
        <StatsCard
          title="Upcoming Deadlines"
          value={loading ? '—' : stats.upcoming}
          icon={CalendarClock}
          accentClass="bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400"
          onClick={() => navigate('/tasks/upcoming')}
        />
        <StatsCard
          title="Overdue Tasks"
          value={loading ? '—' : stats.overdue}
          icon={AlertCircle}
          accentClass="bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400"
          onClick={() => navigate('/tasks/overdue')}
        />
      </div>

      {/* Quick Task Creation */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">Quick Task Creation</h2>
        <form onSubmit={handleQuickCreate} className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12">
          <input
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder="What needs to be done?"
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 md:col-span-5 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
          <select
            value={quickPriority}
            onChange={(e) => setQuickPriority(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 md:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            <option value="low">Low Priority</option>
            <option value="medium">Medium Priority</option>
            <option value="high">High Priority</option>
          </select>
          <input
            type="date"
            value={quickDate}
            onChange={(e) => setQuickDate(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 md:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
          <input
            type="time"
            value={quickTime}
            onChange={(e) => setQuickTime(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 md:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
          <button
            type="submit"
            disabled={creating || !quickTitle.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50 md:col-span-1"
          >
            <Plus className="h-4 w-4" />
            Add
          </button>
        </form>
      </div>

      {/* Overdue + Upcoming + Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Upcoming Deadlines */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Upcoming Deadlines
            </h2>
            <button
              type="button"
              onClick={() => navigate('/tasks/upcoming')}
              className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              View all
            </button>
          </div>
          <div className="mt-4 space-y-3">
            {loading ? (
              <p className="text-sm text-slate-400">Loading...</p>
            ) : upcomingTasks.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">No upcoming tasks.</p>
            ) : (
              upcomingTasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                      {t.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDueDateTimeIST(t.dueAt)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                      PRIORITY_CONFIG[t.priority]?.badgeClass
                    }`}
                  >
                    {PRIORITY_CONFIG[t.priority]?.label}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Overdue Overview */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Overdue Overview
            </h2>
            <button
              type="button"
              onClick={() => navigate('/tasks/overdue')}
              className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
            >
              View all
            </button>
          </div>
          <div className="mt-4 space-y-3">
            {loading ? (
              <p className="text-sm text-slate-400">Loading...</p>
            ) : overdueTasks.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No overdue tasks. Great job!
              </p>
            ) : (
              overdueTasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-rose-100 bg-rose-50/40 p-3 dark:border-rose-900/40 dark:bg-rose-950/20"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                      {t.title}
                    </p>
                    <p className="text-xs text-rose-600 dark:text-rose-400">
                      Was due {formatDueDateTimeIST(t.dueAt)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Activity */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Recent Task Activity
          </h2>
          <div className="mt-4 space-y-3">
            {loading ? (
              <p className="text-sm text-slate-400">Loading...</p>
            ) : recentActivity.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">No recent activity yet.</p>
            ) : (
              recentActivity.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                      {t.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t.isCompleted ? 'Completed' : 'Updated'} • {formatRelativeActivityIST(t.updatedAt)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
