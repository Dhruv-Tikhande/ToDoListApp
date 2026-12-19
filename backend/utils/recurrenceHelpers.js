import { formatKolkataDate, parseKolkataDueDateTime } from './dateHelpers.js';

const getDaysInMonth = (year, monthIndexZeroBased) => {
  return new Date(Date.UTC(year, monthIndexZeroBased + 1, 0)).getUTCDate();
};

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * Calculates the next due date & time in Asia/Kolkata (+05:30).
 * Handles month-end clamping (e.g., Jan 31 + 1 month -> Feb 28/29).
 */
export const calculateNextOccurrenceIST = ({ dueDate, dueTime, frequency, interval = 1 }) => {
  const baseDateStr = formatKolkataDate(dueDate);
  if (!baseDateStr) {
    throw new Error('Cannot calculate next occurrence without a valid due date');
  }
  const timeStr = dueTime || '09:00';
  const safeInterval = Math.max(1, Number(interval) || 1);

  const [yearStr, monthStr, dayStr] = baseDateStr.split('-');
  let year = Number(yearStr);
  let month = Number(monthStr) - 1; // 0-indexed
  let day = Number(dayStr);

  if (frequency === 'daily' || frequency === 'custom') {
    const d = new Date(Date.UTC(year, month, day));
    d.setUTCDate(d.getUTCDate() + safeInterval);
    year = d.getUTCFullYear();
    month = d.getUTCMonth();
    day = d.getUTCDate();
  } else if (frequency === 'weekly') {
    const d = new Date(Date.UTC(year, month, day));
    d.setUTCDate(d.getUTCDate() + safeInterval * 7);
    year = d.getUTCFullYear();
    month = d.getUTCMonth();
    day = d.getUTCDate();
  } else if (frequency === 'monthly') {
    const totalMonths = year * 12 + month + safeInterval;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonth = totalMonths % 12;
    const maxDay = getDaysInMonth(targetYear, targetMonth);
    year = targetYear;
    month = targetMonth;
    day = Math.min(day, maxDay);
  } else {
    throw new Error(`Unsupported recurrence frequency: ${frequency}`);
  }

  const nextDateStr = `${year}-${pad2(month + 1)}-${pad2(day)}`;
  return parseKolkataDueDateTime(nextDateStr, timeStr);
};

export const isWithinRecurrenceEndDate = (nextDueAt, endDate) => {
  if (!endDate) return true;
  const endStr = formatKolkataDate(endDate);
  if (!endStr) return true;
  const endOfDay = new Date(`${endStr}T23:59:59+05:30`);
  return new Date(nextDueAt) <= endOfDay;
};
