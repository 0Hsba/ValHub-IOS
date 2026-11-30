# ValHub

Personal Valorant companion app for iPhone (installable PWA).
Daily shop, bundles, night market and accessory shop, rank and RR, match history with full scoreboards, battle pass contents and missions, skins and buddies, agent select, up to 5 accounts.

- `web/`: the app (plain HTML/CSS/JS, no build), published on GitHub Pages
- `worker/`: Cloudflare Worker that keeps the Riot session and relays the API
- `tools/`: Windows login (`login.cmd`): signs in on Riot's official page and sends the session to the Worker
- `docs/DEPLOY.md`: free, step-by-step setup
- `docs/IPHONE-SETUP.md`: install the app on another iPhone

Personal use. The Valorant client API is unofficial and can change without notice.

Author: 0Hsba
