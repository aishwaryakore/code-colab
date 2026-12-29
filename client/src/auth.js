const SERVER_URL = process.env.REACT_APP_BACKEND_URL;
const SESSION_KEY = "code-colab-session"; // { token, user }, kept after closing the tab
const VERIFIER_KEY = "code-colab-verifier"; // proves this browser started the sign-in
const RETURN_KEY = "code-colab-return"; // the room to go back to after signing in

export const getSession = () => {
    try {
        return JSON.parse(localStorage.getItem(SESSION_KEY));
    } catch {
        return null;
    }
};

const saveSession = (session) => localStorage.setItem(SESSION_KEY, JSON.stringify(session));
const clearSession = () => localStorage.removeItem(SESSION_KEY);

const toBase64Url = (bytes) =>
    btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");

// Go to GitHub. The server gets a hash of our secret now, and the secret itself later.
export const startSignIn = async (returnRoom) => {
    if (!window.crypto?.subtle) {
        throw new Error("Signing in only works on https or localhost");
    }
    const verifier = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
    sessionStorage.setItem(VERIFIER_KEY, verifier);
    if (returnRoom) sessionStorage.setItem(RETURN_KEY, returnRoom);
    else sessionStorage.removeItem(RETURN_KEY);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    const challenge = toBase64Url(new Uint8Array(hash));
    window.location.assign(`${SERVER_URL}/auth/github?challenge=${challenge}`);
};

// The room someone was opening when they went to sign in, if any. Only works once.
export const takeReturnRoom = () => {
    const roomId = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    return roomId;
};

// Back from GitHub: read the result from the address, then remove it
export const readSignInResult = () => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const code = params.get("login");
    const error = params.get("login_error");
    if (!code && !error) return null;
    window.history.replaceState(null, "", window.location.pathname);
    return { code, error };
};

// Swap the one-time code for a session
export const finishSignIn = async (code) => {
    const verifier = sessionStorage.getItem(VERIFIER_KEY);
    sessionStorage.removeItem(VERIFIER_KEY);
    const response = await fetch(`${SERVER_URL}/auth/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, verifier }),
    });
    if (!response.ok) throw new Error("Sign-in failed. Please try again.");
    const session = await response.json();
    saveSession(session);
    return session.user;
};

const callWithToken = (path, method) =>
    fetch(SERVER_URL + path, {
        method,
        headers: { Authorization: `Bearer ${getSession()?.token}` },
    });

// Ask the server if the saved session still works. Returns the user, or null.
export const checkSession = async () => {
    const session = getSession();
    const response = await callWithToken("/auth/me", "GET");
    if (response.status === 401) {
        clearSession();
        return null;
    }
    if (!response.ok) return session.user; // a server problem, not a sign-in problem
    const { user } = await response.json();
    saveSession({ ...session, user });
    return user;
};

export const endSession = async () => {
    const request = callWithToken("/auth/session", "DELETE");
    clearSession(); // sign out here even if the server can't be reached
    await request;
};
