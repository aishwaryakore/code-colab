// HTTP routes for "My rooms", room settings and invite links
const crypto = require("node:crypto");
const express = require("express");
const access = require("./roomAccess");
const { findUser, getToken } = require("./auth");
const { allowApp } = require("./cors");

const isRole = (role) => role === "editor" || role === "viewer"; // there is only one owner
const isId = (id) => /^\d{1,18}$/.test(id);
const cleanName = (name) => (typeof name === "string" ? name.trim().slice(0, 60) : "");

// onChange(roomId) runs after a change that affects people who are in the room now
const createRoomRoutes = (onChange) => {
    const router = express.Router();
    router.use(allowApp, express.json({ limit: "10kb" }));

    // Everything here needs an account
    router.use(async (req, res, next) => {
        req.user = await findUser(getToken(req));
        if (!req.user) return res.status(401).json({ error: "Please sign in" });
        next();
    });

    router.get("/", async (req, res) => {
        res.json({ rooms: await access.listRooms(req.user) });
    });

    router.post("/", async (req, res) => {
        const id = crypto.randomUUID();
        const name = cleanName(req.body?.name) || "Untitled room";
        await access.createRoom(id, req.user, name, req.body?.isPrivate === true);
        res.status(201).json({ id });
    });

    router.post("/accept-invite", async (req, res) => {
        const token = req.body?.token;
        const roomId =
            typeof token === "string" ? await access.acceptInvite(token, req.user) : null;
        if (!roomId) {
            return res.status(404).json({ error: "This invite link has expired or was cancelled" });
        }
        await onChange(roomId);
        res.json({ roomId });
    });

    // Everything below is only for the room's owner. Other people get the same
    // answer whether or not the room exists.
    router.use("/:roomId", async (req, res, next) => {
        const room = await access.getRoom(req.params.roomId);
        if (!room || access.getRole(room, req.user) !== "owner") {
            return res.status(403).json({ error: "Only the room's owner can do this" });
        }
        req.room = room;
        req.roomId = req.params.roomId;
        next();
    });

    router.get("/:roomId", async (req, res) => {
        res.json({ ...req.room, invites: await access.listInvites(req.roomId) });
    });

    router.patch("/:roomId", async (req, res) => {
        const { isPrivate } = req.body || {};
        const name = cleanName(req.body?.name) || undefined;
        if (isPrivate !== undefined && typeof isPrivate !== "boolean") {
            return res.status(400).json({ error: "isPrivate must be true or false" });
        }
        await access.updateRoom(req.roomId, { name, isPrivate });
        await onChange(req.roomId);
        res.sendStatus(204);
    });

    router.post("/:roomId/invites", async (req, res) => {
        if (!isRole(req.body?.role)) return res.status(400).json({ error: "Unknown role" });
        const token = await access.createInvite(req.roomId, req.user, req.body.role);
        res.status(201).json({ token });
    });

    router.delete("/:roomId/invites/:inviteId", async (req, res) => {
        const { inviteId } = req.params;
        if (!isId(inviteId) || !(await access.cancelInvite(req.roomId, inviteId))) {
            return res.status(404).json({ error: "That link is already gone" });
        }
        res.sendStatus(204);
    });

    router.patch("/:roomId/members/:userId", async (req, res) => {
        const { userId } = req.params;
        if (!isRole(req.body?.role)) return res.status(400).json({ error: "Unknown role" });
        if (!isId(userId) || !(await access.setMemberRole(req.roomId, userId, req.body.role))) {
            return res.status(404).json({ error: "Can't change that person's role" });
        }
        await onChange(req.roomId);
        res.sendStatus(204);
    });

    router.delete("/:roomId/members/:userId", async (req, res) => {
        const { userId } = req.params;
        if (!isId(userId) || !(await access.removeMember(req.roomId, userId))) {
            return res.status(404).json({ error: "Can't remove that person" });
        }
        await onChange(req.roomId);
        res.sendStatus(204);
    });

    router.use((err, req, res, next) => {
        console.error("Room request failed:", err.message);
        res.status(err.status || 500).json({ error: "Something went wrong. Please try again." });
    });

    return router;
};

module.exports = { createRoomRoutes };
