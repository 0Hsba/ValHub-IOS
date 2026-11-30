# Set up ValHub on another iPhone

ValHub is a web app (PWA). Nothing is installed from the App Store: you open the site in Safari and add it to the Home Screen. Setup takes about 2 minutes per phone.

## What you need

- An iPhone with iOS 16.4 or later, and **Safari** (it must be Safari: other iOS browsers cannot add apps to the Home Screen).
- The app address: `https://0hsba.github.io/ValHub-IOS/`
- The **access code** that protects the backend (the `ACCESS_CODE` secret set on the Cloudflare Worker). Ask the owner of the backend; it is never stored in this repository.

## Steps

1. Open the app address in **Safari**.
2. Tap the **Share** button (the square with an arrow, at the bottom of the screen).
3. Scroll down and tap **Add to Home Screen**, then **Add**.
4. Open **ValHub** from the new icon on the Home Screen (not from Safari).
5. When asked, enter the access code. It is saved on the phone, so you only do this once.

The app then loads the Riot account connected to the backend.

## Good to know

- **One backend, one Riot account.** All phones using the same Worker see the same Riot account. For a different Riot account, deploy a separate copy of the backend: follow `docs/DEPLOY.md`, then set that Worker's address in `web/config.js` of your own copy of the repo.
- **Riot session expired.** If a screen says the session expired, the owner runs `tools\login.cmd` on the Windows PC and signs in again. Nothing to do on the phone.
- **Wrong or changed access code.** If every screen shows an authorization error, the code on the phone no longer matches the Worker. Remove the app from the Home Screen, add it again, and enter the current code.
- **Updates.** The app updates itself when it is online. If a change does not show up, fully close the app (swipe it away) and reopen it.
- **Removing it.** Press and hold the icon, then tap **Remove App**. This deletes the saved access code from that phone.

## Security

Anyone who has the app address but not the access code cannot read anything: every request to the backend must carry the code. Keep the code private, and change it (`npx wrangler secret put ACCESS_CODE` in the `worker` folder) if it leaks.
