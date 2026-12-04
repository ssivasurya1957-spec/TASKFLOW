import React from 'react';
import { Calendar } from 'lucide-react';
import { PRIORITY_META, STATUS_META, STATUS_ORDER } from '../api';

function isOverdue(task) {
  if (!task.due_date || task.status === 'done') return false;
  return task.due_date < new Date().toISOString().slice(0, 10);
}

export function ListView({ tasks, onSelectTask, onStatusChange }) {
  if (tasks.length === 0) {
    return (
      <div className="empty-column" style={{ background: 'var(--bg-elevated)', padding: 40 }}>
        No matching tasks found. Adjust your filters or create a new task.
      </div>
    );
  }

  return (
    <div className="list-table-wrap">
      <table className="list-table">
        <thead>
          <tr>
            <th>Task</th>
            <th>Status</th>
            <th>Priority</th>
            <th>Category</th>
            <th>Assignee</th>
            <th>Due Date</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => {
            const prio = PRIORITY_META[task.priority] || PRIORITY_META.medium;
            const overdue = isOverdue(task);
            return (
              <tr key={task.id} onClick={() => onSelectTask(task)}>
                <td>
                  <div style={{ fontWeight: 600 }}>{task.title}</div>
                  {task.description && (
                    <div
                      style={{
                        fontSize: '0.78rem',
                        color: 'var(--text-faint)',
                        maxWidth: 340,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {task.description}
                    </div>
                  )}
                </td>
                <td onClick={(e) => e.stopPropagation()}>
                  <select
                    className="quick-status-select"
                    aria-label={`Change status for ${task.title}`}
                    value={task.status}
                    onChange={(e) => onStatusChange(task.id, e.target.value)}
                  >
                    {STATUS_ORDER.map((key) => (
                      <option key={key} value={key}>
                        {STATUS_META[key].label}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <span className="badge" style={{ color: prio.color, background: prio.bg }}>
                    {prio.label}
                  </span>
                </td>
                <td>
                  <span className="task-category">{task.category}</span>
                </td>
                <td>
                  {task.assignee_name ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <span
                        className="avatar"
                        style={{
                          width: 22,
                          height: 22,
                          fontSize: '0.68rem',
                          background: task.assignee_color || '#4f46e5',
                        }}
                      >
                        {task.assignee_name.slice(0, 1).toUpperCase()}
                      </span>
                      {task.assignee_name}
                    </span>
                  ) : (
                    <span style={{ color: 'var(--text-faint)' }}>Unassigned</span>
                  )}
                </td>
                <td>
                  {task.due_date ? (
                    <span className={`task-due ${overdue ? 'overdue' : ''}`}>
                      <Calendar size={12} />
                      {task.due_date}
                    </span>
                  ) : (
                    <span style={{ color: 'var(--text-faint)' }}>—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
