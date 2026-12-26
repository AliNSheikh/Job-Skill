// Tiny key-value store. Uses Postgres when DATABASE_URL is set (needed on
// serverless hosts like Vercel), otherwise a JSON file (good for a VPS,
// Docker with a volume, or local use).
import fs from 'node:fs/promises';
import path from 'node:path';

const DEFAULTS = {
  profile: {},
  criteria: {},
  answers: [],
  jobs: [],
  status: {},
};

class FileStore {
  constructor(file) { this.file = file; this.cache = null; this.queue = Promise.resolve(); }
  async load() {
    if (this.cache) return this.cache;
    try { this.cache = JSON.parse(await fs.readFile(this.file, 'utf8')); }
    catch { this.cache = structuredClone(DEFAULTS); }
    return this.cache;
  }
  async get(key) { const db = await this.load(); return db[key] ?? structuredClone(DEFAULTS[key]); }
  async set(key, value) {
    const db = await this.load();
    db[key] = value;
    this.queue = this.queue.then(async () => {
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(db, null, 2));
      await fs.rename(tmp, this.file);
    });
    await this.queue;
    return value;
  }
}

class PgStore {
  constructor(url) { this.url = url; this.pool = null; }
  async init() {
    if (this.pool) return;
    const { default: pg } = await import('pg');
    this.pool = new pg.Pool({ connectionString: this.url, ssl: /localhost|127\.0\.0\.1/.test(this.url) ? false : { rejectUnauthorized: false }, max: 3 });
    await this.pool.query('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v JSONB NOT NULL, updated_at TIMESTAMPTZ DEFAULT now())');
  }
  async get(key) {
    await this.init();
    const r = await this.pool.query('SELECT v FROM kv WHERE k = $1', [key]);
    return r.rows[0] ? r.rows[0].v : structuredClone(DEFAULTS[key]);
  }
  async set(key, value) {
    await this.init();
    await this.pool.query('INSERT INTO kv (k, v, updated_at) VALUES ($1, $2, now()) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v, updated_at = now()', [key, JSON.stringify(value)]);
    return value;
  }
}

export function createStore(env = process.env) {
  if (env.DATABASE_URL) return new PgStore(env.DATABASE_URL);
  return new FileStore(env.DATA_FILE || path.resolve(process.cwd(), 'data', 'db.json'));
}
