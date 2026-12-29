import { useEffect, useState } from "react";

const INVITE_KEY = "code-colab-invite"; // survives the trip to GitHub and back

export const createRoomLink = (roomId) =>
    `${window.location.origin}/editor/${encodeURIComponent(roomId)}`;

export const createInviteLink = (token) => `${window.location.origin}/#invite=${token}`;

// People may paste an invite link, a link to a room, or just a room ID
export const parseRoomInput = (input) => {
    const text = input.trim();
    const invite = text.match(/#invite=([\w-]+)/);
    if (invite) return { invite: invite[1] };
    const link = text.match(/\/editor\/([^/?#]+)/);
    return { roomId: link ? decodeURIComponent(link[1]) : text };
};

const readInvite = () => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("invite");
    if (token) {
        sessionStorage.setItem(INVITE_KEY, token);
        window.history.replaceState(window.history.state, "", window.location.pathname);
    }
    return sessionStorage.getItem(INVITE_KEY);
};

// The invite link this person opened, until it's used or dismissed
export const useInvite = () => {
    const [invite, setInvite] = useState(readInvite);

    useEffect(() => {
        const handleChange = () => setInvite(readInvite()); // link pasted into an open tab
        window.addEventListener("hashchange", handleChange);
        return () => window.removeEventListener("hashchange", handleChange);
    }, []);

    const clearInvite = () => {
        sessionStorage.removeItem(INVITE_KEY);
        setInvite(null);
    };
    const openInvite = (token) => {
        sessionStorage.setItem(INVITE_KEY, token);
        setInvite(token);
    };
    return { invite, openInvite, clearInvite };
};
