# ValHub — Phase 1 : connexion persistante + boutique — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Une PWA installable sur iPhone qui affiche la boutique Valorant du jour, les lots et le marché nocturne avec compte à rebours, via un Worker Cloudflare qui garde la session Riot de Rx.

**Architecture:** Un script Node sur le PC de Rx lit le cookie `ssid` du Riot Client et l'envoie au Worker (KV). Le Worker renouvelle les jetons Riot à la demande et relaie la boutique. Le front statique (GitHub Pages) appelle le Worker avec un code d'accès.

**Tech Stack:** JavaScript ES modules (Node 20+), Cloudflare Workers + KV (`wrangler`), Vitest, front vanilla sans build, valorant-api.com pour les noms/images.

**Spec:** `docs/superpowers/specs/2026-11-30-valhub-design.md`

## Global Constraints

- 0 € : GitHub Pages + Cloudflare Workers/KV (offre gratuite) uniquement.
- Le mot de passe Riot ne passe jamais par l'app, le Worker ni le script ; seul le contenu de `RiotGamesPrivateSettings.yaml` est lu.
- Toutes les routes du Worker (sauf `OPTIONS`) exigent l'en-tête `X-Access-Code` égal au secret `ACCESS_CODE`.
- Interface en français, thème sombre, accent rouge Valorant.
- Pas de Mac, pas de build iOS : PWA seulement.
- Usage perso : API client Valorant non officielle, endpoints à vérifier au build.

## Review Focus

- `ssid` expiré/refusé par Riot → le Worker répond 401 `{error:"session_expired"}` et l'app affiche « Relance le script PC ».
- Mauvais/absent code d'accès → 401 sans aucune indication sur les comptes ou la session.
- Marché nocturne absent (hors période) → `nightMarket: null`, l'onglet est masqué, pas d'erreur.
- Compte à rebours arrivé à 0 → l'app recharge la boutique au lieu d'afficher un temps négatif.
- Hors ligne → dernière boutique en cache affichée avec le libellé « hors ligne, données de HH:MM ».

## Structure des fichiers

- `worker/src/index.js` — routeur, CORS, contrôle du code d'accès
- `worker/src/accounts.js` — lecture/écriture des comptes dans KV
- `worker/src/riotAuth.js` — réauth via `ssid`, entitlements, en-têtes client
- `worker/src/shop.js` — normalisation de la réponse boutique Riot
- `worker/wrangler.toml`, `worker/test/*.test.js`
- `tools/lib/parseSettings.mjs`, `tools/push-session.mjs`, `tools/test/*.test.mjs`
- `web/index.html`, `web/app.js`, `web/api.js`, `web/shop-view.js`, `web/styles.css`, `web/sw.js`, `web/manifest.webmanifest`, `web/icons/`

---

### Task 1: Lecture des cookies Riot sur le PC

**Files:**
- Create: `tools/lib/parseSettings.mjs`, `tools/test/parseSettings.test.mjs`, `tools/package.json`
- Create: `tools/test/fixtures/settings.yaml` (YAML factice avec un cookie `ssid`, `clid`, `tdid`, `sub`, `csid`)

**Interfaces:**
- Produces: `parseSettings(yamlText: string): { cookies: Record<string,string>, region?: string }` — lève `Error("no_ssid")` si `ssid` absent.

- [ ] **Step 1:** `git init` à la racine `valhub`, ajouter `.gitignore` (`node_modules`, `.dev.vars`, `*.local`).
- [ ] **Step 2:** Test `parseSettings returns ssid and other cookies from fixture` (assert `cookies.ssid === "FAKE_SSID"`) et `parseSettings throws no_ssid when missing`.
- [ ] **Step 3:** Run `cd tools && npx vitest run` → FAIL.
- [ ] **Step 4:** Implémenter `parseSettings` (lib `yaml` ; chercher la liste `persist-cookies.cookies` ou équivalent du fichier réel — la structure exacte est confirmée à l'étape suivante).
- [ ] **Step 5:** Vérifier la structure sur le vrai fichier de Rx (`%LOCALAPPDATA%\Riot Games\Riot Client\Data\RiotGamesPrivateSettings.yaml`, avec son accord, sans afficher les valeurs), adapter la fixture/le parseur. Tests PASS.
- [ ] **Step 6:** Commit `feat(tools): parse Riot session cookies`.

### Task 2: Worker — code d'accès et stockage des comptes

**Files:**
- Create: `worker/src/index.js`, `worker/src/accounts.js`, `worker/wrangler.toml` (binding KV `ACCOUNTS`), `worker/package.json`
- Test: `worker/test/index.test.js`, `worker/test/accounts.test.js`

**Interfaces:**
- Produces: `saveAccount(env, id: string, data: {cookies: Record<string,string>, region: string, shard: string}): Promise<void>`, `getAccount(env, id): Promise<Account|null>`, `listAccounts(env): Promise<string[]>`.
- Produces: routes `PUT /session/:id` (body `{cookies, region, shard}` → 204), `GET /accounts` (→ `{accounts:string[]}`).

- [ ] **Step 1:** Tests : `401 without X-Access-Code`, `401 with wrong code and empty body`, `PUT /session/main stores account then GET /accounts lists "main"` (KV simulé par Vitest + miniflare).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implémenter routeur + CORS (`Access-Control-Allow-Headers: X-Access-Code, Content-Type`, `OPTIONS` sans code) + `accounts.js`.
- [ ] **Step 4:** Run → PASS. Commit `feat(worker): access code and account storage`.

### Task 3: Worker — réauthentification Riot

**Files:**
- Create: `worker/src/riotAuth.js`
- Test: `worker/test/riotAuth.test.js` (`fetch` mocké)

**Interfaces:**
- Consumes: `getAccount`, `saveAccount` (Task 2).
- Produces: `getTokens(env, accountId): Promise<{accessToken:string, entitlement:string, puuid:string, region:string, shard:string, clientVersion:string}>` ; lève `SessionExpired` (classe exportée) si Riot ne renvoie pas de jeton.
- Produces: `parseTokenFromRedirect(location: string): { accessToken:string, expiresIn:number }`.

- [ ] **Step 1:** Tests : `parseTokenFromRedirect extracts access_token and expires_in from fragment`, `getTokens throws SessionExpired when redirect goes to login page`, `getTokens reuses cached token until 60 s before expiry` (un seul appel `fetch` sur deux `getTokens`).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implémenter : `GET https://auth.riotgames.com/authorize?redirect_uri=https%3A%2F%2Fplayvalorant.com%2Fopt_in&client_id=play-valorant-web-prod&response_type=token%20id_token&scope=account%20openid&nonce=1` avec en-tête `Cookie` (ssid & co), `redirect: "manual"` ; lire `Location` ; entitlement via `POST https://entitlements.auth.riotgames.com/api/token/v1` ; puuid via `GET https://auth.riotgames.com/userinfo` ; version via `https://valorant-api.com/v1/version` (`riotClientVersion`). Mettre à jour les cookies renvoyés par `Set-Cookie` dans KV. Cache des jetons en mémoire du Worker + KV.
- [ ] **Step 4:** Run → PASS. Commit `feat(worker): Riot silent reauth`.
- [ ] **Step 5 (vérification réelle, Rx présent) :** `wrangler dev`, pousser sa vraie session (Task 5), appeler `getTokens` et vérifier un puuid. **Si Riot/Cloudflare bloque la requête depuis le Worker, s'arrêter et appliquer le repli du design (autre hébergeur gratuit).**

### Task 4: Worker — route boutique

**Files:**
- Create: `worker/src/shop.js`
- Modify: `worker/src/index.js` (route `GET /shop?account=:id`)
- Test: `worker/test/shop.test.js` avec fixture `worker/test/fixtures/storefront.json`

**Interfaces:**
- Consumes: `getTokens` (Task 3).
- Produces: `normalizeStorefront(raw): Shop` avec
  `Shop = { daily: {offerId:string, cost:number}[], dailyEndsInSeconds:number, bundles: {id:string, endsInSeconds:number}[], nightMarket: {offerId:string, cost:number, discountedCost:number, discountPercent:number}[] | null, nightMarketEndsInSeconds: number | null, fetchedAt: number }`.
- Route renvoie `Shop` en JSON ; `SessionExpired` → 401 `{error:"session_expired"}`.

- [ ] **Step 1:** Tests : `normalizes 4 daily offers with cost in VP`, `nightMarket is null when BonusStore absent`, `nightMarket lists 6 offers with discount percent`, `GET /shop returns 401 session_expired when auth fails`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implémenter. Appel : `POST https://pd.{shard}.a.pvp.net/store/v3/storefront/{puuid}` (corps `{}`), repli `GET …/store/v2/storefront/{puuid}` si 404/410. En-têtes : `Authorization: Bearer`, `X-Riot-Entitlements-JWT`, `X-Riot-ClientVersion`, `X-Riot-ClientPlatform` (base64 du JSON plateforme Windows habituel). Monnaie VP = `85ad13f7-3d1b-5128-9eb2-7cd8ee0b5741`.
- [ ] **Step 4:** Run → PASS. Commit `feat(worker): shop route`.

### Task 5: Script PC `push-session`

**Files:**
- Create: `tools/push-session.mjs`, `tools/README.md` (usage en 3 lignes)
- Test: `tools/test/push.test.mjs`

**Interfaces:**
- Consumes: `parseSettings` (Task 1), `PUT /session/:id` (Task 2).
- Produces: CLI `node push-session.mjs --worker <url> --code <code> [--id main]` ; exporte `buildPayload(settings, region, shard)`.

- [ ] **Step 1:** Test `buildPayload includes cookies/region/shard and never a password field`.
- [ ] **Step 2:** Run → FAIL ; implémenter (région/shard : arguments avec défaut `eu`/`eu`, Rx est en Suisse) ; Run → PASS.
- [ ] **Step 3:** Commit `feat(tools): push session to worker`.

### Task 6: Front — coquille PWA et écran de code

**Files:**
- Create: `web/index.html`, `web/app.js`, `web/api.js`, `web/styles.css`, `web/manifest.webmanifest`, `web/sw.js`, `web/icons/icon-192.png`, `icon-512.png`
- Test: `web/test/api.test.js`

**Interfaces:**
- Produces: `api.getShop(accountId): Promise<Shop>` (voir Task 4) ; lève `ApiError{status, code}` ; `getAccessCode()/setAccessCode(code)` en `localStorage`.
- Produces: service worker : cache « app shell » + réponse `/shop` mise en cache dans `Cache Storage` (réseau d'abord, cache en secours).

- [ ] **Step 1:** Tests : `getShop sends X-Access-Code header`, `getShop throws ApiError session_expired on 401 body`.
- [ ] **Step 2:** Run → FAIL ; implémenter `api.js` ; PASS.
- [ ] **Step 3:** Écran de saisie du code d'accès (premier lancement), manifest (`display: standalone`, `lang: fr`, `theme_color` sombre), balises Apple (`apple-touch-icon`, `apple-mobile-web-app-capable`).
- [ ] **Step 4:** Commit `feat(web): PWA shell and access code screen`.

### Task 7: Front — écran boutique

**Files:**
- Create: `web/shop-view.js`
- Modify: `web/app.js`, `web/styles.css`
- Test: `web/test/shop-view.test.js`

**Interfaces:**
- Consumes: `api.getShop` (Task 6).
- Produces: `formatCountdown(seconds: number): string` (`"1j 02h 03m"`, `"02h 03m 04s"`, `"00:00"` si ≤ 0) ; `resolveSkin(offerId): Promise<{name:string, icon:string}>` via `https://valorant-api.com/v1/weapons/skinlevels/{uuid}?language=fr-FR` (cache mémoire).

- [ ] **Step 1:** Tests : `formatCountdown(93784)==="1j 02h 03m"`, `formatCountdown(0)==="00:00"`, `formatCountdown(-5)==="00:00"`.
- [ ] **Step 2:** Run → FAIL ; implémenter ; PASS.
- [ ] **Step 3:** Vues : 4 offres du jour (image, nom, prix VP), lots en vedette, marché nocturne (onglet masqué si `null`), compte à rebours qui se met à jour chaque seconde et déclenche un rechargement à 0. Erreur `session_expired` → message « Relance le script sur ton PC ». Hors ligne → cache + libellé « hors ligne, données de HH:MM ».
- [ ] **Step 4:** Commit `feat(web): shop screen with countdowns`.

### Task 8: Déploiement et installation sur les iPhones

**Files:**
- Create: `.github/workflows/pages.yml` (publie `web/`), `docs/DEPLOY.md`

- [ ] **Step 1:** `wrangler kv namespace create ACCOUNTS`, `wrangler secret put ACCESS_CODE`, `wrangler deploy`.
- [ ] **Step 2:** Rx exécute `node tools/push-session.mjs --worker <url> --code <code>` sur son PC.
- [ ] **Step 3:** Pousser sur GitHub, activer Pages, ouvrir l'URL sur l'iPhone dans Safari, entrer le code, vérifier que la boutique s'affiche, puis « Sur l'écran d'accueil ».
- [ ] **Step 4:** Vérifications manuelles : boutique identique à celle du jeu, compte à rebours cohérent, mode avion → données en cache avec libellé, mauvais code → refus. Répéter sur le 2e iPhone. Commit `chore: deploy config`.

---

## Phases suivantes (plans séparés)
2 rang/historique · 3 passe et missions · 4 skins et équipement · 5 agents · 6 multi-comptes.
