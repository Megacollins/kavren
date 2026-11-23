// Postgres access. DATABASE_URL -> a real server via `pg` (production, e.g. Neon).
// Otherwise PGlite: Postgres compiled to WASM, persisted under DATA_DIR (default ./data), or in memory
// when DATA_DIR=memory (tests). The same SQL runs on both.

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

const SCHEMA = `
create table if not exists users (
  id text primary key,
  name text not null,
  avatar text not null,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);
create table if not exists ratings (
  user_id text not null references users(id),
  game text not null,
  rating integer not null default 1200,
  games integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  primary key (user_id, game)
);
create table if not exists matches (
  id text primary key,
  game text not null,
  config jsonb not null,
  rated boolean not null,
  players jsonb not null,
  actions jsonb not null,
  seed text not null,
  seed_hash text not null,
  winners jsonb not null,
  reason text not null,
  started_at timestamptz not null,
  ended_at timestamptz not null default now()
);
create index if not exists matches_game_idx on matches (game, ended_at desc);
`;

export async function openDb(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  let db: Db;
  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: url, max: 5 });
    db = {
      query: async (sql, params = []) => (await pool.query(sql, params)).rows,
      close: () => pool.end(),
    };
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    const dir = process.env.DATA_DIR ?? './data';
    const lite = dir === 'memory' ? new PGlite() : new PGlite(dir);
    db = {
      query: async (sql, params = []) => (await lite.query(sql, params)).rows as never[],
      close: () => lite.close(),
    };
  }
  for (const stmt of SCHEMA.split(';').map((s) => s.trim()).filter(Boolean)) await db.query(stmt);
  return db;
}
