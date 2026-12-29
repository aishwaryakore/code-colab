import { fireEvent, render, screen } from "@testing-library/react";
import toast from "react-hot-toast";
import HomePage from "./HomePage";
import { useAuth } from "../AuthContext";

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate }), {
    virtual: true,
});
jest.mock("../AuthContext", () => ({ useAuth: jest.fn() }));

const guest = { user: null, isSigningIn: false, signIn: jest.fn(), signOut: jest.fn() };

beforeEach(() => {
    mockNavigate.mockClear();
    jest.spyOn(toast, "error").mockImplementation(() => {});
    jest.spyOn(toast, "success").mockImplementation(() => {});
    useAuth.mockReturnValue(guest);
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

test("signed-in people join with their GitHub name", () => {
    useAuth.mockReturnValue({ ...guest, user: { username: "ann-dev", avatarUrl: "a.png" } });
    render(<HomePage />);
    expect(screen.queryByPlaceholderText("Username")).toBeNull();

    fireEvent.change(roomInput(), { target: { value: "my-room" } });
    clickJoin();
    expect(mockNavigate).toHaveBeenCalledWith("/editor/my-room", {
        state: { username: "ann-dev" },
    });
});
