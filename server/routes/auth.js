import crypto from 'node:crypto';
import express from 'express';
import { hashPassword, verifyPassword } from '../db.js';
import { sanitizeUser, signToken } from '../auth.js';

const AVATAR_COLORS = ['#4f46e5', '#0d9488', '#d97706', '#e11d48', '#7c3aed', '#0284c7'];

function setAuthCookie(res, token, config) {
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: config.tokenTtlSeconds * 1000,
  });
}

export function createAuthRouter({ db, config, requireAuth }) {
  const router = express.Router();

  router.post('/register', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2 || name.length > 80) {
      return res.status(400).json({ error: 'Name must be between 2 and 80 characters' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
    const passwordHash = hashPassword(password);

    // Public self-registration always assigns 'member' role to prevent privilege escalation
    db.prepare(`
      INSERT INTO users (id, name, email, password_hash, role, avatar_color, created_at)
      VALUES (?, ?, ?, ?, 'member', ?, ?)
    `).run(id, name, email, passwordHash, color, createdAt);

    const user = db
      .prepare('SELECT id, name, email, role, avatar_color, created_at FROM users WHERE id = ?')
      .get(id);

    const token = signToken({ sub: user.id, role: user.role }, config.jwtSecret, config.tokenTtlSeconds);
    setAuthCookie(res, token, config);

    return res.status(201).json({
      user: sanitizeUser(user),
      token,
    });
  });

  router.post('/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = signToken({ sub: user.id, role: user.role }, config.jwtSecret, config.tokenTtlSeconds);
    setAuthCookie(res, token, config);

    return res.json({
      user: sanitizeUser(user),
      token,
    });
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(config.cookieName, { path: '/' });
    return res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req, res) => {
    return res.json({ user: sanitizeUser(req.user) });
  });

  return router;
}
