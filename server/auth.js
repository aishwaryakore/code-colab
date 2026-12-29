const crypto = require("node:crypto");
const express = require("express");
const axios = require("axios");
const { pool } = require("./db");

// The tests replace these with a fake GitHub
const GITHUB_URL = process.env.GITHUB_URL || "https://github.com";
const GITHUB_API_URL = process.env.GITHUB_API_URL || "https://api.github.com";
const CLIENT_ID = process.env.GITHUB_CLIENT_ID?.trim();
const CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET?.trim();
// Where the React app runs. People are only ever sent back to this address.
const APP_URL = (process.env.CLIENT_URL || "http://localhost:3000").trim().replace(/\/+$/, "");

const SESSION_DAYS = 30;
const LOGIN_CODE_MS = 60 * 1000;
const COOKIE = "github_sign_in";

const randomText = () => crypto.randomBytes(32).toString("base64url");
const sha256 = (text) => crypto.createHash("sha256").update(text).digest("base64url");
const isHash = (value) => typeof value === "string" && /^[\w-]{43}$/.test(value);

// One-time codes for people who just signed in: code -> { userId, challenge, expires }
const loginCodes = new Map();

const createLoginCode = (userId, challenge) => {
    const now = Date.now();
    for (const [code, login] of loginCodes) if (login.expires < now) loginCodes.delete(code);

    const code = randomText();
    loginCodes.set(code, { userId, challenge, expires: now + LOGIN_CODE_MS });
    return code;
};

// Each code works once, and only for the browser that started signing in
const useLoginCode = (code, verifier) => {
    const login = loginCodes.get(code);
    loginCodes.delete(code);
    if (!login || login.expires < Date.now()) return null;
    if (typeof verifier !== "string" || sha256(verifier) !== login.challenge) return null;
    return login.userId;
};

const saveUser = async ({ id, login, avatar_url }) => {
    const { rows } = await pool.query(
        `INSERT INTO users (github_id, username, avatar_url) VALUES ($1, $2, $3)
         ON CONFLICT (github_id) DO UPDATE
         SET username = EXCLUDED.username, avatar_url = EXCLUDED.avatar_url
         RETURNING id`,
        [id, login, avatar_url]
    );
    return rows[0].id;
};

// The browser gets the token. The database only gets its hash, so a leaked
// database can't be used to sign in as anyone.
const createSession = async (userId) => {
    const token = randomText();
    await pool.query("DELETE FROM sessions WHERE expires_at < now()");
    await pool.query(
        `INSERT INTO sessions (token_hash, user_id, expires_at)
         VALUES ($1, $2, now() + make_interval(days => $3))`,
        [sha256(token), userId, SESSION_DAYS]
    );
    return token;
};

const findUser = async (token) => {
    if (!token || typeof token !== "string") return null;
    const { rows } = await pool.query(
        `SELECT users.id, users.username, users.avatar_url AS "avatarUrl"
         FROM sessions JOIN users ON users.id = sessions.user_id
         WHERE sessions.token_hash = $1 AND sessions.expires_at > now()`,
        [sha256(token)]
    );
    return rows[0] || null;
};

const getToken = (req) => req.get("authorization")?.replace(/^Bearer /, "");

const getSignInCookie = (req) => {
    const cookie = (req.get("cookie") || "")
        .split("; ")
        .find((item) => item.startsWith(`${COOKIE}=`));
    try {
        const value = cookie.slice(COOKIE.length + 1);
        return JSON.parse(Buffer.from(value, "base64url").toString());
    } catch {
        return null;
    }
};

const cookieOptions = {
    httpOnly: true, // JavaScript on the page can't read it
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production", // https only
    path: "/auth",
};

const router = express.Router();
router.use(express.json({ limit: "10kb" }));

// Only our own React app may call these from a browser
router.use((req, res, next) => {
    res.set({
        "Access-Control-Allow-Origin": APP_URL,
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Allow-Methods": "GET, POST, DELETE",
        "Cache-Control": "no-store",
        Vary: "Origin",
    });
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
});

const sendBack = (res, result) =>
    res.redirect(`${APP_URL}/#${new URLSearchParams(result).toString()}`);

// Step 1: send the person to GitHub
router.get("/github", (req, res) => {
    if (!CLIENT_ID || !CLIENT_SECRET) return sendBack(res, { login_error: "unavailable" });
    const { challenge } = req.query;
    if (!isHash(challenge)) return sendBack(res, { login_error: "failed" });

    const state = randomText();
    const verifier = randomText();
    const saved = Buffer.from(JSON.stringify({ state, verifier, challenge })).toString("base64url");
    res.cookie(COOKIE, saved, { ...cookieOptions, maxAge: 10 * 60 * 1000 });

    const params = new URLSearchParams({
        client_id: CLIENT_ID,
        state,
        code_challenge: sha256(verifier),
        code_challenge_method: "S256",
    });
    res.redirect(`${GITHUB_URL}/login/oauth/authorize?${params}`);
});

// Step 2: GitHub sends the person back with a code
router.get("/github/callback", async (req, res) => {
    const saved = getSignInCookie(req);
    res.clearCookie(COOKIE, cookieOptions);

    const { code, state, error } = req.query;
    if (error) {
        return sendBack(res, {
            login_error: error === "access_denied" ? "cancelled" : "failed",
        });
    }
    // The state must match, so nobody can trick a browser into finishing someone else's sign-in
    if (!code || !saved?.state || state !== saved.state) {
        return sendBack(res, { login_error: "failed" });
    }

    try {
        const { data: github } = await axios.post(
            `${GITHUB_URL}/login/oauth/access_token`,
            {
                client_id: CLIENT_ID,
                client_secret: CLIENT_SECRET,
                code,
                code_verifier: saved.verifier,
            },
            { headers: { Accept: "application/json" }, timeout: 10000 }
        );
        if (!github.access_token) throw new Error(github.error || "no access token");

        const { data: profile } = await axios.get(`${GITHUB_API_URL}/user`, {
            headers: { Authorization: `Bearer ${github.access_token}` },
            timeout: 10000,
        });
        // We only needed GitHub to say who this is, so its token isn't kept
        const userId = await saveUser(profile);
        sendBack(res, { login: createLoginCode(userId, saved.challenge) });
    } catch (err) {
        console.error("GitHub sign-in failed:", err.message);
        sendBack(res, { login_error: "failed" });
    }
});

// Step 3: the React app swaps the one-time code for a session
router.post("/session", async (req, res) => {
    const userId = useLoginCode(req.body?.code, req.body?.verifier);
    if (!userId) return res.status(401).json({ error: "Please sign in again" });

    const token = await createSession(userId);
    res.json({ token, user: await findUser(token) });
});

// Who is signed in?
router.get("/me", async (req, res) => {
    const user = await findUser(getToken(req));
    if (!user) return res.status(401).json({ error: "Not signed in" });
    res.json({ user });
});

router.delete("/session", async (req, res) => {
    const token = getToken(req);
    if (token) await pool.query("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
    res.sendStatus(204);
});

router.use((err, req, res, next) => {
    console.error("Sign-in error:", err.message);
    res.status(err.status || 500).json({ error: "Something went wrong. Please try again." });
});

module.exports = { router, findUser };
