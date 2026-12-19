import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import createApp from '../app.js';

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

describe('Personal To-Do Backend API & Security Tests', () => {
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
  let userBTaskId;
  let userATaskId;

  it('GET /api/health returns ok and Asia/Kolkata timezone', async () => {
    const res = await request('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.status, 'ok');
    assert.equal(res.data.timezone, 'Asia/Kolkata');
  });

  it('registers User A with HTTP-only cookie and rejects duplicate email', async () => {
    const res = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'User A', email: 'usera@example.com', password: 'password123' },
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.user.email, 'usera@example.com');
    assert.equal(res.data.user.password, undefined);
    userAId = res.data.user.id;

    const rawCookie = res.setCookie.find((c) => c.startsWith('token='));
    assert.ok(rawCookie, 'Should set token cookie');
    assert.ok(rawCookie.includes('HttpOnly'), 'Cookie should be HttpOnly');
    userACookie = extractTokenCookie(res.setCookie);

    const dup = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'User A Dup', email: 'USERA@example.com', password: 'password123' },
    });
    assert.equal(dup.status, 409);
  });

  it('rejects invalid credentials and accepts valid login', async () => {
    const bad = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'usera@example.com', password: 'wrongpassword' },
    });
    assert.equal(bad.status, 401);

    const good = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'usera@example.com', password: 'password123' },
    });
    assert.equal(good.status, 200);
    userACookie = extractTokenCookie(good.setCookie);
    assert.ok(userACookie);
  });

  it('rejects expired JWT token with 401', async () => {
    const expiredToken = jwt.sign(
      { id: userAId, tokenVersion: 0 },
      process.env.JWT_SECRET,
      { expiresIn: '-10s' }
    );
    const res = await request('/api/auth/me', {
      cookie: `token=${expiredToken}`,
    });
    assert.equal(res.status, 401);
  });

  it('creates, updates, completes (sets completedAt), and reopens (resets completedAt) tasks', async () => {
    // Past due task -> overdue
    const overdueCreate = await request('/api/tasks', {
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
    assert.equal(overdueCreate.status, 201);
    assert.equal(overdueCreate.data.task.isOverdue, true);
    assert.equal(overdueCreate.data.task.dueDate, '2025-01-01');
    assert.equal(overdueCreate.data.task.dueTime, '09:30');
    userATaskId = overdueCreate.data.task.id;

    // Future task -> upcoming
    const upcomingCreate = await request('/api/tasks', {
      method: 'POST',
      cookie: userACookie,
      body: {
        title: 'Upcoming Task',
        description: 'Future task',
        priority: 'low',
        dueDate: '2099-12-31',
        dueTime: '23:59',
      },
    });
    assert.equal(upcomingCreate.status, 201);
    assert.equal(upcomingCreate.data.task.isOverdue, false);

    // Complete the overdue task -> completedAt set, isOverdue becomes false
    const completeRes = await request(`/api/tasks/${userATaskId}/toggle`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.data.task.isCompleted, true);
    assert.ok(completeRes.data.task.completedAt, 'completedAt should be set');
    assert.equal(completeRes.data.task.isOverdue, false, 'Completed task must not be overdue');

    // Reopen task -> completedAt reset to null
    const reopenRes = await request(`/api/tasks/${userATaskId}/toggle`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(reopenRes.status, 200);
    assert.equal(reopenRes.data.task.isCompleted, false);
    assert.equal(reopenRes.data.task.completedAt, null);
    assert.equal(reopenRes.data.task.isOverdue, true);

    // Update task
    const updateRes = await request(`/api/tasks/${userATaskId}`, {
      method: 'PUT',
      cookie: userACookie,
      body: { title: 'Updated Overdue Task', priority: 'medium' },
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.task.title, 'Updated Overdue Task');
    assert.equal(updateRes.data.task.priority, 'medium');
  });

  it('supports search, filtering, and invalid task ID handling', async () => {
    const searchRes = await request('/api/tasks?search=Updated', { cookie: userACookie });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.count, 1);

    const overdueFilter = await request('/api/tasks?status=overdue', { cookie: userACookie });
    assert.equal(overdueFilter.status, 200);
    assert.equal(overdueFilter.data.count, 1);

    const invalidId = await request('/api/tasks/not-a-valid-id', { cookie: userACookie });
    assert.equal(invalidId.status, 400);

    const missingId = await request(`/api/tasks/${new mongoose.Types.ObjectId()}`, {
      cookie: userACookie,
    });
    assert.equal(missingId.status, 404);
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
        description: 'Private',
        priority: 'high',
        dueDate: '2027-01-15',
        dueTime: '14:00',
      },
    });
    assert.equal(taskB.status, 201);
    userBTaskId = taskB.data.task.id;

    // User A attempts to read, update, complete, and delete User B's task
    const getRes = await request(`/api/tasks/${userBTaskId}`, { cookie: userACookie });
    assert.equal(getRes.status, 404);

    const putRes = await request(`/api/tasks/${userBTaskId}`, {
      method: 'PUT',
      cookie: userACookie,
      body: { title: 'Hacked' },
    });
    assert.equal(putRes.status, 404);

    const toggleRes = await request(`/api/tasks/${userBTaskId}/toggle`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(toggleRes.status, 404);

    const delRes = await request(`/api/tasks/${userBTaskId}`, {
      method: 'DELETE',
      cookie: userACookie,
    });
    assert.equal(delRes.status, 404);

    // User B's task still exists untouched
    const verifyB = await request(`/api/tasks/${userBTaskId}`, { cookie: userBCookie });
    assert.equal(verifyB.status, 200);
    assert.equal(verifyB.data.task.title, 'User B Secret Task');
  });

  it('updates profile, changes password, and invalidates previous tokens', async () => {
    const oldCookie = userACookie;

    const profRes = await request('/api/profile', {
      method: 'PUT',
      cookie: oldCookie,
      body: { name: 'User A Updated' },
    });
    assert.equal(profRes.status, 200);
    assert.equal(profRes.data.user.name, 'User A Updated');

    const pwRes = await request('/api/profile/password', {
      method: 'PUT',
      cookie: oldCookie,
      body: { currentPassword: 'password123', newPassword: 'newpassword456' },
    });
    assert.equal(pwRes.status, 200);
    const newCookie = extractTokenCookie(pwRes.setCookie);
    assert.ok(newCookie);

    // Old token captured before password change must be rejected
    const oldTokenCheck = await request('/api/auth/me', { cookie: oldCookie });
    assert.equal(oldTokenCheck.status, 401);

    // New token works
    const newTokenCheck = await request('/api/auth/me', { cookie: newCookie });
    assert.equal(newTokenCheck.status, 200);

    // Logout clears cookie
    const logoutRes = await request('/api/auth/logout', { method: 'POST', cookie: newCookie });
    assert.equal(logoutRes.status, 200);
    const cleared = logoutRes.setCookie.find((c) => c.startsWith('token=;'));
    assert.ok(cleared, 'Logout should clear token cookie');
  });
});
