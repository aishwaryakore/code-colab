# code-colab

**Write code together, live.** A real-time collaborative code editor that runs in the browser. Open a room, share the link, and everyone types in the same file at the same time.

[![CI](https://github.com/aishwaryakore/code-colab/actions/workflows/ci.yml/badge.svg)](https://github.com/aishwaryakore/code-colab/actions/workflows/ci.yml)

**[Try it live](https://code-colab-client.onrender.com)** · No account needed. The free server sleeps when nobody is using it, so the first visit can take about a minute.

![Ann and Bob write a function together and run it](docs/demo.gif)

## Features

- **Edit at the same time.** Everyone's changes merge without overwriting each other, even when two people type on the same line. Changes made while offline sync on reconnect.
- **Live cursors.** See where each person is typing, with their name and color.
- **Run code in 14 languages.** Add input for programs that ask for it. The language, input and output are the same for everyone in the room, and run limits prevent abuse.
- **Join with a link.** Guests only need to enter a name.
- **Sign in with GitHub.** Keep a list of your rooms and come back to them later.
- **Private rooms and roles.** Invite people as editors or viewers. The server checks every action, not just the buttons.
- **Version history.** Save a version, look at old ones and restore any of them.

## How it works

```mermaid
flowchart LR
    A["Ann's browser<br/>React + CodeMirror + Yjs"]
    B["Bob's browser<br/>React + CodeMirror + Yjs"]
    S["Server<br/>Express + Socket.io + Yjs"]
    D[("PostgreSQL")]
    G["GitHub OAuth"]
    R["Code runner API"]

    A <-->|"edits and cursors"| S
    B <-->|"edits and cursors"| S
    S -->|"rooms, versions, users, roles"| D
    S -->|"sign-in"| G
    S -->|"run code"| R
```

**Merging edits.** The first version sent the whole file on every keystroke, so two people typing at once could erase each other's work. Now each room is a [Yjs](https://github.com/yjs/yjs) document, a CRDT (a data type that always merges to the same result, whatever order the changes arrive in). Only the small changes are sent.

**Reconnecting.** The browser tells the server which changes it already has, and each side sends only what the other is missing.

**Saving.** The server keeps open rooms in memory and saves changes to PostgreSQL at most once every 2 seconds per room, instead of on every keystroke.

**Permissions.** Each room has an owner, editors and viewers. The server checks the role before accepting an edit, a run or a saved version, and role changes apply to people already in the room.

**Sign-in.** GitHub OAuth with a state check and PKCE. Session tokens are stored in the database only as hashes.

## Tech stack

| Part | Built with |
|---|---|
| Client | React 19, React Router, CodeMirror 5, Bootstrap |
| Server | Node.js, Express 5, Socket.io |
| Syncing | Yjs |
| Database | PostgreSQL |
| Running code | OnlineCompiler.io API |
| Tests and CI | Node test runner, Jest, React Testing Library, GitHub Actions |
| Hosting | Render, with the database on Neon |

## Run it on your computer

You need Node.js 24 and PostgreSQL.

**1. Get the code and create the databases**

```bash
git clone https://github.com/aishwaryakore/code-colab.git
cd code-colab
createdb -U postgres codecolab
createdb -U postgres codecolab_test   # only used by the tests
```

The tables are created when the server starts.

**2. Start the server**

```bash
cd server
npm install
cp .env.example .env    # then fill in .env
npm run dev
```

Only `DATABASE_URL` is required. Two features need their own keys:

- **Running code:** set `CODE_API_KEY` to a key from [OnlineCompiler.io](https://onlinecompiler.io).
- **GitHub sign-in:** create an [OAuth app](https://github.com/settings/developers) with the callback URL `http://localhost:5001/auth/github/callback`, then set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.

**3. Start the client** in a second terminal, from the `code-colab` folder

```bash
cd client
npm install
echo "REACT_APP_BACKEND_URL=http://localhost:5001" > .env
npm start
```

Open http://localhost:3000. To see the syncing, open the same room in a second browser window.

## Tests

```bash
cd server && npm test    # needs TEST_DATABASE_URL in .env
cd client && npm test
```

The server tests start the real server with a real PostgreSQL database and connect several people to it. They cover edits made at the same time, reconnecting, permissions, sign-in and run limits. GitHub and the code runner are replaced with fakes. Both sets of tests run on GitHub Actions for every push to `main` and every pull request.

## Load test

How many people can type at once before edits become slow? A level passes if 95% of edits arrive within 150 ms, nothing is lost and everyone ends up with the same code.

| Situation | People | p95 | Edits delivered per second |
|---|---|---|---|
| Rooms of 2 people | 4,000 | 52 ms | 20,000 |
| Everyone in one room | 100 | 68 ms | 49,000 |

These are the highest levels that passed in both of two runs, showing the slower p95. Each person types 5 letters a second. The server was one Node.js process on an Apple M3 laptop, with the simulated people on the same computer, so internet delay is not included.

Run it yourself with `cd server && npm run loadtest`.

## Project structure

```
code-colab/
├── client/src/
│   ├── components/      # pages, editor, dialogs
│   ├── AuthContext.js   # who is signed in
│   └── server.js        # waits for a sleeping server
├── server/
│   ├── index.js         # Socket.io events and running code
│   ├── roomStore.js     # Yjs documents and saving
│   ├── roomAccess.js    # roles and permissions
│   ├── roomRoutes.js    # rooms, members and invites
│   ├── auth.js          # GitHub sign-in
│   ├── db.js            # database tables
│   └── test/
└── .github/workflows/   # CI
```
