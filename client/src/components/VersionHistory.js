import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { FaHistory, FaSave } from "react-icons/fa";

const buttonStyle = {
    backgroundColor: "#4c566a",
    border: "none",
    color: "#eceff4",
    fontWeight: "bold",
};

const VersionHistory = ({ socketRef, roomId, onRestore, canEdit }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [versions, setVersions] = useState([]);

    // Send a request and pass the server's reply to onSuccess
    const send = useCallback(
        (event, data, onSuccess) => {
            socketRef.current
                .timeout(10000)
                .emit(event, { roomId, ...data }, (err, response) => {
                    if (err || response.error) {
                        toast.error(response?.error || "The server did not respond");
                        return;
                    }
                    onSuccess(response);
                });
        },
        [socketRef, roomId]
    );

    // Load the list when opened, and again whenever someone saves
    useEffect(() => {
        const socket = socketRef.current;
        if (!isOpen || !socket) return;

        const loadVersions = () =>
            send("list-versions", {}, ({ versions }) => setVersions(versions));

        loadVersions();
        socket.on("versions-changed", loadVersions);
        return () => socket.off("versions-changed", loadVersions);
    }, [isOpen, send, socketRef]);

    const saveVersion = () => {
        const label = window.prompt("Name this version (optional):", "");
        if (label === null) return; // cancelled
        send("save-version", { label }, ({ saved }) =>
            saved
                ? toast.success("Version saved")
                : toast("Nothing new to save since the last version")
        );
    };

    const restoreVersion = (version) => {
        const message =
            `Restore "${version.label}" for everyone in the room?\n\n` +
            "Any code that isn't saved as a version will be replaced.";
        if (!window.confirm(message)) return;
        send("get-version", { versionId: version.id }, ({ code }) => {
            onRestore(code);
            toast.success("Version restored");
        });
    };

    return (
        <div className="px-2">
            {canEdit && (
                <button
                    className="btn w-100 mb-2 d-flex align-items-center justify-content-center"
                    onClick={saveVersion}
                    style={buttonStyle}
                >
                    <FaSave size={16} style={{ marginRight: "8px" }} />
                    Save version
                </button>
            )}
            <button
                className="btn w-100 mb-2 d-flex align-items-center justify-content-center"
                onClick={() => setIsOpen(!isOpen)}
                aria-expanded={isOpen}
                style={buttonStyle}
            >
                <FaHistory size={16} style={{ marginRight: "8px" }} />
                {isOpen ? "Hide history" : "History"}
            </button>

            {isOpen && (
                <div style={{ maxHeight: "220px", overflowY: "auto", fontSize: "0.85rem" }}>
                    {versions.length === 0 && <p>No versions yet</p>}
                    {versions.map((version) => (
                        <div
                            key={version.id}
                            className="mb-2 p-2 rounded"
                            style={{ backgroundColor: "#434c5e" }}
                        >
                            <div style={{ fontWeight: "bold", overflowWrap: "anywhere" }}>
                                {version.label}
                            </div>
                            <div>{version.created_by}</div>
                            <div>{new Date(version.created_at).toLocaleString()}</div>
                            {canEdit && (
                                <button
                                    className="btn btn-sm p-0 mt-1"
                                    onClick={() => restoreVersion(version)}
                                    style={{ color: "#88c0d0", border: "none" }}
                                >
                                    Restore
                                </button>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default VersionHistory;