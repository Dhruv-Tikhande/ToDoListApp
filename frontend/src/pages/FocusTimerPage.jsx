import { useCallback, useEffect, useState } from 'react';
import { Clock, Flame, Pause, Play, RotateCcw, Settings2 } from 'lucide-react';
import { focusService } from '../services/focusService';
import { taskService } from '../services/taskService';
import { useToast } from '../context/ToastContext';
import { formatRelativeActivityIST } from '../utils/dateUtils';

const STORAGE_KEY = 'taskflow_pomodoro_state';

const DEFAULT_DURATIONS = {
  focus: 25,
  short_break: 5,
  long_break: 15,
};

const MODE_LABELS = {
  focus: 'Focus Session',
  short_break: 'Short Break',
  long_break: 'Long Break',
};

const loadSavedState = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

export default function FocusTimerPage() {
  const { showToast } = useToast();

  const saved = loadSavedState();
  const [durations, setDurations] = useState(saved?.durations || DEFAULT_DURATIONS);
  const [mode, setMode] = useState(saved?.mode || 'focus');
  const [isRunning, setIsRunning] = useState(Boolean(saved?.isRunning));
  const [endTimestamp, setEndTimestamp] = useState(saved?.endTimestamp || null);
  const [startedAt, setStartedAt] = useState(saved?.startedAt || null);
  const [remainingSeconds, setRemainingSeconds] = useState(() => {
    if (saved?.isRunning && saved?.endTimestamp) {
      return Math.max(0, Math.ceil((saved.endTimestamp - Date.now()) / 1000));
    }
    if (typeof saved?.remainingSeconds === 'number') {
      return saved.remainingSeconds;
    }
    return DEFAULT_DURATIONS.focus * 60;
  });
  const [selectedTaskId, setSelectedTaskId] = useState(saved?.selectedTaskId || '');

  const [tasks, setTasks] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [todayStats, setTodayStats] = useState({ focusMinutes: 0, completedFocusCount: 0 });
  const [showSettings, setShowSettings] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [focusRes, tasksRes] = await Promise.all([
        focusService.getSessions(),
        taskService.getTasks({ status: 'pending' }),
      ]);
      setSessions(focusRes.sessions || []);
      setTodayStats(focusRes.todayStats || { focusMinutes: 0, completedFocusCount: 0 });
      setTasks(tasksRes.tasks || []);
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Persist timer state so browser refresh / route navigation preserves exact timestamps
  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        durations,
        mode,
        isRunning,
        endTimestamp,
        startedAt,
        remainingSeconds,
        selectedTaskId,
      })
    );
  }, [durations, mode, isRunning, endTimestamp, startedAt, remainingSeconds, selectedTaskId]);

  const completeSession = useCallback(
    async (completedMode, mins, startIso) => {
      try {
        await focusService.createSession({
          taskId: completedMode === 'focus' && selectedTaskId ? selectedTaskId : null,
          mode: completedMode,
          durationMinutes: mins,
          startedAt: startIso || new Date(Date.now() - mins * 60 * 1000).toISOString(),
          completedAt: new Date().toISOString(),
        });
        showToast(`${MODE_LABELS[completedMode]} completed and saved!`);
        await loadData();
      } catch (err) {
        showToast(err.message || 'Could not record focus session', 'error');
      }
    },
    [selectedTaskId, showToast, loadData]
  );

  // Timestamp-driven tick
  useEffect(() => {
    if (!isRunning || !endTimestamp) return undefined;

    const tick = () => {
      const secsLeft = Math.max(0, Math.ceil((endTimestamp - Date.now()) / 1000));
      setRemainingSeconds(secsLeft);

      if (secsLeft <= 0) {
        setIsRunning(false);
        setEndTimestamp(null);
        const completedMins = durations[mode];
        completeSession(mode, completedMins, startedAt);
        setRemainingSeconds(completedMins * 60);
      }
    };

    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [isRunning, endTimestamp, durations, mode, startedAt, completeSession]);

  const handleStart = () => {
    const secs = remainingSeconds > 0 ? remainingSeconds : durations[mode] * 60;
    const now = Date.now();
    setEndTimestamp(now + secs * 1000);
    if (!startedAt) setStartedAt(new Date(now).toISOString());
    setIsRunning(true);
  };

  const handlePause = () => {
    if (endTimestamp) {
      setRemainingSeconds(Math.max(0, Math.ceil((endTimestamp - Date.now()) / 1000)));
    }
    setIsRunning(false);
    setEndTimestamp(null);
  };

  const handleReset = () => {
    setIsRunning(false);
    setEndTimestamp(null);
    setStartedAt(null);
    setRemainingSeconds(durations[mode] * 60);
  };

  const handleSwitchMode = (nextMode) => {
    setIsRunning(false);
    setEndTimestamp(null);
    setStartedAt(null);
    setMode(nextMode);
    setRemainingSeconds(durations[nextMode] * 60);
  };

  const handleDurationChange = (key, val) => {
    const clamped = Math.max(1, Math.min(180, Number(val) || 1));
    const nextDurations = { ...durations, [key]: clamped };
    setDurations(nextDurations);
    if (key === mode && !isRunning) {
      setRemainingSeconds(clamped * 60);
    }
  };

  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  const formattedClock = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const totalSeconds = durations[mode] * 60;
  const progressPct = totalSeconds > 0 ? Math.round(((totalSeconds - remainingSeconds) / totalSeconds) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Pomodoro Focus Timer
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Stay focused with timestamp-accurate sessions saved to your productivity analytics.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowSettings((prev) => !prev)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <Settings2 className="h-4 w-4" />
          Customize Durations
        </button>
      </div>

      {/* Today's Focus Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Today&apos;s Focus Time (IST)
            </p>
            <p className="mt-1 text-3xl font-bold text-slate-900 dark:text-white">
              {todayStats.focusMinutes} min
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400">
            <Clock className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Completed Focus Sessions Today
            </p>
            <p className="mt-1 text-3xl font-bold text-slate-900 dark:text-white">
              {todayStats.completedFocusCount}
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
            <Flame className="h-5 w-5" />
          </div>
        </div>
      </div>

      {showSettings && (
        <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
          {[
            { key: 'focus', label: 'Focus (min)' },
            { key: 'short_break', label: 'Short Break (min)' },
            { key: 'long_break', label: 'Long Break (min)' },
          ].map((item) => (
            <div key={item.key}>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {item.label}
              </label>
              <input
                type="number"
                min={1}
                max={180}
                value={durations[item.key]}
                onChange={(e) => handleDurationChange(item.key, e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          ))}
        </div>
      )}

      {/* Main Timer Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs sm:p-10 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-950">
          {Object.entries(MODE_LABELS).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => handleSwitchMode(key)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                mode === key
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="my-8">
          <p className="font-mono text-6xl font-bold tracking-tight text-slate-900 sm:text-7xl dark:text-white">
            {formattedClock}
          </p>
          <div className="mx-auto mt-4 h-2 max-w-md overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {mode === 'focus' && (
          <div className="mx-auto mb-6 max-w-sm">
            <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
              Focusing on task (optional)
            </label>
            <select
              value={selectedTaskId}
              onChange={(e) => setSelectedTaskId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="">No specific task</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center justify-center gap-3">
          {isRunning ? (
            <button
              type="button"
              onClick={handlePause}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-semibold text-white transition hover:bg-amber-600"
            >
              <Pause className="h-4 w-4" />
              Pause
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStart}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700"
            >
              <Play className="h-4 w-4" />
              {remainingSeconds < durations[mode] * 60 ? 'Resume' : 'Start'}
            </button>
          )}

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-5 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-4 w-4" />
            Reset
          </button>
        </div>
      </div>

      {/* Session History */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Focus Session History
        </h2>
        <div className="mt-4 space-y-2.5">
          {sessions.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No completed sessions yet. Start a timer above to track your focus!
            </p>
          ) : (
            sessions.slice(0, 10).map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 px-3.5 py-2.5 dark:border-slate-800"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    {MODE_LABELS[s.mode]} ({s.durationMinutes} min)
                  </p>
                  {s.taskTitle && (
                    <p className="text-xs text-indigo-600 dark:text-indigo-400">
                      Task: {s.taskTitle}
                    </p>
                  )}
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {formatRelativeActivityIST(s.completedAt)} IST
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
