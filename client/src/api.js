import { getSession } from "./auth";
import { waitForServer } from "./server";

// Call one of the server's room routes as the signed-in user
export const callRooms = async (method, path = "", body) => {
    await waitForServer();
    let response;
    try {
        response = await fetch(`${process.env.REACT_APP_BACKEND_URL}/rooms${path}`, {
            method,
            headers: {
                Authorization: `Bearer ${getSession()?.token}`,
                "Content-Type": "application/json",
            },
            body: body && JSON.stringify(body),
        });
    } catch {
        throw new Error("Can't reach the server. Please try again.");
    }
    const data = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
        const error = new Error(data?.error || "Something went wrong. Please try again.");
        error.status = response.status;
        throw error;
    }
    return data;
};
