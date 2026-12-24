require("dotenv").config();
const express = require("express");
const app = express();
const http = require("http");
const { Server } = require("socket.io");
const axios = require("axios");
const { initDb } = require("./db");
const store = require("./roomStore");

const server = http.createServer(app);
const io = new Server(server);

const CODE_API_URL = "https://api.onlinecompiler.io/api/v2/piston/execute";
const CODE_API_KEY = process.env.CODE_API_KEY?.trim();
const languageMap = { cpp: "c++", r: "rscript" };

const userSocketMap = {};
const getAllConnectedClients = (roomId) => {
    return Array.from(io.sockets.adapter.rooms.get(roomId) || []).map(
        (socketId) => {
            return {
                socketId,
                username: userSocketMap[socketId],
            };
        }
    );
};

io.on("connection", (socket) => {
    console.log(`User is connected : ${socket.id}`);

    // Runs a version-history request and replies to the client that asked
    const reply = async (roomId, ack, action) => {
        if (typeof ack !== "function") return;
        if (!socket.rooms.has(roomId)) return ack({ error: "Join the room first" });
        try {
            ack(await action());
        } catch (err) {
            console.error(err.message);
            ack({ error: "Something went wrong. Please try again." });
        }
    };

    socket.on("join", async ({ roomId, username }) => {
        try {
            await store.loadRoom(roomId);
        } catch (err) {
            console.error("Could not load room:", err.message);
            socket.emit("room-error", { message: "Could not load this room" });
            return;
        }
        if (!socket.connected) return; // left while the room was loading

        userSocketMap[socket.id] = username;
        socket.join(roomId);
        const clients = getAllConnectedClients(roomId);
        io.to(roomId).emit("joined", {
            clients,
            username, // name of new user
            socketId: socket.id, // id of new user
        });
        // send the saved code (needed when a user reconnects)
        socket.emit("code-change", { code: store.getCode(roomId) });
    });

    // a new user's editor asks for the code once it is ready
    socket.on("request-code", ({ roomId }) => {
        if (!socket.rooms.has(roomId)) return;
        socket.emit("code-change", { code: store.getCode(roomId) });
    });

    // sync the code and save it
    socket.on("code-change", ({ roomId, code }) => {
        if (!socket.rooms.has(roomId) || typeof code !== "string") return;
        store.updateCode(roomId, code);
        socket.in(roomId).emit("code-change", { code });
    });

    // version history
    socket.on("list-versions", ({ roomId }, ack) =>
        reply(roomId, ack, async () => ({
            versions: await store.listVersions(roomId),
        }))
    );

    socket.on("save-version", ({ roomId, label }, ack) =>
        reply(roomId, ack, async () => {
            const name = String(label || "").trim().slice(0, 100) || "Saved version";
            const saved = await store.saveVersion(roomId, name, userSocketMap[socket.id]);
            if (saved) io.to(roomId).emit("versions-changed");
            return { saved };
        })
    );

    socket.on("restore-version", ({ roomId, versionId }, ack) =>
        reply(roomId, ack, async () => {
            const code = await store.restoreVersion(roomId, versionId);
            io.to(roomId).emit("code-change", { code });
            return { restored: true };
        })
    );

    socket.on("disconnecting", () => {
        const username = userSocketMap[socket.id];
        [...socket.rooms]
            .filter((roomId) => roomId !== socket.id)
            .forEach((roomId) => {
                socket.in(roomId).emit("disconnected", {
                    socketId: socket.id,
                    username,
                });

                // last person leaving: save a version and free the memory
                if (io.sockets.adapter.rooms.get(roomId)?.size === 1) {
                    const isEmpty = () => !io.sockets.adapter.rooms.has(roomId);
                    store
                        .closeRoom(roomId, username, isEmpty)
                        .catch((err) => console.error("Could not close room:", err.message));
                }
            });
        delete userSocketMap[socket.id];
    });

    socket.on("execute-code", async ({ roomId, code, language = "javascript" }) => {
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
            io.to(roomId).emit("code-output", { error: err.message });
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