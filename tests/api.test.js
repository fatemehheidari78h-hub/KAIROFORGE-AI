import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const port = 3217;
let server;
let tempDir;
const base = `http://127.0.0.1:${port}`;

async function request(pathname, options = {}) {
  const response = await fetch(base + pathname, options);
  const contentType = response.headers.get('content-type') || '';
  assert.match(contentType, /application\/json/, `${pathname} must return JSON`);
  return { status: response.status, body: await response.json() };
}

test.before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'kairoforge-test-'));
  server = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      DB_PATH: path.join(tempDir, 'test.sqlite'),
      JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long',
      DEVELOPER_EMAILS: 'developer@example.com',
      GEMINI_API_KEY: ''
    },
    stdio: 'ignore'
  });
  for (let i = 0; i < 40; i++) {
    try {
      if ((await request('/api/health')).status === 200) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Test server did not start');
});

test.after(async () => {
  server?.kill('SIGTERM');
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
});

test('register, login, account, and developer permissions', async () => {
  const register = await request('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Test Developer', email: 'developer@example.com', password: 'StrongPass123!' })
  });
  assert.equal(register.status, 201);
  assert.equal(register.body.user.role, 'developer');
  assert.equal(register.body.user.points, 100);

  const login = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'developer@example.com', password: 'StrongPass123!' })
  });
  assert.equal(login.status, 200);
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${login.body.token}` };

  const me = await request('/api/me', { headers });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, 'developer@example.com');

  const stats = await request('/api/admin/stats', { headers });
  assert.equal(stats.status, 200);
  assert.equal(stats.body.stats.users, 1);
});

test('negative point adjustment is rejected', async () => {
  const login = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'developer@example.com', password: 'StrongPass123!' })
  });
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${login.body.token}` };
  const result = await request('/api/admin/users/1/points', {
    method: 'POST',
    headers,
    body: JSON.stringify({ amount: -1000, reason: 'test' })
  });
  assert.equal(result.status, 400);
});

test('Gemini chat fails clearly when API key is absent', async () => {
  const login = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'developer@example.com', password: 'StrongPass123!' })
  });
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${login.body.token}` };
  const result = await request('/api/ai/chat', {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt: 'Hello', mode: 'chat' })
  });
  assert.equal(result.status, 503);
  assert.match(result.body.error, /GEMINI_API_KEY/);
});
