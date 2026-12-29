import React, { useState } from "react";
import { FaGithub } from "react-icons/fa";
import { toast } from "react-hot-toast";
import { useAuth } from "../AuthContext";
import Header from "./Header";
import ServerNotice from "./ServerNotice";

// A guest opened a link to a room, so all we need is their name
const RoomLinkPrompt = ({ roomId, onJoin }) => {
    const { isSigningIn, signIn } = useAuth();
    const [name, setName] = useState("");

    const join = (e) => {
        e.preventDefault();
        if (name.trim()) onJoin(name.trim());
        else toast.error("Enter your name first");
    };

    return (
        <div className="cc-page">
            <Header />
            <main className="cc-center">
                <div className="cc-column">
                    <div>
                        <h1 className="cc-title">Join this room</h1>
                        <p className="cc-text">Someone shared a room with you.</p>
                    </div>
                    <form className="cc-column" onSubmit={join}>
                        <div className="cc-field">
                            <label className="cc-label" htmlFor="link-name">
                                Your name
                            </label>
                            <input
                                id="link-name"
                                className="cc-input"
                                placeholder="How others will see you"
                                value={name}
                                maxLength={40}
                                autoComplete="nickname"
                                autoFocus
                                onChange={(e) => setName(e.target.value)}
                            />
                        </div>
                        <button className="cc-button cc-primary">Join as guest</button>
                    </form>
                    <div className="cc-field cc-divided">
                        <button
                            className="cc-button"
                            onClick={() => signIn(roomId)}
                            disabled={isSigningIn}
                        >
                            <FaGithub size={18} aria-hidden="true" />
                            {isSigningIn ? "Signing in..." : "Sign in with GitHub"}
                        </button>
                        <p className="cc-small">
                            If the room is private, you need to sign in and be a member.
                        </p>
                    </div>
                </div>
            </main>
            <ServerNotice />
        </div>
    );
};

export default RoomLinkPrompt;
