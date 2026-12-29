import React, { useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import { FaGlobe, FaLock } from "react-icons/fa";
import { callRooms } from "../api";

const MyRooms = ({ username }) => {
    const navigate = useNavigate();
    const [rooms, setRooms] = useState(null); // null while loading
    const [name, setName] = useState("");
    const [isPrivate, setIsPrivate] = useState(true);
    const [isCreating, setIsCreating] = useState(false);

    useEffect(() => {
        callRooms("GET")
            .then((data) => setRooms(data.rooms))
            .catch((err) => {
                setRooms([]);
                toast.error(err.message);
            });
    }, []);

    const open = (roomId) => navigate(`/editor/${roomId}`, { state: { username } });

    const createRoom = async (e) => {
        e.preventDefault();
        setIsCreating(true);
        try {
            const { id } = await callRooms("POST", "", { name, isPrivate });
            open(id);
        } catch (err) {
            toast.error(err.message);
            setIsCreating(false);
        }
    };

    return (
        <div style={{ color: "#eceff4", textAlign: "left" }}>
            <hr style={{ borderColor: "#4c566a" }} />
            <h5>My rooms</h5>
            {rooms === null && <p>Loading...</p>}
            {rooms?.length === 0 && <p>No rooms yet. Create one below.</p>}
            <div style={{ maxHeight: "200px", overflowY: "auto" }}>
                {rooms?.map((room) => (
                    <button
                        key={room.id}
                        className="btn w-100 mb-2 d-flex align-items-center"
                        onClick={() => open(room.id)}
                        style={{ backgroundColor: "#434c5e", color: "#eceff4", border: "none" }}
                    >
                        {room.isPrivate ? (
                            <FaLock title="Private" className="flex-shrink-0" />
                        ) : (
                            <FaGlobe title="Public" className="flex-shrink-0" />
                        )}
                        <span className="mx-2 text-truncate">{room.name || room.id}</span>
                        <small className="ms-auto" style={{ opacity: 0.7 }}>
                            {room.role}
                        </small>
                    </button>
                ))}
            </div>

            <form onSubmit={createRoom} className="mt-2">
                <input
                    type="text"
                    className="form-control mb-2"
                    placeholder="New room name"
                    value={name}
                    maxLength={60}
                    onChange={(e) => setName(e.target.value)}
                    style={{
                        backgroundColor: "#434c5e",
                        color: "#eceff4",
                        border: "1px solid #4c566a",
                    }}
                />
                <div className="d-flex align-items-center">
                    <label>
                        <input
                            type="checkbox"
                            className="form-check-input me-2"
                            checked={isPrivate}
                            onChange={(e) => setIsPrivate(e.target.checked)}
                        />
                        Private
                    </label>
                    <button
                        className="btn btn-sm ms-auto"
                        disabled={isCreating}
                        style={{ backgroundColor: "#a3be8c", color: "#2e3440", fontWeight: "bold" }}
                    >
                        {isCreating ? "Creating..." : "Create room"}
                    </button>
                </div>
            </form>
        </div>
    );
};

export default MyRooms;
