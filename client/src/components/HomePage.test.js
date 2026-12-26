import { fireEvent, render, screen } from "@testing-library/react";
import toast from "react-hot-toast";
import HomePage from "./HomePage";

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate }), {
    virtual: true,
});

beforeEach(() => {
    mockNavigate.mockClear();
    jest.spyOn(toast, "error").mockImplementation(() => {});
    jest.spyOn(toast, "success").mockImplementation(() => {});
    render(<HomePage />);
});

const roomInput = () => screen.getByPlaceholderText("Room ID");
const nameInput = () => screen.getByPlaceholderText("Username");
const clickJoin = () => fireEvent.click(screen.getByRole("button", { name: "Join" }));

test("asks for both fields before joining", () => {
    fireEvent.change(roomInput(), { target: { value: "my-room" } });
    clickJoin();
    expect(toast.error).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
});

test("joining opens the room with the username", () => {
    fireEvent.change(roomInput(), { target: { value: "my-room" } });
    fireEvent.change(nameInput(), { target: { value: "Ann" } });
    clickJoin();
    expect(mockNavigate).toHaveBeenCalledWith("/editor/my-room", {
        state: { username: "Ann" },
    });
});

test("generates a different room ID each time", () => {
    fireEvent.click(screen.getByText("Generate Room ID"));
    const first = roomInput().value;
    fireEvent.click(screen.getByText("Generate Room ID"));
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(roomInput().value).not.toBe(first);
});
