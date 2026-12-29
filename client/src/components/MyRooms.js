import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { FaGlobe, FaLock } from "react-icons/fa";
import { callRooms } from "../api";
import { timeAgo } from "../timeAgo";
import Header from "./Header";
import JoinRoomDialog from "./JoinRoomDialog";
import NewRoomDialog from "./NewRoomDialog";

const describeRole = ({ role, isPrivate }) => {
    if (role === "owner") return "Owner";
    // anyone can edit a public room, even its viewers
    return role === "viewer" && isPrivate ? "View only" : "Can edit";
};

// What people see when they are signed in
const MyRooms = ({ user, signOut, openRoom, openInvite }) => {
    const [rooms, setRooms] = useState(null); // null while loading
    const [loadFailed, setLoadFailed] = useState(false);
    const [dialog, setDialog] = useState(null); // "new", "join" or null
    const closeDialog = useCallback(() => setDialog(null), []);

    const loadRooms = useCallback(() => {
        setLoadFailed(false);
        callRooms("GET")
            .then((data) => setRooms(data.rooms))
            .catch((err) => {
                setLoadFailed(true);
                toast.error(err.message);
            });
    }, []);

    useEffect(loadRooms, [loadRooms]);

    const renderRooms = () => (
        <main className="cc-rooms-page">
            <div className="cc-rooms-top">
                <h1>My rooms</h1>
                <button className="cc-button" onClick={() => setDialog("join")}>
                    Join a room
                </button>
                <button className="cc-button cc-primary" onClick={() => setDialog("new")}>
                    New room
                </button>
            </div>
            {loadFailed ? (
                <p className="cc-text">
                    Your rooms couldn't be loaded.
                    <button className="cc-link" onClick={loadRooms}>
                        Try again
                    </button>
                </p>
            ) : (
                !rooms && <p className="cc-text">Loading your rooms...</p>
            )}
            {rooms && (
                <ul className="cc-rooms">
                    {rooms.map((room) => (
                        <li key={room.id}>
                            <button className="cc-room" onClick={() => openRoom(room.id)}>
                                {room.isPrivate ? (
                                    <FaLock title="Private" color="#ebcb8b" />
                                ) : (
                                    <FaGlobe title="Public" color="#a3be8c" />
                                )}
                                <span className="cc-room-name">
                                    {room.name || room.id}
                                    <small>Edited {timeAgo(room.updatedAt)}</small>
                                </span>
                                <span className="cc-room-role">{describeRole(room)}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </main>
    );

    const renderFirstVisit = () => (
        <main className="cc-center">
            <div className="cc-column align-items-center text-center">
                <div>
                    <h1 className="cc-title">Create your first room</h1>
                    <p className="cc-text">
                        Your code is saved as you type, and your rooms will be listed here.
                    </p>
                </div>
                <button className="cc-button cc-primary" onClick={() => setDialog("new")}>
                    New room
                </button>
                <button className="cc-link" onClick={() => setDialog("join")}>
                    Join a room with an ID or link
                </button>
            </div>
        </main>
    );

    return (
        <div className="cc-page">
            <Header user={user} signOut={signOut} />
            {rooms?.length === 0 ? renderFirstVisit() : renderRooms()}
            {dialog === "new" && <NewRoomDialog openRoom={openRoom} onClose={closeDialog} />}
            {dialog === "join" && (
                <JoinRoomDialog
                    openRoom={openRoom}
                    openInvite={openInvite}
                    onClose={closeDialog}
                />
            )}
        </div>
    );
};

export default MyRooms;
