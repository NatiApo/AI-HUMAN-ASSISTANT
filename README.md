# AI HUMAN

A personal AI assistant you can see, talk to and trust: an animated female or male assistant that speaks and listens, answers in English, አማርኛ and Afaan Oromoo, remembers what **you approve**, reads and creates documents, and (on your own PC) helps you build software step by step.

What is finished and what is not: see **docs/STATUS.md**. Design: **docs/ARCHITECTURE.md**.

---

## A. Run it on your Windows PC

1. Install **Node.js 22 LTS** (https://nodejs.org). Open a new PowerShell window.
2. In this folder run:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1
   ```
   The first time it creates `backend\.env` and opens it in Notepad.
3. In `backend\.env` fill in:
   - `DB_HOST`, `DB_USER`, `DB_PASSWORD` from TiDB Cloud (cluster **ai-human-assistant** > **Connect**). Keep `DB_NAME=ai_human`, `DB_SSL=true`.
   - One AI key: `ANTHROPIC_API_KEY` (and `LLM_PROVIDER=anthropic`) **or** `GROQ_API_KEY` (and `LLM_PROVIDER=groq`).
   - If you already have an older `.env`, copy it over: the names are the same.
4. Run the setup script **again**. It creates all tables in TiDB (your existing `audit_logs` is kept) and builds the website.
5. Start it:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\start-windows.ps1
   ```
   Open http://localhost:4000. **The first account you create becomes the owner (administrator).**

Use **Chrome or Edge** for voice. Allow the microphone when asked.

For Live Build (building software with the assistant) add `LIVE_BUILD_ENABLED=true` to `backend\.env` and restart. Only the owner can use it.

## B. Publish it online (GitHub + Render, free to start)

1. Put the project on GitHub (a new, **private** repository is best). In this folder:
   ```powershell
   git init
   git add .
   git commit -m "AI HUMAN"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/ai-human.git
   git push -u origin main
   ```
   Check that `.env` is **not** in the repository (it is already listed in `.gitignore`).
2. On https://render.com choose **New > Blueprint**, pick the repository. Render reads `render.yaml`.
3. When asked, enter the values marked as secret: `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `ANTHROPIC_API_KEY` (or change `LLM_PROVIDER` to `groq` and add `GROQ_API_KEY`). Optionally `REGISTRATION_CODE` so only people you invite can sign up.
4. Deploy. When it is live, open the address Render gives you and create **your** account first: it becomes the owner.
5. In TiDB Cloud allow the connection (Settings > Networking: for a free cluster the default allows public connections with your password).

Notes: on Render's free plan the service sleeps when idle and takes about a minute to wake. The database lives in TiDB, so nothing is lost. Voice works on the online address because it uses **https**.

## C. Settings (backend/.env or Render variables)

| Variable | Meaning |
|---|---|
| `DB_HOST` `DB_PORT` `DB_USER` `DB_PASSWORD` `DB_NAME` `DB_SSL` | TiDB / MySQL connection |
| `JWT_SECRET` | Long random text that signs logins (the setup script makes it; Render generates it) |
| `LLM_PROVIDER`, `ANTHROPIC_API_KEY` / `GROQ_API_KEY`, `LLM_MODEL` | The AI model |
| `REGISTRATION_CODE` | If set, new people need this code to sign up |
| `DAILY_MESSAGE_LIMIT` | Messages per person per day (protects your AI bill) |
| `TAVILY_API_KEY` | Turns on web search with sources |
| `LIVE_BUILD_ENABLED`, `WORKSPACE_DIR` | Live Build on your own PC only |

## D. Safety, in short
* API keys live only on the server. Never put them in the website code.
* **Rotate** any key that was ever pasted into a chat or a file you shared.
* Memory only keeps what you approve and never stores passwords or keys.
* Microphone audio is not recorded or saved; the browser turns speech into text.
* Settings > Privacy: download all your data, delete all conversations, or delete your account.
* Back up TiDB regularly (TiDB Cloud has backups in its dashboard).

## E. Tests
```powershell
cd backend;  npm test      # 141 checks on the real server
cd ..\frontend; npm test   # speech and lip-sync helpers
```

## F. Languages and voices
Amharic and Afaan Oromoo interface text was written by an AI: please have a native speaker review `frontend/src/i18n.js`. Spoken voices come from the browser/device. Settings > "What works in this browser" shows honestly which languages can be spoken on your computer. Afaan Oromoo currently works as text only.
