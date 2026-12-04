import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function initDatabase(dbPath, { seedDemo = true } = {}) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
      avatar_color TEXT NOT NULL DEFAULT '#4f46e5',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'review', 'done')),
      priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
      category TEXT NOT NULL DEFAULT 'General',
      due_date TEXT,
      owner_id TEXT NOT NULL,
      assignee_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT,
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS task_activity (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_owner ON tasks(owner_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
    CREATE INDEX IF NOT EXISTS idx_activity_task ON task_activity(task_id);
  `);

  if (seedDemo) {
    seedInitialData(db);
  }

  return db;
}

function seedInitialData(db) {
  const countRow = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (countRow.count > 0) return;

  const now = new Date();
  const iso = (offsetDays = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString();
  };
  const due = (offsetDays) => iso(offsetDays).slice(0, 10);

  const adminId = crypto.randomUUID();
  const memberId = crypto.randomUUID();
  const teammateId = crypto.randomUUID();

  const insertUser = db.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, avatar_color, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  insertUser.run(
    adminId,
    'Avery Chen',
    'admin@taskflow.app',
    hashPassword('AdminPass123!'),
    'admin',
    '#4f46e5',
    iso(-14)
  );
  insertUser.run(
    memberId,
    'Maya Patel',
    'demo@taskflow.app',
    hashPassword('DemoPass123!'),
    'member',
    '#0d9488',
    iso(-12)
  );
  insertUser.run(
    teammateId,
    'Liam Rivera',
    'liam@taskflow.app',
    hashPassword('MemberPass123!'),
    'member',
    '#d97706',
    iso(-10)
  );

  const insertTask = db.prepare(`
    INSERT INTO tasks (
      id, title, description, status, priority, category, due_date,
      owner_id, assignee_id, created_at, updated_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertActivity = db.prepare(`
    INSERT INTO task_activity (id, task_id, actor_id, action, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const starterTasks = [
    {
      title: 'Finalize Q4 release checklist',
      description: 'Verify database migrations, API rate limits, and smoke test coverage before production deploy.',
      status: 'in_progress',
      priority: 'urgent',
      category: 'Engineering',
      due_date: due(1),
      owner_id: memberId,
      assignee_id: memberId,
      completed_at: null,
    },
    {
      title: 'Design responsive mobile navigation drawer',
      description: 'Ensure touch targets meet 44px minimum and filter controls collapse cleanly below 768px.',
      status: 'review',
      priority: 'high',
      category: 'Design',
      due_date: due(2),
      owner_id: memberId,
      assignee_id: teammateId,
      completed_at: null,
    },
    {
      title: 'Audit WebSocket reconnection backoff',
      description: 'Test exponential backoff and state reconciliation when clients lose network connectivity.',
      status: 'todo',
      priority: 'high',
      category: 'Backend',
      due_date: due(4),
      owner_id: adminId,
      assignee_id: memberId,
      completed_at: null,
    },
    {
      title: 'Prepare customer onboarding guide',
      description: 'Write short walkthrough covering team roles, board filters, and keyboard shortcuts.',
      status: 'todo',
      priority: 'medium',
      category: 'Documentation',
      due_date: due(6),
      owner_id: memberId,
      assignee_id: memberId,
      completed_at: null,
    },
    {
      title: 'Set up automated authz regression tests',
      description: 'Cover 401 unauthenticated and 403 cross-user mutation checks across all task endpoints.',
      status: 'done',
      priority: 'medium',
      category: 'QA',
      due_date: due(-1),
      owner_id: memberId,
      assignee_id: memberId,
      completed_at: iso(-1),
    },
    {
      title: 'Configure workspace billing roles',
      description: 'Restrict billing and workspace export controls to admin accounts only.',
      status: 'in_progress',
      priority: 'low',
      category: 'Security',
      due_date: due(8),
      owner_id: adminId,
      assignee_id: adminId,
      completed_at: null,
    },
  ];

  for (const t of starterTasks) {
    const taskId = crypto.randomUUID();
    const createdAt = iso(-3);
    insertTask.run(
      taskId,
      t.title,
      t.description,
      t.status,
      t.priority,
      t.category,
      t.due_date,
      t.owner_id,
      t.assignee_id,
      createdAt,
      createdAt,
      t.completed_at
    );
    insertActivity.run(
      crypto.randomUUID(),
      taskId,
      t.owner_id,
      'created',
      `Created task "${t.title}"`,
      createdAt
    );
  }
}
