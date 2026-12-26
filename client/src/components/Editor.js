import React, { useEffect, useRef } from 'react'
import "codemirror/mode/javascript/javascript";
import "codemirror/theme/dracula.css";
import "codemirror/addon/edit/closetag";
import "codemirror/addon/edit/closebrackets";
import "codemirror/lib/codemirror.css";
import CodeMirror from "codemirror";
import * as Y from "yjs";
import { CodemirrorBinding } from "y-codemirror";

const Editor = ({ socketRef, editorRef, roomId, onCodeChange }) => {
    const docRef = useRef(null); // this browser's copy of the shared document

    // Create the editor and connect it to a Yjs document
    useEffect(() => {
        const editor = CodeMirror.fromTextArea(
            document.getElementById("realtimeEditor"),
            {
                mode: { name: "javascript", json: true },
                theme: "dracula",
                autoCloseTags: true,
                autoCloseBrackets: true,
                lineNumbers: true,
            }
        );
        editor.setSize(null, "100%");
        editor.on("change", () => onCodeChange(editor.getValue()));
        editorRef.current = editor;

        const doc = new Y.Doc();
        const text = doc.getText("code");
        const undoManager = new Y.UndoManager(text); // undo only your own edits
        const binding = new CodemirrorBinding(text, editor, null, {
            yUndoManager: undoManager,
        });
        docRef.current = doc;

        return () => {
            binding.destroy();
            undoManager.destroy();
            doc.destroy();
            editor.toTextArea();
        };
    }, []);

    // Send and receive changes
    useEffect(() => {
        const socket = socketRef.current;
        const doc = docRef.current;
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

        // After a reconnect, sync again to catch up
        const handleJoined = ({ socketId }) => {
            if (socketId === socket.id) sync();
        };

        doc.on("update", sendUpdate);
        socket.on("yjs-update", receiveUpdate);
        socket.on("joined", handleJoined);
        sync();

        return () => {
            doc.off("update", sendUpdate);
            socket.off("yjs-update", receiveUpdate);
            socket.off("joined", handleJoined);
        };
    }, [socketRef.current]);

    return (
        <div style={{ height: "600%" }}>
            <textarea id="realtimeEditor"></textarea>
        </div>
    )
}

export default Editor