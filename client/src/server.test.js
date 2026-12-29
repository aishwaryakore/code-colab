import { waitForServer } from "./server";

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

// Let waiting promises finish, then move the clock forward
const advance = async (ms) => {
    for (let passed = 0; passed < ms; passed += 1000) {
        for (let i = 0; i < 10; i++) await Promise.resolve();
        jest.advanceTimersByTime(1000);
    }
};

test("gives up after two minutes, then tries again and waits until it answers", async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error("asleep"));
    const failed = jest.fn();
    waitForServer().catch(failed);
    await advance(100 * 1000);
    expect(failed).not.toHaveBeenCalled();
    await advance(30 * 1000);
    expect(failed).toHaveBeenCalled();

    const ready = jest.fn();
    global.fetch = jest.fn().mockRejectedValueOnce(new Error("asleep")).mockResolvedValue({ ok: true });
    waitForServer().then(ready);
    waitForServer(); // shares the same attempt
    await advance(5000);
    expect(ready).toHaveBeenCalled();
    expect(global.fetch).toHaveBeenCalledTimes(2);
});
