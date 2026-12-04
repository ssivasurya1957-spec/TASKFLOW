const STORAGE_KEY = 'taskflow_static_db_v1';
const SESSION_KEY = 'taskflow_static_session_v1';
const CHANNEL_NAME = 'taskflow_realtime';

const AVATAR_COLORS = ['#4f46e5', '#0d9488', '#d97706', '#e11d48', '#7c3aed', '#0284c7'];

function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isoOffset(days = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

function createSeedData() {
  const adminId = 'user-admin-1';
  const memberId = 'user-demo-1';
  const teammateId = 'user-liam-1';

  const users = [
    {
      id: adminId,
      name: 'Avery Chen',
      email: 'admin@taskflow.app',
      password: 'AdminPass123!',
      role: 'admin',
      avatar_color: '#4f46e5',
      created_at: isoOffset(-14),
    },
    {
      id: memberId,
      name: 'Maya Patel',
      email: 'demo@taskflow.app',
      password: 'DemoPass123!',
      role: 'member',
      avatar_color: '#0d9488',
      created_at: isoOffset(-12),
    },
    {
      id: teammateId,
      name: 'Liam Rivera',
      email: 'liam@taskflow.app',
      password: 'MemberPass123!',
      role: 'member',
      avatar_color: '#d97706',
      created_at: isoOffset(-10),
    },
  ];

  const created = isoOffset(-3);
  const due = (days) => isoOffset(days).slice(0, 10);

  const tasks = [
    {
      id: 'task-seed-1',
      title: 'Finalize Q4 release checklist',
      description: 'Verify database migrations, API rate limits, and smoke test coverage before production deploy.',
      status: 'in_progress',
      priority: 'urgent',
      category: 'Engineering',
      due_date: due(1),
      owner_id: memberId,
      assignee_id: memberId,
      created_at: created,
      updated_at: created,
      completed_at: null,
    },
    {
      id: 'task-seed-2',
      title: 'Design responsive mobile navigation drawer',
      description: 'Ensure touch targets meet 44px minimum and filter controls collapse cleanly below 768px.',
      status: 'review',
      priority: 'high',
      category: 'Design',
      due_date: due(2),
      owner_id: memberId,
      assignee_id: teammateId,
      created_at: created,
      updated_at: created,
      completed_at: null,
    },
    {
      id: 'task-seed-3',
      title: 'Audit WebSocket reconnection backoff',
      description: 'Test exponential backoff and state reconciliation when clients lose network connectivity.',
      status: 'todo',
      priority: 'high',
      category: 'Backend',
      due_date: due(4),
      owner_id: adminId,
      assignee_id: memberId,
      created_at: created,
      updated_at: created,
      completed_at: null,
    },
    {
      id: 'task-seed-4',
      title: 'Prepare customer onboarding guide',
      description: 'Write short walkthrough covering team roles, board filters, and keyboard shortcuts.',
      status: 'todo',
      priority: 'medium',
      category: 'Documentation',
      due_date: due(6),
      owner_id: memberId,
      assignee_id: memberId,
      created_at: created,
      updated_at: created,
      completed_at: null,
    },
    {
      id: 'task-seed-5',
      title: 'Set up automated authz regression tests',
      description: 'Cover 401 unauthenticated and 403 cross-user mutation checks across all task endpoints.',
      status: 'done',
      priority: 'medium',
      category: 'QA',
      due_date: due(-1),
      owner_id: memberId,
      assignee_id: memberId,
      created_at: created,
      updated_at: isoOffset(-1),
      completed_at: isoOffset(-1),
    },
    {
      id: 'task-seed-6',
      title: 'Configure workspace billing roles',
      description: 'Restrict billing and workspace export controls to admin accounts only.',
      status: 'in_progress',
      priority: 'low',
      category: 'Security',
      due_date: due(8),
      owner_id: adminId,
      assignee_id: adminId,
      created_at: created,
      updated_at: created,
      completed_at: null,
    },
  ];

  const activity = tasks.map((t) => ({
    id: uid(),
    task_id: t.id,
    actor_id: t.owner_id,
    action: 'created',
    details: `Created task "${t.title}"`,
    created_at: t.created_at,
  }));

  return { users, tasks, activity };
}

function readDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore corrupted storage
  }
  const seeded = createSeedData();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

function writeDb(db) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function sanitizeUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    avatar_color: u.avatar_color,
    created_at: u.created_at,
  };
}

function hydrateTask(task, users) {
  const owner = users.find((u) => u.id === task.owner_id);
  const assignee = users.find((u) => u.id === task.assignee_id);
  return {
    ...task,
    owner_name: owner?.name || 'Unknown',
    owner_email: owner?.email || '',
    owner_color: owner?.avatar_color || '#4f46e5',
    assignee_name: assignee?.name || null,
    assignee_email: assignee?.email || null,
    assignee_color: assignee?.avatar_color || null,
  };
}

function getCurrentUser(db) {
  const userId = localStorage.getItem(SESSION_KEY);
  if (!userId) return null;
  return db.users.find((u) => u.id === userId) || null;
}

function requireCurrentUser(db) {
  const user = getCurrentUser(db);
  if (!user) {
    const err = new Error('Authentication required');
    err.status = 401;
    throw err;
  }
  return user;
}

function broadcastEvent(type, task, actorId) {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage({ type, task, actorId, ts: new Date().toISOString() });
    ch.close();
  } catch {
    // ignore channel errors
  }
}

export function subscribeLocalRealtime(currentUser, onEvent) {
  let channel = null;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event) => {
      const msg = event.data;
      if (!msg?.task) return;
      const authorized =
        currentUser.role === 'admin' ||
        msg.task.owner_id === currentUser.id ||
        msg.task.assignee_id === currentUser.id;
      if (authorized) {
        onEvent(msg);
      }
    };
  }

  return () => {
    channel?.close();
  };
}

export const localApi = {
  async getMe() {
    const db = readDb();
    const user = requireCurrentUser(db);
    return { user: sanitizeUser(user) };
  },

  async login({ email, password }) {
    const db = readDb();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const user = db.users.find((u) => u.email === cleanEmail && u.password === password);
    if (!user) {
      const err = new Error('Invalid email or password');
      err.status = 401;
      throw err;
    }
    localStorage.setItem(SESSION_KEY, user.id);
    return { user: sanitizeUser(user), token: `local:${user.id}` };
  },

  async register({ name, email, password }) {
    const db = readDb();
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (cleanName.length < 2 || cleanName.length > 80) {
      throw new Error('Name must be between 2 and 80 characters');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please provide a valid email address');
    }
    if (String(password || '').length < 8) {
      throw new Error('Password must be at least 8 characters long');
    }
    if (db.users.some((u) => u.email === cleanEmail)) {
      const err = new Error('An account with this email already exists');
      err.status = 409;
      throw err;
    }

    const user = {
      id: uid(),
      name: cleanName,
      email: cleanEmail,
      password,
      role: 'member',
      avatar_color: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
      created_at: new Date().toISOString(),
    };
    db.users.push(user);
    writeDb(db);
    localStorage.setItem(SESSION_KEY, user.id);
    return { user: sanitizeUser(user), token: `local:${user.id}` };
  },

  async logout() {
    localStorage.removeItem(SESSION_KEY);
    return { ok: true };
  },

  async getUsers() {
    const db = readDb();
    requireCurrentUser(db);
    return {
      users: db.users
        .map(sanitizeUser)
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  },

  async getTasks(params = {}) {
    const db = readDb();
    const user = requireCurrentUser(db);

    let list = db.tasks.filter((t) => {
      if (user.role === 'admin' && params.scope !== 'mine') return true;
      return t.owner_id === user.id || t.assignee_id === user.id;
    });

    if (params.status && params.status !== 'all') {
      list = list.filter((t) => t.status === params.status);
    }
    if (params.priority && params.priority !== 'all') {
      list = list.filter((t) => t.priority === params.priority);
    }
    if (params.search && params.search.trim()) {
      const q = params.search.trim().toLowerCase();
      list = list.filter((t) =>
        `${t.title} ${t.description} ${t.category}`.toLowerCase().includes(q)
      );
    }

    list.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return { tasks: list.map((t) => hydrateTask(t, db.users)) };
  },

  async getTaskDetails(id) {
    const db = readDb();
    const user = requireCurrentUser(db);
    const task = db.tasks.find((t) => t.id === id);
    if (!task) throw new Error('Task not found');

    const allowed =
      user.role === 'admin' || task.owner_id === user.id || task.assignee_id === user.id;
    if (!allowed) throw new Error('You do not have permission to view this task');

    const activity = db.activity
      .filter((a) => a.task_id === id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 25)
      .map((a) => {
        const actor = db.users.find((u) => u.id === a.actor_id);
        return {
          ...a,
          actor_name: actor?.name || 'Unknown',
          actor_color: actor?.avatar_color || '#4f46e5',
        };
      });

    return { task: hydrateTask(task, db.users), activity };
  },

  async createTask(payload) {
    const db = readDb();
    const user = requireCurrentUser(db);
    const title = String(payload?.title || '').trim();
    if (!title || title.length > 160) {
      throw new Error('Title is required and must be under 160 characters');
    }

    const now = new Date().toISOString();
    const status = payload?.status || 'todo';
    const task = {
      id: uid(),
      title,
      description: String(payload?.description || '').trim(),
      status,
      priority: payload?.priority || 'medium',
      category: String(payload?.category || 'General').trim() || 'General',
      due_date: payload?.due_date || null,
      owner_id: user.id,
      assignee_id:
        payload?.assignee_id === undefined ? user.id : payload.assignee_id || null,
      created_at: now,
      updated_at: now,
      completed_at: status === 'done' ? now : null,
    };

    db.tasks.unshift(task);
    db.activity.push({
      id: uid(),
      task_id: task.id,
      actor_id: user.id,
      action: 'created',
      details: `Created task "${title}"`,
      created_at: now,
    });
    writeDb(db);

    const hydrated = hydrateTask(task, db.users);
    broadcastEvent('task:created', hydrated, user.id);
    return { task: hydrated };
  },

  async updateTask(id, payload) {
    const db = readDb();
    const user = requireCurrentUser(db);
    const idx = db.tasks.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error('Task not found');

    const existing = db.tasks[idx];
    const allowed =
      user.role === 'admin' || existing.owner_id === user.id || existing.assignee_id === user.id;
    if (!allowed) throw new Error('You do not have permission to update this task');

    const changes = [];
    const next = { ...existing };

    if (payload.title !== undefined) {
      const title = String(payload.title).trim();
      if (!title || title.length > 160) {
        throw new Error('Title must be between 1 and 160 characters');
      }
      if (title !== existing.title) {
        next.title = title;
        changes.push(`Renamed to "${title}"`);
      }
    }
    if (payload.description !== undefined) {
      const description = String(payload.description).trim();
      if (description !== existing.description) {
        next.description = description;
        changes.push('Updated description');
      }
    }
    if (payload.status !== undefined && payload.status !== existing.status) {
      next.status = payload.status;
      next.completed_at = payload.status === 'done' ? new Date().toISOString() : null;
      changes.push(`Moved from ${existing.status} to ${payload.status}`);
    }
    if (payload.priority !== undefined && payload.priority !== existing.priority) {
      next.priority = payload.priority;
      changes.push(`Changed priority to ${payload.priority}`);
    }
    if (payload.category !== undefined) {
      const cat = String(payload.category || '').trim() || 'General';
      if (cat !== existing.category) {
        next.category = cat;
        changes.push(`Set category to ${cat}`);
      }
    }
    if (payload.due_date !== undefined) {
      const due = payload.due_date || null;
      if (due !== existing.due_date) {
        next.due_date = due;
        changes.push(due ? `Set due date to ${due}` : 'Cleared due date');
      }
    }
    if (payload.assignee_id !== undefined) {
      const assigneeId = payload.assignee_id || null;
      if (assigneeId !== existing.assignee_id) {
        next.assignee_id = assigneeId;
        changes.push(assigneeId ? 'Reassigned task' : 'Unassigned task');
      }
    }

    if (changes.length > 0) {
      const now = new Date().toISOString();
      next.updated_at = now;
      db.tasks[idx] = next;
      db.activity.push({
        id: uid(),
        task_id: existing.id,
        actor_id: user.id,
        action: 'updated',
        details: changes.join(' · '),
        created_at: now,
      });
      writeDb(db);
    }

    const hydrated = hydrateTask(next, db.users);
    broadcastEvent('task:updated', hydrated, user.id);
    return { task: hydrated };
  },

  async deleteTask(id) {
    const db = readDb();
    const user = requireCurrentUser(db);
    const existing = db.tasks.find((t) => t.id === id);
    if (!existing) throw new Error('Task not found');

    const allowed = user.role === 'admin' || existing.owner_id === user.id;
    if (!allowed) throw new Error('Only the task creator or an admin can delete this task');

    const hydrated = hydrateTask(existing, db.users);
    db.tasks = db.tasks.filter((t) => t.id !== id);
    db.activity = db.activity.filter((a) => a.task_id !== id);
    writeDb(db);

    broadcastEvent('task:deleted', hydrated, user.id);
    return { ok: true, id };
  },
};
