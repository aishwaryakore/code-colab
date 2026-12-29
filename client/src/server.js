import { useEffect, useState } from "react";

const HEALTH_URL = `${process.env.REACT_APP_BACKEND_URL}/health`;
const GIVE_UP_AFTER = 2 * 60 * 1000;
const RETRY_AFTER = 2000;
const SLOW_AFTER = 3000; // don't mention short waits

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isAwake = async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30 * 1000);
    try {
        const response = await fetch(HEALTH_URL, { cache: "no-store", signal: controller.signal });
        return response.ok;
    } catch {
        return false;
    } finally {
        clearTimeout(timer);
    }
};

const keepTrying = async () => {
    const deadline = Date.now() + GIVE_UP_AFTER;
    while (!(await isAwake())) {
        if (Date.now() > deadline) throw new Error("Can't reach the server. Please try again.");
        await pause(RETRY_AFTER);
    }
};

let waiting = null;

// The free server sleeps when nobody uses it, and takes about a minute to start.
// Asking it something wakes it up. Everyone who calls this shares one attempt.
export const waitForServer = () => {
    waiting ||= keepTrying().catch((err) => {
        waiting = null; // so the next call tries again
        throw err;
    });
    return waiting;
};

// "ready", "waking" (only once it's slow enough to mention) or "failed"
export const useServerStatus = () => {
    const [status, setStatus] = useState("ready");

    useEffect(() => {
        let isMounted = true;
        const update = (value) => isMounted && setStatus(value);
        const timer = setTimeout(() => update("waking"), SLOW_AFTER);
        waitForServer()
            .then(() => update("ready"))
            .catch(() => update("failed"))
            .finally(() => clearTimeout(timer));
        return () => {
            isMounted = false;
            clearTimeout(timer);
        };
    }, []);

    return status;
};
