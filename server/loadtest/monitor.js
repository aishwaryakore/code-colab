// Loaded into the server only during a load test, to measure how busy it is.
const { performance } = require("node:perf_hooks");

let start;
process.on("message", (message) => {
    if (message === "start") start = performance.eventLoopUtilization();
    if (message === "stop") {
        process.send({
            busy: performance.eventLoopUtilization(start).utilization,
            memoryMb: process.memoryUsage().rss / 1024 / 1024,
        });
    }
});
