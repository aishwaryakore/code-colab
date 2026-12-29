import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { callRooms } from "../api";
import { createInviteLink, createRoomLink } from "../invites";
import Dialog from "./Dialog";

const copy = async (text, message) => {
    try {
        await navigator.clipboard.writeText(text);
        toast.success(message);
    } catch {
        // it's also shown in a box, to copy by hand
    }
};

// Only the owner sees this. The server checks that too.
const InviteDialog = ({ roomId, isPrivate, onClose }) => {
    const [role, setRole] = useState("editor");
    const [link, setLink] = useState("");
    const [invites, setInvites] = useState([]);

    const loadInvites = useCallback(
        () =>
            callRooms("GET", `/${encodeURIComponent(roomId)}`)
                .then((room) => setInvites(room.invites))
                .catch((err) => toast.error(err.message)),
        [roomId]
    );

    useEffect(() => {
        loadInvites();
    }, [loadInvites]);

    const createLink = async (e) => {
        e.preventDefault();
        try {
            const { token } = await callRooms(
                "POST",
                `/${encodeURIComponent(roomId)}/invites`,
                { role }
            );
            const newLink = createInviteLink(token);
            setLink(newLink);
            await copy(newLink, "Invite link copied");
        } catch (err) {
            toast.error(err.message);
        }
        await loadInvites();
    };

    const cancelLink = async (id) => {
        try {
            await callRooms("DELETE", `/${encodeURIComponent(roomId)}/invites/${id}`);
            setLink(""); // it may be the link that's showing
            toast.success("Link cancelled");
        } catch (err) {
            toast.error(err.message);
        }
        await loadInvites();
    };

    return (
        <Dialog title="Invite people" onClose={onClose}>
            {!isPrivate && (
                <div className="cc-field">
                    <label className="cc-label" htmlFor="share-room-link">
                        Room link
                    </label>
                    <div className="cc-row">
                        <input
                            id="share-room-link"
                            className="cc-input"
                            readOnly
                            value={createRoomLink(roomId)}
                            onFocus={(e) => e.target.select()}
                        />
                        <button
                            className="cc-button"
                            onClick={() => copy(createRoomLink(roomId), "Room link copied")}
                        >
                            Copy
                        </button>
                    </div>
                    <p className="cc-small">
                        This room is public, so anyone with this link can edit it. No account needed.
                    </p>
                </div>
            )}
            <form className="cc-field" onSubmit={createLink}>
                <label className="cc-label" htmlFor="invite-role">
                    Invite link
                </label>
                <div className="cc-row">
                    <select
                        id="invite-role"
                        className="cc-input"
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                    >
                        <option value="editor">Can edit</option>
                        <option value="viewer">View only</option>
                    </select>
                    <button className="cc-button cc-primary flex-shrink-0">Create link</button>
                </div>
                {link && (
                    <input
                        className="cc-input"
                        aria-label="New invite link"
                        readOnly
                        value={link}
                        onFocus={(e) => e.target.select()}
                    />
                )}
                <p className="cc-small">
                    Anyone with the link can join until it expires in 7 days.
                </p>
            </form>
            {invites.length > 0 && (
                <div className="cc-field">
                    <h3>Active links</h3>
                    {invites.map((invite) => (
                        <div key={invite.id} className="cc-row justify-content-between">
                            <span>
                                {invite.role === "editor" ? "Can edit" : "View only"}, until{" "}
                                {new Date(invite.expiresAt).toLocaleDateString()}
                            </span>
                            <button
                                className="cc-link cc-danger"
                                onClick={() => cancelLink(invite.id)}
                            >
                                Cancel link
                            </button>
                        </div>
                    ))}
                </div>
            )}
            <button className="cc-button" onClick={onClose}>
                Done
            </button>
        </Dialog>
    );
};

export default InviteDialog;
