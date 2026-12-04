import React, { useEffect, useState } from 'react';
import { Trash2, X, Clock, ShieldAlert } from 'lucide-react';
import { api, PRIORITY_META, STATUS_META, STATUS_ORDER } from '../api';

export function TaskDrawer({ task, users, currentUser, onClose, onUpdate, onDelete }) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description || '');
  const [status, setStatus] = useState(task.status);
  const [priority, setPriority] = useState(task.priority);
  const [category, setCategory] = useState(task.category || 'General');
  const [dueDate, setDueDate] = useState(task.due_date || '');
  const [assigneeId, setAssigneeId] = useState(task.assignee_id || '');
  const [activity, setActivity] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const canDelete = currentUser.role === 'admin' || task.owner_id === currentUser.id;

  useEffect(() => {
    setTitle(task.title);
    setDescription(task.description || '');
    setStatus(task.status);
    setPriority(task.priority);
    setCategory(task.category || 'General');
    setDueDate(task.due_date || '');
    setAssigneeId(task.assignee_id || '');
  }, [task]);

  useEffect(() => {
    let active = true;
    api
      .getTaskDetails(task.id)
      .then((res) => {
        if (active) setActivity(res.activity || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [task.id, task.updated_at]);

  async function handleSave(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onUpdate(task.id, {
        title,
        description,
        status,
        priority,
        category,
        due_date: dueDate || null,
        assignee_id: assigneeId || null,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setError('');
    try {
      await onDelete(task.id);
      onClose();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Task details"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ marginBottom: 0 }}>
          <div>
            <span
              className="badge"
              style={{
                color: STATUS_META[task.status].color,
                background: STATUS_META[task.status].bg,
              }}
            >
              {STATUS_META[task.status].label}
            </span>
          </div>
          <button type="button" className="icon-btn" aria-label="Close drawer" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form className="auth-form" onSubmit={handleSave}>
          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}

          <div className="field">
            <label htmlFor="edit-title">Title</label>
            <input
              id="edit-title"
              className="input"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="edit-desc">Description</label>
            <textarea
              id="edit-desc"
              className="textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="edit-status">Status</label>
              <select
                id="edit-status"
                className="select"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                {STATUS_ORDER.map((key) => (
                  <option key={key} value={key}>
                    {STATUS_META[key].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="edit-priority">Priority</label>
              <select
                id="edit-priority"
                className="select"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                {Object.entries(PRIORITY_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="edit-category">Category</label>
              <input
                id="edit-category"
                className="input"
                maxLength={40}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="edit-due">Due Date</label>
              <input
                id="edit-due"
                className="input"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="edit-assignee">Assignee</label>
            <select
              id="edit-assignee"
              className="select"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
            >
              <option value="">Unassigned</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </div>

          <div
            style={{
              fontSize: '0.78rem',
              color: 'var(--text-faint)',
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <span>Created by {task.owner_name}</span>
            <span>Updated {new Date(task.updated_at).toLocaleString()}</span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 4 }}>
            {canDelete ? (
              <button type="button" className="btn btn-danger" onClick={handleDelete}>
                <Trash2 size={15} />
                Delete
              </button>
            ) : (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.76rem',
                  color: 'var(--text-faint)',
                }}
              >
                <ShieldAlert size={14} /> Only owner or admin can delete
              </span>
            )}
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>

        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 16 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.82rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
              marginBottom: 10,
            }}
          >
            <Clock size={14} /> Activity History
          </div>
          <div className="activity-list">
            {activity.length === 0 ? (
              <span style={{ fontSize: '0.8rem', color: 'var(--text-faint)' }}>
                No activity recorded yet.
              </span>
            ) : (
              activity.map((item) => (
                <div key={item.id} className="activity-item">
                  <span
                    className="avatar"
                    style={{
                      width: 24,
                      height: 24,
                      fontSize: '0.7rem',
                      background: item.actor_color || '#4f46e5',
                    }}
                  >
                    {item.actor_name?.slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <div>
                      <strong>{item.actor_name}</strong> · {item.details}
                    </div>
                    <div className="activity-time">
                      {new Date(item.created_at).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
