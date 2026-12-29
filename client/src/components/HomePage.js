import React, { useEffect, useRef, useState } from 'react'
import { v4 as uuid } from "uuid";
import toast from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import { FaGithub } from "react-icons/fa";
import { useAuth } from "../AuthContext";
import { callRooms } from "../api";
import { useInvite } from "../invites";
import MyRooms from "./MyRooms";

const HomePage = () => {

    const navigate = useNavigate();
    const { user, isSigningIn, signIn, signOut } = useAuth();

    const [roomId, setRoomId] = useState("");
    const [guestName, setGuestName] = useState("");
    const username = user ? user.username : guestName.trim();
    const [invite, clearInvite] = useInvite();
    const usedInvite = useRef(null);

    // Opened an invite link: once signed in, use it and go to the room
    useEffect(() => {
        if (!invite || !user || usedInvite.current === invite) return;
        usedInvite.current = invite;
        callRooms("POST", "/accept-invite", { token: invite })
            .then(({ roomId }) => {
                clearInvite();
                navigate(`/editor/${roomId}`, { state: { username: user.username } });
            })
            .catch((err) => {
                // if their sign-in expired, keep the invite for after they sign in again
                if (err.status !== 401) clearInvite();
                toast.error(err.message);
            });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- use each link once
    }, [invite, user]);

    const generateRoomId = (e) => {
        e.preventDefault();
        const Id = uuid();
        setRoomId(Id);
        toast.success("Room Id is generated");
    };

    const joinRoom = () => {
        if (!roomId || !username) {
            toast.error(user ? "Enter a room ID" : "Enter a room ID and a username");
            return;
        }
        navigate(`/editor/${roomId}`, {
            state: {
                username,
            },
        });
        toast.success("room is created");
    };

    return (
        <div
            className="container-fluid"
            style={{ backgroundColor: "#2e3440", minHeight: "100vh" }}
        >
            <div className="row justify-content-center align-items-center min-vh-100">
                <div className="col-12 col-md-6">
                    <div
                        className="card shadow-lg p-4 mb-5 rounded"
                        style={{ backgroundColor: "#3b4252", border: "none" }}
                    >
                        <div className="card-body text-center">
                            <img
                                src="/images/codecast.png"
                                alt="Logo"
                                className="img-fluid mx-auto d-block mb-3"
                                style={{ maxWidth: "150px" }}
                            />
                            {invite && !user && (
                                <p
                                    className="p-3 rounded"
                                    style={{ backgroundColor: "#434c5e", color: "#eceff4" }}
                                >
                                    You've been invited to a room. Sign in with GitHub to join it.
                                </p>
                            )}
                            <h4 className="card-title mb-4" style={{ color: "#eceff4" }}>
                                Enter Room ID
                            </h4>

                            <div className="form-group">
                                <input
                                    type="text"
                                    className="form-control mb-3"
                                    placeholder="Room ID"
                                    value={roomId}
                                    onChange={(e) => setRoomId(e.target.value)}
                                    style={{
                                        backgroundColor: "#434c5e",
                                        color: "#eceff4",
                                        border: "1px solid #4c566a",
                                    }}
                                />
                            </div>

                            {user ? (
                                <div
                                    className="d-flex align-items-center mb-3"
                                    style={{ color: "#eceff4" }}
                                >
                                    <img
                                        src={user.avatarUrl}
                                        alt=""
                                        width="32"
                                        height="32"
                                        className="rounded-circle"
                                    />
                                    <span className="mx-2 text-truncate">{user.username}</span>
                                    <button
                                        className="btn btn-sm ms-auto"
                                        onClick={signOut}
                                        style={{ color: "#88c0d0", border: "none" }}
                                    >
                                        Sign out
                                    </button>
                                </div>
                            ) : (
                                <div className="form-group">
                                    <input
                                        type="text"
                                        className="form-control mb-3"
                                        placeholder="Username"
                                        value={guestName}
                                        maxLength={40}
                                        onChange={(e) => setGuestName(e.target.value)}
                                        style={{
                                            backgroundColor: "#434c5e",
                                            color: "#eceff4",
                                            border: "1px solid #4c566a",
                                        }}
                                    />
                                </div>
                            )}

                            <button
                                className="btn btn-lg w-100"
                                onClick={joinRoom}
                                style={{
                                    backgroundColor: "#88c0d0",
                                    border: "none",
                                    color: "#2e3440",
                                    fontWeight: "bold",
                                }}
                            >
                                {user ? "Join" : "Join as guest"}
                            </button>

                            {!user && (
                                <button
                                    className="btn w-100 mt-2 d-flex align-items-center justify-content-center"
                                    onClick={signIn}
                                    disabled={isSigningIn}
                                    style={{
                                        backgroundColor: "#24292f",
                                        border: "none",
                                        color: "#ffffff",
                                        fontWeight: "bold",
                                    }}
                                >
                                    <FaGithub size={18} style={{ marginRight: "8px" }} />
                                    {isSigningIn ? "Signing in..." : "Sign in with GitHub"}
                                </button>
                            )}

                            <p className="mt-3">
                                <span
                                    style={{
                                        cursor: "pointer",
                                        color: "#a3be8c",
                                        fontWeight: "500",
                                    }}
                                    onClick={generateRoomId}
                                >
                                    Generate Room ID
                                </span>
                            </p>

                            {user && <MyRooms username={user.username} />}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )


}

export default HomePage