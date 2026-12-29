import React from "react";
import { FaGithub } from "react-icons/fa";
import Header from "./Header";

// Someone opened an invite link, but isn't signed in yet
const InvitePrompt = ({ isSigningIn, signIn, onSkip }) => (
    <div className="cc-page">
        <Header />
        <main className="cc-center">
            <div className="cc-column">
                <div>
                    <h1 className="cc-title">You're invited to a room</h1>
                    <p className="cc-text">
                        Sign in so the owner knows who joined. You'll go straight to the room.
                    </p>
                </div>
                <button
                    className="cc-button cc-primary"
                    onClick={signIn}
                    disabled={isSigningIn}
                >
                    <FaGithub size={18} aria-hidden="true" />
                    {isSigningIn ? "Signing in..." : "Sign in with GitHub"}
                </button>
                <div>
                    <button className="cc-link" onClick={onSkip}>
                        Continue without the invite
                    </button>
                </div>
            </div>
        </main>
    </div>
);

export default InvitePrompt;
