# What is built, and what is not (checked against MASTER-PROMPT.txt)

Everything marked **Done** was run and tested here. Tests: `cd backend && npm test` (141 checks, real server, in-memory database, test AI), `cd frontend && npm test` (12 checks), plus a real Chromium browser run through sign-up, chat, voice/lip-sync, memory, documents, settings and Live Build with screenshots.

| # | Requirement | Status |
|---|---|---|
| 1 | Female / male assistant | **Done**: two illustrated characters. **Not photorealistic.** A realistic live human needs a paid video-avatar service (D-ID, HeyGen, Simli...). The avatar is one component (`frontend/src/Avatar.jsx`), so such a service can replace it later. |
| 2 | Stack (React/Vite, Node/Express, MySQL/TiDB, secure keys) | **Done** (REST + streaming SSE; keys only on the server). WebSocket/WebRTC are not used. |
| 3 | Avatar behaviour | **Done**: blinking, eye gaze that follows the pointer, head movement, breathing, smiles, listening/thinking/speaking states, lip sync from the spoken letters, full and floating compact modes, voice/speed/volume/mute. |
| 4 | Live voice | **Done** with the browser's speech recognition and speech synthesis (Chrome/Edge): push-to-talk, live mode, live transcript, waveform, indicators, microphone-blocked and offline handling, optional talk-over (use headphones). Not tested with real voices in this environment: please test on your PC. |
| 5 | Multilingual | **Partly.** Interface in English, አማርኛ, Afaan Oromoo (AI-written, needs native review). Replies follow the user's language. Settings shows honestly which languages have a spoken voice in *your* browser. Afaan Oromoo has no voice or listening support in browsers: it works as text. |
| 6 | Memory | **Done**: only user-approved; editable; searchable history; summaries; delete one/all; export; never stores passwords or keys; survives restarts. |
| 7 | Knowledge + web search | **Done** through the AI model. Web search with sources is built (Tavily) but **not tested against the real service**; it needs `TAVILY_API_KEY`. |
| 8 | Live Build | **Done**, local use only: projects, file tree, editor, AI plan with diff review, approve-to-apply, approve-to-run commands with live output and Stop, sandboxed preview, history, audit. Off on public hosting on purpose. The assistant does **not** loop on its own to fix errors: you stay in control of every step. |
| 9 | Documents | **Done**: read PDF, DOCX, XLSX, PPTX, TXT, CSV, MD, JSON and code; create DOCX, PDF, XLSX, PPTX, CSV, TXT, MD. PDF output is Latin letters only. **Images and scanned PDFs are not read** (no OCR/vision). |
| 10 | Personal assistant | **Partly**: reminders (from chat or by hand), notes via memory, planning in chat. **Calendar and email are not built** (they need your authorisation through Google/Microsoft). |
| 11 | UI | **Done**: dark/light, glass design, sidebar (New Conversation, History, My Projects with Live Build, Documents, Memory, Reminders, Settings), avatar, messages, transcript, waveform, mic/input/send/stop/live/upload, top bar, welcome screen, responsive down to phones. |
| 12 | Database | **Done**: 11 tables, foreign keys, indexes, safe migration (`npm run migrate`), parameterised queries. |
| 13 | Security | **Done**: bcrypt, signed sessions (7 days), owner/user roles, rate limits, validation, upload checks, per-user isolation (tested), daily message cap, optional invitation code, full account deletion. Microphone audio is never recorded or stored. |
| 14 | Production prep | **Done**: single-service deployment, health check, `render.yaml`. |

Not tested here (no internet, keys or Windows): the real AI providers, the real TiDB connection, real browser voices, and Live Build commands on Windows (`npm` is started through `cmd` there; the same checks apply, but please try `npm install` once on your PC).
