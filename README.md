# code-colab

**A real-time collaborative code editor for the web.**
 
code-colab lets multiple users write and edit code together in the same session — live, in the browser, with changes reflected instantly for every participant. Think Google Docs, but for code.
 
---

## Features
 
- **Real-time collaboration** — Multiple users can join a shared room and edit code simultaneously
- **Live sync** — All edits are broadcast instantly to every connected participant via WebSockets
- **Room-based sessions** — Users join or create rooms with a unique ID to start collaborating
- **Syntax-aware editor** — Code editor with syntax highlighting for a comfortable coding experience
- **Minimal, clean UI** — Distraction-free interface focused on the coding experience
---
 
## Tech Stack
 
| Layer | Technology |
|-------|-----------|
| Frontend | React.js |
| Backend | Node.js + Express |
| Real-time communication | Socket.io |
| Code editor | CodeMirror |
 
---
 
## Project Structure
 
```
code-colab/
├── client/          # React frontend
│   ├── src/
│   └── public/
└── server/          # Express + Socket.io backend
    └── index.js
```

---