const { Pool } = require("pg");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.on("error", (err) => console.error("Database error:", err.message));

const initDb = () =>
    pool.query(`
        -- if two servers start together, one waits for the other
        SELECT pg_advisory_xact_lock(5001);

        CREATE TABLE IF NOT EXISTS rooms (
            id          TEXT PRIMARY KEY,
            code        TEXT NOT NULL DEFAULT '',
            created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS room_versions (
            id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            room_id     TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
            code        TEXT NOT NULL,
            label       TEXT NOT NULL,
            created_by  TEXT,
            created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        -- the Yjs document, stored as binary
        ALTER TABLE rooms ADD COLUMN IF NOT EXISTS ydoc BYTEA;

        CREATE INDEX IF NOT EXISTS room_versions_room_idx
            ON room_versions (room_id, id DESC);

        CREATE TABLE IF NOT EXISTS users (
            id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            github_id   BIGINT NOT NULL UNIQUE,
            username    TEXT NOT NULL,
            avatar_url  TEXT,
            created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token_hash  TEXT PRIMARY KEY,
            user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
            expires_at  TIMESTAMPTZ NOT NULL
        );
    `);

module.exports = { pool, initDb };