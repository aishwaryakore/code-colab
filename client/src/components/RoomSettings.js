import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { callRooms } from "../api";
import { createInviteLink } from "../invites";

const inputStyle = {
    backgroundColor: "#434c5e",
    color: "#eceff4",
    border: "1px solid #4c566a",
};

// Only the owner sees this. The server checks that too.
const RoomSettings = ({ roomId, onClose }) => {
    const [room, setRoom] = useState(null);
    const [name, setName] = useState("");
    const [inviteRole, setInviteRole] = useState("editor");
    const [link, setLink] = useState("");

    const load = useCallback(async () => {
        try {
            const data = await callRooms("GET", `/${roomId}`);
            setRoom(data);
            setName(data.name || "");
        } catch (err) {
            toast.error(err.message);
            onClose();
        }
    }, [roomId, onClose]);

    useEffect(() => {
        load();
        const closeOnEscape = (e) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", closeOnEscape);
        return () => window.removeEventListener("keydown", closeOnEscape);
    }, [load, onClose]);

    // Make a change, then show the latest settings
    const change = async (method, path, body, message) => {
        try {
            await callRooms(method, `/${roomId}${path}`, body);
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

    const createLink = async () => {
        try {
            const { token } = await callRooms("POST", `/${roomId}/invites`, { role: inviteRole });
            const newLink = createInviteLink(token);
            setLink(newLink);
            await navigator.clipboard.writeText(newLink).then(
                () => toast.success("Invite link copied"),
                () => {} // it's also shown below, to copy by hand
            );
            await load();
        } catch (err) {
            toast.error(err.message);
        }
    };

    const removeMember = (member) => {
        if (window.confirm(`Remove ${member.username} from this room?`)) {
            change("DELETE", `/members/${member.id}`, undefined, `${member.username} was removed`);
        }
    };

    return (
        <div
            className="d-flex align-items-center justify-content-center p-3"
            style={{ position: "fixed", inset: 0, zIndex: 1050, backgroundColor: "rgba(0,0,0,.6)" }}
            onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Room settings"
                className="p-4 rounded w-100"
                style={{
                    maxWidth: "460px",
                    maxHeight: "90vh",
                    overflowY: "auto",
                    backgroundColor: "#3b4252",
                    color: "#eceff4",
                }}
            >
                <div className="d-flex align-items-center mb-3">
                    <h5 className="m-0">Room settings</h5>
                    <button
                        className="btn-close btn-close-white ms-auto"
                        aria-label="Close"
                        onClick={onClose}
                    />
                </div>

                {!room ? (
                    <p>Loading...</p>
                ) : (
                    <>
                        <form
                            className="d-flex mb-3"
                            onSubmit={(e) => {
                                e.preventDefault();
                                change("PATCH", "", { name }, "Room renamed");
                            }}
                        >
                            <input
                                className="form-control me-2"
                                aria-label="Room name"
                                value={name}
                                maxLength={60}
                                onChange={(e) => setName(e.target.value)}
                                style={inputStyle}
                            />
                            <button className="btn btn-secondary" disabled={!name.trim()}>
                                Rename
                            </button>
                        </form>

                        <div className="d-flex align-items-center mb-4">
                            <span>
                                {room.isPrivate
                                    ? "Private: only members can enter"
                                    : "Public: anyone with the room ID can edit"}
                            </span>
                            <button
                                className="btn btn-sm btn-secondary ms-auto flex-shrink-0"
                                onClick={togglePrivate}
                            >
                                {room.isPrivate ? "Make public" : "Make private"}
                            </button>
                        </div>

                        <h6>Members</h6>
                        {room.members.map((member) => (
                            <div key={member.id} className="d-flex align-items-center mb-2">
                                <span className="text-truncate">{member.username}</span>
                                {member.role === "owner" ? (
                                    <span className="ms-auto">owner</span>
                                ) : (
                                    <>
                                        <select
                                            className="form-select form-select-sm w-auto ms-auto"
                                            aria-label={`Role of ${member.username}`}
                                            value={member.role}
                                            onChange={(e) =>
                                                change("PATCH", `/members/${member.id}`, {
                                                    role: e.target.value,
                                                })
                                            }
                                            style={inputStyle}
                                        >
                                            <option value="editor">editor</option>
                                            <option value="viewer">viewer</option>
                                        </select>
                                        <button
                                            className="btn btn-sm"
                                            onClick={() => removeMember(member)}
                                            style={{ color: "#ff9aa2", border: "none" }}
                                        >
                                            Remove
                                        </button>
                                    </>
                                )}
                            </div>
                        ))}

                        <h6 className="mt-4">Invite people</h6>
                        <div className="d-flex">
                            <select
                                className="form-select w-auto me-2"
                                aria-label="Role for the invite link"
                                value={inviteRole}
                                onChange={(e) => setInviteRole(e.target.value)}
                                style={inputStyle}
                            >
                                <option value="editor">Can edit</option>
                                <option value="viewer">Can view</option>
                            </select>
                            <button
                                className="btn"
                                onClick={createLink}
                                style={{ backgroundColor: "#88c0d0", color: "#2e3440" }}
                            >
                                Create invite link
                            </button>
                        </div>
                        {link && (
                            <input
                                readOnly
                                className="form-control mt-2"
                                aria-label="Invite link"
                                value={link}
                                onFocus={(e) => e.target.select()}
                                style={inputStyle}
                            />
                        )}
                        <small className="d-block mt-2" style={{ opacity: 0.8 }}>
                            Anyone with the link can join until it expires in 7 days.
                        </small>

                        {room.invites.map((invite) => (
                            <div key={invite.id} className="d-flex align-items-center mt-2">
                                <span>
                                    {invite.role} link, until{" "}
                                    {new Date(invite.expiresAt).toLocaleDateString()}
                                </span>
                                <button
                                    className="btn btn-sm ms-auto"
                                    onClick={() => {
                                        setLink("");
                                        change(
                                            "DELETE",
                                            `/invites/${invite.id}`,
                                            undefined,
                                            "Link cancelled"
                                        );
                                    }}
                                    style={{ color: "#ff9aa2", border: "none" }}
                                >
                                    Cancel link
                                </button>
                            </div>
                        ))}
                    </>
                )}
            </div>
        </div>
    );
};

export default RoomSettings;
