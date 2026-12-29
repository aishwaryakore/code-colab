import React, { useEffect, useRef } from "react";

const FOCUSABLE = "button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]";

// A pop-up window. Close it with Escape, or by clicking outside it.
const Dialog = ({ title, onClose, children }) => {
    const dialogRef = useRef(null);

    // Move the keyboard focus into the window, and put it back afterwards
    useEffect(() => {
        const previous = document.activeElement;
        const dialog = dialogRef.current;
        (dialog.querySelector("input") || dialog).focus();
        return () => previous?.focus?.();
    }, []);

    const handleKeyDown = (e) => {
        if (e.key === "Escape") onClose();
        if (e.key !== "Tab") return;

        // Keep Tab inside the window
        const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
        const edge = e.shiftKey ? items[0] : items[items.length - 1];
        if (document.activeElement === edge || document.activeElement === dialogRef.current) {
            e.preventDefault();
            (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
        }
    };

    return (
        <div
            className="cc-overlay"
            onMouseDown={(e) => e.target === e.currentTarget && onClose()}
            onKeyDown={handleKeyDown}
        >
            <div
                ref={dialogRef}
                className="cc-dialog"
                role="dialog"
                aria-modal="true"
                aria-label={title}
                tabIndex={-1}
            >
                <h2>{title}</h2>
                {children}
            </div>
        </div>
    );
};

export default Dialog;
