import React from 'react';
import Avatar from 'react-avatar';

function Client({ username, color, avatarUrl, isGuest, role }) {

    return (
        <div className="d-flex align-items-center mb-3">
            <Avatar
                name={username.toString()}
                src={avatarUrl}
                color={color}
                fgColor="#2e3440"
                size={50}
                round="14px"
                className="mr-3"
                // a GitHub picture hides the color, so show it as a border
                style={avatarUrl ? { border: `3px solid ${color}`, borderRadius: "16px" } : undefined}
            />
            <div className="mx-2" style={{ minWidth: 0 }}>
                <div className="text-truncate">{username.toString()}</div>
                {(isGuest || role !== "editor") && (
                    <small style={{ opacity: 0.7 }}>
                        {isGuest ? "Guest" : role === "owner" ? "Owner" : "View only"}
                    </small>
                )}
            </div>
        </div>
    );
}

export default Client;