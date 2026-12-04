import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

// Deterministic fallback only for local dev when JWT_SECRET isn't provided,
// or random secret per run if explicitly requested. Using a stable local fallback
// keeps existing browser cookies valid across --watch restarts in dev.
const DEV_FALLBACK_SECRET = crypto
  .createHash('sha256')
  .update(`taskflow-local-dev-${ROOT_DIR}`)
  .digest('hex');

export function getConfig(overrides = {}) {
  return {
    port: Number(overrides.port ?? process.env.PORT ?? 3000),
    jwtSecret: overrides.jwtSecret ?? process.env.JWT_SECRET ?? DEV_FALLBACK_SECRET,
    dbPath: overrides.dbPath ?? process.env.DB_PATH ?? path.join(ROOT_DIR, 'data', 'taskflow.db'),
    clientDist: overrides.clientDist ?? path.join(ROOT_DIR, 'dist'),
    cookieName: 'taskflow_token',
    tokenTtlSeconds: 60 * 60 * 24 * 7,
    seedDemo: overrides.seedDemo ?? true,
  };
}
