import crypto from 'node:crypto';
import express from 'express';
import { canDeleteTask, canModifyTask, canViewTask } from '../auth.js';

const VALID_STATUSES = new Set(['todo', 'in_progress', 'review', 'done']);
const VALID_PRIORITIES = new Set(['low', 'medium', 'high', 'urgent']);

function hydrateTaskQuery() {
  return `
    SELECT
      t.*,
      o.name AS owner_name,
      o.email AS owner_email,
      o.avatar_color AS owner_color,
      a.name AS assignee_name,
      a.email AS assignee_email,
      a.avatar_color AS assignee_color
    FROM tasks t
    JOIN users o ON o.id = t.owner_id
    LEFT JOIN users a ON a.id = t.assignee_id
  `;
}

function fetchHydratedTask(db, taskId) {
  return db.prepare(`${hydrateTaskQuery()} WHERE t.id = ?`).get(taskId);
}

function recordActivity(db, taskId, actorId, action, details) {
  db.prepare(`
    INSERT INTO task_activity (id, task_id, actor_id, action, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(crypto.randomUUID(), taskId, actorId, action, details, new Date().toISOString());
}

export function createTasksRouter({ db, requireAuth, realtimeHub }) {
  const router = express.Router();

  router.use(requireAuth);

  // List workspace members (for assignment dropdowns)
  router.get('/users', (_req, res) => {
    const users = db
      .prepare('SELECT id, name, email, role, avatar_color FROM users ORDER BY name ASC')
      .all();
    return res.json({ users });
  });

  router.get('/tasks', (req, res) => {
    const { status, priority, search, scope } = req.query;
    const conditions = [];
    const params = [];

    // Authorization filter: admins see all unless filtering by scope; members only see own/assigned
    if (req.user.role !== 'admin') {
      conditions.push('(t.owner_id = ? OR t.assignee_id = ?)');
      params.push(req.user.id, req.user.id);
    } else if (scope === 'mine') {
      conditions.push('(t.owner_id = ? OR t.assignee_id = ?)');
      params.push(req.user.id, req.user.id);
    }

    if (typeof status === 'string' && VALID_STATUSES.has(status)) {
      conditions.push('t.status = ?');
      params.push(status);
    }

    if (typeof priority === 'string' && VALID_PRIORITIES.has(priority)) {
      conditions.push('t.priority = ?');
      params.push(priority);
    }

    if (typeof search === 'string' && search.trim()) {
      const term = `%${search.trim().toLowerCase()}%`;
      conditions.push(
        '(LOWER(t.title) LIKE ? OR LOWER(t.description) LIKE ? OR LOWER(t.category) LIKE ?)'
      );
      params.push(term, term, term);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `${hydrateTaskQuery()} ${whereClause} ORDER BY t.updated_at DESC`;
    const tasks = db.prepare(sql).all(...params);

    return res.json({ tasks });
  });

  router.post('/tasks', (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const status = typeof req.body?.status === 'string' ? req.body.status : 'todo';
    const priority = typeof req.body?.priority === 'string' ? req.body.priority : 'medium';
    const category =
      typeof req.body?.category === 'string' && req.body.category.trim()
        ? req.body.category.trim().slice(0, 40)
        : 'General';
    const dueDate =
      typeof req.body?.due_date === 'string' && req.body.due_date.trim()
        ? req.body.due_date.trim()
        : null;

    let assigneeId = req.user.id;
    if (req.body?.assignee_id === null || req.body?.assignee_id === '') {
      assigneeId = null;
    } else if (typeof req.body?.assignee_id === 'string' && req.body.assignee_id.trim()) {
      const targetUser = db
        .prepare('SELECT id FROM users WHERE id = ?')
        .get(req.body.assignee_id.trim());
      if (!targetUser) {
        return res.status(400).json({ error: 'Selected assignee does not exist' });
      }
      assigneeId = targetUser.id;
    }

    if (!title || title.length > 160) {
      return res.status(400).json({ error: 'Title is required and must be under 160 characters' });
    }
    if (!VALID_STATUSES.has(status)) {
      return res.status(400).json({ error: 'Invalid task status' });
    }
    if (!VALID_PRIORITIES.has(priority)) {
      return res.status(400).json({ error: 'Invalid task priority' });
    }
    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      return res.status(400).json({ error: 'Due date must be formatted as YYYY-MM-DD' });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const completedAt = status === 'done' ? now : null;

    db.prepare(`
      INSERT INTO tasks (
        id, title, description, status, priority, category, due_date,
        owner_id, assignee_id, created_at, updated_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      title,
      description,
      status,
      priority,
      category,
      dueDate,
      req.user.id,
      assigneeId,
      now,
      now,
      completedAt
    );

    recordActivity(db, id, req.user.id, 'created', `Created task "${title}"`);

    const task = fetchHydratedTask(db, id);
    realtimeHub?.broadcastTaskEvent('task:created', task, req.user.id);

    return res.status(201).json({ task });
  });

  router.get('/tasks/:id', (req, res) => {
    const task = fetchHydratedTask(db, req.params.id);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }
    if (!canViewTask(req.user, task)) {
      return res.status(403).json({ error: 'You do not have permission to view this task' });
    }

    const activity = db
      .prepare(`
        SELECT a.id, a.action, a.details, a.created_at, u.name AS actor_name, u.avatar_color AS actor_color
        FROM task_activity a
        JOIN users u ON u.id = a.actor_id
        WHERE a.task_id = ?
        ORDER BY a.created_at DESC
        LIMIT 25
      `)
      .all(task.id);

    return res.json({ task, activity });
  });

  router.patch('/tasks/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Task not found' });
    }
    if (!canModifyTask(req.user, existing)) {
      return res.status(403).json({ error: 'You do not have permission to update this task' });
    }

    const updates = [];
    const params = [];
    const changes = [];

    if (req.body?.title !== undefined) {
      const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
      if (!title || title.length > 160) {
        return res.status(400).json({ error: 'Title must be between 1 and 160 characters' });
      }
      if (title !== existing.title) {
        updates.push('title = ?');
        params.push(title);
        changes.push(`Renamed to "${title}"`);
      }
    }

    if (req.body?.description !== undefined) {
      const description =
        typeof req.body.description === 'string' ? req.body.description.trim() : '';
      if (description !== existing.description) {
        updates.push('description = ?');
        params.push(description);
        changes.push('Updated description');
      }
    }

    if (req.body?.status !== undefined) {
      if (!VALID_STATUSES.has(req.body.status)) {
        return res.status(400).json({ error: 'Invalid task status' });
      }
      if (req.body.status !== existing.status) {
        updates.push('status = ?');
        params.push(req.body.status);
        const completedAt = req.body.status === 'done' ? new Date().toISOString() : null;
        updates.push('completed_at = ?');
        params.push(completedAt);
        changes.push(`Moved from ${existing.status} to ${req.body.status}`);
      }
    }

    if (req.body?.priority !== undefined) {
      if (!VALID_PRIORITIES.has(req.body.priority)) {
        return res.status(400).json({ error: 'Invalid task priority' });
      }
      if (req.body.priority !== existing.priority) {
        updates.push('priority = ?');
        params.push(req.body.priority);
        changes.push(`Changed priority to ${req.body.priority}`);
      }
    }

    if (req.body?.category !== undefined) {
      const category =
        typeof req.body.category === 'string' && req.body.category.trim()
          ? req.body.category.trim().slice(0, 40)
          : 'General';
      if (category !== existing.category) {
        updates.push('category = ?');
        params.push(category);
        changes.push(`Set category to ${category}`);
      }
    }

    if (req.body?.due_date !== undefined) {
      const dueDate =
        typeof req.body.due_date === 'string' && req.body.due_date.trim()
          ? req.body.due_date.trim()
          : null;
      if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
        return res.status(400).json({ error: 'Due date must be formatted as YYYY-MM-DD' });
      }
      if (dueDate !== existing.due_date) {
        updates.push('due_date = ?');
        params.push(dueDate);
        changes.push(dueDate ? `Set due date to ${dueDate}` : 'Cleared due date');
      }
    }

    if (req.body?.assignee_id !== undefined) {
      let nextAssignee = null;
      if (typeof req.body.assignee_id === 'string' && req.body.assignee_id.trim()) {
        const target = db
          .prepare('SELECT id, name FROM users WHERE id = ?')
          .get(req.body.assignee_id.trim());
        if (!target) {
          return res.status(400).json({ error: 'Selected assignee does not exist' });
        }
        nextAssignee = target.id;
      }
      if (nextAssignee !== existing.assignee_id) {
        updates.push('assignee_id = ?');
        params.push(nextAssignee);
        changes.push(nextAssignee ? 'Reassigned task' : 'Unassigned task');
      }
    }

    if (updates.length === 0) {
      return res.json({ task: fetchHydratedTask(db, existing.id) });
    }

    const now = new Date().toISOString();
    updates.push('updated_at = ?');
    params.push(now);
    params.push(existing.id);

    db.prepare(`UPDATE tasks SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    recordActivity(db, existing.id, req.user.id, 'updated', changes.join(' · '));

    const updated = fetchHydratedTask(db, existing.id);
    realtimeHub?.broadcastTaskEvent('task:updated', updated, req.user.id, [
      existing.assignee_id,
    ]);

    return res.json({ task: updated });
  });

  router.delete('/tasks/:id', (req, res) => {
    const existing = fetchHydratedTask(db, req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Task not found' });
    }
    if (!canDeleteTask(req.user, existing)) {
      return res.status(403).json({
        error: 'Only the task creator or an admin can delete this task',
      });
    }

    db.prepare('DELETE FROM tasks WHERE id = ?').run(existing.id);
    realtimeHub?.broadcastTaskEvent('task:deleted', existing, req.user.id);

    return res.json({ ok: true, id: existing.id });
  });

  return router;
}
