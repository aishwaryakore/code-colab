import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import toast from "react-hot-toast";
import HomePage from "./HomePage";
import { useAuth } from "../AuthContext";
import { callRooms } from "../api";

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate }), {
    virtual: true,
});
jest.mock("../api", () => ({ callRooms: jest.fn() }));
jest.mock("../AuthContext", () => ({ useAuth: jest.fn() }));

const guest = { user: null, isSigningIn: false, signIn: jest.fn(), signOut: jest.fn() };

beforeEach(() => {
    mockNavigate.mockClear();
    jest.spyOn(toast, "error").mockImplementation(() => {});
    jest.spyOn(toast, "success").mockImplementation(() => {});
    useAuth.mockReturnValue(guest);
    callRooms.mockReset().mockResolvedValue({ rooms: [] });
    sessionStorage.clear();
    window.location.hash = "";
});

const roomInput = () => screen.getByPlaceholderText("Room ID");
const nameInput = () => screen.getByPlaceholderText("Username");
const clickJoin = () => fireEvent.click(screen.getByRole("button", { name: /^Join/ }));

test("asks for both fields before joining", () => {
    render(<HomePage />);
    fireEvent.change(roomInput(), { target: { value: "my-room" } });
    clickJoin();
    expect(toast.error).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
});

test("joining opens the room with the username", () => {
    render(<HomePage />);
    fireEvent.change(roomInput(), { target: { value: "my-room" } });
    fireEvent.change(nameInput(), { target: { value: "Ann" } });
    clickJoin();
    expect(mockNavigate).toHaveBeenCalledWith("/editor/my-room", {
        state: { username: "Ann" },
    });
});

test("generates a different room ID each time", () => {
    render(<HomePage />);
    fireEvent.click(screen.getByText("Generate Room ID"));
    const first = roomInput().value;
    fireEvent.click(screen.getByText("Generate Room ID"));
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(roomInput().value).not.toBe(first);
});

test("guests can start signing in with GitHub", () => {
    render(<HomePage />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in with GitHub" }));
    expect(guest.signIn).toHaveBeenCalled();
});

const signedIn = { ...guest, user: { username: "ann-dev", avatarUrl: "a.png" } };

test("signed-in people join with their GitHub name", async () => {
    useAuth.mockReturnValue(signedIn);
    render(<HomePage />);
    await screen.findByText(/No rooms yet/);
    expect(screen.queryByPlaceholderText("Username")).toBeNull();

    fireEvent.change(roomInput(), { target: { value: "my-room" } });
    clickJoin();
    expect(mockNavigate).toHaveBeenCalledWith("/editor/my-room", {
        state: { username: "ann-dev" },
    });
});

test("signed-in people see their rooms and can open one", async () => {
    useAuth.mockReturnValue(signedIn);
    callRooms.mockResolvedValue({
        rooms: [{ id: "room-1", name: "Interview prep", isPrivate: true, role: "owner" }],
    });
    render(<HomePage />);
    fireEvent.click(await screen.findByText("Interview prep"));
    expect(mockNavigate).toHaveBeenCalledWith("/editor/room-1", {
        state: { username: "ann-dev" },
    });
});

test("an invite link waits until the person has signed in", async () => {
    window.location.hash = "#invite=secret";
    const { rerender } = render(<HomePage />);
    expect(screen.getByText(/You've been invited/)).toBeInTheDocument();
    expect(window.location.hash).toBe("");
    expect(callRooms).not.toHaveBeenCalled();

    callRooms.mockImplementation(async (method) =>
        method === "POST" ? { roomId: "room-1" } : { rooms: [] }
    );
    useAuth.mockReturnValue(signedIn);
    rerender(<HomePage />);
    await waitFor(() =>
        expect(mockNavigate).toHaveBeenCalledWith("/editor/room-1", {
            state: { username: "ann-dev" },
        })
    );
    expect(callRooms).toHaveBeenCalledWith("POST", "/accept-invite", { token: "secret" });
});
