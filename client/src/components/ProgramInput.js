import React, { useEffect, useRef } from "react";
import CodeMirror from "codemirror";
import * as Y from "yjs";
import { CodemirrorBinding } from "y-codemirror";

// What the program reads while it runs, for example with input() in Python.
// It is shared like the code, so several people can type in it.
const ProgramInput = ({ docRef, canEdit }) => {
    const boxRef = useRef(null);

    useEffect(() => {
        const text = docRef.current.getText("input");
        const box = CodeMirror(boxRef.current, {
            mode: null, // plain text
            theme: "dracula",
            lineWrapping: true,
            readOnly: !canEdit,
            screenReaderLabel: "Input for the program",
            extraKeys: { Tab: false, "Shift-Tab": false }, // let Tab move to the next button
        });
        box.setSize(null, 80);

        const undoManager = new Y.UndoManager(text); // undo only your own typing
        const binding = new CodemirrorBinding(text, box, null, { yUndoManager: undoManager });
        const element = boxRef.current;

        return () => {
            binding.destroy();
            undoManager.destroy();
            element.replaceChildren();
        };
    }, [docRef, canEdit]);

    return (
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
            <div style={{ marginBottom: "0.5rem" }}>Program Input (one answer per line):</div>
            <div ref={boxRef} />
        </div>
    );
};

export default ProgramInput;
