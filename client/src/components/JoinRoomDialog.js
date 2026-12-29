import React, { useState } from "react";
import { toast } from "react-hot-toast";
import { parseRoomInput } from "../invites";
import Dialog from "./Dialog";

const JoinRoomDialog = ({ openRoom, openInvite, onClose }) => {
    const [input, setInput] = useState("");

    const join = (e) => {
        e.preventDefault();
        const { invite, roomId } = parseRoomInput(input);
        if (invite) openInvite(invite);
        else if (roomId) openRoom(roomId);
        else toast.error("Enter a room ID or invite link");
    };

    return (
        <Dialog title="Join a room" onClose={onClose}>
            <form className="cc-column" onSubmit={join}>
                <div className="cc-field">
                    <label className="cc-label" htmlFor="join-room-input">
                        Room ID or invite link
                    </label>
                    <input
                        id="join-room-input"
                        className="cc-input"
                        placeholder="Paste it here"
                        value={input}
                        autoComplete="off"
                        onChange={(e) => setInput(e.target.value)}
                    />
                    <p className="cc-small">
                        Rooms you join with an invite link are added to My rooms.
                    </p>
                </div>
                <div className="cc-row justify-content-end">
                    <button type="button" className="cc-link" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="cc-button cc-primary">Join</button>
                </div>
            </form>
        </Dialog>
    );
};

export default JoinRoomDialog;
