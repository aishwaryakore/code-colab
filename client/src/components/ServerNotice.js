import React from "react";
import { useServerStatus } from "../server";

// Explains a slow start. Shows nothing when the server answers quickly.
const ServerNotice = () => {
    const status = useServerStatus();
    if (status === "ready") return null;
    return (
        <div className="cc-notice" role="status">
            {status === "waking" ? (
                <>
                    <span className="spinner-border spinner-border-sm" aria-hidden="true" />
                    <span>
                        <strong>Waking up the server...</strong> It sleeps when nobody is using
                        it. This can take about a minute.
                    </span>
                </>
            ) : (
                <span>The server isn't answering. Please refresh the page to try again.</span>
            )}
        </div>
    );
};

export default ServerNotice;
