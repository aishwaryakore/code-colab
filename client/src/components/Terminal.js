import React, { useState, useEffect } from "react";
import { toast } from "react-hot-toast";

const Terminal = ({ socketRef, roomId, codeRef, canEdit }) => {
    const [output, setOutput] = useState("");
    const [language, setLanguage] = useState("javascript");
    const [isRunning, setIsRunning] = useState(false);
    const [runningMessage, setRunningMessage] = useState("");

    const runCode = () => {
        if (isRunning || !socketRef.current || !codeRef.current) return;

        // Show the loading state immediately for the person who clicked
        setRunningMessage("Running code...");
        setIsRunning(true);

        socketRef.current.emit(
            "execute-code",
            { roomId, code: codeRef.current, language },
            ({ error, busy }) => {
                if (!error) return;
                toast.error(error, { id: "run-limit" });
                // if the room is busy, keep showing that code is running
                if (!busy) setIsRunning(false);
            }
        );
    };

    useEffect(() => {
        const socket = socketRef.current;
        if (!socket) return;

        const handleRunning = ({ username, language }) => {
            setOutput("");
            setRunningMessage(`${username || "Someone"} is running ${language} code...`);
            setIsRunning(true);
        };

        const handleOutput = ({ result, error }) => {
            setOutput(result || error || "");
            setIsRunning(false);
        };

        socket.on("code-running", handleRunning);
        socket.on("code-output", handleOutput);

        return () => {
            socket.off("code-running", handleRunning);
            socket.off("code-output", handleOutput);
        };
    }, [socketRef]);

    // Stop loading if the server never replies (its own limit is 35 seconds)
    useEffect(() => {
        if (!isRunning) return;

        const timer = setTimeout(() => {
            setIsRunning(false);
            setOutput("No response from the server. Please try again.");
        }, 40000);

        return () => clearTimeout(timer);
    }, [isRunning]);

    return (
        <div
            style={{
                backgroundColor: "#1e1e1e",
                color: "#d4d4d4",
                padding: "1rem",
                minHeight: "150px",
                fontFamily: "monospace",
                overflowY: "auto",
                marginTop: "8px",
            }}
        >
            <div style={{ marginBottom: "0.5rem" }}>Terminal Output:</div>

            {isRunning ? (
                <div
                    className="d-flex align-items-center mb-3"
                    role="status"
                    style={{ color: "#88c0d0" }}
                >
                    <span
                        className="spinner-border spinner-border-sm"
                        aria-hidden="true"
                        style={{ marginRight: "8px" }}
                    />
                    {runningMessage}
                </div>
            ) : (
                <pre style={{ whiteSpace: "pre-wrap", wordWrap: "break-word" }}>
                    {output}
                </pre>
            )}

            <div className="d-flex align-items-center mt-2">
                <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    disabled={isRunning || !canEdit}
                    style={{ marginRight: "8px", padding: "0.3rem" }}
                >
                    <option value="javascript">JavaScript</option>
                    <option value="python">Python</option>
                    <option value="cpp">C++</option>
                    <option value="c">C</option>
                    <option value="java">Java</option>
                    <option value="go">Go</option>
                    <option value="rust">Rust</option>
                    <option value="ruby">Ruby</option>
                    <option value="php">PHP</option>
                    <option value="swift">Swift</option>
                    <option value="typescript">TypeScript</option>
                    <option value="kotlin">Kotlin</option>
                    <option value="r">R</option>
                    <option value="perl">Perl</option>
                    {/* Add more languages as needed */}
                </select>

                <button
                    onClick={runCode}
                    disabled={isRunning || !canEdit}
                    style={{
                        backgroundColor: "#88c0d0",
                        border: "none",
                        color: "#2e3440",
                        fontWeight: "bold",
                        padding: "0.5rem 1rem",
                        cursor: isRunning || !canEdit ? "not-allowed" : "pointer",
                        opacity: isRunning || !canEdit ? 0.6 : 1,
                    }}
                >
                    {isRunning ? "Running..." : "Run"}
                </button>
            </div>
        </div>
    );
};

export default Terminal;