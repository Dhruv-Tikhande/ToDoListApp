import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import createApp from '../app.js';
import User from '../models/User.js';
import Task from '../models/Task.js';
import { processDueReminders } from '../utils/reminderScheduler.js';

let mongod;
let server;
let baseUrl;

const request = async (path, { method = 'GET', body, cookie } = {}) => {
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (cookie) {
    headers.Cookie = cookie;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, setCookie };
};

const extractTokenCookie = (setCookieHeaders) => {
  const tokenEntry = setCookieHeaders.find((c) => c.startsWith('token='));
  return tokenEntry ? tokenEntry.split(';')[0] : null;
};

describe('Personal To-Do Full-Stack API & Security Tests', () => {
  before(async () => {
    process.env.JWT_SECRET = 'test_jwt_secret_for_automated_suite_12345';
    process.env.JWT_EXPIRES_IN = '7d';
    process.env.NODE_ENV = 'test';

    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  let userACookie;
  let userBCookie;
  let userAId;
  let userATaskId;
  let userBTaskId;
  let userATagId;
  let userBTagId;

  it('GET /api/health returns ok and Asia/Kolkata timezone', async () => {
    const res = await request('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.status, 'ok');
    assert.equal(res.data.timezone, 'Asia/Kolkata');
  });

  it('registers and logs in without OTP verification, hashes password, and rejects duplicates', async () => {
    const res = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'User A', email: 'usera@example.com', password: 'password123' },
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.user.email, 'usera@example.com');
    assert.equal(res.data.user.password, undefined);
    assert.equal(res.data.devOtp, undefined);
    userAId = res.data.user.id;

    const rawCookie = res.setCookie.find((c) => c.startsWith('token='));
    assert.ok(rawCookie?.includes('HttpOnly'), 'Cookie should be HttpOnly');
    userACookie = extractTokenCookie(res.setCookie);

    const dup = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'User A Dup', email: 'USERA@example.com', password: 'password123' },
    });
    assert.equal(dup.status, 409);

    const badLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'usera@example.com', password: 'wrongpassword' },
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'usera@example.com', password: 'password123' },
    });
    assert.equal(goodLogin.status, 200);
    userACookie = extractTokenCookie(goodLogin.setCookie);
  });

  it('allows existing legacy users without isEmailVerified field to log in', async () => {
    const legacy = await User.create({
      name: 'Legacy User',
      email: 'legacy@example.com',
      password: 'password123',
    });
    await User.collection.updateOne({ _id: legacy._id }, { $unset: { isEmailVerified: '' } });

    const loginRes = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'legacy@example.com', password: 'password123' },
    });
    assert.equal(loginRes.status, 200);
    assert.ok(extractTokenCookie(loginRes.setCookie));
  });

  it('protects routes and rejects expired JWT tokens', async () => {
    assert.equal((await request('/api/tasks')).status, 401);

    const expiredToken = jwt.sign(
      { id: userAId, tokenVersion: 0 },
      process.env.JWT_SECRET,
      { expiresIn: '-10s' }
    );
    assert.equal((await request('/api/auth/me', { cookie: `token=${expiredToken}` })).status, 401);
  });

  it('handles task CRUD, completion/reopen, Kanban status sync, and undated tasks', async () => {
    const overdue = await request('/api/tasks', {
      method: 'POST',
      cookie: userACookie,
      body: {
        title: 'Overdue Task',
        description: 'Past due in IST',
        priority: 'high',
        dueDate: '2025-01-01',
        dueTime: '09:30',
      },
    });
    assert.equal(overdue.status, 201);
    assert.equal(overdue.data.task.isOverdue, true);
    assert.equal(overdue.data.task.status, 'todo');
    userATaskId = overdue.data.task.id;

    // Kanban move to in_progress
    const inProg = await request(`/api/tasks/${userATaskId}`, {
      method: 'PUT',
      cookie: userACookie,
      body: { status: 'in_progress' },
    });
    assert.equal(inProg.status, 200);
    assert.equal(inProg.data.task.status, 'in_progress');
    assert.equal(inProg.data.task.isCompleted, false);
    assert.equal(inProg.data.task.completedAt, null);

    // Kanban move to completed
    const comp = await request(`/api/tasks/${userATaskId}`, {
      method: 'PUT',
      cookie: userACookie,
      body: { status: 'completed' },
    });
    assert.equal(comp.status, 200);
    assert.equal(comp.data.task.status, 'completed');
    assert.equal(comp.data.task.isCompleted, true);
    assert.ok(comp.data.task.completedAt);
    assert.equal(comp.data.task.isOverdue, false);

    // Toggle back to reopened
    const reopen = await request(`/api/tasks/${userATaskId}/toggle`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(reopen.status, 200);
    assert.equal(reopen.data.task.isCompleted, false);
    assert.equal(reopen.data.task.status, 'todo');
    assert.equal(reopen.data.task.completedAt, null);

    // Undated task
    const undated = await request('/api/tasks', {
      method: 'POST',
      cookie: userACookie,
      body: { title: 'Unscheduled Task', priority: 'low' },
    });
    assert.equal(undated.status, 201);
    assert.equal(undated.data.task.dueDate, null);
    assert.equal(undated.data.task.isOverdue, false);
  });

  it('enforces strict cross-user task isolation (User A vs User B)', async () => {
    const regB = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'User B', email: 'userb@example.com', password: 'password123' },
    });
    assert.equal(regB.status, 201);
    userBCookie = extractTokenCookie(regB.setCookie);

    const taskB = await request('/api/tasks', {
      method: 'POST',
      cookie: userBCookie,
      body: {
        title: 'User B Secret Task',
        priority: 'high',
        dueDate: '2027-01-15',
        dueTime: '14:00',
      },
    });
    assert.equal(taskB.status, 201);
    userBTaskId = taskB.data.task.id;

    assert.equal((await request(`/api/tasks/${userBTaskId}`, { cookie: userACookie })).status, 404);
    assert.equal(
      (await request(`/api/tasks/${userBTaskId}`, { method: 'PUT', cookie: userACookie, body: { title: 'Hacked' } })).status,
      404
    );
    assert.equal((await request(`/api/tasks/${userBTaskId}/toggle`, { method: 'PATCH', cookie: userACookie })).status, 404);
    assert.equal((await request(`/api/tasks/${userBTaskId}`, { method: 'DELETE', cookie: userACookie })).status, 404);
  });

  it('supports Tags CRUD, duplicate prevention, task filtering, and cross-user isolation', async () => {
    const tagA = await request('/api/tags', {
      method: 'POST',
      cookie: userACookie,
      body: { name: 'Work', color: 'indigo' },
    });
    assert.equal(tagA.status, 201);
    userATagId = tagA.data.tag.id;

    // Duplicate tag for same user rejected
    const dupTag = await request('/api/tags', {
      method: 'POST',
      cookie: userACookie,
      body: { name: 'work', color: 'rose' },
    });
    assert.equal(dupTag.status, 409);

    // User B can create a tag with same name independently
    const tagB = await request('/api/tags', {
      method: 'POST',
      cookie: userBCookie,
      body: { name: 'Work', color: 'emerald' },
    });
    assert.equal(tagB.status, 201);
    userBTagId = tagB.data.tag.id;

    // User A cannot attach User B's tag
    const crossTag = await request(`/api/tasks/${userATaskId}`, {
      method: 'PUT',
      cookie: userACookie,
      body: { tags: [userBTagId] },
    });
    assert.equal(crossTag.status, 400);

    // User A attaches own tag and filters
    const attach = await request(`/api/tasks/${userATaskId}`, {
      method: 'PUT',
      cookie: userACookie,
      body: { tags: [userATagId] },
    });
    assert.equal(attach.status, 200);
    assert.equal(attach.data.task.tags.length, 1);

    const filtered = await request(`/api/tasks?tag=${userATagId}`, { cookie: userACookie });
    assert.equal(filtered.status, 200);
    assert.equal(filtered.data.count, 1);

    // User A cannot delete User B's tag
    assert.equal((await request(`/api/tags/${userBTagId}`, { method: 'DELETE', cookie: userACookie })).status, 404);
  });

  it('supports Subtasks CRUD and cross-user isolation', async () => {
    const added = await request(`/api/tasks/${userATaskId}/subtasks`, {
      method: 'POST',
      cookie: userACookie,
      body: { title: 'Step 1' },
    });
    assert.equal(added.status, 201);
    assert.equal(added.data.task.subtasks.length, 1);
    const subId = added.data.task.subtasks[0].id;

    // User B cannot toggle User A's subtask
    assert.equal(
      (await request(`/api/tasks/${userATaskId}/subtasks/${subId}`, { method: 'PATCH', cookie: userBCookie })).status,
      404
    );

    const toggled = await request(`/api/tasks/${userATaskId}/subtasks/${subId}`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(toggled.status, 200);
    assert.equal(toggled.data.task.subtasks[0].isCompleted, true);

    const deleted = await request(`/api/tasks/${userATaskId}/subtasks/${subId}`, {
      method: 'DELETE',
      cookie: userACookie,
    });
    assert.equal(deleted.status, 200);
    assert.equal(deleted.data.task.subtasks.length, 0);
  });

  it('handles recurring tasks idempotently with month-end clamping', async () => {
    const monthly = await request('/api/tasks', {
      method: 'POST',
      cookie: userACookie,
      body: {
        title: 'Monthly Bill',
        dueDate: '2026-01-31',
        dueTime: '18:00',
        recurrence: { enabled: true, frequency: 'monthly', interval: 1 },
      },
    });
    assert.equal(monthly.status, 201);

    const comp1 = await request(`/api/tasks/${monthly.data.task.id}/toggle`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(comp1.data.nextOccurrence.dueDate, '2026-02-28');

    // Reopen and re-complete -> must NOT duplicate
    await request(`/api/tasks/${monthly.data.task.id}/toggle`, { method: 'PATCH', cookie: userACookie });
    const comp2 = await request(`/api/tasks/${monthly.data.task.id}/toggle`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(comp2.data.nextOccurrence, undefined);
  });

  it('schedules, atomically claims, recovers stuck reminders, and isolates notifications', async () => {
    const remTask = await request('/api/tasks', {
      method: 'POST',
      cookie: userACookie,
      body: {
        title: 'Reminder Task',
        dueDate: '2026-12-30',
        dueTime: '15:00',
        reminder: { enabled: true, remindDate: '2025-01-01', remindTime: '10:00' },
      },
    });
    assert.equal(remTask.status, 201);
    assert.equal(remTask.data.task.reminder.status, 'pending');

    // Process due reminders -> creates 1 notification, marks 'sent'
    const count1 = await processDueReminders(new Date());
    assert.equal(count1, 1);

    // Running again must NOT duplicate
    const count2 = await processDueReminders(new Date());
    assert.equal(count2, 0);

    const notifsA = await request('/api/notifications', { cookie: userACookie });
    assert.equal(notifsA.status, 200);
    assert.equal(notifsA.data.notifications.length, 1);
    assert.equal(notifsA.data.unreadCount, 1);
    const notifId = notifsA.data.notifications[0].id;

    // User B sees 0 notifications and cannot mark/dismiss User A's notification
    const notifsB = await request('/api/notifications', { cookie: userBCookie });
    assert.equal(notifsB.data.notifications.length, 0);
    assert.equal((await request(`/api/notifications/${notifId}/read`, { method: 'PATCH', cookie: userBCookie })).status, 404);
    assert.equal((await request(`/api/notifications/${notifId}`, { method: 'DELETE', cookie: userBCookie })).status, 404);

    // Stuck processing recovery + retry limit test
    const stuckTask = await request('/api/tasks', {
      method: 'POST',
      cookie: userACookie,
      body: {
        title: 'Stuck Reminder Task',
        reminder: { enabled: true, remindDate: '2025-01-01', remindTime: '10:00' },
      },
    });
    await Task.updateOne(
      { _id: stuckTask.data.task.id },
      {
        $set: {
          'reminder.status': 'processing',
          'reminder.processingStartedAt': new Date(Date.now() - 5 * 60 * 1000),
          'reminder.attempts': 1,
        },
      }
    );
    const recoveredCount = await processDueReminders(new Date());
    assert.equal(recoveredCount, 1);
  });

  it('persists Pomodoro focus sessions and computes user-scoped analytics', async () => {
    // User A cannot associate User B's task
    const badFocus = await request('/api/focus', {
      method: 'POST',
      cookie: userACookie,
      body: { taskId: userBTaskId, mode: 'focus', durationMinutes: 25 },
    });
    assert.equal(badFocus.status, 404);

    const goodFocus = await request('/api/focus', {
      method: 'POST',
      cookie: userACookie,
      body: { taskId: userATaskId, mode: 'focus', durationMinutes: 25 },
    });
    assert.equal(goodFocus.status, 201);

    const focusList = await request('/api/focus', { cookie: userACookie });
    assert.equal(focusList.status, 200);
    assert.equal(focusList.data.todayStats.focusMinutes, 25);
    assert.equal(focusList.data.todayStats.completedFocusCount, 1);

    // Analytics for User A vs User B
    const analyticsA = await request('/api/analytics?range=30d', { cookie: userACookie });
    assert.equal(analyticsA.status, 200);
    assert.ok(analyticsA.data.summary.totalTasks >= 4);
    assert.equal(analyticsA.data.summary.totalFocusMinutes, 25);

    const analyticsB = await request('/api/analytics?range=30d', { cookie: userBCookie });
    assert.equal(analyticsB.status, 200);
    assert.equal(analyticsB.data.summary.totalTasks, 1);
    assert.equal(analyticsB.data.summary.totalFocusMinutes, 0);
  });

  it('updates profile, changes password (invalidating old JWT), and logs out', async () => {
    const oldCookie = userACookie;
    const profRes = await request('/api/profile', {
      method: 'PUT',
      cookie: oldCookie,
      body: { name: 'User A Updated' },
    });
    assert.equal(profRes.status, 200);

    const pwRes = await request('/api/profile/password', {
      method: 'PUT',
      cookie: oldCookie,
      body: { currentPassword: 'password123', newPassword: 'newpassword456' },
    });
    assert.equal(pwRes.status, 200);
    const newCookie = extractTokenCookie(pwRes.setCookie);

    assert.equal((await request('/api/auth/me', { cookie: oldCookie })).status, 401);
    assert.equal((await request('/api/auth/me', { cookie: newCookie })).status, 200);

    const logoutRes = await request('/api/auth/logout', { method: 'POST', cookie: newCookie });
    assert.equal(logoutRes.status, 200);
    assert.ok(logoutRes.setCookie.find((c) => c.startsWith('token=;')));
  });
});
