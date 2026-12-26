const { Pool } = require("pg");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.on("error", (err) => console.error("Database error:", err.message));

const initDb = () =>
    pool.query(`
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
    `);

module.exports = { pool, initDb };