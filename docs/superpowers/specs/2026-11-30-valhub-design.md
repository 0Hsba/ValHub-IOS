# Design : ValHub (PWA iPhone)

Date : 2026-11-30 — Statut : en attente d'approbation

## Intention et pourquoi
Rx veut une app « dans le style de ValBuddy » (nom du projet : ValHub) (companion Valorant, Android) sur ses 2 iPhones, usage strictement perso, gratuit, sans Mac, sans App Store. Il se connecte une seule fois à son compte Riot, ensuite l'app reste connectée.

## Buts
- Toutes les fonctions de ValBuddy : boutique du jour / lots / marché nocturne (compte à rebours), rang + MMR + RR, historique des parties (K/D/A, détail par round), passe de combat + missions, collection de skins + équipement (skins, variantes, buddies), sélection/verrouillage d'agent, multi-comptes (jusqu'à 5), cache + lecture hors ligne.
- S'installe via Safari « Sur l'écran d'accueil », plein écran, sensation d'app.
- 0 € : GitHub Pages (front) + Cloudflare Workers/KV (back).
- Connexion une fois, session maintenue automatiquement.

## Non-buts
Publication App Store/Play Store, monétisation, publicités, comptes utilisateurs tiers, widgets iOS natifs, Google Sign-In.

## Anti-buts (= échec même si ça « marche »)
- Mot de passe Riot qui transite par l'app ou le serveur.
- Lien accessible à n'importe qui (le cookie Riot donne accès au compte).
- Réinstallation hebdomadaire de l'app.

## Contraintes
- Dev sur Linux : aucune compilation iOS possible → web uniquement.
- API Valorant non officielle (client API PVP.net), non supportée par Riot : usage perso, peut casser. Assets (images skins, agents) via valorant-api.com (communautaire).
- Le navigateur ne peut pas appeler l'API Riot (CORS) → proxy obligatoire (Worker).
- Notifications push limitées sur iOS PWA (iOS 16.4+), hors périmètre v1.

## Approches considérées
- **A. PWA + Worker Cloudflare (choisie)** : gratuit, pas d'expiration, rapide à itérer. Moins natif.
- B. Native compilée via Mac cloud + sideload gratuit : expire tous les 7 jours, lourd. Écartée.
- C. React Native + TestFlight : 99 $/an. Écartée (gratuit exigé).
- Authentification — choisie : **script PC one-shot** qui lit le cookie `ssid` du Riot Client (« Rester connecté ») et l'envoie au Worker. Écartées : collage d'URL (jeton ~1 h, à refaire), identifiant/mot de passe dans l'app (captcha, mot de passe exposé).

## Architecture
- **Front** : PWA statique (HTML/CSS/JS, framework léger au choix du builder), manifest + service worker (cache hors ligne), thème sombre type Valorant. Stocke uniquement le code d'accès.
- **Worker** : proxy authentifié par code d'accès (en-tête). Stocke dans KV, par compte : `ssid` (+ cookies associés), jetons en cache, région/shard. Renouvelle le jeton d'accès + entitlement via le cookie à la demande, ajoute les en-têtes client (version via valorant-api.com), relaie les appels.
- **Script PC** (Node, Windows) : lit `%LOCALAPPDATA%\Riot Games\Riot Client\Data\RiotGamesPrivateSettings.yaml`, extrait les cookies, les POST au Worker avec le code d'accès. Relançable quand la session expire. Il ne lit que ce fichier, ne touche pas au mot de passe.
- Endpoints visés (à vérifier au build) : reauth `auth.riotgames.com/authorize` avec cookie, `entitlements.auth.riotgames.com/api/token/v1`, `pd.{shard}.a.pvp.net` (store, mmr, competitiveupdates, match-history, contracts, personalization loadout GET/PUT), `glz-…` (pregame select/lock).

## Phases (chacune utilisable seule)
1. Squelette PWA + Worker + script PC + auth persistante + boutique du jour/lots/marché nocturne.
2. Rang / MMR / RR + historique des parties et détail.
3. Passe de combat + missions.
4. Skins : collection + modification de l'équipement.
5. Sélection/verrouillage d'agent (temps réel, polling pendant la phase de choix).
6. Multi-comptes (jusqu'à 5) + finitions cache hors ligne.

## Risques
- Cloudflare côté Riot peut bloquer les requêtes d'auth venant des Workers (empreinte TLS). Repli : même code sur un autre hébergeur gratuit (ex. Deno Deploy, Render).
- Expiration du `ssid` (semaines) → relancer le script (30 s).
- Riot peut modifier l'API ; ToS : usage perso, risque assumé par Rx.
- Phase 5 (agent) et PUT de l'équipement : plus fragiles, validées en dernier.

## Mes choix (à vérifier)
- Hébergement : GitHub Pages + Cloudflare Workers/KV.
- Style visuel : inspiré Valorant (sombre, rouge accent), faute de captures de ValBuddy.
- Langue de l'interface : français.
- Les comptes Google/synchronisation de ValBuddy ne sont pas reproduits.

## Laissé au builder
Choix du framework front, structure des fichiers, détails UI, stratégie de cache, tests.
