import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { callRooms } from "../api";
import Dialog from "./Dialog";

// Only the owner sees this. The server checks that too.
const RoomSettings = ({ roomId, onClose }) => {
    const [room, setRoom] = useState(null);
    const [name, setName] = useState("");
    const path = `/${encodeURIComponent(roomId)}`;

    const load = useCallback(async () => {
        try {
            const data = await callRooms("GET", path);
            setRoom(data);
            setName(data.name || "");
        } catch (err) {
            toast.error(err.message);
            onClose();
        }
    }, [path, onClose]);

    useEffect(() => {
        load();
    }, [load]);

    // Make a change, then show the latest settings
    const change = async (method, part, body, message) => {
        try {
            await callRooms(method, path + part, body);
            if (message) toast.success(message);
        } catch (err) {
            toast.error(err.message);
        }
        await load();
    };

    const togglePrivate = () => {
        const isPrivate = !room.isPrivate;
        const question = isPrivate
            ? "Make this room private? Anyone here who isn't a member will be sent out."
            : "Make this room public? Anyone with the room ID will be able to edit it.";
        if (window.confirm(question)) change("PATCH", "", { isPrivate });
    };

    const removeMember = (member) => {
        const question =
            `Remove ${member.username} from this room?\n\n` +
            "They could come back with an invite link that's still active, " +
            "so cancel those under Invite people if you need to.";
        if (window.confirm(question)) {
            change("DELETE", `/members/${member.id}`, undefined, `${member.username} was removed`);
        }
    };

    return (
        <Dialog title="Room settings" onClose={onClose}>
            {!room ? (
                <p className="cc-text">Loading...</p>
            ) : (
                <>
                    <form
                        className="cc-field"
                        onSubmit={(e) => {
                            e.preventDefault();
                            change("PATCH", "", { name }, "Room renamed");
                        }}
                    >
                        <label className="cc-label" htmlFor="room-name">
                            Name
                        </label>
                        <div className="cc-row">
                            <input
                                id="room-name"
                                className="cc-input"
                                value={name}
                                maxLength={60}
                                onChange={(e) => setName(e.target.value)}
                            />
                            <button className="cc-button" disabled={!name.trim()}>
                                Rename
                            </button>
                        </div>
                    </form>

                    <div className="cc-field">
                        <h3>Who can enter</h3>
                        <div className="cc-row justify-content-between">
                            <span>
                                {room.isPrivate
                                    ? "Private: only members"
                                    : "Public: anyone with the room ID can edit"}
                            </span>
                            <button className="cc-button flex-shrink-0" onClick={togglePrivate}>
                                {room.isPrivate ? "Make public" : "Make private"}
                            </button>
                        </div>
                    </div>

                    <div className="cc-field">
                        <h3>Members</h3>
                        {room.members.map((member) => (
                            <div key={member.id} className="cc-row">
                                <span className="text-truncate me-auto">{member.username}</span>
                                {member.role === "owner" ? (
                                    <span className="cc-room-role">Owner</span>
                                ) : (
                                    <>
                                        <select
                                            className="cc-input w-auto"
                                            aria-label={`Role of ${member.username}`}
                                            value={member.role}
                                            onChange={(e) =>
                                                change("PATCH", `/members/${member.id}`, {
                                                    role: e.target.value,
                                                })
                                            }
                                        >
                                            <option value="editor">Can edit</option>
                                            <option value="viewer">View only</option>
                                        </select>
                                        <button
                                            className="cc-link cc-danger"
                                            onClick={() => removeMember(member)}
                                        >
                                            Remove
                                        </button>
                                    </>
                                )}
                            </div>
                        ))}
                    </div>
                </>
            )}
            <button className="cc-button" onClick={onClose}>
                Done
            </button>
        </Dialog>
    );
};

export default RoomSettings;
