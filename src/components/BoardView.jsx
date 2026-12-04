import React, { useState } from 'react';
import { Calendar, Plus } from 'lucide-react';
import { PRIORITY_META, STATUS_META, STATUS_ORDER } from '../api';

function isOverdue(task) {
  if (!task.due_date || task.status === 'done') return false;
  const today = new Date().toISOString().slice(0, 10);
  return task.due_date < today;
}

export function BoardView({ tasks, onSelectTask, onStatusChange, onAddWithStatus }) {
  const [dragOverCol, setDragOverCol] = useState(null);

  return (
    <div className="board-grid">
      {STATUS_ORDER.map((statusKey) => {
        const meta = STATUS_META[statusKey];
        const colTasks = tasks.filter((t) => t.status === statusKey);

        return (
          <section
            key={statusKey}
            className={`board-column ${dragOverCol === statusKey ? 'drag-over' : ''}`}
            aria-label={`${meta.label} column`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverCol(statusKey);
            }}
            onDragLeave={() => setDragOverCol((curr) => (curr === statusKey ? null : curr))}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverCol(null);
              const taskId = e.dataTransfer.getData('text/plain');
              if (taskId) {
                onStatusChange(taskId, statusKey);
              }
            }}
          >
            <div className="column-header">
              <div className="column-title">
                <span className="column-dot" style={{ background: meta.color }} />
                {meta.label}
                <span className="column-count">{colTasks.length}</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ minHeight: 30, padding: '0 6px' }}
                title={`Add task to ${meta.label}`}
                aria-label={`Add task to ${meta.label}`}
                onClick={() => onAddWithStatus(statusKey)}
              >
                <Plus size={15} />
              </button>
            </div>

            {colTasks.length === 0 ? (
              <div className="empty-column">No tasks in {meta.label}</div>
            ) : (
              colTasks.map((task) => {
                const prio = PRIORITY_META[task.priority] || PRIORITY_META.medium;
                const overdue = isOverdue(task);
                return (
                  <article
                    key={task.id}
                    className="task-card"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', task.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onClick={() => onSelectTask(task)}
                  >
                    <div className="task-card-top">
                      <span className="task-category">{task.category}</span>
                      <span className="badge" style={{ color: prio.color, background: prio.bg }}>
                        {prio.label}
                      </span>
                    </div>

                    <h3 className="task-title">{task.title}</h3>
                    {task.description && <p className="task-desc">{task.description}</p>}

                    <div className="task-card-footer">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {task.assignee_name ? (
                          <span
                            className="avatar"
                            title={`Assigned to ${task.assignee_name}`}
                            style={{
                              width: 24,
                              height: 24,
                              fontSize: '0.7rem',
                              background: task.assignee_color || '#4f46e5',
                            }}
                          >
                            {task.assignee_name
                              .split(' ')
                              .map((p) => p[0])
                              .slice(0, 2)
                              .join('')
                              .toUpperCase()}
                          </span>
                        ) : (
                          <span style={{ fontSize: '0.73rem', color: 'var(--text-faint)' }}>
                            Unassigned
                          </span>
                        )}

                        {task.due_date && (
                          <span className={`task-due ${overdue ? 'overdue' : ''}`}>
                            <Calendar size={12} />
                            {task.due_date}
                          </span>
                        )}
                      </div>

                      <select
                        className="quick-status-select"
                        aria-label={`Change status for ${task.title}`}
                        value={task.status}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => onStatusChange(task.id, e.target.value)}
                      >
                        {STATUS_ORDER.map((key) => (
                          <option key={key} value={key}>
                            {STATUS_META[key].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        );
      })}
    </div>
  );
}
