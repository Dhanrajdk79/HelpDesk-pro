# HelpDesk Pro deployment guide

This guide covers two things: running HelpDesk Pro on your own computer (Windows 11), and putting it online using only free plans. No step needs a credit card or a paid trial.

> **Status:** the configuration files (`render.yaml`, `frontend/vercel.json`, `.github/workflows/sla-maintenance.yml`) are included, and the production build and start commands were tested locally. The live deployment itself was **not** performed, because it needs accounts in your name. No live URL is claimed in this package.
>
> Free plans change. Check each provider's current free-plan page before you rely on it; the limits below are the ones known when this guide was written (December 2026).

---

## Part A: run locally on Windows 11

See the README for the short version. In detail:

1. Install **Node.js 24 LTS** from https://nodejs.org (keep "Add to PATH" ticked).
2. Install **PostgreSQL 16 or 17** from https://www.postgresql.org/download/windows/ (EDB installer). Remember the password of the `postgres` user. Port `5432`. Stack Builder is not needed.
3. Open **PowerShell** in the unzipped project folder:

   ```powershell
   npm run setup
   npm run dev
   ```

4. Open http://localhost:5173.

### Production mode locally

```powershell
npm run build     # builds backend (backend/dist) and frontend (frontend/dist)
npm start         # API on :3000 (node dist/main.js) and the built web app on :5173 (vite preview)
```

### Common problems

| Problem | Fix |
|---|---|
| `npm` is not recognised | Close and reopen PowerShell after installing Node.js |
| `running scripts is disabled on this system` when running `npm` | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or use `npm.cmd` |
| Setup stops at "Creating the database" | PostgreSQL is not running or the password is wrong. Start the `postgresql-x64-16` service, fix `DATABASE_URL` in `backend\.env`, then `npm run setup -- --skip-install` |
| Password contains special characters | Setup URL-encodes it. If you edit `.env` by hand, encode `@` as `%40`, `#` as `%23`, `/` as `%2F` |
| Port 3000 or 5173 already in use | Close the other program, or change `PORT` in `backend\.env` (then update `VITE_API_URL` in `frontend\.env`) |
| Browser shows "Cannot reach the server" | The backend is not running, or `VITE_API_URL` is wrong. Check http://localhost:3000/api/health |
| `Invalid configuration in backend/.env` on start | The message lists what is wrong (for example a JWT secret shorter than 32 characters) |

---

## Part B: free online deployment

### Architecture

| Part | Free service | Why |
|---|---|---|
| Web app (React build) | **Vercel** Hobby | Free static hosting with HTTPS and SPA rewrites |
| API (NestJS) | **Render** free web service | Runs a Node server from a GitHub repo |
| Database | **Neon** free PostgreSQL | Free plan without an expiry date. Render's own free PostgreSQL expires after 30 days, so it is not used |
| Attachments | **Supabase Storage** free plan, private bucket | Render's free service has no persistent disk: files written there disappear on every restart or deploy |
| SLA maintenance schedule (optional) | **GitHub Actions** | Calls the maintenance endpoint every 30 minutes |

### Free-plan limits to know

| Service | Limits that affect HelpDesk Pro |
|---|---|
| Render free web service | Sleeps after about 15 minutes without traffic; the next request waits for it to start (up to about a minute; the login page shows a "waking up" message). Monthly free instance hours are limited. No persistent disk |
| Neon free | Small storage allowance (about 0.5 GB per project) and limited compute hours; the database suspends when idle and resumes on the next query |
| Supabase free | 1 GB file storage; projects are paused after about one week without activity and must be resumed from the dashboard |
| Vercel Hobby | For personal, non-commercial use |
| GitHub Actions | Free for public repositories; private repositories have a monthly minute allowance. Scheduled runs can be delayed and are disabled after 60 days without repository activity |

These limits are fine for a demo or internship review, not for a real customer-facing service.

### Step 1: put the code on GitHub

```powershell
cd C:\Projects\HelpDesk-Pro-Project-07
git init
git add .
git commit -m "HelpDesk Pro"
# create an empty repository on github.com, then:
git remote add origin https://github.com/<your-user>/helpdesk-pro.git
git branch -M main
git push -u origin main
```

`.gitignore` already excludes `node_modules`, `.env` files, builds and uploads. Check with `git status` that no `.env` file is listed before you push.

### Step 2: database on Neon

1. Sign up at https://neon.tech (free plan, no card).
2. Create a project (for example `helpdesk-pro`) in a region near your Render region.
3. On the dashboard, open **Connect**, choose the **direct** (not pooled) connection string, and copy it. It looks like
   `postgresql://<user>:<password>@<endpoint>.neon.tech/neondb?sslmode=require`.
4. Keep it private: it contains the database password.

### Step 3: file storage on Supabase

1. Sign up at https://supabase.com (free plan) and create a project.
2. **Storage → New bucket**: name `ticket-attachments`, leave **Public bucket OFF** (private).
3. **Project Settings → API**: copy the **Project URL** (`https://<ref>.supabase.co`) and the **service_role** key (secret; only the backend uses it, never the browser).

Files are never served from Supabase directly: the API downloads them with the service key after checking the user's permission, then streams them to the browser.

> The Supabase driver (`backend/src/attachments/storage/supabase-storage.driver.ts`) uses Supabase's Storage REST API. It was not tested against a real Supabase project during development. After deploying, upload a file to a ticket and download it once to confirm it works. If you skip Supabase, keep `STORAGE_DRIVER=local`: uploads will work until the Render service restarts, then the files are lost (the database rows remain and downloads return an error), so only do this for a short demo.

### Step 4: create the tables and demo data

Run this once from your computer, pointing at Neon and Supabase (PowerShell, in the project folder):

```powershell
cd backend
$env:DATABASE_URL = "<Neon direct connection string>"
$env:STORAGE_DRIVER = "supabase"
$env:SUPABASE_URL = "https://<ref>.supabase.co"
$env:SUPABASE_SERVICE_KEY = "<service_role key>"
$env:SUPABASE_BUCKET = "ticket-attachments"
npx prisma migrate deploy
npx prisma db seed
Remove-Item Env:DATABASE_URL, Env:STORAGE_DRIVER, Env:SUPABASE_URL, Env:SUPABASE_SERVICE_KEY, Env:SUPABASE_BUCKET
cd ..
```

Variables set this way take priority over `backend\.env` for that PowerShell window only. The seed uses the `SEED_*_PASSWORD` values from `backend\.env`: change them first if the site will be public, because the defaults are published in the README. Running the seed again **deletes all tickets**; do not run it on data you want to keep.

### Step 5: API on Render

1. Sign up at https://render.com with your GitHub account (free plan).
2. **New → Blueprint**, pick the repository. Render reads `render.yaml` and proposes the `helpdesk-pro-api` free web service.
3. Fill in the values it asks for:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | the Neon connection string |
   | `FRONTEND_URL` | your Vercel address from step 6 (you can put `http://localhost:5173` now and change it later) |
   | `SUPABASE_URL` | Supabase project URL |
   | `SUPABASE_SERVICE_KEY` | Supabase service_role key |

   `JWT_SECRET` and `MAINTENANCE_TOKEN` are generated by Render. The other values are preset in `render.yaml`.
4. Deploy. The build runs `npm ci && npx prisma generate && npm run build`; the start command applies any new migrations, then starts the server.
5. Open `https://<your-service>.onrender.com/api/health`. Expected: `{"status":"ok","database":"up",...}`.

Without the Blueprint you can create a **Web Service** by hand with the same settings: root directory `backend`, runtime Node, the build and start commands above, health check path `/api/health`, and the environment variables listed in `render.yaml`.

### Step 6: web app on Vercel

1. Sign up at https://vercel.com with GitHub (Hobby plan).
2. **Add New → Project**, import the repository.
3. Set **Root Directory** to `frontend`. Vercel detects Vite (build `npm run build`, output `dist`).
4. Add the environment variable `VITE_API_URL` = `https://<your-service>.onrender.com/api`.
5. Deploy. `frontend/vercel.json` sends every route to `index.html`, so links such as `/staff/queue` work on refresh.
6. Copy the Vercel address (for example `https://helpdesk-pro-xyz.vercel.app`) into Render's `FRONTEND_URL` and redeploy the API. CORS only allows the addresses in `FRONTEND_URL` (comma-separate several).

`VITE_API_URL` is built into the JavaScript at build time: after changing it, redeploy the frontend.

### Step 7 (optional): scheduled SLA maintenance

Without a scheduler, warnings, escalations and auto-close run whenever a staff or admin dashboard loads (at most once a minute) or when an admin presses **Run SLA maintenance**. To run them on a timer for free:

1. GitHub repository → **Settings → Secrets and variables → Actions**.
2. Add `HELPDESK_API_URL` = `https://<your-service>.onrender.com/api` and `MAINTENANCE_TOKEN` = the value Render generated (Render → service → Environment).
3. The workflow `.github/workflows/sla-maintenance.yml` then calls the API every 30 minutes. Start it once by hand from the **Actions** tab to check it. Each call also wakes the Render service.

### Step 8: check the deployment

1. Open the Vercel URL and sign in as `admin@helpdeskpro.test` (or your changed seed password).
2. Sign in as a customer in a private window, create a ticket with a PDF attached.
3. As staff, claim it, add an internal note and a public reply, and download the PDF.
4. As the customer, confirm the reply is visible and the note is not.
5. As admin, open Reports and export a CSV.

You can also run the Postman collection against the deployed API: change `baseUrl` in the environment to `https://<your-service>.onrender.com/api`. It creates test tickets.

### Security checklist for a public deployment

- [ ] Change the three `SEED_*_PASSWORD` values before seeding, or change the demo passwords afterwards from the Users page.
- [ ] `JWT_SECRET` is generated by Render (never reuse the local one).
- [ ] `FRONTEND_URL` lists only your Vercel address.
- [ ] The Supabase bucket is private, and the service key is only in Render.
- [ ] No `.env` file is in the GitHub repository.
- [ ] `NODE_ENV=production` (set by `render.yaml`): error details are logged on the server, not sent to the browser.
