import React, { useCallback, useEffect, useState, useRef } from 'react'
import Client from './Client'
import Editor from './Editor'
import { initSocket } from '../Socket'
import { useLocation, useParams, useNavigate } from 'react-router-dom'
import { toast } from "react-hot-toast";
import { FaCog, FaLock, FaRegClipboard, FaSignOutAlt, FaUserPlus } from "react-icons/fa";
import "../home.css";
import Terminal from './Terminal'
import VersionHistory from './VersionHistory'
import RoomSettings from './RoomSettings'
import InviteDialog from './InviteDialog'
import RoomLinkPrompt from './RoomLinkPrompt'
import ServerNotice from './ServerNotice'
import { useAuth } from '../AuthContext'
import { createRoomLink } from '../invites'
import { LANGUAGES } from '../languages'
import { waitForServer } from '../server'

const TITLE = document.title;

const Room = ({ roomId, username }) => {
    const [members, setMembers] = useState([])
    const [room, setRoom] = useState({}); // name, isPrivate, and your role
    const [dialog, setDialog] = useState(null); // "invite", "settings" or null
    const closeDialog = useCallback(() => setDialog(null), []);
    const canEdit = room.role !== "viewer";

    const [hasJoined, setHasJoined] = useState(false);

    const socketRef = useRef(null);
    const navigate = useNavigate();
    const codeRef = useRef(null);
    const editorRef = useRef(null);
    const docRef = useRef(null); // the shared document, created by Editor
    const [language, setLanguage] = useState(LANGUAGES[0].id); // same for everyone

    useEffect(() => {
        let hasLeft = false;
        const giveUp = (message) => {
            toast.error(message);
            navigate("/");
        };

        const init = async () => {
            try {
                await waitForServer(); // it may be asleep
            } catch (err) {
                if (!hasLeft) giveUp(err.message);
                return;
            }
            if (hasLeft) return;
            const socket = await initSocket();
            if (hasLeft) return socket.disconnect();
            socketRef.current = socket;

            let hasConnected = false;
            let failures = 0;
            socket.on("connect_error", (err) => {
                console.log("Error", err);
                failures += 1;
                if (!hasConnected && failures >= 3) {
                    return giveUp("Couldn't connect to the room. Please try again later.");
                }
                if (hasConnected) {
                    // stay on the page: edits are kept and merged on reconnect
                    toast.loading("Connection lost. Reconnecting...", { id: "connection" });
                }
                // when the server itself said no, we have to try again ourselves
                if (!socket.active) setTimeout(() => !hasLeft && socket.connect(), 2000);
            });
            // runs on the first connection and after every reconnect
            socketRef.current.on("connect", () => {
                hasConnected = true;
                toast.dismiss("connection");
                socketRef.current.emit("join", {
                    roomId,
                    username,
                });
            });
            socketRef.current.on("room-error", ({ message }) => {
                toast.error(message);
                navigate("/");
            });

            // sent when you join, and whenever the owner changes something
            socketRef.current.on("room-info", setRoom);
            socketRef.current.on("members-changed", ({ clients }) => setMembers(clients));

            socketRef.current.on(
                "joined",
                ({ clients, username: newcomer, socketId }) => {
                    if (socketId !== socketRef.current.id) {
                        toast.success(`${newcomer} joined the room.`);
                    }
                    setHasJoined(true);
                    setMembers(clients)
                }
            );
            socketRef.current.on("disconnected", ({ socketId, username }) => {
                toast.success(`${username} left the room`);
                setMembers((prev) => {
                    return prev.filter((client) => client.socketId !== socketId);
                });
            });

        }
        init()
        return () => {
            hasLeft = true;
            toast.dismiss("connection");
            socketRef.current?.off("joined");
            socketRef.current?.off("disconnected");
            socketRef.current?.disconnect();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- connect only once
    }, [])

    // Show the room's name on the browser tab
    useEffect(() => {
        if (room.name) document.title = `${room.name} | code-colab`;
        return () => {
            document.title = TITLE;
        };
    }, [room.name]);

    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(createRoomLink(roomId));
            toast.success("Room link copied");
        } catch (error) {
            console.log(error);
            toast.error("Unable to copy the link");
        }
    };

    const leaveRoom = async () => {
        navigate("/");
    };

    return (
        <div
            className="container-fluid vh-100 d-flex flex-column"
            style={{ backgroundColor: "#2e3440", color: "#eceff4" }}
        >
            <div className="row flex-grow-1">
                {/* Sidebar */}
                <div
                    className="cc-sidebar col-md-2 d-flex flex-column"
                    style={{ backgroundColor: "#3b4252", color: "#eceff4" }}
                >
                    <img
                        src="/images/codecast.png"
                        alt="Logo"
                        className="img-fluid mx-auto mt-3"
                        style={{ maxWidth: "100px" }}
                    />
                    <hr style={{ borderColor: "#4c566a", marginTop: "0.5rem" }} />
                    {room.name && (
                        <div className="px-2 mb-3" style={{ overflowWrap: "anywhere" }}>
                            <strong>
                                {room.isPrivate && (
                                    <FaLock title="Private" size={12} className="me-2" />
                                )}
                                {room.name}
                            </strong>
                        </div>
                    )}
                    {!canEdit && (
                        <div className="px-2 mb-3" style={{ color: "#ebcb8b" }}>
                            You can view this room, but not edit it.
                        </div>
                    )}
                    <div className="d-flex flex-column flex-grow-1 overflow-auto px-2">
                        <span className="mb-2" style={{ fontWeight: "500" }}>
                            Members
                        </span>
                        {members.map((member) => (
                            <Client
                                key={member.socketId}
                                username={member.username}
                                color={member.color}
                                avatarUrl={member.avatarUrl}
                                isGuest={member.isGuest}
                                role={member.role}
                            />
                        ))}
                    </div>
                    <hr style={{ borderColor: "#4c566a" }} />
                    <div className="px-2">
                        {room.role === "owner" && (
                            <button
                                className="btn w-100 mb-2 d-flex align-items-center justify-content-center"
                                onClick={() => setDialog("invite")}
                                style={{
                                    backgroundColor: "#88c0d0",
                                    border: "none",
                                    color: "#2e3440",
                                    fontWeight: "bold",
                                }}
                            >
                                <FaUserPlus size={18} style={{ marginRight: "8px" }} />
                                Invite people
                            </button>
                        )}
                        {/* in a private room, the link alone doesn't let anyone in */}
                        {room.role && room.role !== "owner" && !room.isPrivate && (
                            <button
                                className="btn w-100 mb-2 d-flex align-items-center justify-content-center"
                                onClick={copyLink}
                                style={{
                                    backgroundColor: "#88c0d0",
                                    border: "none",
                                    color: "#2e3440",
                                    fontWeight: "bold",
                                }}
                            >
                                <FaRegClipboard size={18} style={{ marginRight: "8px" }} />
                                Copy link
                            </button>
                        )}
                    </div>
                    {socketRef.current && (
                        <VersionHistory
                            socketRef={socketRef}
                            roomId={roomId}
                            canEdit={canEdit}
                            onRestore={(code) => editorRef.current.setValue(code)}
                        />
                    )}
                    <div className="mb-3 px-2">
                        {room.role === "owner" && (
                            <button
                                className="btn w-100 mb-2 d-flex align-items-center justify-content-center"
                                onClick={() => setDialog("settings")}
                                style={{
                                    backgroundColor: "#4c566a",
                                    border: "none",
                                    color: "#eceff4",
                                    fontWeight: "bold",
                                }}
                            >
                                <FaCog size={18} style={{ marginRight: "8px" }} />
                                Settings
                            </button>
                        )}
                        <button
                            className="btn w-100 d-flex align-items-center justify-content-center"
                            onClick={leaveRoom}
                            style={{
                                backgroundColor: "#bf616a",
                                border: "none",
                                color: "#eceff4",
                                fontWeight: "bold",
                            }}
                        >
                            <FaSignOutAlt size={18} style={{ marginRight: "8px" }} />
                            Leave room
                        </button>
                    </div>
                </div>

                {/* Main Editor */}
                <div
                    className="col-md-10 d-flex flex-column"
                    style={{ backgroundColor: "#2e3440", color: "#eceff4" }}
                >
                    <Editor
                        // start with a fresh copy if your access changes
                        key={canEdit ? "edit" : "view"}
                        canEdit={canEdit}
                        socketRef={socketRef}
                        editorRef={editorRef}
                        docRef={docRef}
                        language={language}
                        onLanguageChange={setLanguage}
                        roomId={roomId}
                        user={members.find((m) => m.socketId === socketRef.current?.id)}
                        onCodeChange={(code) => {
                            codeRef.current = code;
                        }}
                    />
                    {socketRef.current  && (
                        <Terminal
                            socketRef={socketRef}
                            roomId={roomId}
                            codeRef={codeRef}
                            docRef={docRef}
                            language={language}
                            canEdit={canEdit}
                        />
                    )}
                </div>
            </div>
            {!hasJoined && <ServerNotice />}
            {dialog === "settings" && room.role === "owner" && (
                <RoomSettings roomId={roomId} onClose={closeDialog} />
            )}
            {dialog === "invite" && room.role === "owner" && (
                <InviteDialog
                    roomId={roomId}
                    isPrivate={room.isPrivate}
                    onClose={closeDialog}
                />
            )}
        </div>
    )


}

// Signed-in people go straight into the room. Guests need a name first, which they
// have already typed unless they opened a link.
const EditorPage = () => {
    const { roomId } = useParams();
    const { state, pathname } = useLocation();
    const navigate = useNavigate();
    const { user } = useAuth();
    const [memberName] = useState(user?.username); // stays the same while in the room
    const username = memberName || state?.username;

    if (!username) {
        // kept with the page, so a refresh doesn't ask again
        const join = (name) => navigate(pathname, { replace: true, state: { username: name } });
        return <RoomLinkPrompt roomId={roomId} onJoin={join} />;
    }
    return <Room key={roomId} roomId={roomId} username={username} />;
};

export default EditorPage
