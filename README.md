# ValHub

A personal Valorant companion app for iPhone, installed from the browser (no App Store, no Mac, no cost).

**Features:** a Today home screen (RR today, session goal, wishlist alert, rank-in-danger warning, best agent per map, accent colors) · daily shop, bundles, night market and accessory shop (with item previews) · rank, RR curve and stats (kept between visits, by agent and by map) · wishlist with a star when a wanted skin is on sale · collection summary by edition · match history with full scoreboards · battle pass contents and missions · skins and buddies (search, view and equip) · share a match scoreboard as an image · coach tips after each game · match filters · ACS trend · CSV export of your kept history · duels, notes per match, 7-day recap, rank goal, streamer mode, shop search, favorite weapons · kill feed per round, your kills by weapon, team MVP count, frequent teammates, past seasons, catalog of skins you don't own, customizable home, backup/restore of your phone settings, match history for Unrated/Swiftplay/Spike Rush/Deathmatch, collection value in VP, loadout presets, accounts side by side, best-agent tip and games per agent during agent select, shop history, when-you-win patterns, spending log, light theme, wishlist image · agent select with the players of your game, their ranks, and a lock-in that waits for your teammates · up to 5 accounts.

For personal use only. The Valorant client API is unofficial and can change without notice.

---

## How it works

```
iPhone (the app, from GitHub Pages)  ──►  Cloudflare Worker (your backend)  ──►  Riot servers
                                              ▲
Windows PC: tools\login.cmd ──────────────────┘   (sends your Riot session, a few times a month)
```

- **`web/`**: the app itself (plain HTML/CSS/JS, no build). Published for free on GitHub Pages.
- **`worker/`**: a small Cloudflare Worker that holds your Riot session and talks to Riot for you. The app never sees your session.
- **`tools/`**: `login.cmd`, a Windows helper that opens Riot's official sign-in page and sends the session to your Worker.

Everything runs on free plans (GitHub, Cloudflare). Your Riot password is never typed into any of these tools.

---

## Quick setup path

| You want to… | Do |
|---|---|
| Set up everything from scratch | Parts 1 → 7 below |
| Add the app on another iPhone (same backend) | Only [Part 6](#6-install-the-app-on-an-iphone) |
| Use a different Riot account | Parts 1 → 7 again, with your own Worker (a Worker serves one set of accounts, see [Multiple accounts](#multiple-accounts)) |

---

## 1. What you need (one time)

On the Windows PC:

1. **Node.js 18 or newer** (LTS): https://nodejs.org. Check with `node -v` in PowerShell.
2. **Git**: https://git-scm.com. Check with `git --version`.
3. **Google Chrome or Microsoft Edge** (for the Riot login window).
4. A free **GitHub** account and a free **Cloudflare** account (https://dash.cloudflare.com/sign-up).
5. The **GitHub CLI** (`gh`) is optional but makes step 2 shorter: https://cli.github.com, then `gh auth login`.

On the iPhone: iOS 16.4 or newer and **Safari**.

If PowerShell refuses to run `npm` ("running scripts is disabled"), run this once and retry:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

---

## 2. Get the code into your own GitHub repository

The app is published from *your* repository, so you need your own copy.

1. Download this project (green **Code** button → **Download ZIP**) and unzip it, for example into `C:\Users\you\Downloads\ValHub-IOS`.
2. Create an **empty** repository on GitHub (no README, no license), for example `ValHub-IOS`.
3. Tell Git who you are. GitHub rejects pushes that expose a private e-mail, so use your `noreply` address (find it at https://github.com/settings/emails):

```powershell
cd C:\Users\you\Downloads\ValHub-IOS
git config user.name "YourGitHubName"
git config user.email "YourGitHubName@users.noreply.github.com"
```

4. Upload the code (replace the URL with your repository):

```powershell
git init
git branch -M main
git add -A
git commit -m "Initial commit"
git remote add origin https://github.com/YourGitHubName/ValHub-IOS.git
git push -u origin main
```

Do not turn on GitHub Pages yet: it needs the Worker address first (Part 4).

> Warnings like `LF will be replaced by CRLF` are harmless: it is just Windows line endings.

---

## 3. Create the backend (Cloudflare Worker)

All commands are run in PowerShell, inside the `worker` folder.

```powershell
cd C:\Users\you\Downloads\ValHub-IOS\worker
npm install
npx wrangler login
```

`wrangler login` opens your browser: click **Allow**.

**a) Create the storage that keeps your session**

```powershell
npx wrangler kv:namespace create ACCOUNTS
```

(With Wrangler 4, the command is `npx wrangler kv namespace create ACCOUNTS`.)

It prints a block containing an `id = "..."`. Open `worker/wrangler.toml` and replace the `id` under `[[kv_namespaces]]` with your own. Never leave it empty: Wrangler refuses to start with `id = ""`.

**b) Choose your access code**

This code is the password of your backend. Pick a long random one (20+ characters, letters and digits). Do not reuse an example from anywhere.

```powershell
npx wrangler secret put ACCESS_CODE
```

Type or paste the code when asked and press Enter. Type it directly: do not pipe it from another command, because that adds a hidden newline and every request will then fail with `401`. Keep the code somewhere safe: you will enter it on the PC and on every phone.

**c) Deploy**

```powershell
npx wrangler deploy
```

The first time, Cloudflare asks you to choose a free `workers.dev` subdomain. At the end it prints the Worker address, like:

```
https://valhub.your-subdomain.workers.dev
```

Copy it, you need it in the next two parts.

---

## 4. Publish the app (GitHub Pages)

1. Open `web/config.js` and put your Worker address:

```js
export const WORKER_URL = "https://valhub.your-subdomain.workers.dev";
```

2. On GitHub, open your repository → **Settings** → **Pages** → **Build and deployment** → **Source: GitHub Actions**. (Do this *before* pushing, otherwise the first deployment fails with "Pages not enabled".)
3. Push the change:

```powershell
cd C:\Users\you\Downloads\ValHub-IOS
git add -A
git commit -m "Set Worker URL"
git push
```

4. Open the **Actions** tab of the repository and wait for **Deploy web to GitHub Pages** to turn green (about 1 minute).

Your app address is:

```
https://YourGitHubName.github.io/ValHub-IOS/
```

---

## 5. Connect your Riot account (on the PC)

The Worker needs your Riot session once, and again when it expires (every few weeks).

1. Open the `tools` folder and double-click **`login.cmd`** (or run `.\login.cmd` in PowerShell from that folder). The first run installs a small dependency.
2. The first time, it asks for your **Worker address** and your **access code**. It remembers them in `%USERPROFILE%\.valhub.json` (on your PC only).
3. A Chrome/Edge window opens on **Riot's official sign-in page**. Sign in, and **tick "Stay signed in"**.
4. The window closes by itself and the tool prints that the session was sent to your Worker.

Notes:

- Do not click **Log out** on Riot's website afterwards: that invalidates the session you just sent.
- The window may end on a "404" page of `playvalorant.com`. That is normal: it only means the login worked.
- If the app later says **"Riot session expired"**, just run `login.cmd` again.
- If no browser can be found, see the manual fallback in [`tools/README.md`](tools/README.md).

---

## 6. Install the app on an iPhone

Repeat this on every phone. Details and tips: [`docs/IPHONE-SETUP.md`](docs/IPHONE-SETUP.md).

1. Open your app address in **Safari** (it must be Safari, other iOS browsers cannot install web apps).
2. Tap the **Share** button (square with an arrow) → **Add to Home Screen** → **Add**.
3. Open **ValHub** from the new icon on the Home Screen.
4. Enter your **access code** when asked. It is saved on that phone.

---

## 7. Check that everything works

Open the app and go through the tabs:

- **Shop**: your daily skins appear with prices; tap one for the preview.
- **Rank**: your rank, RR and stats.
- **Matches**: tap a game for the scoreboard.
- **Skins**, **Pass**, **Agent**: Agent shows "Not in agent select" until you queue a game.

If a screen shows an error, the message names the failing step. See Troubleshooting below.

---

## Updating the app

When you change or receive new files, copy them over your project folder, then:

```powershell
cd C:\Users\you\Downloads\ValHub-IOS\worker
npx wrangler deploy        # only needed when the worker/ folder changed
cd ..
git add -A
git commit -m "Update"
git push                   # republishes the app when web/ changed
```

Wait about 1 minute, then fully close the app on the iPhone (swipe it away) and reopen it.

---

## Multiple accounts

The app supports up to 5 Riot accounts on the same Worker. Add another one from the PC:

```powershell
cd tools
.\login.cmd --id second --label "Smurf"
```

Each phone can pick the account to display. A completely different owner should deploy their own Worker (Parts 1 to 7), so they have their own access code.

---

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Every screen says unauthorized / `401` | The access code on the phone differs from the Worker's. Re-run `npx wrangler secret put ACCESS_CODE` (type it, do not pipe it), remove the app from the Home Screen, add it again, enter the code. On the PC, delete `%USERPROFILE%\.valhub.json` and re-run `login.cmd`. |
| "Riot session expired" | Run `tools\login.cmd` again and stay signed in. |
| Pages deployment fails with "Pages not enabled" | Settings → Pages → Source: **GitHub Actions**, then re-run the workflow from the Actions tab. |
| `git push` is rejected for "private email" | Set the `noreply` address (Part 2, step 3), then `git commit --amend --reset-author --no-edit` and push again. |
| `wrangler` complains about the KV `id` | `wrangler.toml` must contain the real id printed by `kv:namespace create`, never an empty value. |
| `npm` / `npx` blocked in PowerShell | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. |
| Changes do not show on the iPhone | Wait 1 minute after the push, fully close the app, reopen it. As a last resort, remove the icon and add it again. |
| Some skin images are missing | Riot's asset list lacks a picture for a few skins; the app tries every fallback and then shows "No image". |
| A player shows as "Incognito" | That player enabled Riot's incognito mode; their name is hidden on purpose. |

---

## Security

- Your **Riot session** lives only in your Cloudflare KV storage. It is never in this repository.
- Your **access code** lives only as a Cloudflare secret, on your PC (`%USERPROFILE%\.valhub.json`) and on your phones. It is never in this repository.
- Anyone who knows your app address but not your access code cannot read or change anything: every request to the Worker must carry the code.
- The code in this repository contains no secrets, so it is safe to keep the repository public.
- If the code leaks or you lose a phone: `npx wrangler secret put ACCESS_CODE` with a new value, then enter the new code on your devices. If your Riot session may be exposed, sign out on Riot's website (this invalidates it) and run `login.cmd` again.
- The tools only use Riot's official sign-in page. Your Riot password is never typed into this project.

---

## Project layout

```
web/       app (HTML/CSS/JS), service worker, icons
worker/    Cloudflare Worker (src/) and its tests (test/)
tools/     login.cmd and the session helper (Node)
docs/      DEPLOY.md (short version), IPHONE-SETUP.md (phone install)
.github/   workflow that publishes web/ to GitHub Pages
```

Run the tests with `npm test` inside `web/`, `worker/` or `tools/` (after `npm install`).

Author: 0Hsba

## Security notes

- The Worker only answers requests carrying your `X-Access-Code`. Use a long random code (20+ characters). After 10 wrong codes in 10 minutes an address is blocked for a while.
- Browsers may only call the Worker from `https://0hsba.github.io`. If you host the app elsewhere, add that address to `ORIGINS` in `worker/src/index.js`.
- The Worker only accepts the Riot regions `eu, na, ap, kr, latam, br` and shards `eu, na, ap, kr`, so a pushed session can never send your tokens to another server.
- The page ships a Content-Security-Policy: it can only load its own scripts and talk to your Worker and valorant-api.com.
- Never paste your Riot password anywhere. If you suspect your session cookies leaked, log out of Riot's website, then push a fresh session.
