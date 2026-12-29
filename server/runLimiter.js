const RUNS_PER_MINUTE = 10; // per person
const RUNS_PER_DAY = 3000; // for the whole app, to protect the API quota
const MAX_CODE_LENGTH = 50000; // characters
const MAX_INPUT_LENGTH = 10000;
const MINUTE = 60 * 1000;

const recentRuns = new Map(); // person -> times of their runs in the last minute
const busyRooms = new Set(); // rooms where code is running right now
let today = { date: "", count: 0 };

const getRecentRuns = (person, now) =>
    (recentRuns.get(person) || []).filter((time) => now - time < MINUTE);

// Returns null if the run is allowed, or the reason it isn't
const startRun = (person, roomId, code, input = "") => {
    const now = Date.now();

    if (typeof code !== "string" || !code.trim()) {
        return { error: "There is no code to run." };
    }
    if (code.length > MAX_CODE_LENGTH) {
        return { error: "This code is too long to run." };
    }
    if (typeof input !== "string" || input.length > MAX_INPUT_LENGTH) {
        return { error: "The input is too long." };
    }
    if (busyRooms.has(roomId)) {
        return { error: "Code is already running in this room.", busy: true };
    }

    const runs = getRecentRuns(person, now);
    if (runs.length >= RUNS_PER_MINUTE) {
        // wait until the oldest run is more than a minute old
        const seconds = Math.ceil((runs[0] + MINUTE - now) / 1000);
        return { error: `Too many runs. Try again in ${seconds} seconds.` };
    }

    const date = new Date(now).toISOString().slice(0, 10);
    if (today.date !== date) today = { date, count: 0 };
    if (today.count >= RUNS_PER_DAY) {
        return { error: "The daily run limit has been reached. Try again tomorrow." };
    }

    // Allowed: remember this run
    recentRuns.set(person, [...runs, now]);
    today.count += 1;
    busyRooms.add(roomId);
    return null;
};

const finishRun = (roomId) => busyRooms.delete(roomId);

// Forget people who haven't run anything lately, so memory doesn't grow
setInterval(() => {
    const now = Date.now();
    for (const person of recentRuns.keys()) {
        if (!getRecentRuns(person, now).length) recentRuns.delete(person);
    }
}, 5 * MINUTE).unref();

module.exports = { startRun, finishRun };