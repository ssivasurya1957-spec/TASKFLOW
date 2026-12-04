import React, { useState } from 'react';
import { CheckSquare, ShieldCheck, Zap, Smartphone, Loader2 } from 'lucide-react';
import { api } from '../api';

export function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.register({ name, email, password });
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function quickLogin(demoEmail, demoPassword) {
    setError('');
    setSubmitting(true);
    try {
      const res = await api.login({ email: demoEmail, password: demoPassword });
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <section className="auth-showcase" aria-hidden="true">
        <div className="auth-brand">
          <span className="auth-brand-mark">
            <CheckSquare size={18} />
          </span>
          TaskFlow
        </div>

        <div className="auth-hero">
          <h1>Ship work faster with real-time task clarity.</h1>
          <p>
            Create, assign, and track every deliverable across Kanban boards and structured lists
            with instant WebSocket synchronization and role-based access control.
          </p>

          <div className="auth-features">
            <div className="auth-feature-item">
              <Zap size={18} />
              <div>
                <strong>Live WebSocket Sync</strong>
                <span>Changes propagate across connected sessions in milliseconds.</span>
              </div>
            </div>
            <div className="auth-feature-item">
              <ShieldCheck size={18} />
              <div>
                <strong>Role-Based Authorization</strong>
                <span>Members manage their own &amp; assigned work; admins oversee all tasks.</span>
              </div>
            </div>
            <div className="auth-feature-item">
              <Smartphone size={18} />
              <div>
                <strong>Web &amp; Mobile Ready</strong>
                <span>Responsive board columns, slide-over drawers, and quick status controls.</span>
              </div>
            </div>
          </div>
        </div>

        <div style={{ fontSize: '0.8rem', color: 'rgba(248,250,252,0.6)' }}>
          TaskFlow Workspace · SQLite + WebSockets + Express
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <div style={{ marginBottom: 20 }}>
            <div className="brand-logo" style={{ marginBottom: 8 }}>
              <span className="brand-icon">
                <CheckSquare size={18} />
              </span>
              TaskFlow
            </div>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              {mode === 'login'
                ? 'Sign in to access your tasks and live workspace.'
                : 'Create a member account to start tracking tasks.'}
            </p>
          </div>

          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => {
                setMode('login');
                setError('');
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
              onClick={() => {
                setMode('register');
                setError('');
              }}
            >
              Create Account
            </button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}

            {mode === 'register' && (
              <div className="field">
                <label htmlFor="auth-name">Full Name</label>
                <input
                  id="auth-name"
                  className="input"
                  type="text"
                  required
                  minLength={2}
                  placeholder="Alex Morgan"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="auth-email">Email Address</label>
              <input
                id="auth-email"
                className="input"
                type="email"
                required
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                className="input"
                type="password"
                required
                minLength={8}
                placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button className="btn btn-primary" type="submit" disabled={submitting}>
              {submitting && <Loader2 size={16} className="spin" />}
              {mode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          <div className="demo-divider">Instant Demo Access</div>
          <div className="demo-buttons">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              onClick={() => quickLogin('demo@taskflow.app', 'DemoPass123!')}
            >
              Demo Member
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              onClick={() => quickLogin('admin@taskflow.app', 'AdminPass123!')}
            >
              Demo Admin
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
