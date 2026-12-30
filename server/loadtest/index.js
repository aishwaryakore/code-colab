// Load test: how many people can type at once before edits become slow?
//
//   npm run loadtest                                 test a server on this computer
//   npm run loadtest -- --url https://my-server.com  small test of a live server
const { fork } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { availableParallelism, cpus } = require("node:os");
const path = require("node:path");
const { createHistogram } = require("node:perf_hooks");
const { parseArgs } = require("node:util");
const { Worker } = require("node:worker_threads");

const LIMIT_MS = 150; // a level passes if 95% of edits arrive within this time
const EDITS_PER_SECOND = 5; // per person, a fast typist
const WARM_UP_SECONDS = 3; // not measured
const TOO_BUSY = 0.85; // above this, the simulated users are the bottleneck
const PORT = 5056;

const { values: options } = parseArgs({
    options: {
        url: { type: "string" },
        seconds: { type: "string", default: "10" },
    },
});
const seconds = Number(options.seconds);
const live = Boolean(options.url);

const scenarios = live
    ? [
          // Deliberately small, so a live server isn't overloaded
          { name: "Small rooms (2 people each)", roomSize: 2, levels: [10] },
          { name: "One shared room", roomSize: Infinity, levels: [5, 10] },
      ]
    : [
          {
              name: "Small rooms (2 people each)",
              roomSize: 2,
              levels: [100, 500, 1000, 1500, 2000, 2500, 3000, 4000, 5000],
          },
          {
              name: "One crowded room",
              roomSize: Infinity,
              levels: [10, 25, 50, 75, 100, 125, 150, 200],
          },
      ];

const threads = live ? 1 : Math.min(6, Math.max(1, availableParallelism() - 2));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const startServer = () =>
    new Promise((resolve, reject) => {
        const { databaseUrl } = require("../test/helpers"); // never your real database
        const child = fork("index.js", {
            cwd: path.join(__dirname, ".."),
            execArgv: ["--require", path.join(__dirname, "monitor.js")],
            env: { ...process.env, DATABASE_URL: databaseUrl, PORT },
            silent: true,
        });
        let log = "";
        const onData = (data) => {
            if (log.length < 5000) log += data;
            if (log.includes("Server is running")) resolve(child);
        };
        child.stdout.on("data", onData);
        child.stderr.on("data", onData);
        child.on("exit", () => reject(new Error(`The server did not start:\n${log}`)));
    });

const stopServer = (server) =>
    new Promise((resolve) => {
        server.once("exit", resolve);
        server.kill("SIGTERM");
    });

const runLevel = async (url, server, userCount, roomSize) => {
    const run = randomUUID().slice(0, 8);
    const maxEdits = (seconds + WARM_UP_SECONDS + 5) * EDITS_PER_SECOND * 2;
    const users = Array.from({ length: userCount }, (_, id) => ({
        id,
        roomId: `loadtest-${run}-${roomSize === Infinity ? 0 : Math.floor(id / roomSize)}`,
    }));
    const sendTimes = new SharedArrayBuffer(userCount * maxEdits * 8);

    // Share the users out between threads
    const threadCount = Math.min(threads, userCount);
    const workers = Array.from({ length: threadCount }, (_, n) =>
        new Worker(path.join(__dirname, "users.js"), {
            workerData: {
                url,
                users: users.filter((user) => user.id % threadCount === n),
                sendTimes,
                maxEdits,
                editsPerSecond: EDITS_PER_SECOND,
            },
        })
    );
    const tell = (action, data = {}) =>
        Promise.all(
            workers.map(
                (worker) =>
                    new Promise((resolve, reject) => {
                        worker.once("error", reject);
                        worker.once("message", ({ result, error }) => {
                            worker.off("error", reject);
                            if (error) reject(new Error(error));
                            else resolve(result);
                        });
                        worker.postMessage({ action, ...data });
                    })
            )
        );

    try {
        await tell("join");
        await tell("type");
        await wait(WARM_UP_SECONDS * 1000);

        server?.send("start");
        await tell("measure", { seconds });
        await wait(seconds * 1000);
        const serverStats = server
            ? await new Promise((resolve) => {
                  server.once("message", resolve);
                  server.send("stop");
              })
            : null;
        const threadStats = await tell("stopTyping");

        // Every edit should reach everyone else in its room. Allow 10 seconds to catch up.
        let expected, received, disconnects;
        for (let i = 0; i < 40; i++) {
            await wait(250);
            const counts = await tell("count");
            const rooms = new Map();
            for (const [roomId, sent] of counts.flatMap((count) => count.sent)) {
                const room = rooms.get(roomId) || { sent: 0, people: 0 };
                rooms.set(roomId, { sent: room.sent + sent, people: room.people + 1 });
            }
            expected = [...rooms.values()].reduce((sum, r) => sum + r.sent * (r.people - 1), 0);
            received = counts.reduce((sum, count) => sum + count.received, 0);
            disconnects = counts.reduce((sum, count) => sum + count.disconnects, 0);
            if (received >= expected) break;
        }

        const results = await tell("finish");
        const latency = createHistogram();
        results.forEach((result) => latency.add(result.latency));

        // Everyone in a room must end up with the same code
        const roomCode = new Map();
        const sameCode = results
            .flatMap((result) => result.code)
            .every(([roomId, code]) => {
                if (!roomCode.has(roomId)) roomCode.set(roomId, code);
                return roomCode.get(roomId) === code;
            });

        return {
            p50: latency.percentile(50) / 1000,
            p95: latency.percentile(95) / 1000,
            p99: latency.percentile(99) / 1000,
            perSecond: Math.round(latency.count / seconds),
            lost: expected - received,
            disconnects,
            sameCode,
            serverBusy: serverStats?.busy,
            memoryMb: serverStats?.memoryMb,
            usersBusy: Math.max(...threadStats.map((stats) => stats.busy)),
        };
    } finally {
        await Promise.all(workers.map((worker) => worker.terminate()));
    }
};

const percent = (value) => (value === undefined ? "-" : `${Math.round(value * 100)}%`);
const row = (cells) => console.log(`| ${cells.join(" | ")} |`);

const runScenario = async (url, server, { name, roomSize, levels }) => {
    console.log(`\n## ${name}\n`);
    row(["People", "p50 ms", "p95 ms", "p99 ms", "Edits delivered/s", "Lost", "Server busy", "Test busy", "Result"]);
    row(Array(9).fill("---"));

    let best = null;
    let ending = "every level passed, so the real limit is higher";
    for (const people of levels) {
        const r = await runLevel(url, server, people, roomSize);
        const problems = [];
        if (r.p95 > LIMIT_MS) problems.push("too slow");
        if (r.lost) problems.push("edits lost");
        if (r.disconnects) problems.push("disconnects");
        if (!r.sameCode) problems.push("code differs");
        // If the simulated users can't keep up, the numbers say nothing about the server
        const unclear = r.usersBusy > TOO_BUSY;

        row([
            people,
            r.p50.toFixed(1),
            r.p95.toFixed(1),
            r.p99.toFixed(1),
            r.perSecond,
            r.lost,
            percent(r.serverBusy),
            percent(r.usersBusy),
            unclear ? "unclear" : problems.length ? `FAIL: ${problems.join(", ")}` : "pass",
        ]);
        if (unclear) {
            ending = "stopped because this computer couldn't simulate more people";
            break;
        }
        if (problems.length) {
            ending = `the next level (${people}) failed`;
            break;
        }
        best = { people, ...r };
        await wait(1000);
    }
    console.log(
        best
            ? `\nBest result: ${best.people} people, p95 ${best.p95.toFixed(1)} ms (${ending}).`
            : `\nNo level passed (${ending}).`
    );
};

const cleanUp = async () => {
    const { Pool } = require("pg");
    const pool = new Pool({ connectionString: require("../test/helpers").databaseUrl });
    await pool.query("DELETE FROM rooms WHERE id LIKE 'loadtest-%'");
    await pool.end();
};

const main = async () => {
    console.log(`Server: ${options.url || "local"}`);
    console.log(`Computer: ${cpus()[0].model}, ${cpus().length} cores, Node ${process.version}`);
    console.log(
        `Each person types ${EDITS_PER_SECOND} letters a second, measured for ${seconds} seconds. ` +
            `Pass: p95 under ${LIMIT_MS} ms and nothing lost.`
    );

    const server = live ? null : await startServer();
    try {
        for (const scenario of scenarios) {
            await runScenario(options.url || `http://localhost:${PORT}`, server, scenario);
        }
    } finally {
        if (server) {
            await stopServer(server);
            await cleanUp();
        }
    }
};

main().catch((err) => {
    console.error(`\nLoad test stopped: ${err.message}`);
    process.exitCode = 1;
});
