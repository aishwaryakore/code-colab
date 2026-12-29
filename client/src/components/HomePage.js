import React, { useEffect, useRef } from "react";
import { toast } from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { callRooms } from "../api";
import { takeReturnRoom } from "../auth";
import { useInvite } from "../invites";
import "../home.css";
import GuestHome from "./GuestHome";
import InvitePrompt from "./InvitePrompt";
import MyRooms from "./MyRooms";
import ServerNotice from "./ServerNotice";

// Decides which screen to show: guests, people with an invite, or My rooms
const HomePage = () => {
    const navigate = useNavigate();
    const { user, isSigningIn, signIn, signOut } = useAuth();
    const { invite, openInvite, clearInvite } = useInvite();
    const usedInvite = useRef(null);

    const openRoom = (roomId, username) =>
        navigate(`/editor/${encodeURIComponent(roomId)}`, { state: { username } });

    // Once someone with an invite is signed in, use it and go to the room
    useEffect(() => {
        if (!invite || !user || usedInvite.current === invite) return;
        usedInvite.current = invite;
        callRooms("POST", "/accept-invite", { token: invite })
            .then(({ roomId }) => {
                clearInvite();
                openRoom(roomId, user.username);
            })
            .catch((err) => {
                usedInvite.current = null;
                toast.error(err.message);
                // if their sign-in expired, keep the invite and ask them to sign in again
                if (err.status === 401) signOut();
                else clearInvite();
            });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- use each invite once
    }, [invite, user]);

    // Signed in from a link to a room (or cancelled): go back to that room
    useEffect(() => {
        if (isSigningIn || invite) return;
        const roomId = takeReturnRoom();
        if (roomId) openRoom(roomId, user?.username);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once sign-in has finished
    }, [isSigningIn]);

    const renderScreen = () => {
        if (invite && user) {
            return (
                <div className="cc-page">
                    <main className="cc-center">
                        <p className="cc-text">Opening the room...</p>
                    </main>
                </div>
            );
        }
        if (invite) {
            return (
                <InvitePrompt
                    isSigningIn={isSigningIn}
                    signIn={() => signIn()}
                    onSkip={clearInvite}
                />
            );
        }
        if (user) {
            return (
                <MyRooms
                    user={user}
                    signOut={signOut}
                    openRoom={(roomId) => openRoom(roomId, user.username)}
                    openInvite={openInvite}
                />
            );
        }
        return (
            <GuestHome
                isSigningIn={isSigningIn}
                signIn={() => signIn()}
                openRoom={openRoom}
                openInvite={openInvite}
            />
        );
    };

    return (
        <>
            {renderScreen()}
            <ServerNotice />
        </>
    );
};

export default HomePage;
