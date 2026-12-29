import React from "react";

// The bar at the top. Whatever goes on the right is passed in as children.
const Header = ({ user, signOut, children }) => (
    <header className={`cc-header ${user ? "cc-header-line" : ""}`}>
        <div className="cc-logo">
            <img src="/images/codecast.png" alt="" width="36" height="36" />
            code-colab
        </div>
        {user && (
            <div className="cc-row">
                <img
                    src={user.avatarUrl}
                    alt=""
                    width="32"
                    height="32"
                    className="rounded-circle"
                />
                <strong>{user.username}</strong>
                <button className="cc-link" onClick={signOut}>
                    Sign out
                </button>
            </div>
        )}
        {children}
    </header>
);

export default Header;
