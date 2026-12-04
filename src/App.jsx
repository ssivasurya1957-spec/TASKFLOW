import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  Kanban,
  List as ListIcon,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Sun,
  Users,
  CheckCircle2,
  Clock3,
  AlertTriangle,
  Layers,
  X,
} from 'lucide-react';
import {
  api,
  getStoredToken,
  isStaticMode,
  setStoredToken,
  STATUS_META,
  PRIORITY_META,
} from './api';
import { subscribeLocalRealtime } from './localStore';
import { AuthScreen } from './components/AuthScreen';
import { BoardView } from './components/BoardView';
import { ListView } from './components/ListView';
import { TaskModal } from './components/TaskModal';
import { TaskDrawer } from './components/TaskDrawer';

export default function App() {
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [viewMode, setViewMode] = useState('board');
  const [navFilter, setNavFilter] = useState('all'); // 'all' | 'mine' | 'assigned' | 'done'
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [wsState, setWsState] = useState('disconnected'); // 'connected' | 'connecting' | 'disconnected'
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createDefaultStatus, setCreateDefaultStatus] = useState('todo');
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [theme, setTheme] = useState(() => localStorage.getItem('taskflow_theme') || 'light');

  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('taskflow_theme', theme);
  }, [theme]);

  const pushToast = useCallback((message) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    const [tasksRes, usersRes] = await Promise.all([api.getTasks(), api.getUsers()]);
    setTasks(tasksRes.tasks || []);
    setUsers(usersRes.users || []);
  }, []);

  useEffect(() => {
    let active = true;
    api
      .getMe()
      .then((res) => {
        if (!active) return;
        setUser(res.user);
      })
      .catch(() => {
        if (!active) return;
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    loadWorkspaceData().catch((err) => pushToast(err.message));
  }, [user, loadWorkspaceData, pushToast]);

  // Real-time synchronization (WebSocket with Node backend, BroadcastChannel in static mode)
  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    let cleanupLocal = null;

    function handleRealtimePayload(payload) {
      if (payload.type === 'task:created' && payload.task) {
        setTasks((prev) => {
          if (prev.some((t) => t.id === payload.task.id)) {
            return prev.map((t) => (t.id === payload.task.id ? payload.task : t));
          }
          return [payload.task, ...prev];
        });
        if (payload.actorId !== user.id) {
          pushToast(`New task: "${payload.task.title}"`);
        }
      } else if (payload.type === 'task:updated' && payload.task) {
        setTasks((prev) => {
          const exists = prev.some((t) => t.id === payload.task.id);
          if (!exists) return [payload.task, ...prev];
          return prev.map((t) => (t.id === payload.task.id ? payload.task : t));
        });
        if (payload.actorId !== user.id) {
          pushToast(`Updated: "${payload.task.title}"`);
        }
      } else if (payload.type === 'task:deleted' && payload.task) {
        setTasks((prev) => prev.filter((t) => t.id !== payload.task.id));
        setSelectedTaskId((curr) => (curr === payload.task.id ? null : curr));
        if (payload.actorId !== user.id) {
          pushToast(`Removed: "${payload.task.title}"`);
        }
      }
    }

    function connectWs() {
      if (cancelled) return;
      setWsState('connecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = getStoredToken();
      const qs = token ? `?token=${encodeURIComponent(token)}` : '';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws${qs}`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!cancelled) setWsState('connected');
      };

      ws.onmessage = (event) => {
        try {
          handleRealtimePayload(JSON.parse(event.data));
        } catch {
          // Ignore invalid payloads
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setWsState('disconnected');
        reconnectTimerRef.current = setTimeout(connectWs, 2000);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    isStaticMode().then((staticHost) => {
      if (cancelled) return;
      if (staticHost) {
        setWsState('connected');
        cleanupLocal = subscribeLocalRealtime(user, handleRealtimePayload);
      } else {
        connectWs();
      }
    });

    return () => {
      cancelled = true;
      clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
      cleanupLocal?.();
    };
  }, [user, pushToast]);

  const handleAuthenticated = (authedUser, token) => {
    setStoredToken(token);
    setUser(authedUser);
  };

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setStoredToken(null);
    setUser(null);
    setTasks([]);
    setSelectedTaskId(null);
    wsRef.current?.close();
  };

  const handleCreateTask = async (payload) => {
    const res = await api.createTask(payload);
    setTasks((prev) => {
      if (prev.some((t) => t.id === res.task.id)) return prev;
      return [res.task, ...prev];
    });
    pushToast(`Created "${res.task.title}"`);
  };

  const handleUpdateTask = async (taskId, payload) => {
    const res = await api.updateTask(taskId, payload);
    setTasks((prev) => prev.map((t) => (t.id === res.task.id ? res.task : t)));
    return res.task;
  };

  const handleStatusChange = async (taskId, nextStatus) => {
    const current = tasks.find((t) => t.id === taskId);
    if (!current || current.status === nextStatus) return;

    // Optimistic update, rolled back on server rejection
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: nextStatus } : t)));
    try {
      const updated = await handleUpdateTask(taskId, { status: nextStatus });
      pushToast(`Moved "${updated.title}" to ${STATUS_META[nextStatus].label}`);
    } catch (err) {
      setTasks((prev) => prev.map((t) => (t.id === taskId ? current : t)));
      pushToast(err.message);
    }
  };

  const handleDeleteTask = async (taskId) => {
    await api.deleteTask(taskId);
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    pushToast('Task deleted');
  };

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (navFilter === 'mine' && task.owner_id !== user?.id) return false;
      if (navFilter === 'assigned' && task.assignee_id !== user?.id) return false;
      if (navFilter === 'done' && task.status !== 'done') return false;
      if (statusFilter !== 'all' && task.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && task.priority !== priorityFilter) return false;
      if (q) {
        const hay = `${task.title} ${task.description || ''} ${task.category || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, navFilter, statusFilter, priorityFilter, searchQuery, user]);

  const stats = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === 'done').length;
    const inProgress = tasks.filter((t) => t.status === 'in_progress' || t.status === 'review').length;
    const today = new Date().toISOString().slice(0, 10);
    const overdue = tasks.filter((t) => t.due_date && t.due_date < today && t.status !== 'done').length;
    const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, inProgress, overdue, rate };
  }, [tasks]);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) || null,
    [tasks, selectedTaskId]
  );

  if (authChecking) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>
        Loading TaskFlow workspace...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const navItems = [
    { id: 'all', label: 'All Accessible', count: tasks.length, icon: Layers },
    {
      id: 'mine',
      label: 'Created by Me',
      count: tasks.filter((t) => t.owner_id === user.id).length,
      icon: CheckSquare,
    },
    {
      id: 'assigned',
      label: 'Assigned to Me',
      count: tasks.filter((t) => t.assignee_id === user.id).length,
      icon: Users,
    },
    {
      id: 'done',
      label: 'Completed',
      count: tasks.filter((t) => t.status === 'done').length,
      icon: CheckCircle2,
    },
  ];

  return (
    <div className="app-shell">
      <div
        className={`sidebar-overlay ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-top">
          <div className="brand-row">
            <div className="brand-logo">
              <span className="brand-icon">
                <CheckSquare size={18} />
              </span>
              TaskFlow
            </div>
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              aria-label="Close navigation"
              onClick={() => setSidebarOpen(false)}
            >
              <X size={18} />
            </button>
          </div>

          <div>
            <div className="nav-section-label">Workspace</div>
            <nav className="nav-list" aria-label="Task filters">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item ${navFilter === item.id ? 'active' : ''}`}
                    onClick={() => {
                      setNavFilter(item.id);
                      setSidebarOpen(false);
                    }}
                  >
                    <span className="nav-item-left">
                      <Icon size={16} />
                      {item.label}
                    </span>
                    <span className="nav-count">{item.count}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div>
            <div className="nav-section-label">Team ({users.length})</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 8px' }}>
              {users.slice(0, 6).map((member) => (
                <div
                  key={member.id}
                  style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: '0.82rem' }}
                >
                  <span
                    className="avatar"
                    style={{
                      width: 24,
                      height: 24,
                      fontSize: '0.7rem',
                      background: member.avatar_color || '#4f46e5',
                    }}
                  >
                    {member.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {member.name}
                  </span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-faint)', textTransform: 'capitalize' }}>
                    {member.role}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="user-card">
          <div className="user-card-meta">
            <span
              className="avatar"
              style={{
                width: 34,
                height: 34,
                fontSize: '0.82rem',
                background: user.avatar_color || '#4f46e5',
              }}
            >
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <div className="user-card-text">
              <div className="user-card-name">{user.name}</div>
              <div className="user-card-role">{user.role}</div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ minHeight: 34, padding: '0 8px' }}
            title="Sign out"
            aria-label="Sign out"
            onClick={handleLogout}
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              aria-label="Open navigation menu"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={18} />
            </button>

            <div className="search-box">
              <Search size={16} />
              <input
                type="search"
                className="search-input"
                aria-label="Search tasks"
                placeholder="Search tasks by title, description, or category..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          <div className="topbar-right">
            <div className="ws-pill" title={`WebSocket status: ${wsState}`}>
              <span className={`ws-dot ${wsState}`} />
              <span className="ws-label-text">
                {wsState === 'connected'
                  ? 'Live Sync'
                  : wsState === 'connecting'
                    ? 'Connecting'
                    : 'Offline'}
              </span>
            </div>

            <button
              type="button"
              className="icon-btn"
              aria-label="Toggle color theme"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            >
              {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
            </button>

            <button
              type="button"
              className="btn btn-primary desktop-new-btn"
              onClick={() => {
                setCreateDefaultStatus('todo');
                setShowCreateModal(true);
              }}
            >
              <Plus size={16} />
              New Task
            </button>
          </div>
        </header>

        <main className="workspace-content">
          <div className="page-header">
            <div>
              <h1>
                {navItems.find((i) => i.id === navFilter)?.label || 'Tasks'}
              </h1>
              <p>
                Signed in as <strong>{user.name}</strong> ({user.role}) ·{' '}
                {user.role === 'admin'
                  ? 'Full workspace visibility'
                  : 'Showing tasks you created or are assigned to'}
              </p>
            </div>

            <div className="filter-bar">
              <select
                className="filter-select"
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All Statuses</option>
                {Object.entries(STATUS_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>

              <select
                className="filter-select"
                aria-label="Filter by priority"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
              >
                <option value="all">All Priorities</option>
                {Object.entries(PRIORITY_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>

              <div className="view-switcher" role="group" aria-label="View mode">
                <button
                  type="button"
                  className={viewMode === 'board' ? 'active' : ''}
                  onClick={() => setViewMode('board')}
                >
                  <Kanban size={15} />
                  Board
                </button>
                <button
                  type="button"
                  className={viewMode === 'list' ? 'active' : ''}
                  onClick={() => setViewMode('list')}
                >
                  <ListIcon size={15} />
                  List
                </button>
              </div>
            </div>
          </div>

          <section className="stats-grid" aria-label="Task metrics">
            <div className="stat-card">
              <div className="stat-label">
                Total Tasks <Layers size={15} />
              </div>
              <div className="stat-value">{stats.total}</div>
              <div className="stat-sub">Visible in current role scope</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">
                Active Work <Clock3 size={15} />
              </div>
              <div className="stat-value">{stats.inProgress}</div>
              <div className="stat-sub">In progress &amp; review</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">
                Completion Rate <CheckCircle2 size={15} />
              </div>
              <div className="stat-value">{stats.rate}%</div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${stats.rate}%` }} />
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-label">
                Overdue <AlertTriangle size={15} />
              </div>
              <div className="stat-value" style={{ color: stats.overdue > 0 ? 'var(--danger)' : undefined }}>
                {stats.overdue}
              </div>
              <div className="stat-sub">Past due date &amp; open</div>
            </div>
          </section>

          {viewMode === 'board' ? (
            <BoardView
              tasks={filteredTasks}
              onSelectTask={(t) => setSelectedTaskId(t.id)}
              onStatusChange={handleStatusChange}
              onAddWithStatus={(status) => {
                setCreateDefaultStatus(status);
                setShowCreateModal(true);
              }}
            />
          ) : (
            <ListView
              tasks={filteredTasks}
              onSelectTask={(t) => setSelectedTaskId(t.id)}
              onStatusChange={handleStatusChange}
            />
          )}
        </main>
      </div>

      <button
        type="button"
        className="btn btn-primary mobile-fab"
        aria-label="Create new task"
        onClick={() => {
          setCreateDefaultStatus('todo');
          setShowCreateModal(true);
        }}
      >
        <Plus size={18} />
        New Task
      </button>

      {showCreateModal && (
        <TaskModal
          users={users}
          currentUser={user}
          initialStatus={createDefaultStatus}
          onClose={() => setShowCreateModal(false)}
          onCreate={handleCreateTask}
        />
      )}

      {selectedTask && (
        <TaskDrawer
          task={selectedTask}
          users={users}
          currentUser={user}
          onClose={() => setSelectedTaskId(null)}
          onUpdate={handleUpdateTask}
          onDelete={handleDeleteTask}
        />
      )}

      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((toast) => (
            <div key={toast.id} className="toast">
              {toast.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
