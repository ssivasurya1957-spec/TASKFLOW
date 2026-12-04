import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import WebSocket from 'ws';
import { createApp } from '../server/app.js';

function waitForWsMessage(ws, predicate, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMsg);
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeoutMs);

    function onMsg(raw) {
      const msg = JSON.parse(raw.toString());
      if (predicate(msg)) {
        clearTimeout(timer);
        ws.off('message', onMsg);
        resolve(msg);
      }
    }
    ws.on('message', onMsg);
  });
}

function connectWs(baseUrl, token) {
  return new Promise((resolve, reject) => {
    const wsUrl = baseUrl.replace(/^http/, 'ws') + `/ws?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(wsUrl);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

describe('TaskFlow API, AuthZ & Real-Time WebSockets', () => {
  let instance;
  let baseUrl;
  let aliceToken;
  let aliceUser;
  let bobToken;
  let bobUser;
  let adminToken;

  before(async () => {
    instance = createApp({ dbPath: ':memory:', seedDemo: true, port: 0 });
    await new Promise((resolve) => {
      instance.server.listen(0, '127.0.0.1', resolve);
    });
    const addr = instance.server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(() => {
    instance.close();
  });

  async function apiFetch(path, { token, method = 'GET', body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }

  it('rejects unauthenticated access to protected endpoints and WebSocket', async () => {
    const res = await apiFetch('/api/tasks');
    assert.equal(res.status, 401);

    await assert.rejects(
      () =>
        new Promise((resolve, reject) => {
          const ws = new WebSocket(baseUrl.replace(/^http/, 'ws') + '/ws');
          ws.once('open', () => resolve(ws));
          ws.once('unexpected-response', (_req, response) => {
            reject(new Error(`HTTP ${response.statusCode}`));
          });
          ws.once('error', reject);
        }),
      /401/
    );
  });

  it('registers users safely as members, prevents duplicate emails, and logs in admin', async () => {
    const regAlice = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Alice Vance',
        email: 'alice@example.com',
        password: 'Password123!',
        role: 'admin', // attempted privilege escalation must be ignored
      },
    });
    assert.equal(regAlice.status, 201);
    assert.equal(regAlice.data.user.role, 'member');
    aliceToken = regAlice.data.token;
    aliceUser = regAlice.data.user;

    const dupAlice = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Alice Duplicate',
        email: 'alice@example.com',
        password: 'Password123!',
      },
    });
    assert.equal(dupAlice.status, 409);

    const regBob = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Bob Stone',
        email: 'bob@example.com',
        password: 'Password123!',
      },
    });
    assert.equal(regBob.status, 201);
    bobToken = regBob.data.token;
    bobUser = regBob.data.user;

    const adminLogin = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: {
        email: 'admin@taskflow.app',
        password: 'AdminPass123!',
      },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');
    adminToken = adminLogin.data.token;
  });

  it('supports full Task CRUD, search/filtering, and activity history', async () => {
    const created = await apiFetch('/api/tasks', {
      token: aliceToken,
      method: 'POST',
      body: {
        title: 'Implement OAuth PKCE flow',
        description: 'Verify state parameter and token exchange',
        status: 'todo',
        priority: 'high',
        category: 'Security',
        due_date: '2026-12-20',
      },
    });
    assert.equal(created.status, 201);
    const taskId = created.data.task.id;
    assert.equal(created.data.task.owner_id, aliceUser.id);

    const filtered = await apiFetch('/api/tasks?priority=high&search=pkce', {
      token: aliceToken,
    });
    assert.equal(filtered.status, 200);
    assert.equal(filtered.data.tasks.length, 1);
    assert.equal(filtered.data.tasks[0].id, taskId);

    const updated = await apiFetch(`/api/tasks/${taskId}`, {
      token: aliceToken,
      method: 'PATCH',
      body: { status: 'done', priority: 'urgent' },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.task.status, 'done');
    assert.ok(updated.data.task.completed_at);

    const details = await apiFetch(`/api/tasks/${taskId}`, { token: aliceToken });
    assert.equal(details.status, 200);
    assert.ok(details.data.activity.length >= 2);
  });

  it('enforces task authorization across members, assignees, and admins', async () => {
    // Alice creates a private task assigned only to herself
    const aliceTask = await apiFetch('/api/tasks', {
      token: aliceToken,
      method: 'POST',
      body: {
        title: 'Alice Private Note',
        assignee_id: aliceUser.id,
      },
    });
    const privateId = aliceTask.data.task.id;

    // Bob cannot view, update, or delete Alice's private task
    const bobGet = await apiFetch(`/api/tasks/${privateId}`, { token: bobToken });
    assert.equal(bobGet.status, 403);

    const bobPatch = await apiFetch(`/api/tasks/${privateId}`, {
      token: bobToken,
      method: 'PATCH',
      body: { title: 'Hijacked' },
    });
    assert.equal(bobPatch.status, 403);

    const bobDelete = await apiFetch(`/api/tasks/${privateId}`, {
      token: bobToken,
      method: 'DELETE',
    });
    assert.equal(bobDelete.status, 403);

    // Alice assigns the task to Bob: Bob can now view & update status, but still cannot delete
    await apiFetch(`/api/tasks/${privateId}`, {
      token: aliceToken,
      method: 'PATCH',
      body: { assignee_id: bobUser.id },
    });

    const bobAssignedPatch = await apiFetch(`/api/tasks/${privateId}`, {
      token: bobToken,
      method: 'PATCH',
      body: { status: 'in_progress' },
    });
    assert.equal(bobAssignedPatch.status, 200);
    assert.equal(bobAssignedPatch.data.task.status, 'in_progress');

    const bobAssignedDelete = await apiFetch(`/api/tasks/${privateId}`, {
      token: bobToken,
      method: 'DELETE',
    });
    assert.equal(bobAssignedDelete.status, 403);

    // Admin can delete any task
    const adminDelete = await apiFetch(`/api/tasks/${privateId}`, {
      token: adminToken,
      method: 'DELETE',
    });
    assert.equal(adminDelete.status, 200);
  });

  it('broadcasts real-time WebSocket updates only to authorized subscribers', async () => {
    const wsAlice = await connectWs(baseUrl, aliceToken);
    const wsBob = await connectWs(baseUrl, bobToken);
    const wsAdmin = await connectWs(baseUrl, adminToken);

    let bobReceivedPrivateEvent = false;
    wsBob.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'task:created' && msg.task?.title === 'Realtime Secret Task') {
        bobReceivedPrivateEvent = true;
      }
    });

    const adminPromise = waitForWsMessage(
      wsAdmin,
      (m) => m.type === 'task:created' && m.task?.title === 'Realtime Secret Task'
    );
    const alicePromise = waitForWsMessage(
      wsAlice,
      (m) => m.type === 'task:created' && m.task?.title === 'Realtime Secret Task'
    );

    const created = await apiFetch('/api/tasks', {
      token: aliceToken,
      method: 'POST',
      body: {
        title: 'Realtime Secret Task',
        assignee_id: aliceUser.id,
      },
    });
    assert.equal(created.status, 201);

    const [aliceMsg, adminMsg] = await Promise.all([alicePromise, adminPromise]);
    assert.equal(aliceMsg.task.id, created.data.task.id);
    assert.equal(adminMsg.task.id, created.data.task.id);

    // Give Bob's socket a short window to ensure unauthorized task wasn't leaked
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(bobReceivedPrivateEvent, false);

    wsAlice.close();
    wsBob.close();
    wsAdmin.close();
  });
});
