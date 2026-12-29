// Who may do what in which room. Every permission question is answered here.
const crypto = require("node:crypto");
const { pool } = require("./db");

const INVITE_DAYS = 7;

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("base64url");

// The room's settings, and everyone who has been given access
const getRoom = async (roomId) => {
    const room = await pool.query("SELECT name, is_private FROM rooms WHERE id = $1", [roomId]);
    if (!room.rowCount) return null;
    const members = await pool.query(
        `SELECT users.id, users.username, users.avatar_url AS "avatarUrl", room_members.role
         FROM room_members JOIN users ON users.id = room_members.user_id
         WHERE room_id = $1 ORDER BY room_members.joined_at, users.id`,
        [roomId]
    );
    const { name, is_private: isPrivate } = room.rows[0];
    return { name, isPrivate, members: members.rows };
};

// "owner", "editor", "viewer", or null for no access
const getRole = (room, user) => {
    const role = room.members.find((member) => member.id === user?.id)?.role || null;
    if (room.isPrivate) return role;
    return role === "owner" ? "owner" : "editor"; // anyone can edit a public room
};

// Creates the room if it doesn't exist yet. A signed-in creator becomes its owner.
const createRoom = (roomId, user, name = null, isPrivate = false) =>
    pool.query(
        `WITH created AS (
             INSERT INTO rooms (id, name, is_private) VALUES ($1, $2, $3)
             ON CONFLICT (id) DO NOTHING RETURNING id
         )
         INSERT INTO room_members (room_id, user_id, role)
         SELECT id, $4::bigint, 'owner' FROM created WHERE $4::bigint IS NOT NULL`,
        [roomId, name, isPrivate, user?.id ?? null]
    );

const listRooms = async (user) => {
    const { rows } = await pool.query(
        `SELECT rooms.id, rooms.name, rooms.is_private AS "isPrivate", room_members.role,
                rooms.updated_at AS "updatedAt"
         FROM room_members JOIN rooms ON rooms.id = room_members.room_id
         WHERE room_members.user_id = $1
         ORDER BY rooms.updated_at DESC LIMIT 100`,
        [user.id]
    );
    return rows;
};

const updateRoom = (roomId, { name, isPrivate }) =>
    pool.query(
        `UPDATE rooms SET name = COALESCE($2, name), is_private = COALESCE($3, is_private)
         WHERE id = $1`,
        [roomId, name ?? null, isPrivate ?? null]
    );

// The owner's own row can't be changed or removed
const setMemberRole = async (roomId, userId, role) => {
    const { rowCount } = await pool.query(
        `UPDATE room_members SET role = $3
         WHERE room_id = $1 AND user_id = $2 AND role <> 'owner'`,
        [roomId, userId, role]
    );
    return rowCount > 0;
};

const removeMember = async (roomId, userId) => {
    const { rowCount } = await pool.query(
        "DELETE FROM room_members WHERE room_id = $1 AND user_id = $2 AND role <> 'owner'",
        [roomId, userId]
    );
    return rowCount > 0;
};

// Like sessions, only a hash of the link's secret is stored
const createInvite = async (roomId, user, role) => {
    const token = crypto.randomBytes(32).toString("base64url");
    await pool.query("DELETE FROM room_invites WHERE expires_at < now()");
    await pool.query(
        `INSERT INTO room_invites (token_hash, room_id, role, created_by, expires_at)
         VALUES ($1, $2, $3, $4, now() + make_interval(days => $5))`,
        [hashToken(token), roomId, role, user.id, INVITE_DAYS]
    );
    return token;
};

const listInvites = async (roomId) => {
    const { rows } = await pool.query(
        `SELECT id, role, expires_at AS "expiresAt" FROM room_invites
         WHERE room_id = $1 AND expires_at > now() ORDER BY id`,
        [roomId]
    );
    return rows;
};

const cancelInvite = async (roomId, inviteId) => {
    const { rowCount } = await pool.query(
        "DELETE FROM room_invites WHERE id = $1 AND room_id = $2",
        [inviteId, roomId]
    );
    return rowCount > 0;
};

// Returns the room's ID, or null if the link doesn't work any more.
// A link can turn a viewer into an editor, but never lowers someone's role.
const acceptInvite = async (token, user) => {
    const { rows } = await pool.query(
        `INSERT INTO room_members (room_id, user_id, role)
         SELECT room_id, $2, role FROM room_invites
         WHERE token_hash = $1 AND expires_at > now()
         ON CONFLICT (room_id, user_id) DO UPDATE
         SET role = CASE WHEN room_members.role = 'viewer' THEN EXCLUDED.role
                         ELSE room_members.role END
         RETURNING room_id`,
        [hashToken(token), user.id]
    );
    return rows[0]?.room_id || null;
};

module.exports = {
    acceptInvite,
    cancelInvite,
    createInvite,
    createRoom,
    getRole,
    getRoom,
    listInvites,
    listRooms,
    removeMember,
    setMemberRole,
    updateRoom,
};
