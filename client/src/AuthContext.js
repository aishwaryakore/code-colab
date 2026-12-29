import React, { createContext, useContext, useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import {
    checkSession,
    endSession,
    finishSignIn,
    getSession,
    readSignInResult,
    startSignIn,
} from "./auth";

const AuthContext = createContext({ user: null, isSigningIn: false });

// Lets any component ask who is signed in
export const useAuth = () => useContext(AuthContext);

const ERRORS = {
    cancelled: "Sign-in cancelled",
    unavailable: "Signing in isn't available right now",
};

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(() => getSession()?.user || null);
    const [result] = useState(readSignInResult); // set if we just came back from GitHub
    const [isSigningIn, setIsSigningIn] = useState(Boolean(result?.code));

    useEffect(() => {
        if (result?.error) {
            toast.error(ERRORS[result.error] || "Sign-in failed. Please try again.");
        }
        if (result?.code) {
            finishSignIn(result.code)
                .then((signedIn) => {
                    setUser(signedIn);
                    toast.success(`Signed in as ${signedIn.username}`);
                })
                .catch((err) => toast.error(err.message))
                .finally(() => setIsSigningIn(false));
        } else if (getSession()) {
            // Show the saved user straight away, and check it in the background
            checkSession()
                .then(setUser)
                .catch(() => {}); // can't reach the server: keep the saved user for now
        }
    }, [result]);

    // Pressed Back on GitHub's page: some browsers show our page exactly as it was
    useEffect(() => {
        const handleShow = (e) => e.persisted && setIsSigningIn(false);
        window.addEventListener("pageshow", handleShow);
        return () => window.removeEventListener("pageshow", handleShow);
    }, []);

    // returnRoom: a room to open afterwards
    const signIn = (returnRoom) => {
        setIsSigningIn(true);
        startSignIn(returnRoom).catch((err) => {
            setIsSigningIn(false);
            toast.error(err.message);
        });
    };

    const signOut = () => {
        setUser(null);
        endSession().catch(() => {});
        toast.success("Signed out");
    };

    return (
        <AuthContext.Provider value={{ user, isSigningIn, signIn, signOut }}>
            {children}
        </AuthContext.Provider>
    );
};
