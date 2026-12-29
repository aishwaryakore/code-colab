import React, { useEffect, useRef } from 'react'
import "codemirror/theme/dracula.css";
import "codemirror/addon/edit/closetag";
import "codemirror/addon/edit/closebrackets";
import "codemirror/lib/codemirror.css";
import CodeMirror from "codemirror";
import * as Y from "yjs";
import { CodemirrorBinding } from "y-codemirror";
import {
    Awareness,
    applyAwarenessUpdate,
    encodeAwarenessUpdate,
    removeAwarenessStates,
} from "y-protocols/awareness";
import "./cursors.css";
import { getLanguage } from "../languages";

// docRef holds this browser's copy of the shared document: the code, the program's
// input and the room's language. Terminal uses it too.
const Editor = ({
    socketRef,
    editorRef,
    docRef,
    roomId,
    user,
    canEdit,
    language,
    onLanguageChange,
    onCodeChange,
}) => {
    const awarenessRef = useRef(null); // everyone's name, color and cursor

    // Create the editor and connect it to a Yjs document
    useEffect(() => {
        const editor = CodeMirror.fromTextArea(
            document.getElementById("realtimeEditor"),
            {
                mode: getLanguage(language).mode,
                theme: "dracula",
                autoCloseTags: true,
                autoCloseBrackets: true,
                lineNumbers: true,
                readOnly: !canEdit,
            }
        );
        editor.setSize(null, "100%");
        editor.on("change", () => onCodeChange(editor.getValue()));
        editorRef.current = editor;

        const doc = new Y.Doc();
        const text = doc.getText("code");
        const undoManager = new Y.UndoManager(text); // undo only your own edits
        const awareness = new Awareness(doc);
        const binding = new CodemirrorBinding(text, editor, awareness, {
            yUndoManager: undoManager,
        });
        docRef.current = doc;

        // Runs when anyone in the room picks a language, including you
        const settings = doc.getMap("settings");
        settings.observe(() => onLanguageChange(getLanguage(settings.get("language")).id));
        awarenessRef.current = awareness;

        return () => {
            binding.destroy();
            undoManager.destroy();
            awareness.destroy();
            doc.destroy();
            editor.toTextArea();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- create the editor only once
    }, []);

    // Color the code for the room's language
    useEffect(() => {
        editorRef.current.setOption("mode", getLanguage(language).mode);
    }, [editorRef, language]);

    // Put your name and color on your cursor
    useEffect(() => {
        if (!user) return;
        awarenessRef.current.setLocalStateField("user", {
            name: user.username,
            color: user.color,
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- only the name and color matter
    }, [user?.username, user?.color]);

    // Send and receive changes
    useEffect(() => {
        const socket = socketRef.current;
        const doc = docRef.current;
        const awareness = awarenessRef.current;
        if (!socket) return;

        // Swap missing changes with the server, in both directions
        const sync = () => {
            socket.emit(
                "yjs-sync",
                { roomId, clientState: Y.encodeStateVector(doc) },
                ({ update, serverState }) => {
                    Y.applyUpdate(doc, new Uint8Array(update), "server");
                    socket.emit("yjs-update", {
                        roomId,
                        update: Y.encodeStateAsUpdate(doc, new Uint8Array(serverState)),
                    });
                }
            );
        };

        // You typed: send only that change
        const sendUpdate = (update, origin) => {
            if (origin !== "server") socket.emit("yjs-update", { roomId, update });
        };

        // Someone else typed: merge their change
        const receiveUpdate = ({ update }) =>
            Y.applyUpdate(doc, new Uint8Array(update), "server");

        let lastCursor = null;

        // Your cursor moved: tell everyone
        const sendCursor = (changes, origin) => {
            const state = awareness.getLocalState();
            if (origin === "server") return;

            // The cursor is cleared when you click outside the editor.
            // Keep sending the last position so others can still see it.
            // When the editor closes there is no state, which removes the cursor.
            if (state?.cursor) lastCursor = state.cursor;
            const states = new Map(
                state ? [[doc.clientID, { ...state, cursor: lastCursor }]] : []
            );
            const update = encodeAwarenessUpdate(awareness, [doc.clientID], states);
            socket.emit("cursor-update", { roomId, cursorId: doc.clientID, update });
        };

        // Someone else's cursor moved: show it
        const receiveCursor = ({ update }) =>
            applyAwarenessUpdate(awareness, new Uint8Array(update), "server");

        // Someone left: remove their cursor
        const removeCursor = ({ cursorId }) =>
            removeAwarenessStates(awareness, [cursorId], "server");

        // Send your cursor again, so people who just joined can see it
        const announceCursor = () =>
            awareness.setLocalState({ ...awareness.getLocalState() });

        const handleJoined = ({ socketId }) => {
            if (socketId === socket.id) sync(); // you reconnected: catch up
            announceCursor();
        };

        doc.on("update", sendUpdate);
        socket.on("yjs-update", receiveUpdate);
        socket.on("joined", handleJoined);
        awareness.on("update", sendCursor);
        socket.on("cursor-update", receiveCursor);
        socket.on("disconnected", removeCursor);
        sync();
        announceCursor();

        return () => {
            doc.off("update", sendUpdate);
            socket.off("yjs-update", receiveUpdate);
            socket.off("joined", handleJoined);
            awareness.off("update", sendCursor);
            socket.off("cursor-update", receiveCursor);
            socket.off("disconnected", removeCursor);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- set once the socket exists
    }, [socketRef.current]);

    return (
        <div className="editor-area" style={{ height: "600%" }}>
            <textarea id="realtimeEditor"></textarea>
        </div>
    )
}

export default Editor