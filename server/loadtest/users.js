// Runs a group of simulated users in its own thread.
const { parentPort, workerData } = require("node:worker_threads");
const { createHash } = require("node:crypto");
const { createHistogram, performance } = require("node:perf_hooks");
const { io } = require("socket.io-client");
const Y = require("yjs");

const { url, users, maxEdits, editsPerSecond } = workerData;
// When each edit was sent. All threads share this memory and the same clock.
const sendTimes = new Float64Array(workerData.sendTimes);
const now = () => Number(process.hrtime.bigint()) / 1e6; // milliseconds

const latency = createHistogram(); // in microseconds
let received = 0;
let disconnects = 0;
let typing = false;
let measureFrom = Infinity;
let measureUntil = Infinity;

class User {
    constructor({ id, roomId }) {
        this.id = id;
        this.roomId = roomId;
        this.sent = 0;
        this.doc = new Y.Doc();
        this.doc.clientID = id; // so others can tell who made an edit
        this.text = this.doc.getText("code");
        this.cursor = 0;
    }

    async join() {
        this.socket = io(url, {
            transports: ["websocket"],
            forceNew: true,
            reconnection: false,
            timeout: 20000,
        });
        await new Promise((resolve, reject) => {
            this.socket.once("connect_error", reject);
            this.socket.on("joined", ({ socketId }) => {
                if (socketId === this.socket.id) resolve();
            });
            this.socket.once("connect", () =>
                this.socket.emit("join", { roomId: this.roomId, username: `user ${this.id}` })
            );
        });
        this.socket.on("disconnect", () => (disconnects += 1));
        this.socket.on("yjs-update", ({ update }) => this.receive(new Uint8Array(update)));

        const { update } = await this.socket.emitWithAck("yjs-sync", {
            roomId: this.roomId,
            clientState: Y.encodeStateVector(this.doc),
        });
        Y.applyUpdate(this.doc, new Uint8Array(update), "server");

        this.doc.on("update", (change, origin) => {
            if (origin !== "server") {
                this.socket.emit("yjs-update", { roomId: this.roomId, update: change });
            }
        });
    }

    receive(update) {
        Y.applyUpdate(this.doc, update, "server");
        const arrived = now();
        // Every edit is one letter, so its Yjs number is also the edit's number
        for (const [sender, edit] of Y.parseUpdateMeta(update).from) {
            received += 1;
            const sentAt = sendTimes[sender * maxEdits + edit];
            if (sentAt >= measureFrom && sentAt < measureUntil) {
                latency.record(Math.max(1, Math.round((arrived - sentAt) * 1000)));
            }
        }
    }

    typeLetter() {
        if (!typing || this.sent >= maxEdits) return;
        sendTimes[this.id * maxEdits + this.sent] = now();
        this.sent += 1;
        this.cursor = Math.min(this.cursor, this.text.length);
        this.text.insert(this.cursor, "x");
        this.cursor += 1;
        // The real editor also shares the cursor position on every keystroke
        this.socket.emit("cursor-update", {
            roomId: this.roomId,
            cursorId: this.id,
            update: new Uint8Array(150),
        });
        this.typeSoon();
    }

    // People don't type in unison: wait 50% to 150% of the average gap
    typeSoon() {
        const gap = (1000 / editsPerSecond) * (0.5 + Math.random());
        setTimeout(() => this.typeLetter(), gap);
    }
}

const everyone = users.map((user) => new User(user));
let busyFrom;

const actions = {
    async join() {
        // Join 10 at a time, not all in the same instant
        for (let i = 0; i < everyone.length; i += 10) {
            await Promise.all(everyone.slice(i, i + 10).map((user) => user.join()));
        }
    },
    type() {
        typing = true;
        everyone.forEach((user) => user.typeSoon());
    },
    measure({ seconds }) {
        measureFrom = now();
        measureUntil = measureFrom + seconds * 1000;
        busyFrom = performance.eventLoopUtilization();
    },
    stopTyping() {
        typing = false;
        return { busy: performance.eventLoopUtilization(busyFrom).utilization };
    },
    count: () => ({
        received,
        disconnects,
        sent: everyone.map((user) => [user.roomId, user.sent]),
    }),
    finish() {
        const code = everyone.map((user) => [
            user.roomId,
            createHash("sha1").update(user.text.toString()).digest("hex"),
        ]);
        everyone.forEach((user) => user.socket.disconnect());
        return { latency, code };
    },
};

parentPort.on("message", async ({ action, ...options }) => {
    try {
        parentPort.postMessage({ result: await actions[action](options) });
    } catch (err) {
        parentPort.postMessage({ error: err.message });
    }
});
