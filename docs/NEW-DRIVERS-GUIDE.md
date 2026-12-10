# Ad Studio + Studio Hub: the new drivers' guide

**Read time: 10 minutes. Care needed: about 30 minutes a month.**

```
   ┌──────────────────────────────────────────────┐
   │  You cannot break these apps by reading.     │
   │  Almost everything here can be undone.       │
   │  When in doubt: stop, look, ask. 🙂          │
   └──────────────────────────────────────────────┘
```

Two apps, one family:

| | **Ad Studio** | **Studio Hub** (Brand Creative Hub) |
|---|---|---|
| What it does | Gallery of every ad, performance data, scorecards, search by ad copy | Creative requests, Jira projects, reviews, "My Day", OKRs |
| Live at | svmk-ad-studio-ashy.vercel.app | studio-hub-kohl-theta.vercel.app *(check Vercel, see step 2)* |
| Code | GitHub `jballou/SVMK-Ad-Studio` | GitHub `jballou/studio-hub` |
| Lives on | Vercel team `svmk-core-product` | Vercel (check which team, see Parts list) |
| Data lives in | Neon Postgres | Upstash Redis |

---

## 1. The three golden rules

1. **Never paste a secret into chat, email, Slack or a ticket.** Secrets go into Vercel only.
2. **Never push code to `main` without a second look.** `main` goes live in about 7 minutes (Ad Studio) or 70 seconds (Hub).
3. **Private notes in the Hub stay private.** There is no admin way to read them, on purpose. Do not add one.

---

## 2. Parts list: every login you will need

Tick each box once you can open it. **If you can't, ask the current owner to add you first.**

| ✔ | Where | Why you need it | How to open it |
|---|---|---|---|
| ☐ | **GitHub** | The code | github.com → `jballou/SVMK-Ad-Studio` and `jballou/studio-hub` |
| ☐ | **Vercel** | Hosting, deploys, secrets, logs | vercel.com → team switcher (top left) → `svmk-core-product` → pick the project. Hub: open the team switcher and look for `studio-hub`; it may still be on the personal team |
| ☐ | **Neon** (Ad Studio's database) | Backups, queries | Vercel → Ad Studio project → **Storage** tab → click the database → **Open in Neon** |
| ☐ | **Upstash** (Hub's database) | All Hub data | Vercel → Studio Hub project → **Storage** tab → the Redis database → **Open in Upstash** |
| ☐ | **Google Cloud Console** | Google sign-in, Drive and Sheets access | console.cloud.google.com → project picker → **2026 Brand Migrator** |
| ☐ | **Atlassian developer console** | Hub's "Sign in with Atlassian" | developer.atlassian.com/console/myapps → **Brand Creative Hub** |
| ☐ | **Figma** | Figma tokens (the only token that expires on a schedule) | figma.com → click your profile picture → **Settings** → **Security** |
| ☐ | **Google Drive and the DAM sheet** | The ads' source files | Ask the creative-ops owner to share both with you |

### Who owns what (fill this in on day 1)

| Thing | Owner today | Backup person |
|---|---|---|
| Vercel team | | |
| GitHub repos | | |
| Google Cloud project | | |
| Atlassian app | | |
| Whose Atlassian token the Hub uses | | |
| Figma token account | | |
| The service account Ad Studio reads Drive as | | |

---

## 3. How the pieces connect

```
 PEOPLE ──sign in with Google──► AD STUDIO ──reads──► Google Sheets (DAM)
                                    │                 Google Drive (ad files)
                                    ├──stores in──► Neon (Postgres)
                                    ├──reads──────► Figma (templates)
                                    └──reads text─► built-in OCR + Whisper
                                                    (free, runs on our server)

 PEOPLE ──sign in with Atlassian─► STUDIO HUB ──reads/writes──► Jira (MKTGCRTV)
                                    │
                                    ├──stores in──► Upstash Redis
                                    ├──reads──────► Google Calendar, Tasks, Drive, Sheets (OKRs)
                                    └──reads──────► Figma (frame picker, optional)
```

---

## 4. Your care calendar

| When | Do this | Where | Time |
|---|---|---|---|
| **Weekly** | Glance at the Vercel deployments: is the latest one **Ready**? | Vercel → project → **Deployments** | 1 min |
| **Weekly** | Upload new performance reports | Ad Studio → Settings → **Data sources** | 5 min |
| **Weekly** | Click **Reload** so new ads are read and searchable | Ad Studio → Settings → **Data sources** (or the Ad gallery page) | 1 min + wait |
| **Every 60 days** | **Renew the Figma tokens** (they die at 90 days) | See Step A | 10 min |
| **Quarterly** | Check Google is still **Connected** | Ad Studio → Settings → **Data sources** → Google Drive card | 2 min |
| **Quarterly** | Check Hub **System** page is all green | Hub → **Preferences** → **System** | 2 min |
| **Quarterly** | Update packages and rerun the checks | See Step J | 30 min |
| **Yearly** | Review who has admin access in every system | Team pages + Vercel + GitHub | 20 min |
| **When someone leaves** | Do Step F *the same day* | | 10 min |

> 📅 **Put the Figma renewal in a shared team calendar now.** Set it for 60 days from the day the token was made.

---

## 5. Token cheat sheet: what expires and what doesn't

"Is Figma the only one that expires every 90 days?" Yes for **scheduled** expiry. Figma personal tokens last at most 90 days ([Figma docs](https://developers.figma.com/docs/rest-api/personal-access-tokens/)). The others don't have a hard timer, but a few can stop working for other reasons:

| Secret | Used by | Expires? | What makes it stop | Fix |
|---|---|---|---|---|
| `FIGMA_TOKEN` | Ad Studio | **Yes, 90 days max** | The date passes | Step A |
| `FIGMA_ACCESS_TOKEN` | Hub | **Yes, 90 days max** | The date passes | Step A |
| Ad Studio's Google connection (a saved refresh token) | Ad Studio | No timer | The service account's password or access changes, or someone revokes its access | Step B |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Both | No | Someone deletes or resets the OAuth client | Step C |
| The Creative Hub's Atlassian token | Hub | Tied to a person | That employee leaves or loses Atlassian access. Moves to the service account once IT approves it | Step D |
| Hub people's Atlassian sign-in | Hub | Sessions renew on use. After about 90 days of **not** using the app, Atlassian's refresh token lapses ([Atlassian community](https://community.developer.atlassian.com/t/updated-31-january-2022-action-required-deprecating-persistent-refresh-tokens/54172)). I couldn't confirm the exact figure in Atlassian's current docs. | Long inactivity | The person just signs in again |
| `AUTH_ATLASSIAN_SECRET` | Hub | No scheduled expiry that I know of *(verify in the console)* | Someone resets it | Step D |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Ad Studio | No | **Quota or billing**, not age. Only AI matching and AI scorecard rating use it | Step E |
| `DATABASE_URL`, `POSTGRES_*`, `NEON_*` | Ad Studio | No | Reconnecting the integration rotates them for you | Vercel → Storage → the database |
| `KV_REST_API_*`, `REDIS_URL` | Hub | No | Same, via Upstash | Vercel → Storage → the database |
| `BLOB_READ_WRITE_TOKEN` | Both | No | Blob store suspended (Hub's is) | Vercel → Storage |
| `AUTH_SECRET` (Hub), `SESSION_SECRET` (Ad Studio) | Both | No | **Changing it signs everyone out** and, in the Hub, makes saved Google connections unreadable | Don't change it unless you must |
| `VAPID_*` | Hub push alerts | No | Changing it breaks existing subscriptions | Leave alone |
| `CRON_SECRET` | Hub | No | Not set yet. The daily trash cleanup needs it | Step H |

---

## 6. Step cards

Each card: **You need** → **Do** → **Check**.

### Step A. Renew a Figma token (every 60–90 days) ⏱ 10 min

**You need:** the Figma account that owns the token (ideally a shared team account, not a person) and Vercel access.

1. Open **figma.com**. Click your **profile picture** (top left) → **Settings**.
2. Click the **Security** tab.
3. Scroll to **Personal access tokens** → **Generate new token**.
4. Name it with the date, like `ad-studio 2027-03`. Set expiry to **90 days** (the longest). Tick only the read scopes: **File content: Read** (Ad Studio also reads images).
5. Click **Generate token** and **copy it now**. Figma never shows it again.
6. Open **Vercel** → the project → **Settings** → **Environment Variables**.
   - Ad Studio: find `FIGMA_TOKEN`. Hub: find `FIGMA_ACCESS_TOKEN`.
   - Click the **⋯** menu on that row → **Edit** → paste the new value → **Save**.
7. Go to **Deployments** → click the **⋯** on the latest one → **Redeploy**. *(Env changes only take effect on a new deploy.)*
8. Back in Figma, delete the **old** token.

**Check:** Ad Studio → **Library** → paste a Figma frame link into "Check a Figma template". Hub → **Submit for feedback** → **Figma frame** → **Choose frames from this file**.

> ⚠ The Figma account must be able to open the files being used. Add it as a viewer on those files or team spaces.

---

### Step B. Check the Google Drive connection ⏱ 5 min

**Why this matters:** Ad Studio reads Drive and the DAM sheet **through a shared service account**, not a person, so staff changes won't break it. Check it every quarter, and reconnect it if its password or access ever changes.

**You need:** to be an Ad Studio **admin**. To reconnect, you also need the service account's sign-in from its owner (see "Who owns what").

1. Open Ad Studio → **Settings** → **Data sources**.
2. Find the **Google Drive** card. It should say "Connected" and name the shared service account, not a person.
3. Only if it says **Not connected**, or Reload shows Drive errors: click **Reconnect Google**.
4. Sign in as the **service account**, not your own account. **Tick both boxes** (Drive and Sheets), then click **Continue**.
5. You land back on Settings. The card shows the service account's email.

**Check:** Settings → Data sources → click **Reload**. Pictures and ads load without errors.

---

### Step C. Google sign-in settings (rare) ⏱ 15 min

1. Open **console.cloud.google.com** → project picker → **2026 Brand Migrator**.
2. Left menu → **APIs & Services** → **Credentials**.
3. Under **OAuth 2.0 Client IDs**, click **Brand Creative Hub**.
4. Check **Authorized redirect URIs** has:
   - `https://<live address>/api/google/callback` (both apps use this path)
   - `http://localhost:3000/api/google/callback` (Ad Studio local) and `http://localhost:3100/api/google/callback` (Hub local)
5. Left menu → **OAuth consent screen**. Make sure the status is **Internal** or **In production**, **not Testing**. (Apps left in "Testing" lose their Google logins after 7 days.)

> Never delete these clients. Both apps use them.

---

### Step D. Studio Hub: Atlassian sign-in ⏱ 10 min

> ⚠ **The Creative Hub's Atlassian token belongs to one employee, not to the service account.** IT has not approved the service account for Atlassian yet. Today that token is being moved from one employee to another. That fixes this week, but **not the failure point**: if that employee leaves or loses Atlassian access, the Hub stops reaching Jira.

**When IT approves the service account:** someone with the service account's sign-in generates the **permanent token** then, puts it in Vercel (Step A, steps 6 and 7), redeploys, and checks the Hub. After that, nobody's employment can break it.

1. Open **developer.atlassian.com/console/myapps** → **Brand Creative Hub**.
2. **Settings** shows the Client ID and Secret. Treat the secret like a password.
3. **Authorization** → OAuth 2.0 (3LO) → **Configure**. Callback URL must be `https://<hub live address>/api/auth/callback/atlassian`.
4. **Distribution** should say **Sharing** so teammates can sign in.
5. If you ever replace the secret: put it in Vercel as `AUTH_ATLASSIAN_SECRET` (Step A pattern, steps 6–7).

Make sure **two** people are owners of this app, or it disappears when its one owner leaves.

---

### Step E. The AI key (Gemini), optional ⏱ 10 min

Ad Studio uses this key for two buttons only: **AI matching** of performance rows and **AI scorecard rating**. It has no expiry date, but it stops with a **"usage limit reached"** message if the Google project has no billing.

1. **console.cloud.google.com** → project **2026 Brand Migrator** → **Billing**.
2. Left menu → **APIs & Services** → **Enabled APIs & services** → **Generative Language API** → **Quotas & System Limits**.
3. To replace the key: **Credentials** → **Create credentials** → **API key** → restrict it to *Generative Language API* → copy it → Vercel (Step A pattern) as `GOOGLE_GENERATIVE_AI_API_KEY` → redeploy.

Reload, ad-copy search and audio and video transcripts do **not** use this key. They run on our own server.

---

### Step F. Add or remove a person ⏱ 5 min

**Ad Studio:** Settings → **Team**. Roles: **viewer** (look), **contributor** (look and change), **admin** (everything).

**Studio Hub:** **Preferences** → **Team & access**.
- "Locked admins" are set in Vercel as `ADMIN_EMAILS`. Keep **at least two**. To change them: Vercel → project → **Settings** → **Environment Variables** → edit `ADMIN_EMAILS` → redeploy.

**When someone leaves**, also check: the Figma token account (Step A), Vercel and GitHub membership, and the Atlassian app owners (Step D). In the Hub, delete that person's private notes by hand. There's no button yet.

---

### Step G. Reload the ad library (Ad Studio) ⏱ 1 min + wait

Use this after new ads are added to the DAM sheet or Drive.

1. Ad Studio → **Settings** → **Data sources** (or the **Ad gallery** page).
2. Click **Reload** (circular arrows, top right of the list).
3. Leave the tab **open**. It shows what it's doing: reading the sheet, finding pictures, reading words in each ad, transcribing audio and video.
4. When it says it's done, search an ad's wording in the gallery search.

Notes:
- Each ad is read **once** and remembered. A re-read only happens if its Drive file changes.
- A full first pass over about 2,300 ads takes roughly half an hour.
- If it shows `trouble:`, the text tells you why. Run Reload again; it picks up where it stopped.

---

### Step H. Hub: finish the daily cleanup job ⏱ 5 min

The Hub empties its Trash daily at 09:00 with a scheduled job. It needs a password called `CRON_SECRET`, which was **never set**.

1. Make up a long random value (your password manager's generator is fine).
2. Vercel → Studio Hub → **Settings** → **Environment Variables** → **Add** → name `CRON_SECRET` → paste → **Production** → **Save**.
3. Redeploy.

**Check:** Vercel → project → **Logs** → search `/api/cron/trash` the next day.

---

### Step I. Deploy, roll back, read logs ⏱ 2 min

- **Is it live?** Vercel → project → **Deployments**. Top row, status **Ready** (green). Ad Studio takes about 7 minutes because it ships the speech and OCR tools.
- **Roll back:** find the last good deployment → **⋯** → **Promote to Production** (or **Instant Rollback**).
- **Logs:** project → **Logs** → set **Production** → search for the page or error.

---

### Step J. Run it on your computer ⏱ 20 min first time

**You need:** Node.js (version 24), Git.

```bash
git clone https://github.com/jballou/SVMK-Ad-Studio.git
cd SVMK-Ad-Studio
npm install
vercel link          # pick the svmk-core-product team
vercel env pull .env.local
npm run dev          # opens http://localhost:3000
```

The Hub is the same, with `npm run dev -- -p 3100`.

**Before you push any change**, run all four. They must all pass:

```bash
npx tsc --noEmit        # no type errors
npm test                # Ad Studio tests
npm run check:design    # spacing and size rules (both apps)
npm run build           # a real build
```

Change the database shape (Ad Studio): edit `src/db/schema.ts` → `npm run db:generate` → commit the new file in `drizzle/` → run `npm run db:migrate` against the **unpooled** database URL.

> ⚠ Don't open `.env.local` in screenshots or chats. It holds every secret.

---

## 7. Something looks wrong?

| What you see | Most likely cause | Do this |
|---|---|---|
| AI matching or AI scorecard rating says "usage limit" or "needs GOOGLE_GENERATIVE_AI_API_KEY" | The AI key's Google project has no billing, or the key isn't set | Step E. Reload and search don't need it |
| Ads have no pictures, or Reload says it can't reach Drive | The Google connection broke (service account password or access changed) | Step B |
| Figma frame picker shows a message, or Library "Check a Figma template" fails | Figma token expired | Step A |
| Hub: can't sign in, or Jira data stops loading | Atlassian app settings changed, or the token's owner left | Step D |
| Hub: My Day calendar empty | The person's Google connection lapsed | They click **Connect Google** on My Day |
| Everyone suddenly signed out | `AUTH_SECRET` or `SESSION_SECRET` changed | Put the old value back |
| The site shows old content after a change | The deploy didn't finish, or secrets weren't redeployed | Step I, then redeploy |
| Search doesn't find words inside images | Those ads haven't been read yet | Step G |
| Hub trash never empties | `CRON_SECRET` missing | Step H |
| Hub file uploads fail | The Blob store is suspended | Hub files go through Redis (25 MB cap). Vercel → Storage to review |

If it still isn't clear: **take a screenshot, copy the exact message, and look at Vercel Logs.** Most errors name their own cause.

---

## 8. Loose ends

1. **The Hub's Atlassian token is tied to an employee.** The service account isn't approved for Atlassian yet, so the token moves from one employee to another and keeps the same failure point. When IT approves the service account, generate the permanent token then (Step D).
2. **Both repos are on a personal GitHub account** (`jballou`). Transfer them to a company organisation: repo → **Settings** → **Danger Zone** → **Transfer**. Then reconnect Vercel's Git link.
3. **Studio Hub may still be on a personal Vercel team.** Ad Studio is already on `svmk-core-product`. Moving the Hub is described in `Studio Hub/docs/TRANSFER_OWNERSHIP.md`.
4. **Drive runs on a shared service account** (Step B). For a sturdier setup, use a key-based **service account**, owned by the team (`GOOGLE_SERVICE_ACCOUNT_JSON`). Until then, make sure two people know the service account's sign-in.
5. **The Google AI project has no billing and none is planned.** AI matching and AI scorecard rating in Ad Studio may hit usage limits. Reload, search and transcripts are not affected.
6. **Ad Studio's README is out of date.** It says the app runs on dummy data and has no sign-in. Today it uses real data and Google sign-in.
7. **Hub's Vercel Blob store is suspended.** Uploads go through Redis.
8. **`CRON_SECRET` is not set** (Step H).
9. **Video text:** only the poster frame is read for on-screen words, not every frame.

---

## 9. Who to ask

| Question | Where |
|---|---|
| Laptop, accounts, access, Google Workspace | `#ithelp` in Slack |
| Automations (Workato) | `/automationhub` in Slack |
| Where do company docs live? | **Curiosity Central** (Confluence). Move this guide there so the whole team can find it |
| HR, Security, Finance, Legal | Routing isn't defined yet. Ask your manager |

---

## 10. Words you'll hear

- **Deploy:** publish the latest code to the live site.
- **Env var / secret:** a setting kept in Vercel, outside the code.
- **Redeploy:** publish again so new secrets take effect.
- **OAuth:** "sign in with Google/Atlassian" without sharing a password.
- **Refresh token:** the saved pass that keeps a connection alive.
- **DAM:** the ads' source spreadsheet and Drive folders.
- **OCR:** reading words out of a picture.
- **Whisper:** reading words out of audio.

---

*Other docs worth opening: `Studio Hub/docs/TRANSFER_OWNERSHIP.md` (moving the Hub's accounts), `docs/google-setup.md`, `docs/atlassian-oauth-setup.md`, `docs/figma-setup.md`, and Ad Studio's `docs/SETUP-CHECKLIST.md`.*
