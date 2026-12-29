// Where the React app runs. Only it may call our HTTP routes from a browser.
const APP_URL = (process.env.CLIENT_URL || "http://localhost:3000").trim().replace(/\/+$/, "");

const allowApp = (req, res, next) => {
    res.set({
        "Access-Control-Allow-Origin": APP_URL,
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE",
        "Cache-Control": "no-store",
        Vary: "Origin",
    });
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
};

module.exports = { APP_URL, allowApp };
