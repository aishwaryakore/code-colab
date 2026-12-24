const { pool } = require("./db");

const SAVE_DELAY = 2000; // save at most once every 2 seconds per room
const rooms = new Map(); // roomId -> { code, dirty, timer }
const loading = new Map(); // roomId -> promise, so a room is only loaded once

// Get a room from memory, or load it from the database (creating it if new)
const loadRoom = (roomId) => {
    if (rooms.has(roomId)) return Promise.resolve(rooms.get(roomId));
    if (loading.has(roomId)) return loading.get(roomId);

    const promise = pool
        .query(
            `INSERT INTO rooms (id) VALUES ($1)
             ON CONFLICT (id) DO UPDATE SET id = EXCLUDED.id
             RETURNING code`,
            [roomId]
        )
        .then(({ rows }) => {
            const room = { code: rows[0].code, dirty: false, timer: null };
            rooms.set(roomId, room);
            return room;
        })
        .finally(() => loading.delete(roomId));

    loading.set(roomId, promise);
    return promise;
};

const getCode = (roomId) => rooms.get(roomId)?.code ?? "";

const saveRoom = async (roomId) => {
    const room = rooms.get(roomId);
    if (!room || !room.dirty) return;

    clearTimeout(room.timer);
    room.timer = null;
    room.dirty = false;
    try {
        await pool.query(
            "UPDATE rooms SET code = $2, updated_at = now() WHERE id = $1",
            [roomId, room.code]
        );
    } catch (err) {
        room.dirty = true;
        scheduleSave(roomId, room); // try again shortly
        throw err;
    }
};

const scheduleSave = (roomId, room) => {
    if (room.timer) return;
    room.timer = setTimeout(() => {
        room.timer = null;
        saveRoom(roomId).catch((err) => console.error("Save failed:", err.message));
    }, SAVE_DELAY);
};

const updateCode = (roomId, code) => {
    const room = rooms.get(roomId);
    if (!room) return;
    room.code = code;
    room.dirty = true;
    scheduleSave(roomId, room);
};

// Returns false when there is nothing new to save
const saveVersion = async (roomId, label, createdBy) => {
    const code = getCode(roomId);
    if (!code.trim()) return false;

    const { rowCount } = await pool.query(
        `INSERT INTO room_versions (room_id, code, label, created_by)
         SELECT $1::text, $2::text, $3::text, $4::text
         WHERE $2::text IS DISTINCT FROM (
             SELECT code FROM room_versions
             WHERE room_id = $1::text ORDER BY id DESC LIMIT 1
         )`,
        [roomId, code, label, createdBy]
    );
    return rowCount > 0;
};

const listVersions = async (roomId) => {
    const { rows } = await pool.query(
        `SELECT id, label, created_by, created_at FROM room_versions
         WHERE room_id = $1 ORDER BY id DESC LIMIT 50`,
        [roomId]
    );
    return rows;
};

const restoreVersion = async (roomId, versionId) => {
    const { rows } = await pool.query(
        "SELECT code FROM room_versions WHERE id = $1 AND room_id = $2",
        [versionId, roomId]
    );
    if (!rows.length) throw new Error("Version not found");

    updateCode(roomId, rows[0].code);
    return rows[0].code;
};

// Called when the last person leaves
const closeRoom = async (roomId, username, isEmpty) => {
    await saveRoom(roomId);
    if (isEmpty() && !rooms.get(roomId)?.dirty) rooms.delete(roomId);
};

const saveAllRooms = () => Promise.allSettled([...rooms.keys()].map(saveRoom));

module.exports = {
    loadRoom,
    getCode,
    updateCode,
    saveVersion,
    listVersions,
    restoreVersion,
    closeRoom,
    saveAllRooms,
};