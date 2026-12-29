const { after, afterEach, before, beforeEach, test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const { Pool } = require("pg");
const { databaseUrl, joinRoom, serverUrl, startServer, stopServer } = require("./helpers");

const APP_URL = "http://localhost:3000";
const sha256 = (text) => crypto.createHash("sha256").update(text).digest("base64url");

let server, github, pool, roomId, users;

// Stands in for GitHub: checks what our server sends, and says who the person is
const startFakeGithub = async () => {
    const fake = { profile: null, codes: new Map() };
    fake.server = http.createServer((req, res) => {
        let body = "";
        req.on("data", (chunk) => (body += chunk));
        req.on("end", () => {
            res.setHeader("Content-Type", "application/json");
            if (req.url === "/login/oauth/access_token") {
                const { client_id, client_secret, code, code_verifier } = JSON.parse(body);
                const valid =
                    client_id === "test-id" &&
                    client_secret === "test-secret" &&
                    fake.codes.get(code) === sha256(code_verifier);
                fake.codes.delete(code);
                res.end(
                    JSON.stringify(
                        valid ? { access_token: "github-token" } : { error: "bad_verification_code" }
                    )
                );
            } else {
                res.statusCode = req.headers.authorization === "Bearer github-token" ? 200 : 401;
                res.end(JSON.stringify(fake.profile));
            }
        });
    });
    await new Promise((resolve) => fake.server.listen(0, resolve));
    fake.url = `http://localhost:${fake.server.address().port}`;
    return fake;
};

const profiles = {
    ann: { id: 900000001, login: "ann-dev", avatar_url: "https://example.com/ann.png" },
    bob: { id: 900000002, login: "bob-dev", avatar_url: "https://example.com/bob.png" },
};

const visit = (path, cookie) =>
    fetch(serverUrl + path, { redirect: "manual", headers: cookie ? { cookie } : {} });

// Steps 1 and 2 of signing in. Returns what the React app receives.
const signInWithGithub = async (profile, verifier, changeState = (state) => state) => {
    github.profile = profile;
    const start = await visit(`/auth/github?challenge=${sha256(verifier)}`);
    const cookie = start.headers.get("set-cookie").split(";")[0];
    const authorize = new URL(start.headers.get("location")).searchParams;

    const code = crypto.randomUUID();
    github.codes.set(code, authorize.get("code_challenge"));
    const state = changeState(authorize.get("state"));
    const end = await visit(`/auth/github/callback?code=${code}&state=${state}`, cookie);
    const location = end.headers.get("location");
    assert.ok(location.startsWith(`${APP_URL}/#`));
    return new URLSearchParams(location.split("#")[1]);
};

const swapCode = (code, verifier) =>
    fetch(`${serverUrl}/auth/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, verifier }),
    });

const signIn = async (profile) => {
    const verifier = crypto.randomUUID();
    const result = await signInWithGithub(profile, verifier);
    const response = await swapCode(result.get("login"), verifier);
    assert.equal(response.status, 200);
    return response.json();
};

const me = (token) =>
    fetch(`${serverUrl}/auth/me`, { headers: { Authorization: `Bearer ${token}` } });

const join = async (name, token) => {
    const user = await joinRoom(name, roomId, token);
    users.push(user);
    return user;
};

before(async () => {
    pool = new Pool({ connectionString: databaseUrl });
    github = await startFakeGithub();
    server = await startServer({
        GITHUB_URL: github.url,
        GITHUB_API_URL: github.url,
        GITHUB_CLIENT_ID: "test-id",
        GITHUB_CLIENT_SECRET: "test-secret",
        CLIENT_URL: APP_URL,
    });
});

beforeEach(() => {
    roomId = `auth-test-${crypto.randomUUID()}`;
    users = [];
});

afterEach(() => users.forEach((user) => user.leave()));

after(async () => {
    await stopServer(server);
    await pool.query("DELETE FROM users WHERE github_id > 900000000 AND github_id < 900000100");
    await pool.query("DELETE FROM rooms WHERE id LIKE 'auth-test-%'");
    await pool.end();
    github.server.close();
});

test("signing in with GitHub creates a session", async () => {
    const { token, user } = await signIn(profiles.ann);
    assert.equal(user.username, "ann-dev");
    assert.equal(user.avatarUrl, "https://example.com/ann.png");

    const response = await me(token);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).user.username, "ann-dev");
});

test("signing in again keeps the same user, even with a new GitHub name", async () => {
    const first = await signIn(profiles.ann);
    const second = await signIn({ ...profiles.ann, login: "ann-renamed" });
    assert.equal(second.user.id, first.user.id);
    assert.equal(second.user.username, "ann-renamed");
});

test("a sign-in that this browser didn't start is refused", async () => {
    const result = await signInWithGithub(profiles.ann, "verifier", () => "wrong-state");
    assert.equal(result.get("login_error"), "failed");
    assert.equal(result.get("login"), null);
});

test("a login code only works once, and only in the browser that asked for it", async () => {
    const stolen = await signInWithGithub(profiles.ann, "ann's secret");
    assert.equal((await swapCode(stolen.get("login"), "a guess")).status, 401);

    const result = await signInWithGithub(profiles.ann, "ann's secret");
    assert.equal((await swapCode(result.get("login"), "ann's secret")).status, 200);
    assert.equal((await swapCode(result.get("login"), "ann's secret")).status, 401);
});

test("cancelling on GitHub sends the person back", async () => {
    const response = await visit("/auth/github/callback?error=access_denied");
    assert.equal(response.headers.get("location"), `${APP_URL}/#login_error=cancelled`);
});

test("signing out ends the session", async () => {
    const { token } = await signIn(profiles.ann);
    await fetch(`${serverUrl}/auth/session`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal((await me(token)).status, 401);
});

test("browsers are told that our app may sign people out", async () => {
    const response = await fetch(`${serverUrl}/auth/session`, { method: "OPTIONS" });
    assert.equal(response.headers.get("access-control-allow-origin"), APP_URL);
    assert.match(response.headers.get("access-control-allow-methods"), /DELETE/);
    assert.match(response.headers.get("access-control-allow-headers"), /Authorization/);
});

test("expired and made-up sessions don't work", async () => {
    const { token } = await signIn(profiles.ann);
    await pool.query("UPDATE sessions SET expires_at = now() WHERE token_hash = $1", [
        sha256(token),
    ]);
    assert.equal((await me(token)).status, 401);
    assert.equal((await me("made-up")).status, 401);
});

test("the database never holds a usable session token", async () => {
    const { token } = await signIn(profiles.ann);
    const { rows } = await pool.query("SELECT * FROM sessions");
    assert.ok(rows.length);
    assert.ok(!JSON.stringify(rows).includes(token));
});

test("signed-in people can't pretend to be someone else in a room", async () => {
    const { token } = await signIn(profiles.bob);
    const bob = await join("ann-dev", token);
    assert.equal(bob.members[0].username, "bob-dev");
    assert.equal(bob.members[0].isGuest, false);
});

test("guests can still join, and are marked as guests", async () => {
    for (const token of [undefined, "made-up"]) {
        const guest = await join("ann-dev", token);
        const member = guest.members.find(({ socketId }) => socketId === guest.socket.id);
        assert.equal(member.username, "ann-dev");
        assert.equal(member.isGuest, true);
    }
});
