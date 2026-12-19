export const APP_TIMEZONE = 'Asia/Kolkata';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Formats a Date object as YYYY-MM-DD in Asia/Kolkata timezone.
 */
export const formatKolkataDate = (date) => {
  if (!date) return null;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
};

/**
 * Parses dueDate (YYYY-MM-DD or ISO string) and dueTime (HH:mm) in Asia/Kolkata (+05:30).
 * Returns normalized dueDate (midnight +05:30), dueTime, and exact UTC dueAt Date.
 */
export const parseKolkataDueDateTime = (dueDateInput, dueTimeInput) => {
  if (!dueDateInput || typeof dueDateInput !== 'string') {
    throw new Error('Due date is required (YYYY-MM-DD)');
  }
  if (!dueTimeInput || typeof dueTimeInput !== 'string' || !TIME_24H_REGEX.test(dueTimeInput.trim())) {
    throw new Error('Due time must be in valid 24-hour HH:mm format');
  }

  const trimmedTime = dueTimeInput.trim();
  const trimmedDate = dueDateInput.trim();

  let dateStr;
  if (DATE_ONLY_REGEX.test(trimmedDate)) {
    dateStr = trimmedDate;
  } else {
    const parsed = new Date(trimmedDate);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error('Due date is invalid');
    }
    dateStr = formatKolkataDate(parsed);
  }

  const dueDate = new Date(`${dateStr}T00:00:00+05:30`);
  const dueAt = new Date(`${dateStr}T${trimmedTime}:00+05:30`);

  if (Number.isNaN(dueDate.getTime()) || Number.isNaN(dueAt.getTime())) {
    throw new Error('Invalid due date or time');
  }

  return {
    dueDate,
    dueTime: trimmedTime,
    dueAt,
    dateStr,
  };
};

export const isTaskOverdue = (task, now = new Date()) => {
  if (!task || task.isCompleted || !task.dueAt) return false;
  return new Date(task.dueAt) < now;
};

export const isTaskUpcoming = (task, now = new Date()) => {
  if (!task || task.isCompleted || !task.dueAt) return false;
  return new Date(task.dueAt) >= now;
};
