# Volleyball Scorer

A volleyball match and tournament scorer. Local development uses SQLite, and the deployed frontend connects to the API hosted on Render.

Sign-in and sign-up use the existing Clerk application. Add its **publishable** key to `frontend/.env.local` as `VITE_CLERK_PUBLISHABLE_KEY=...`; never put the Clerk secret key in frontend code. Clerk needs an internet connection to authenticate. After sign-in, match and tournament data continues to use the local API and SQLite database.

## Requirements

- Node.js 22.x
- npm

## Install

Open two terminals in the project root and install each package:

```powershell
cd backend
npm install
cd ..\frontend
npm install
```

## Run

Start the API in the first terminal:

```powershell
cd backend
npm run dev
```

Start Vite in the second terminal:

```powershell
cd frontend
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`). The API is available at `http://localhost:3001`. Local match and tournament data is stored in SQLite; Clerk authentication requires internet access.

The database is created automatically at `backend/data/volleyball.sqlite` and remains there between restarts.

## Install as an app

Keep the API running, then build and preview the frontend:

```powershell
cd frontend
npm run build
npm run preview
```

Open the preview URL in a supported browser and use **Install App** or the browser's install menu. Browser install prompts vary by platform; production hosting must use HTTPS and configure the frontend API URL and backend CORS.

The deployed frontend uses `https://volley-backend-yfel.onrender.com` as its API. When deploying the frontend, set `VITE_API_URL` to that URL in the hosting provider's environment variables and rebuild. The local SQLite database is separate from the deployed backend's data.

## Rules and behavior

- An individual match can be one set, best of 3, or best of 5. Standard sets use the configured target (default 25) and require the configured lead (default 2). Multi-set deciding sets use their own target (default 15); a one-set match uses the standard set target.
- The Settings page saves the dark/light theme and default match rules in this browser. Individual match rules can still be changed before each match.
- Point edits, completed sets, match results, and undo snapshots are persisted in SQLite.
- Tournament round-robin schedules every team against every other team in balanced rounds; when the entrant count is odd, one team has a bye each round.
- Knockout tournaments use a seeded single-elimination bracket. Entry order sets seed order, higher seeds receive first-round byes when needed, and later rounds are generated as results are completed.
- Tournament fixtures show the total planned match and round counts, matchups, and bye assignments. Participants may be teams or individual players; enter one name per line.
- Tournament standings award 2 points for a win and 0 for a loss, then sort by points, set differential, sets won, and team name.
