require("dotenv").config({ quiet: true });
const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");
const { io } = require("socket.io-client");
const Y = require("yjs");

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) {
    throw new Error("Set TEST_DATABASE_URL to an empty Postgres database for the tests");
}
if (databaseUrl === process.env.DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL must not be the database the app uses");
}

const PORT = 20000 + (process.pid % 20000); // test files run side by side

// Check something repeatedly until it is true
const waitFor = async (check, description) => {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
        if (await check()) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`Timed out waiting for: ${description}`);
};

// Start the real server in its own process
const startServer = (extraEnv = {}) =>
    new Promise((resolve, reject) => {
        const child = spawn(process.execPath, ["index.js"], {
            cwd: path.join(__dirname, ".."),
            env: { ...process.env, DATABASE_URL: databaseUrl, PORT, ...extraEnv },
        });
        let log = "";
        const onData = (data) => {
            log += data;
            if (log.includes("Server is running")) resolve(child);
        };
        child.stdout.on("data", onData);
        child.stderr.on("data", onData);
        child.on("exit", () => reject(new Error(`The server did not start:\n${log}`)));
    });

const stopServer = (child, signal = "SIGTERM") =>
    new Promise((resolve) => {
        child.once("exit", resolve);
        child.kill(signal);
    });

// Stands in for the real code-running API, so tests use none of its quota
const startFakeCodeApi = async () => {
    const requests = [];
    const server = http.createServer((req, res) => {
        let body = "";
        req.on("data", (chunk) => (body += chunk));
        req.on("end", () => {
            requests.push(JSON.parse(body));
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ run: { stdout: "hello from the API", stderr: "" } }));
        });
    });
    await new Promise((resolve) => server.listen(0, resolve));
    return { server, requests, url: `http://localhost:${server.address().port}` };
};

// A user without a browser. It sends the same messages as Editor.js.
class TestUser {
    constructor(name, roomId, token) {
        this.name = name;
        this.roomId = roomId;
        this.doc = new Y.Doc();
        this.text = this.doc.getText("code");
        this.members = [];
        this.events = [];
        this.slowNetwork = false;
        this.waiting = []; // edits held back while the network is slow
        this.synced = false;

        this.socket = io(`http://localhost:${PORT}`, {
            transports: ["websocket"],
            auth: { token },
            forceNew: true,
            reconnectionDelay: 50,
            reconnectionDelayMax: 100,
        });
        this.socket.onAny((event, data) => this.events.push({ event, data }));
        this.socket.on("connect", () =>
            this.socket.emit("join", { roomId, username: name })
        );
        this.socket.on("disconnect", () => (this.synced = false));
        this.socket.on("joined", ({ clients, socketId }) => {
            this.members = clients;
            if (socketId === this.socket.id) this.sync();
        });
        this.socket.on("yjs-update", ({ update }) => {
            if (this.slowNetwork) this.waiting.push(update);
            else this.receive(update);
        });
        this.doc.on("update", (update, origin) => {
            if (origin !== "server") this.socket.emit("yjs-update", { roomId, update });
        });
    }

    receive(update) {
        Y.applyUpdate(this.doc, new Uint8Array(update), "server");
    }

    async sync() {
        const { update, serverState } = await this.socket.emitWithAck("yjs-sync", {
            roomId: this.roomId,
            clientState: Y.encodeStateVector(this.doc),
        });
        this.receive(update);
        this.socket.emit("yjs-update", {
            roomId: this.roomId,
            update: Y.encodeStateAsUpdate(this.doc, new Uint8Array(serverState)),
        });
        this.synced = true;
    }

    networkRecovers() {
        this.slowNetwork = false;
        this.waiting.splice(0).forEach((update) => this.receive(update));
    }

    get code() {
        return this.text.toString();
    }

    type(text, position = this.text.length) {
        this.text.insert(position, text);
    }

    ask(event, data = {}) {
        return this.socket.timeout(5000).emitWithAck(event, { roomId: this.roomId, ...data });
    }

    received(event) {
        return this.events.filter((item) => item.event === event);
    }

    leave() {
        this.socket.disconnect();
        this.doc.destroy();
    }
}

const joinRoom = async (name, roomId, token) => {
    const user = new TestUser(name, roomId, token);
    await waitFor(() => user.synced, `${name} to join`);
    return user;
};

module.exports = {
    TestUser,
    databaseUrl,
    serverUrl: `http://localhost:${PORT}`,
    joinRoom,
    startFakeCodeApi,
    startServer,
    stopServer,
    waitFor,
};
