import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import toast from "react-hot-toast";
import HomePage from "./HomePage";
import { useAuth } from "../AuthContext";
import { callRooms } from "../api";
import { useServerStatus } from "../server";

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate }), {
    virtual: true,
});
jest.mock("../server", () => ({ useServerStatus: jest.fn() }));
jest.mock("../api", () => ({ callRooms: jest.fn() }));
jest.mock("../AuthContext", () => ({ useAuth: jest.fn() }));

const guest = { user: null, isSigningIn: false, signIn: jest.fn(), signOut: jest.fn() };

beforeEach(() => {
    mockNavigate.mockClear();
    jest.spyOn(toast, "error").mockImplementation(() => {});
    jest.spyOn(toast, "success").mockImplementation(() => {});
    useAuth.mockReturnValue(guest);
    useServerStatus.mockReturnValue("ready");
    callRooms.mockReset().mockResolvedValue({ rooms: [] });
    sessionStorage.clear();
    window.location.hash = "";
});

const signedIn = { ...guest, user: { username: "ann-dev", avatarUrl: "a.png" } };
const type = (label, value) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
const expectRoom = (roomId, username) =>
    expect(mockNavigate).toHaveBeenCalledWith(`/editor/${roomId}`, { state: { username } });

describe("guests", () => {
    test("start a new room with one click, and get a different one each time", () => {
        render(<HomePage />);
        type("Your name", "Sam");
        click("Start a new room");
        click("Start a new room");
        const [first, second] = mockNavigate.mock.calls.map(([path]) => path);
        expect(first).toMatch(/^\/editor\/[0-9a-f-]{36}$/);
        expect(second).not.toBe(first);
        expectRoom(first.replace("/editor/", ""), "Sam");
    });

    test("need a name", () => {
        render(<HomePage />);
        type("Or join a room", "my-room");
        click("Join");
        click("Start a new room");
        expect(toast.error).toHaveBeenCalledTimes(2);
        expect(mockNavigate).not.toHaveBeenCalled();
        expect(screen.getByLabelText("Your name")).toHaveFocus();
    });

    test("join with a room ID, or a link to a room", () => {
        render(<HomePage />);
        type("Your name", "Sam");
        type("Or join a room", " my-room ");
        click("Join");
        expectRoom("my-room", "Sam");
        type("Or join a room", "https://example.com/editor/other-room");
        click("Join");
        expectRoom("other-room", "Sam");
    });

    test("are asked to sign in when they paste an invite link", () => {
        render(<HomePage />);
        type("Or join a room", "https://example.com/#invite=secret");
        click("Join");
        expect(screen.getByText("You're invited to a room")).toBeInTheDocument();
        click("Continue without the invite");
        expect(screen.getByText("Write code together, live")).toBeInTheDocument();
    });

    test("can sign in with GitHub", () => {
        render(<HomePage />);
        click("Sign in with GitHub");
        expect(guest.signIn).toHaveBeenCalled();
    });
});

describe("signed-in people", () => {
    beforeEach(() => useAuth.mockReturnValue(signedIn));

    test("see their rooms and can open one", async () => {
        callRooms.mockResolvedValue({
            rooms: [
                {
                    id: "room-1",
                    name: "Interview prep",
                    isPrivate: true,
                    role: "viewer",
                    updatedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
                },
            ],
        });
        render(<HomePage />);
        const room = await screen.findByRole("button", { name: /Interview prep/ });
        expect(room).toHaveTextContent("Edited 2 hours ago");
        expect(room).toHaveTextContent("View only");
        fireEvent.click(room);
        expectRoom("room-1", "ann-dev");
    });

    test("can create their first room", async () => {
        callRooms.mockImplementation(async (method) =>
            method === "POST" ? { id: "new-room" } : { rooms: [] }
        );
        render(<HomePage />);
        await screen.findByText("Create your first room");
        click("New room");
        type("Name", "Interview prep");
        fireEvent.click(screen.getByLabelText(/Public/));
        click("Create and open");
        await waitFor(() => expectRoom("new-room", "ann-dev"));
        expect(callRooms).toHaveBeenCalledWith("POST", "", {
            name: "Interview prep",
            isPrivate: false,
        });
    });

    test("can join with a room ID, and close the window with Escape", async () => {
        render(<HomePage />);
        fireEvent.click(await screen.findByText("Join a room with a link or ID"));
        type("Link or room ID", "my-room");
        click("Join");
        expectRoom("my-room", "ann-dev");
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    test("can try again when their rooms don't load", async () => {
        callRooms.mockRejectedValueOnce(new Error("Can't reach the server"));
        render(<HomePage />);
        fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
        expect(await screen.findByText("Create your first room")).toBeInTheDocument();
    });
});

test("an invite link waits until the person has signed in", async () => {
    window.location.hash = "#invite=secret";
    const { rerender } = render(<HomePage />);
    expect(screen.getByText("You're invited to a room")).toBeInTheDocument();
    expect(window.location.hash).toBe("");
    expect(callRooms).not.toHaveBeenCalled();

    callRooms.mockResolvedValue({ roomId: "room-1" });
    useAuth.mockReturnValue(signedIn);
    rerender(<HomePage />);
    await waitFor(() => expectRoom("room-1", "ann-dev"));
    expect(callRooms).toHaveBeenCalledWith("POST", "/accept-invite", { token: "secret" });
});

test("an invite link that no longer works goes back to My rooms", async () => {
    window.location.hash = "#invite=old";
    useAuth.mockReturnValue(signedIn);
    callRooms.mockRejectedValueOnce(new Error("This invite link has expired"));
    render(<HomePage />);
    expect(await screen.findByText("Create your first room")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("This invite link has expired");
});

test("someone who signed in from a room link goes back to that room", async () => {
    sessionStorage.setItem("code-colab-return", "room-1");
    useAuth.mockReturnValue({ ...guest, isSigningIn: true });
    const { rerender } = render(<HomePage />);
    expect(mockNavigate).not.toHaveBeenCalled();

    useAuth.mockReturnValue(signedIn);
    rerender(<HomePage />);
    expectRoom("room-1", "ann-dev");
    expect(sessionStorage.getItem("code-colab-return")).toBeNull();
    await screen.findByText("Create your first room"); // let the list finish loading
});

test("a slow server start is explained", () => {
    useServerStatus.mockReturnValue("waking");
    render(<HomePage />);
    expect(screen.getByRole("status")).toHaveTextContent("Waking up the server");
});
