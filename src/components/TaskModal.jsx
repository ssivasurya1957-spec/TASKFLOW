import React, { useState } from 'react';
import { X } from 'lucide-react';
import { PRIORITY_META, STATUS_META, STATUS_ORDER } from '../api';

export function TaskModal({ users, currentUser, initialStatus = 'todo', onClose, onCreate }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState(initialStatus);
  const [priority, setPriority] = useState('medium');
  const [category, setCategory] = useState('General');
  const [dueDate, setDueDate] = useState('');
  const [assigneeId, setAssigneeId] = useState(currentUser.id);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onCreate({
        title,
        description,
        status,
        priority,
        category,
        due_date: dueDate || null,
        assignee_id: assigneeId || null,
      });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-task-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="create-task-title">Create New Task</h2>
          <button type="button" className="icon-btn" aria-label="Close modal" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}

          <div className="field">
            <label htmlFor="new-task-title">Task Title</label>
            <input
              id="new-task-title"
              className="input"
              required
              maxLength={160}
              placeholder="e.g., Ship WebSocket reconnect indicators"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </div>

          <div className="field">
            <label htmlFor="new-task-desc">Description</label>
            <textarea
              id="new-task-desc"
              className="textarea"
              placeholder="Add acceptance criteria, links, or notes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="new-task-status">Status</label>
              <select
                id="new-task-status"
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
              <label htmlFor="new-task-priority">Priority</label>
              <select
                id="new-task-priority"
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
              <label htmlFor="new-task-category">Category</label>
              <input
                id="new-task-category"
                className="input"
                maxLength={40}
                placeholder="Engineering, Design, QA..."
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="new-task-due">Due Date</label>
              <input
                id="new-task-due"
                className="input"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="new-task-assignee">Assignee</label>
            <select
              id="new-task-assignee"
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

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Creating...' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
