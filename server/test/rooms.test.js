const { after, afterEach, before, beforeEach, test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { Pool } = require("pg");
const {
    TestUser,
    databaseUrl,
    joinRoom,
    serverUrl,
    startServer,
    stopServer,
    waitFor,
} = require("./helpers");

let server, pool, people, connections;
const FIRST_ID = 910000000; // made-up GitHub IDs, removed at the end

// Someone who has already signed in
const createPerson = async (name, number) => {
    const { rows } = await pool.query(
        `INSERT INTO users (github_id, username) VALUES ($1, $2)
         ON CONFLICT (github_id) DO UPDATE SET username = $2 RETURNING id`,
        [FIRST_ID + number, name]
    );
    const token = crypto.randomUUID();
    await pool.query(
        `INSERT INTO sessions (token_hash, user_id, expires_at)
         VALUES ($1, $2, now() + interval '1 hour')`,
        [crypto.createHash("sha256").update(token).digest("base64url"), rows[0].id]
    );
    return { id: rows[0].id, name, token };
};

const call = async (person, method, path, body) => {
    const response = await fetch(`${serverUrl}/rooms${path}`, {
        method,
        headers: {
            "Content-Type": "application/json",
            ...(person && { Authorization: `Bearer ${person.token}` }),
        },
        body: body && JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, ...(text && JSON.parse(text)) };
};

const createRoom = async (owner, isPrivate = true) =>
    (await call(owner, "POST", "", { name: "Test room", isPrivate })).id;

const join = async (person, roomId) => {
    const user = await joinRoom(person?.name || "Guest", roomId, person?.token);
    connections.push(user);
    return user;
};

// Try to join, and return the reason for being refused
const joinRefused = async (person, roomId) => {
    const user = new TestUser(person?.name || "Guest", roomId, person?.token);
    connections.push(user);
    await waitFor(() => user.received("room-error").length, "the server to refuse");
    assert.equal(user.synced, false);
    assert.equal(user.members.length, 0);
    return user.received("room-error")[0].data.message;
};

const invite = async (owner, roomId, role) =>
    (await call(owner, "POST", `/${roomId}/invites`, { role })).token;
const accept = (person, token) => call(person, "POST", "/accept-invite", { token });
const addMember = async (owner, roomId, person, role) =>
    accept(person, await invite(owner, roomId, role));
const roleOf = (user) => user.received("room-info").at(-1).data.role;

before(async () => {
    server = await startServer();
    pool = new Pool({ connectionString: databaseUrl });
    people = {
        ann: await createPerson("ann", 1),
        bob: await createPerson("bob", 2),
        eve: await createPerson("eve", 3),
    };
});

beforeEach(() => (connections = []));
afterEach(() => connections.forEach((user) => user.leave()));

after(async () => {
    await stopServer(server);
    await pool.query(
        `DELETE FROM rooms WHERE name = 'Test room' OR name = 'Renamed' OR id LIKE 'rooms-test-%'`
    );
    await pool.query("DELETE FROM users WHERE github_id > $1 AND github_id < $1 + 100", [FIRST_ID]);
    await pool.end();
});

test("only members can enter a private room", async () => {
    const { ann, eve } = people;
    const roomId = await createRoom(ann);
    const owner = await join(ann, roomId);
    owner.type("secret");

    assert.match(await joinRefused(null, roomId), /private.*Sign in/);
    assert.match(await joinRefused(eve, roomId), /private.*invite link/);
    assert.equal(owner.members.length, 1);
});

test("someone who was refused can't read or change the room anyway", async () => {
    const { ann, eve } = people;
    const roomId = await createRoom(ann);
    const owner = await join(ann, roomId);
    owner.type("secret");

    // Eve is connected through a room of her own, and asks about Ann's
    const user = await join(eve, `rooms-test-${crypto.randomUUID()}`);
    user.type("hacked");
    user.socket.emit("yjs-update", {
        roomId,
        update: require("yjs").encodeStateAsUpdate(user.doc),
    });
    assert.ok((await user.socket.emitWithAck("list-versions", { roomId })).error);
    await assert.rejects(
        user.socket.timeout(300).emitWithAck("yjs-sync", { roomId, clientState: new Uint8Array([0]) })
    );
    assert.equal((await join(ann, roomId)).code, "secret");
});

test("anyone can edit a public room, including guests", async () => {
    const roomId = await createRoom(people.ann, false);
    const owner = await join(people.ann, roomId);
    const guest = await join(null, roomId);
    assert.equal(roleOf(guest), "editor");
    guest.type("hello");
    await waitFor(() => owner.code === "hello", "the guest's edit");
});

test("an invite link adds people with its role", async () => {
    const { ann, bob, eve } = people;
    const roomId = await createRoom(ann);
    assert.equal((await addMember(ann, roomId, bob, "editor")).roomId, roomId);
    await addMember(ann, roomId, eve, "viewer");

    assert.equal(roleOf(await join(ann, roomId)), "owner");
    assert.equal(roleOf(await join(bob, roomId)), "editor");
    assert.equal(roleOf(await join(eve, roomId)), "viewer");
});

test("viewers see edits but can't make any", async () => {
    const { ann, eve } = people;
    const roomId = await createRoom(ann);
    await addMember(ann, roomId, eve, "viewer");
    const owner = await join(ann, roomId);
    const viewer = await join(eve, roomId);

    owner.type("lesson");
    await waitFor(() => viewer.code === "lesson", "the viewer to see the edit");

    // The viewer's own page would block these. The server has to as well.
    viewer.type(" changed");
    assert.match((await viewer.ask("save-version", { label: "Mine" })).error, /only view/);
    assert.match((await viewer.ask("execute-code", { code: "1" })).error, /only view/);
    assert.equal(owner.code, "lesson");
    assert.equal((await join(ann, roomId)).code, "lesson");
});

test("cancelled, expired and made-up invite links don't work", async () => {
    const { ann, eve } = people;
    const roomId = await createRoom(ann);

    const cancelled = await invite(ann, roomId, "editor");
    const [{ id }] = (await call(ann, "GET", `/${roomId}`)).invites;
    assert.equal((await call(ann, "DELETE", `/${roomId}/invites/${id}`)).status, 204);
    assert.equal((await accept(eve, cancelled)).status, 404);

    const expired = await invite(ann, roomId, "editor");
    await pool.query("UPDATE room_invites SET expires_at = now() WHERE room_id = $1", [roomId]);
    assert.equal((await accept(eve, expired)).status, 404);

    assert.equal((await accept(eve, "made-up")).status, 404);
    assert.equal((await accept(null, "made-up")).status, 401);
    await joinRefused(eve, roomId);
});

test("an owner can't cancel invite links for someone else's room", async () => {
    const { ann, bob } = people;
    const annsRoom = await createRoom(ann);
    const bobsRoom = await createRoom(bob);
    await invite(ann, annsRoom, "editor");
    const [{ id }] = (await call(ann, "GET", `/${annsRoom}`)).invites;
    assert.equal((await call(bob, "DELETE", `/${bobsRoom}/invites/${id}`)).status, 404);
    assert.equal((await call(ann, "GET", `/${annsRoom}`)).invites.length, 1);
});

test("an invite link never lowers someone's role", async () => {
    const { ann, bob } = people;
    const roomId = await createRoom(ann);
    await addMember(ann, roomId, bob, "editor");
    await addMember(ann, roomId, bob, "viewer");
    await addMember(ann, roomId, ann, "viewer");
    const { members } = await call(ann, "GET", `/${roomId}`);
    assert.deepEqual(
        members.map(({ role }) => role),
        ["owner", "editor"]
    );
});

test("only the owner can manage a room", async () => {
    const { ann, bob, eve } = people;
    const roomId = await createRoom(ann);
    await addMember(ann, roomId, bob, "editor");

    for (const person of [bob, eve]) {
        for (const [method, path, body] of [
            ["GET", ""],
            ["PATCH", "", { isPrivate: false }],
            ["POST", "/invites", { role: "editor" }],
            ["PATCH", `/members/${bob.id}`, { role: "viewer" }],
            ["DELETE", `/members/${bob.id}`],
        ]) {
            const { status } = await call(person, method, `/${roomId}${path}`, body);
            assert.equal(status, 403, `${person.name} ${method} ${path}`);
        }
    }
    assert.equal((await call(null, "GET", `/${roomId}`)).status, 401);
    assert.match(await joinRefused(eve, roomId), /private/);
});

test("the owner can't be removed, and nobody can be made a second owner", async () => {
    const { ann, bob } = people;
    const roomId = await createRoom(ann);
    await addMember(ann, roomId, bob, "editor");
    assert.equal((await call(ann, "DELETE", `/${roomId}/members/${ann.id}`)).status, 404);
    const change = await call(ann, "PATCH", `/${roomId}/members/${bob.id}`, { role: "owner" });
    assert.equal(change.status, 400);
    assert.equal((await call(ann, "POST", `/${roomId}/invites`, { role: "owner" })).status, 400);
});

test("a removed person is sent out straight away and can't return", async () => {
    const { ann, bob } = people;
    const roomId = await createRoom(ann);
    await addMember(ann, roomId, bob, "editor");
    const owner = await join(ann, roomId);
    const editor = await join(bob, roomId);

    await call(ann, "DELETE", `/${roomId}/members/${bob.id}`);
    await waitFor(() => !editor.socket.connected, "Bob to be disconnected");
    assert.match(editor.received("room-error")[0].data.message, /no longer have access/);
    await waitFor(() => owner.received("disconnected").length, "Ann to see Bob leave");
    await joinRefused(bob, roomId);
});

test("a role change applies while the person is in the room", async () => {
    const { ann, bob } = people;
    const roomId = await createRoom(ann);
    await addMember(ann, roomId, bob, "editor");
    const owner = await join(ann, roomId);
    const editor = await join(bob, roomId);
    editor.type("a");
    await waitFor(() => owner.code === "a", "Bob's edit");

    await call(ann, "PATCH", `/${roomId}/members/${bob.id}`, { role: "viewer" });
    await waitFor(() => roleOf(editor) === "viewer", "Bob to become a viewer");
    editor.type("b");
    await editor.ask("list-versions"); // by now the server has handled Bob's edit
    assert.equal((await join(ann, roomId)).code, "a");
});

test("making a room private sends out people who aren't members", async () => {
    const { ann, bob } = people;
    const roomId = await createRoom(ann, false);
    await addMember(ann, roomId, bob, "editor");
    const owner = await join(ann, roomId);
    const editor = await join(bob, roomId);
    const guest = await join(null, roomId);

    await call(ann, "PATCH", `/${roomId}`, { isPrivate: true });
    await waitFor(() => !guest.socket.connected, "the guest to be disconnected");
    assert.ok(owner.socket.connected && editor.socket.connected);
    await joinRefused(null, roomId);
});

test("My rooms lists the rooms someone belongs to", async () => {
    const { ann, bob, eve } = people;
    const roomId = await createRoom(ann);
    await addMember(ann, roomId, bob, "viewer");
    await call(ann, "PATCH", `/${roomId}`, { name: "Renamed" });

    const find = async (person) =>
        (await call(person, "GET", "")).rooms.find((room) => room.id === roomId);
    const { updatedAt, ...room } = await find(ann);
    assert.ok(Date.now() - new Date(updatedAt) < 60_000);
    assert.deepEqual(room, {
        id: roomId,
        name: "Renamed",
        isPrivate: true,
        role: "owner",
    });
    assert.equal((await find(bob)).role, "viewer");
    assert.equal(await find(eve), undefined);
});

test("My rooms puts the most recently edited room first", async () => {
    const { ann } = people;
    const older = await createRoom(ann);
    const newer = await createRoom(ann);
    const order = async () =>
        (await call(ann, "GET", "")).rooms
            .map((room) => room.id)
            .filter((id) => id === older || id === newer);
    assert.deepEqual(await order(), [newer, older]);

    const user = await join(ann, older);
    user.type("edited");
    await user.ask("list-versions"); // by now the server has the edit
    user.leave(); // leaving saves the room
    await waitFor(async () => (await order())[0] === older, "the edited room to come first");
});

test("whoever first opens a new room ID owns it, unless they are a guest", async () => {
    const { ann, eve } = people;
    const mine = `rooms-test-${crypto.randomUUID()}`;
    assert.equal(roleOf(await join(ann, mine)), "owner");
    assert.equal(roleOf(await join(eve, mine)), "editor");

    const guests = `rooms-test-${crypto.randomUUID()}`;
    assert.equal(roleOf(await join(null, guests)), "editor");
    assert.equal(roleOf(await join(ann, guests)), "editor");
    assert.equal((await call(ann, "PATCH", `/${guests}`, { isPrivate: true })).status, 403);
});
