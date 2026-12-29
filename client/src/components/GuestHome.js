import React, { useRef, useState } from "react";
import { FaGithub } from "react-icons/fa";
import { toast } from "react-hot-toast";
import { v4 as uuid } from "uuid";
import { parseRoomInput } from "../invites";
import Header from "./Header";

// What people see before they sign in
const GuestHome = ({ isSigningIn, signIn, openRoom, openInvite }) => {
    const [name, setName] = useState("");
    const [roomInput, setRoomInput] = useState("");
    const nameRef = useRef(null);

    const enter = (roomId) => {
        if (!name.trim()) {
            toast.error("Enter your name first");
            nameRef.current.focus();
            return;
        }
        openRoom(roomId, name.trim());
    };

    const join = (e) => {
        e.preventDefault();
        const { invite, roomId } = parseRoomInput(roomInput);
        if (invite) openInvite(invite);
        else if (roomId) enter(roomId);
        else toast.error("Paste a link or room ID first");
    };

    return (
        <div className="cc-page">
            <Header>
                <button className="cc-button" onClick={signIn} disabled={isSigningIn}>
                    <FaGithub size={18} aria-hidden="true" />
                    {isSigningIn ? "Signing in..." : "Sign in with GitHub"}
                </button>
            </Header>
            <main className="cc-center">
                <div className="cc-column">
                    <div>
                        <h1 className="cc-title">Write code together, live</h1>
                        <p className="cc-text">Start a room and share it. No account needed.</p>
                    </div>
                    <form
                        className="cc-column"
                        onSubmit={(e) => {
                            e.preventDefault();
                            enter(uuid());
                        }}
                    >
                        <div className="cc-field">
                            <label className="cc-label" htmlFor="guest-name">
                                Your name
                            </label>
                            <input
                                id="guest-name"
                                ref={nameRef}
                                className="cc-input"
                                placeholder="How others will see you"
                                value={name}
                                maxLength={40}
                                autoComplete="nickname"
                                onChange={(e) => setName(e.target.value)}
                            />
                        </div>
                        <button className="cc-button cc-primary">Start a new room</button>
                    </form>
                    <form className="cc-field cc-divided" onSubmit={join}>
                        <label className="cc-label" htmlFor="room-input">
                            Or join a room
                        </label>
                        <div className="cc-row">
                            <input
                                id="room-input"
                                className="cc-input"
                                placeholder="Paste a link or room ID"
                                value={roomInput}
                                autoComplete="off"
                                onChange={(e) => setRoomInput(e.target.value)}
                            />
                            <button className="cc-button">Join</button>
                        </div>
                    </form>
                    <p className="cc-small">
                        Sign in to keep your rooms, make them private and choose who can edit.
                    </p>
                </div>
            </main>
        </div>
    );
};

export default GuestHome;
