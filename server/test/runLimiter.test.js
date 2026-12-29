const { beforeEach, test } = require("node:test");
const assert = require("node:assert/strict");

let startRun, finishRun;

// Load a fresh copy each time, so tests don't affect each other
beforeEach(() => {
    delete require.cache[require.resolve("../runLimiter")];
    ({ startRun, finishRun } = require("../runLimiter"));
});

const run = (person, room = person) => {
    const rejected = startRun(person, room, "code");
    if (!rejected) finishRun(room);
    return rejected;
};

test("the 11th run in a minute is blocked, and allowed again later", (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: 0 });
    for (let i = 0; i < 10; i++) assert.equal(run("ann"), null);
    assert.match(run("ann").error, /Try again in 60 seconds/);

    t.mock.timers.tick(59_000);
    assert.match(run("ann").error, /Try again in 1 seconds/);
    t.mock.timers.tick(1_000);
    assert.equal(run("ann"), null);
});

test("one person's limit does not affect others", () => {
    for (let i = 0; i < 11; i++) run("ann");
    assert.equal(run("bob"), null);
});

test("a room can only run one thing at a time", () => {
    assert.equal(startRun("ann", "room", "code"), null);
    assert.equal(startRun("bob", "room", "code").busy, true);
    finishRun("room");
    assert.equal(startRun("bob", "room", "code"), null);
});

test("the daily limit covers everyone and resets the next day", (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: 0 });
    for (let i = 0; i < 3000; i++) assert.equal(run(`person-${i}`), null);
    assert.match(run("ann").error, /daily run limit/);

    t.mock.timers.tick(24 * 60 * 60 * 1000);
    assert.equal(run("ann"), null);
});

test("empty and very long code is rejected", () => {
    assert.ok(startRun("ann", "room", "   ").error);
    assert.ok(startRun("ann", "room", "a".repeat(50_001)).error);
});

test("very long input is rejected", () => {
    assert.ok(startRun("ann", "room", "code", "a".repeat(10_001)).error);
    assert.ok(startRun("ann", "room", "code", { not: "text" }).error);
    assert.equal(startRun("ann", "room", "code", "a".repeat(10_000)), null);
});
