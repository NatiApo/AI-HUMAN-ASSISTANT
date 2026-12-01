# Architecture

```
Browser (React)  --HTTPS-->  Node/Express server  --TLS-->  TiDB Cloud (MySQL)
  avatar, voice                REST + SSE streaming          users, chats, memory, files, reminders
  (speech in the browser)      AI provider (Claude or Groq)  audit log, projects
                               documents, Live Build sandbox
```

* One service: the Express server also serves the built website (`frontend/dist`).
* `backend/src/routes`: `auth` (accounts, preferences), `chat` (chat, streaming, conversations, search), `memory`, `reminders`, `files` (documents in/out), `build` (Live Build), `admin`.
* `backend/src/providers`: `llm.js` (Anthropic / Groq, streaming), `search.js` (web search), `mock.js` (tests only).
* The assistant can only *suggest* memories and reminders (hidden tags in its answer). The user approves them in the interface.
* Live Build: path sandbox (no `..`, absolute paths, `.git`, `node_modules`, symlink escapes), command allow-list (no shell operators), commands only run with explicit approval, secrets are never passed to commands, every action is logged.
* Voice is done in the browser (speech recognition and speech synthesis). Lip sync is driven by the text being spoken.
