# PC login (Windows)

Run `login.cmd` (double-click, or `.\login.cmd` in a terminal).

1. A browser window opens on **Riot's official sign-in page**.
2. Sign in there and tick **Stay signed in**. Do not click Log out afterwards.
3. The window closes by itself. Your session is sent to your own Worker and checked.

The first time it asks for your Worker URL and access code, then remembers them in `%USERPROFILE%\.valhub.json`
(on your PC only). Run it again when the app says "Riot session expired" (every few weeks).

Another account (up to 5): `login.cmd --id second --label "Smurf"`

Your password is never typed into this script: it only reads the session cookies that Riot sets in that window.

## Fallback: copy the cookie by hand
If no browser can be found, sign in at the Riot page yourself, copy the `ssid` cookie (F12 → Application → Cookies → auth.riotgames.com) and run:
`node push-session.mjs --worker URL --code CODE --ssid "..." --tdid "..." --csid "..."`
