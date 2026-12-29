import React, { useState } from "react";
import { toast } from "react-hot-toast";
import { callRooms } from "../api";
import Dialog from "./Dialog";

const NewRoomDialog = ({ openRoom, onClose }) => {
    const [name, setName] = useState("");
    const [isPrivate, setIsPrivate] = useState(true);
    const [isCreating, setIsCreating] = useState(false);

    const create = async (e) => {
        e.preventDefault();
        setIsCreating(true);
        try {
            const { id } = await callRooms("POST", "", { name, isPrivate });
            openRoom(id);
        } catch (err) {
            toast.error(err.message);
            setIsCreating(false);
        }
    };

    return (
        <Dialog title="New room" onClose={onClose}>
            <form className="cc-column" onSubmit={create}>
                <div className="cc-field">
                    <label className="cc-label" htmlFor="new-room-name">
                        Name
                    </label>
                    <input
                        id="new-room-name"
                        className="cc-input"
                        placeholder="Untitled room"
                        value={name}
                        maxLength={60}
                        autoComplete="off"
                        onChange={(e) => setName(e.target.value)}
                    />
                </div>
                <fieldset className="cc-choices">
                    <legend className="cc-label">Who can enter</legend>
                    <label className="cc-choice">
                        <input
                            type="radio"
                            name="access"
                            checked={isPrivate}
                            onChange={() => setIsPrivate(true)}
                        />
                        <span>
                            <strong>Private</strong>
                            <span className="cc-small">Only people you invite</span>
                        </span>
                    </label>
                    <label className="cc-choice">
                        <input
                            type="radio"
                            name="access"
                            checked={!isPrivate}
                            onChange={() => setIsPrivate(false)}
                        />
                        <span>
                            <strong>Public</strong>
                            <span className="cc-small">Anyone with the room ID can edit</span>
                        </span>
                    </label>
                </fieldset>
                <div className="cc-row justify-content-end">
                    <button type="button" className="cc-link" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="cc-button cc-primary" disabled={isCreating}>
                        {isCreating ? "Creating..." : "Create and open"}
                    </button>
                </div>
            </form>
        </Dialog>
    );
};

export default NewRoomDialog;
