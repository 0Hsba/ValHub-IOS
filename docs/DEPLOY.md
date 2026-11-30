# Deploy (free)

## 1. Cloudflare Worker
```
cd worker && npm i
npx wrangler login
npx wrangler kv:namespace create ACCOUNTS     # put the id in wrangler.toml
npx wrangler secret put ACCESS_CODE           # choose a long code (type it, don't pipe it)
npx wrangler deploy                           # note the *.workers.dev URL
```
## 2. Front end
Put the Worker URL in `web/config.js`, push to GitHub (main), Settings -> Pages -> Source: GitHub Actions.

## 3. Riot session (on the PC)
Run `tools/login.cmd` and sign in on Riot's official page (see `tools/README.md`).

## 4. iPhone
Safari -> app URL -> Share -> "Add to Home Screen" -> open it and enter the access code.
