import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import createApp from '../app.js';
import User from '../models/User.js';
import { setEmailTransporter } from '../utils/emailService.js';

let mongod;
let server;
let baseUrl;
const sentEmails = [];

const extractOtpFromText = (text) => {
  const match = text?.match(/\b(\d{6})\b/);
  return match ? match[1] : null;
};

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

    setEmailTransporter({
      sendMail: async (mail) => {
        sentEmails.push(mail);
        return { messageId: `mock-${sentEmails.length}` };
      },
    });

    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    setEmailTransporter(null);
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

  it('registers User A as unverified, sends OTP via mock transport, blocks unverified login, and rejects duplicate email', async () => {
    const res = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'User A', email: 'usera@example.com', password: 'password123' },
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.requiresVerification, true);
    assert.equal(extractTokenCookie(res.setCookie), null, 'Unverified user must not receive auth cookie');
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, 'usera@example.com');
    assert.ok(extractOtpFromText(sentEmails[0].text), '6-digit OTP should be in mock email');

    // Unverified login rejected
    const unverifiedLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'usera@example.com', password: 'password123' },
    });
    assert.equal(unverifiedLogin.status, 403);
    assert.equal(unverifiedLogin.data.requiresVerification, true);

    // Duplicate email rejected
    const dup = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'User A Dup', email: 'USERA@example.com', password: 'password123' },
    });
    assert.equal(dup.status, 409);
  });

  it('enforces OTP resend cooldown, rejects expired/incorrect OTPs, and verifies valid OTP once', async () => {
    // Cooldown check immediately after register
    const cooldownRes = await request('/api/auth/resend-otp', {
      method: 'POST',
      body: { email: 'usera@example.com' },
    });
    assert.equal(cooldownRes.status, 429);
    assert.ok(cooldownRes.data.retryAfterSeconds > 0);

    // Simulate expired OTP
    await User.updateOne(
      { email: 'usera@example.com' },
      { $set: { emailVerificationExpiresAt: new Date(Date.now() - 60_000) } }
    );
    const firstOtp = extractOtpFromText(sentEmails[0].text);
    const expiredRes = await request('/api/auth/verify-otp', {
      method: 'POST',
      body: { email: 'usera@example.com', otp: firstOtp },
    });
    assert.equal(expiredRes.status, 400);

    // Bypass cooldown timestamp to test resend
    await User.updateOne(
      { email: 'usera@example.com' },
      { $set: { lastOtpSentAt: new Date(Date.now() - 65_000) } }
    );
    const resendRes = await request('/api/auth/resend-otp', {
      method: 'POST',
      body: { email: 'usera@example.com' },
    });
    assert.equal(resendRes.status, 200);
    assert.equal(sentEmails.length, 2);
    const freshOtp = extractOtpFromText(sentEmails[1].text);
    assert.ok(freshOtp);

    // Incorrect OTP rejection
    const wrongOtp = freshOtp === '000000' ? '111111' : '000000';
    const badAttempt = await request('/api/auth/verify-otp', {
      method: 'POST',
      body: { email: 'usera@example.com', otp: wrongOtp },
    });
    assert.equal(badAttempt.status, 400);

    // Correct OTP verification succeeds and issues HTTP-only cookie
    const verifyRes = await request('/api/auth/verify-otp', {
      method: 'POST',
      body: { email: 'usera@example.com', otp: freshOtp },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.user.isEmailVerified, true);
    userAId = verifyRes.data.user.id;

    const rawCookie = verifyRes.setCookie.find((c) => c.startsWith('token='));
    assert.ok(rawCookie?.includes('HttpOnly'), 'Cookie should be HttpOnly');
    userACookie = extractTokenCookie(verifyRes.setCookie);

    // Already-used OTP cannot be reused
    const reuseRes = await request('/api/auth/verify-otp', {
      method: 'POST',
      body: { email: 'usera@example.com', otp: freshOtp },
    });
    assert.equal(reuseRes.status, 400);
  });

  it('locks OTP verification after 5 incorrect attempts', async () => {
    await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'Locked User', email: 'locked@example.com', password: 'password123' },
    });
    const issuedOtp = extractOtpFromText(sentEmails[sentEmails.length - 1].text);
    const wrongOtp = issuedOtp === '999999' ? '888888' : '999999';

    for (let i = 0; i < 5; i += 1) {
      const res = await request('/api/auth/verify-otp', {
        method: 'POST',
        body: { email: 'locked@example.com', otp: wrongOtp },
      });
      assert.equal(res.status, 400);
    }

    // 6th attempt (even with valid OTP) is blocked with 429
    const blockedRes = await request('/api/auth/verify-otp', {
      method: 'POST',
      body: { email: 'locked@example.com', otp: issuedOtp },
    });
    assert.equal(blockedRes.status, 429);
  });

  it('allows existing legacy users without isEmailVerified field to log in', async () => {
    const legacy = await User.create({
      name: 'Legacy User',
      email: 'legacy@example.com',
      password: 'password123',
    });
    // Simulate pre-Phase-2 document in MongoDB with no isEmailVerified field
    await User.collection.updateOne({ _id: legacy._id }, { $unset: { isEmailVerified: '' } });

    const loginRes = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'legacy@example.com', password: 'password123' },
    });
    assert.equal(loginRes.status, 200);
    assert.ok(extractTokenCookie(loginRes.setCookie));
  });

  it('rejects invalid credentials and accepts valid login for verified user', async () => {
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
    userATaskId = overdueCreate.data.task.id;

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

    const completeRes = await request(`/api/tasks/${userATaskId}/toggle`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.data.task.isCompleted, true);
    assert.ok(completeRes.data.task.completedAt);
    assert.equal(completeRes.data.task.isOverdue, false);

    const reopenRes = await request(`/api/tasks/${userATaskId}/toggle`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(reopenRes.status, 200);
    assert.equal(reopenRes.data.task.isCompleted, false);
    assert.equal(reopenRes.data.task.completedAt, null);
    assert.equal(reopenRes.data.task.isOverdue, true);

    const updateRes = await request(`/api/tasks/${userATaskId}`, {
      method: 'PUT',
      cookie: userACookie,
      body: { title: 'Updated Overdue Task', priority: 'medium' },
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.task.title, 'Updated Overdue Task');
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
    await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'User B', email: 'userb@example.com', password: 'password123' },
    });
    const userBOtp = extractOtpFromText(sentEmails[sentEmails.length - 1].text);
    const verifyB = await request('/api/auth/verify-otp', {
      method: 'POST',
      body: { email: 'userb@example.com', otp: userBOtp },
    });
    assert.equal(verifyB.status, 200);
    userBCookie = extractTokenCookie(verifyB.setCookie);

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

    assert.equal((await request(`/api/tasks/${userBTaskId}`, { cookie: userACookie })).status, 404);
    assert.equal(
      (await request(`/api/tasks/${userBTaskId}`, { method: 'PUT', cookie: userACookie, body: { title: 'Hacked' } })).status,
      404
    );
    assert.equal((await request(`/api/tasks/${userBTaskId}/toggle`, { method: 'PATCH', cookie: userACookie })).status, 404);
    assert.equal((await request(`/api/tasks/${userBTaskId}`, { method: 'DELETE', cookie: userACookie })).status, 404);

    const verifyBTask = await request(`/api/tasks/${userBTaskId}`, { cookie: userBCookie });
    assert.equal(verifyBTask.status, 200);
    assert.equal(verifyBTask.data.task.title, 'User B Secret Task');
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

    assert.equal((await request('/api/auth/me', { cookie: oldCookie })).status, 401);
    assert.equal((await request('/api/auth/me', { cookie: newCookie })).status, 200);

    const logoutRes = await request('/api/auth/logout', { method: 'POST', cookie: newCookie });
    assert.equal(logoutRes.status, 200);
    assert.ok(logoutRes.setCookie.find((c) => c.startsWith('token=;')));

    // Re-login User A for Phase 2 recurrence tests
    const relogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'usera@example.com', password: 'newpassword456' },
    });
    assert.equal(relogin.status, 200);
    userACookie = extractTokenCookie(relogin.setCookie);
  });

  it('supports undated tasks and rejects recurring task without dueDate', async () => {
    const undated = await request('/api/tasks', {
      method: 'POST',
      cookie: userACookie,
      body: { title: 'Someday Task', priority: 'low' },
    });
    assert.equal(undated.status, 201);
    assert.equal(undated.data.task.dueDate, null);
    assert.equal(undated.data.task.isOverdue, false);

    const invalidRec = await request('/api/tasks', {
      method: 'POST',
      cookie: userACookie,
      body: {
        title: 'Bad Recurring',
        recurrence: { enabled: true, frequency: 'daily', interval: 1 },
      },
    });
    assert.equal(invalidRec.status, 400);
  });

  it('generates daily, weekly, and month-end clamped monthly recurring tasks idempotently', async () => {
    // 1. Daily recurrence
    const daily = await request('/api/tasks', {
      method: 'POST',
      cookie: userACookie,
      body: {
        title: 'Daily Exercise',
        priority: 'high',
        dueDate: '2026-05-10',
        dueTime: '07:00',
        recurrence: { enabled: true, frequency: 'daily', interval: 1 },
      },
    });
    assert.equal(daily.status, 201);

    // Overdue/fetching does NOT generate next occurrence
    const beforeComplete = await request('/api/tasks?search=Daily%20Exercise', { cookie: userACookie });
    assert.equal(beforeComplete.data.count, 1);

    const completeDaily = await request(`/api/tasks/${daily.data.task.id}/toggle`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(completeDaily.status, 200);
    assert.equal(completeDaily.data.nextOccurrence.dueDate, '2026-05-11');
    assert.equal(completeDaily.data.nextOccurrence.dueTime, '07:00');
    assert.equal(completeDaily.data.nextOccurrence.isCompleted, false);

    // Reopening and completing again must NOT create a duplicate
    await request(`/api/tasks/${daily.data.task.id}/toggle`, { method: 'PATCH', cookie: userACookie });
    const reCompleteDaily = await request(`/api/tasks/${daily.data.task.id}/toggle`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(reCompleteDaily.data.nextOccurrence, undefined);

    // 2. Weekly recurrence
    const weekly = await request('/api/tasks', {
      method: 'POST',
      cookie: userACookie,
      body: {
        title: 'Weekly Sync',
        dueDate: '2026-05-01',
        dueTime: '10:00',
        recurrence: { enabled: true, frequency: 'weekly', interval: 1 },
      },
    });
    const completeWeekly = await request(`/api/tasks/${weekly.data.task.id}/toggle`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(completeWeekly.data.nextOccurrence.dueDate, '2026-05-08');

    // 3. Monthly month-end clamping (Jan 31 -> Feb 28 in 2026, and Jan 31 -> Feb 29 in leap year 2024)
    const monthly2026 = await request('/api/tasks', {
      method: 'POST',
      cookie: userACookie,
      body: {
        title: 'Month-End Bill 2026',
        dueDate: '2026-01-31',
        dueTime: '18:00',
        recurrence: { enabled: true, frequency: 'monthly', interval: 1 },
      },
    });
    const completeM26 = await request(`/api/tasks/${monthly2026.data.task.id}/toggle`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(completeM26.data.nextOccurrence.dueDate, '2026-02-28');

    const monthly2024 = await request('/api/tasks', {
      method: 'POST',
      cookie: userACookie,
      body: {
        title: 'Month-End Leap 2024',
        dueDate: '2024-01-31',
        dueTime: '18:00',
        recurrence: { enabled: true, frequency: 'monthly', interval: 1 },
      },
    });
    const completeM24 = await request(`/api/tasks/${monthly2024.data.task.id}/toggle`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(completeM24.data.nextOccurrence.dueDate, '2024-02-29');
  });

  it('stops recurrence when disabled by the user', async () => {
    const rec = await request('/api/tasks', {
      method: 'POST',
      cookie: userACookie,
      body: {
        title: 'Stoppable Task',
        dueDate: '2026-06-01',
        dueTime: '12:00',
        recurrence: { enabled: true, frequency: 'daily', interval: 1 },
      },
    });
    assert.equal(rec.status, 201);

    const stopRes = await request(`/api/tasks/${rec.data.task.id}`, {
      method: 'PUT',
      cookie: userACookie,
      body: { recurrence: { enabled: false } },
    });
    assert.equal(stopRes.status, 200);
    assert.equal(stopRes.data.task.recurrence.enabled, false);

    const completeStopped = await request(`/api/tasks/${rec.data.task.id}/toggle`, {
      method: 'PATCH',
      cookie: userACookie,
    });
    assert.equal(completeStopped.status, 200);
    assert.equal(completeStopped.data.nextOccurrence, undefined);
  });

  it('exposes devOtp only in development demo mode (never in production)', async () => {
    setEmailTransporter(null);
    const prevEnv = process.env.NODE_ENV;

    // Development mode without SMTP -> returns devOtp
    process.env.NODE_ENV = 'development';
    const devReg = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'Dev Demo', email: 'devdemo@example.com', password: 'password123' },
    });
    assert.equal(devReg.status, 201);
    assert.match(devReg.data.devOtp, /^\d{6}$/);

    // Production mode -> never exposes devOtp
    process.env.NODE_ENV = 'production';
    const prodReg = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'Prod User', email: 'produser@example.com', password: 'password123' },
    });
    assert.equal(prodReg.status, 201);
    assert.equal(prodReg.data.devOtp, undefined);

    process.env.NODE_ENV = prevEnv;
  });
});
