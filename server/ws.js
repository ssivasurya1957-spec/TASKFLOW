import { WebSocketServer } from 'ws';
import { parseCookies, verifyToken } from './auth.js';

export function createRealtimeHub({ server, db, config }) {
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Set();

  server.on('upgrade', (req, socket, head) => {
    let url;
    try {
      url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    } catch {
      socket.destroy();
      return;
    }

    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    const cookies = parseCookies(req.headers.cookie);
    const token = url.searchParams.get('token') || cookies[config.cookieName];
    const payload = verifyToken(token, config.jwtSecret);

    if (!payload?.sub) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const user = db
      .prepare('SELECT id, name, email, role FROM users WHERE id = ?')
      .get(payload.sub);

    if (!user) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, user);
    });
  });

  wss.on('connection', (ws, user) => {
    const client = {
      ws,
      userId: user.id,
      role: user.role,
      userName: user.name,
      isAlive: true,
    };
    clients.add(client);

    ws.send(
      JSON.stringify({
        type: 'connection:ready',
        userId: user.id,
        connectedClients: clients.size,
      })
    );

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      clients.delete(client);
    });
  });

  const heartbeat = setInterval(() => {
    for (const client of clients) {
      if (!client.isAlive) {
        client.ws.terminate();
        clients.delete(client);
        continue;
      }
      client.isAlive = false;
      client.ws.ping();
    }
  }, 30000);
  heartbeat.unref?.();

  function broadcastTaskEvent(eventType, task, actorId, extraAudienceIds = []) {
    const message = JSON.stringify({
      type: eventType,
      task,
      actorId,
      ts: new Date().toISOString(),
    });

    const audience = new Set(
      [task?.owner_id, task?.assignee_id, ...extraAudienceIds].filter(Boolean)
    );

    for (const client of clients) {
      if (client.ws.readyState !== 1) continue;
      const authorized = client.role === 'admin' || audience.has(client.userId);
      if (authorized) {
        client.ws.send(message);
      }
    }
  }

  function close() {
    clearInterval(heartbeat);
    for (const client of clients) {
      client.ws.close();
    }
    wss.close();
  }

  return {
    broadcastTaskEvent,
    getClientCount: () => clients.size,
    close,
  };
}
