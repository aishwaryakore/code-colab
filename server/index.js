require("dotenv").config();
const express = require("express");
const app = express();
const http = require("http");
const { Server } = require("socket.io");
const axios = require("axios");
const { initDb } = require("./db");
const store = require("./roomStore");
const { startRun, finishRun } = require("./runLimiter");
const auth = require("./auth");
const access = require("./roomAccess");
const { createRoomRoutes } = require("./roomRoutes");

// Tells the browser that the server is awake. It reveals nothing, so anyone may ask.
app.get("/health", (req, res) => {
    res.set({ "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" }).send("ok");
});

app.use("/auth", auth.router);
app.use("/rooms", createRoomRoutes((roomId) => refreshAccess(roomId)));

const server = http.createServer(app);
const io = new Server(server);

const CODE_API_URL =
    process.env.CODE_API_URL || // the tests use a fake API
    "https://api.onlinecompiler.io/api/v2/piston/execute";
const CODE_API_KEY = process.env.CODE_API_KEY?.trim();
const languageMap = { cpp: "c++", r: "rscript" };

// Identify people by IP address, so refreshing the page doesn't reset their limit.
// Hosting providers put the visitor's real address in the header named here.
const IP_HEADER = process.env.CLIENT_IP_HEADER?.trim().toLowerCase();
const getAddress = (socket) => {
    const value = IP_HEADER && socket.handshake.headers[IP_HEADER];
    return value ? value.split(",").pop().trim() : socket.handshake.address;
};

// One color per person, used for their cursor and avatar
const COLORS = [
    "#ff79c6", "#8be9fd", "#ffb86c", "#50fa7b",
    "#bd93f9", "#f1fa8c", "#ff8f80", "#7aa2f7",
];

const userSocketMap = {};
const getAllConnectedClients = (roomId) => {
    return Array.from(io.sockets.adapter.rooms.get(roomId) || []).map(
        (socketId) => {
            return {
                socketId,
                username: userSocketMap[socketId],
                color: io.sockets.sockets.get(socketId)?.data.color,
                avatarUrl: io.sockets.sockets.get(socketId)?.data.user?.avatarUrl,
                isGuest: !io.sockets.sockets.get(socketId)?.data.user,
                role: io.sockets.sockets.get(socketId)?.data.roles.get(roomId),
            };
        }
    );
};

const sendRoomInfo = (socket, roomId, room) =>
    socket.emit("room-info", {
        name: room.name,
        isPrivate: room.isPrivate,
        role: socket.data.roles.get(roomId),
    });

const refuse = (socket, message) => {
    socket.emit("room-error", { message });
    socket.disconnect();
};

// The owner changed something: update everyone who is in the room right now
const refreshAccess = async (roomId) => {
    const room = await access.getRoom(roomId);
    if (!room) return;
    for (const socketId of [...(io.sockets.adapter.rooms.get(roomId) || [])]) {
        const socket = io.sockets.sockets.get(socketId);
        if (!socket) continue;
        const role = access.getRole(room, socket.data.user);
        if (!role) {
            refuse(socket, "You no longer have access to this room");
            continue;
        }
        socket.data.roles.set(roomId, role);
        sendRoomInfo(socket, roomId, room);
    }
    io.to(roomId).emit("members-changed", { clients: getAllConnectedClients(roomId) });
};

// Find out who is connecting. Without a valid session, they are a guest.
io.use(async (socket, next) => {
    try {
        socket.data.user = await auth.findUser(socket.handshake.auth?.token);
        socket.data.roles = new Map(); // room -> what this person may do there
        next();
    } catch (err) {
        console.error("Could not check the session:", err.message);
        next(new Error("Could not check your sign-in"));
    }
});

io.on("connection", (socket) => {
    console.log(`User is connected : ${socket.id}`);

    const isInRoom = (roomId) => socket.data.roles.has(roomId);
    const canEdit = (roomId) => ["owner", "editor"].includes(socket.data.roles.get(roomId));

    // Runs a version-history request and replies to the client that asked
    const reply = async (roomId, ack, action) => {
        if (typeof ack !== "function") return;
        if (!isInRoom(roomId)) return ack({ error: "Join the room first" });
        try {
            ack(await action());
        } catch (err) {
            console.error(err.message);
            ack({ error: "Something went wrong. Please try again." });
        }
    };

    socket.on("join", async ({ roomId, username: typedName }) => {
        // Signed-in people always use their GitHub name, whatever the browser sends
        const username =
            socket.data.user?.username || String(typedName || "").trim().slice(0, 40) || "Guest";

        if (typeof roomId !== "string" || !roomId.trim() || roomId.length > 100) {
            return refuse(socket, "That room ID isn't valid");
        }

        let room, role;
        try {
            await access.createRoom(roomId, socket.data.user);
            role = access.getRole(await access.getRoom(roomId), socket.data.user);
            if (role) {
                await store.loadRoom(roomId);
                // check again, in case access changed while the room was loading
                room = await access.getRoom(roomId);
                role = access.getRole(room, socket.data.user);
            }
        } catch (err) {
            console.error("Could not load room:", err.message);
            return refuse(socket, "Could not load this room");
        }
        if (!socket.connected) return; // left while the room was loading
        if (!role) {
            return refuse(
                socket,
                socket.data.user
                    ? "This room is private. Ask its owner for an invite link."
                    : "This room is private. Sign in and use an invite link to join."
            );
        }

        // give this person a color nobody else in the room is using
        const others = getAllConnectedClients(roomId);
        const usedColors = others.map((client) => client.color);
        socket.data.color =
            COLORS.find((color) => !usedColors.includes(color)) ||
            COLORS[others.length % COLORS.length];

        userSocketMap[socket.id] = username;
        socket.data.roles.set(roomId, role);
        socket.join(roomId);
        sendRoomInfo(socket, roomId, room);
        const clients = getAllConnectedClients(roomId);
        io.to(roomId).emit("joined", {
            clients,
            username, // name of new user
            socketId: socket.id, // id of new user
        });
    });

    // The browser says what it already has. We reply with what it is missing.
    socket.on("yjs-sync", ({ roomId, clientState }, ack) => {
        if (typeof ack !== "function" || !isInRoom(roomId)) return;
        try {
            ack(store.getSyncData(roomId, clientState));
        } catch (err) {
            console.error("Sync failed:", err.message);
        }
    });

    // One small change from a user: merge it, then pass it on
    socket.on("yjs-update", ({ roomId, update }) => {
        if (!canEdit(roomId)) return;
        try {
            store.applyUpdate(roomId, update);
        } catch (err) {
            console.error("Ignored a bad update:", err.message);
            return;
        }
        socket.in(roomId).emit("yjs-update", { update });
    });

    // Cursor positions are only passed along, never saved
    socket.on("cursor-update", ({ roomId, cursorId, update }) => {
        if (!isInRoom(roomId)) return;
        socket.data.cursorId = cursorId; // so we can remove it when they leave
        socket.in(roomId).emit("cursor-update", { update });
    });

    // version history
    socket.on("list-versions", ({ roomId }, ack) =>
        reply(roomId, ack, async () => ({
            versions: await store.listVersions(roomId),
        }))
    );

    socket.on("save-version", ({ roomId, label }, ack) =>
        reply(roomId, ack, async () => {
            if (!canEdit(roomId)) return { error: "You can only view this room" };
            const name = String(label || "").trim().slice(0, 100) || "Saved version";
            const username = userSocketMap[socket.id];
            const author = socket.data.user ? username : `${username} (guest)`;
            const saved = await store.saveVersion(roomId, name, author, socket.data.user?.id);
            if (saved) io.to(roomId).emit("versions-changed");
            return { saved };
        })
    );

    socket.on("get-version", ({ roomId, versionId }, ack) =>
        reply(roomId, ack, async () => ({
            code: await store.getVersion(roomId, versionId),
        }))
    );

    socket.on("disconnecting", () => {
        const username = userSocketMap[socket.id];
        [...socket.rooms]
            .filter((roomId) => roomId !== socket.id)
            .forEach((roomId) => {
                socket.in(roomId).emit("disconnected", {
                    socketId: socket.id,
                    username,
                    cursorId: socket.data.cursorId,
                });

                // last person leaving: save the code and free the memory
                if (io.sockets.adapter.rooms.get(roomId)?.size === 1) {
                    const isEmpty = () => !io.sockets.adapter.rooms.has(roomId);
                    store
                        .closeRoom(roomId, isEmpty)
                        .catch((err) => console.error("Could not close room:", err.message));
                }
            });
        delete userSocketMap[socket.id];
    });

    socket.on("execute-code", async ({ roomId, code, language = "javascript", input = "" }, ack) => {
        if (typeof ack !== "function" || !isInRoom(roomId)) return;
        if (!canEdit(roomId)) return ack({ error: "You can only view this room" });

        // Signed-in people get their own limit. Guests share one per address.
        const { user } = socket.data;
        const person = user ? `user ${user.id}` : getAddress(socket);
        const rejected = startRun(person, roomId, code, input);
        if (rejected) return ack(rejected); // only the person who clicked sees this
        ack({ started: true });

        io.to(roomId).emit("code-running", {
            username: userSocketMap[socket.id],
            language,
        });

        try {
            const response = await axios.post(
                CODE_API_URL,
                {
                    language: languageMap[language] || language,
                    version: "*",
                    files: [{ content: code }],
                    stdin: input,
                },
                {
                    headers: { Authorization: CODE_API_KEY },
                    timeout: 35000,
                }
            );
            const { run } = response.data;
            const outputText = run.output || run.stdout || run.stderr || "";

            // Send the output back to the room
            io.to(roomId).emit("code-output", {
                result: outputText,
                error: run.stderr,
            });
        } catch (err) {
            const message = err.response?.data?.message || err.message;
            io.to(roomId).emit("code-output", { error: message });
        } finally {
            finishRun(roomId); // the room can run code again
        }
    });
});

// Save everything before the server stops or nodemon restarts it
["SIGINT", "SIGTERM", "SIGUSR2"].forEach((signal) => {
    process.once(signal, async () => {
        await store.saveAllRooms();
        process.kill(process.pid, signal);
    });
});

const PORT = process.env.PORT || 5001;
initDb()
    .then(() => server.listen(PORT, () => console.log("Database ready. Server is running")))
    .catch((err) => {
        console.error("Could not connect to the database:", err.message || err.code);
        process.exit(1);
    });