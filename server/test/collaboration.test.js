const { after, afterEach, before, beforeEach, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { Pool } = require("pg");
const {
    databaseUrl,
    joinRoom,
    serverUrl,
    startFakeCodeApi,
    startServer,
    stopServer,
    waitFor,
} = require("./helpers");

let server, codeApi, pool, roomId, users;

const start = () => startServer({ CODE_API_URL: codeApi.url, CODE_API_KEY: "test" });

const join = async (name, room = roomId) => {
    const user = await joinRoom(name, room);
    users.push(user);
    return user;
};

before(async () => {
    pool = new Pool({ connectionString: databaseUrl });
    codeApi = await startFakeCodeApi();
    server = await start();
});

beforeEach(() => {
    roomId = `test-${randomUUID()}`; // every test gets its own room
    users = [];
});

afterEach(() => users.forEach((user) => user.leave()));

after(async () => {
    await stopServer(server);
    await pool.query("DELETE FROM rooms WHERE id LIKE 'test-%'");
    await pool.end();
    codeApi.server.close();
});

test("a browser can check that the server is awake", async () => {
    const response = await fetch(`${serverUrl}/health`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
});

test("typing at the same time loses nothing and both users see the same code", async () => {
    const ann = await join("Ann");
    const bob = await join("Bob");

    // Neither has seen the other's letter yet
    ann.slowNetwork = bob.slowNetwork = true;
    ann.type("A");
    bob.type("B");
    await waitFor(() => ann.waiting.length && bob.waiting.length, "edits to cross");
    assert.equal(ann.code, "A");
    assert.equal(bob.code, "B");

    ann.networkRecovers();
    bob.networkRecovers();
    assert.equal(ann.code, bob.code);
    assert.deepEqual([...ann.code].sort(), ["A", "B"]);

    // Someone who joins later gets both edits from the server
    assert.equal((await join("Cy")).code, ann.code);
});

test("three users typing at random places end up with the same code", async () => {
    const room = [await join("Ann"), await join("Bob"), await join("Cy")];
    const letters = ["a", "b", "c"];

    for (let i = 0; i < 100; i++) {
        room.forEach((user, n) =>
            user.type(letters[n], Math.floor(Math.random() * (user.code.length + 1)))
        );
        if (i % 10 === 0) await new Promise((resolve) => setTimeout(resolve, 5));
    }

    await waitFor(() => room.every((user) => user.code.length === 300), "all edits to arrive");
    assert.equal(room[0].code, room[1].code);
    assert.equal(room[1].code, room[2].code);
    for (const letter of letters) {
        assert.equal(room[0].code.split(letter).length - 1, 100);
    }
});

test("a new user gets the existing code", async () => {
    const ann = await join("Ann");
    const bob = await join("Bob");
    ann.type("let x = 1;");
    ann.type(" let y = 2;");
    await waitFor(() => bob.code === ann.code, "the server to pass on the edits");

    assert.equal((await join("Cy")).code, "let x = 1; let y = 2;");
});

test("edits made while disconnected are merged after reconnecting", async () => {
    const ann = await join("Ann");
    const bob = await join("Bob");
    ann.type("start");
    await waitFor(() => bob.code === "start", "Bob to get the code");

    bob.socket.disconnect();
    bob.type(" bob");
    ann.type(" ann");
    bob.socket.connect();

    await waitFor(
        () => ann.code === bob.code && ann.code.includes("bob") && ann.code.includes("ann"),
        "both edits to merge"
    );
    assert.equal(ann.code.length, "start bob ann".length);
});

test("code is still there after the server restarts", async () => {
    const ann = await join("Ann");
    const bob = await join("Bob");
    ann.type("keep me");
    await waitFor(() => bob.code === "keep me", "the server to pass on the edit");
    ann.leave();
    bob.leave();

    await stopServer(server);
    server = await start();

    assert.equal((await join("Cy")).code, "keep me");
});

test("versions can be saved, listed and loaded", async () => {
    const ann = await join("Ann");
    ann.type("version one");
    assert.deepEqual(await ann.ask("save-version", { label: "First" }), { saved: true });
    assert.deepEqual(await ann.ask("save-version", { label: "Again" }), { saved: false });

    const { versions } = await ann.ask("list-versions");
    assert.equal(versions.length, 1);
    assert.equal(versions[0].label, "First");
    assert.equal(versions[0].created_by, "Ann (guest)");

    const { code } = await ann.ask("get-version", { versionId: versions[0].id });
    assert.equal(code, "version one");
});

test("a version cannot be loaded from another room", async () => {
    const ann = await join("Ann");
    ann.type("private");
    await ann.ask("save-version", { label: "Mine" });
    const { versions } = await ann.ask("list-versions");

    const eve = await join("Eve", `${roomId}-other`);
    const reply = await eve.ask("get-version", { versionId: versions[0].id });
    assert.ok(reply.error);
    assert.equal(reply.code, undefined);
});

test("someone outside the room cannot change its code", async () => {
    const ann = await join("Ann");
    ann.type("safe");
    const eve = await join("Eve", `${roomId}-other`);
    eve.type("hacked");
    eve.socket.emit("yjs-update", {
        roomId,
        update: require("yjs").encodeStateAsUpdate(eve.doc),
    });
    await eve.ask("list-versions"); // by now the server has handled Eve's message

    assert.equal((await join("Bob")).code, "safe");
    assert.equal(ann.code, "safe");
});

test("everyone gets their own color, and cursors are removed when they leave", async () => {
    const ann = await join("Ann");
    const bob = await join("Bob");
    await waitFor(() => ann.members.length === 2, "Ann to see Bob");
    assert.notEqual(ann.members[0].color, ann.members[1].color);

    bob.socket.emit("cursor-update", { roomId, cursorId: 42, update: new Uint8Array([1]) });
    await waitFor(() => ann.received("cursor-update").length, "Bob's cursor to arrive");
    bob.leave();
    await waitFor(() => ann.received("disconnected").length, "Bob to leave");
    assert.equal(ann.received("disconnected")[0].data.cursorId, 42);
});

test("running code shows the output to everyone in the room", async () => {
    const ann = await join("Ann");
    const bob = await join("Bob");
    await ann.ask("execute-code", { code: "cout << 1;", language: "cpp" });

    await waitFor(
        () => ann.received("code-output").length && bob.received("code-output").length,
        "the output to arrive"
    );
    assert.equal(bob.received("code-output")[0].data.result, "hello from the API");
    assert.equal(codeApi.requests.at(-1).language, "c++");
});

test("a program gets the input that was typed for it", async () => {
    const ann = await join("Ann");
    await ann.ask("execute-code", { code: "print(input())", language: "python", input: "5\n7" });

    await waitFor(() => ann.received("code-output").length, "the output to arrive");
    assert.equal(codeApi.requests.at(-1).stdin, "5\n7");
});

test("the language and input are shared and kept after everyone leaves", async () => {
    const ann = await join("Ann");
    const bob = await join("Bob");
    const language = (user) => user.doc.getMap("settings").get("language");
    const input = (user) => user.doc.getText("input").toString();

    ann.doc.getMap("settings").set("language", "python");
    bob.doc.getText("input").insert(0, "42");
    await waitFor(() => language(bob) === "python" && input(ann) === "42", "both to match");
    ann.leave();
    bob.leave();

    const cara = await join("Cara");
    assert.equal(language(cara), "python");
    assert.equal(input(cara), "42");
});
