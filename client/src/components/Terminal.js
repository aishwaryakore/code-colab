import React, { useState, useEffect } from "react";
import { toast } from "react-hot-toast";
import { LANGUAGES, getLanguage } from "../languages";
import ProgramInput from "./ProgramInput";

const Terminal = ({ socketRef, roomId, codeRef, docRef, language, canEdit }) => {
    const [output, setOutput] = useState("");
    const [isRunning, setIsRunning] = useState(false);
    const [runningMessage, setRunningMessage] = useState("");

    const [hasInput, setHasInput] = useState(false);
    const [isInputOpen, setIsInputOpen] = useState(false);

    // Saved in the shared document, so it changes for everyone in the room
    const pickLanguage = (id) => docRef.current.getMap("settings").set("language", id);

    // Show the input box when someone adds input, so nobody runs code without noticing it
    useEffect(() => {
        const input = docRef.current.getText("input");
        const checkInput = () => setHasInput(input.length > 0);
        checkInput();
        input.observe(checkInput);
        return () => input.unobserve(checkInput);
    }, [docRef, canEdit]); // the document is replaced when your access changes

    useEffect(() => {
        if (hasInput) setIsInputOpen(true);
    }, [hasInput]);

    const runCode = () => {
        if (isRunning || !socketRef.current || !codeRef.current) return;

        // Show the loading state immediately for the person who clicked
        setRunningMessage("Running code...");
        setIsRunning(true);

        socketRef.current.emit(
            "execute-code",
            {
                roomId,
                code: codeRef.current,
                language,
                input: docRef.current.getText("input").toString(),
            },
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
            setRunningMessage(`${username || "Someone"} is running ${getLanguage(language).name} code...`);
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
                minHeight: isInputOpen ? "215px" : "150px",
                fontFamily: "monospace",
                overflowY: "auto",
                marginTop: "8px",
            }}
        >
            {/* side by side, or below each other on a phone */}
            <div className="d-flex flex-wrap" style={{ gap: "16px" }}>
                <div style={{ flex: "1 1 260px", minWidth: 0 }}>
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
                </div>
                {isInputOpen && (
                    <ProgramInput
                        key={canEdit ? "edit" : "view"}
                        docRef={docRef}
                        canEdit={canEdit}
                    />
                )}
            </div>

            <div className="d-flex align-items-center mt-2">
                <select
                    value={language}
                    aria-label="Language for everyone in this room"
                    onChange={(e) => pickLanguage(e.target.value)}
                    disabled={isRunning || !canEdit}
                    style={{ marginRight: "8px", padding: "0.3rem" }}
                >
                    {LANGUAGES.map(({ id, name }) => (
                        <option key={id} value={id}>
                            {name}
                        </option>
                    ))}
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

                {(canEdit || hasInput) && (
                    <button
                        onClick={() => setIsInputOpen(!isInputOpen)}
                        aria-expanded={isInputOpen}
                        style={{
                            backgroundColor: "#4c566a",
                            border: "none",
                            color: "#eceff4",
                            fontWeight: "bold",
                            padding: "0.5rem 1rem",
                            marginLeft: "8px",
                        }}
                    >
                        {isInputOpen ? "Hide input" : hasInput ? "Show input" : "Add input"}
                    </button>
                )}
            </div>
        </div>
    );
};

export default Terminal;