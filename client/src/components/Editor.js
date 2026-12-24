import React, { useEffect, useRef } from 'react'
import "codemirror/mode/javascript/javascript";
import "codemirror/theme/dracula.css";
import "codemirror/addon/edit/closetag";
import "codemirror/addon/edit/closebrackets";
import "codemirror/lib/codemirror.css";
import CodeMirror from "codemirror";

const Editor = ({ socketRef, roomId, onCodeChange }) => {
    const editorRef = useRef(null);
    useEffect(() => {
        const init = async () => {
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
            // for sync the code
            editorRef.current = editor;

            editor.setSize(null, "100%");

            editorRef.current.on("change", (instance, changes) => {
                // console.log("changes", instance ,  changes );
                const { origin } = changes;
                const code = instance.getValue(); // code has value which we write
                onCodeChange(code);
                if (origin !== "setValue") {
                    socketRef.current.emit("code-change", {
                        roomId,
                        code,
                    });
                }
            });
        };

        init();
    }, []);


    useEffect(() => {
        const socket = socketRef.current;
        if (!socket) return;

        const handleCodeChange = ({ code }) => {
            // skip if nothing changed, so the cursor doesn't jump
            if (code !== null && code !== editorRef.current.getValue()) {
                editorRef.current.setValue(code);
            }
        };

        socket.on("code-change", handleCodeChange);
        socket.emit("request-code", { roomId }); // load the saved code

        return () => {
            socket.off("code-change", handleCodeChange);
        };
    }, [socketRef.current]);

    return (
        <div style={{ height: "600%" }}>
            <textarea id="realtimeEditor"></textarea>
        </div>
    )
}

export default Editor