# Non-Local / Share With Friends Mode (Vellum)

Vellum supports playing with friends outside your home Wi-Fi using a **shareable `#pvp=SESSION_ID` invite link** and a **custom remote Relay Server URL**.

## Option A — Fastest: Share Over a Public Cloud Relay (`relay-server.mjs`)
1. Deploy [`relay-server.mjs`](./relay-server.mjs) (zero external npm dependencies, pure Node 18+) to **Render**, **Railway**, **Fly.io**, or any Node host:
   - Start command: `node relay-server.mjs`
   - Health check path: `/health`
2. Deploy the built frontend (`dist/` from `npm run build`) to **Vercel**, **Netlify**, or **Cloudflare Pages**.
3. Open **Playtest Lobby → Connect to Session → Relay Server (Online / Custom URL)** and paste your deployed relay URL (e.g. `https://vellum-relay.onrender.com`).
4. Click **Create Session**, then **Copy Invite Link** — it copies a direct link like `https://your-app.web.app/#pvp=K7M-429`. When friends open it at work, Vellum auto-opens the session and prompts them to pick a deck!

## Option B — Quick Test From Your PC (No Hosting Required)
Run in a separate terminal with Cloudflare Tunnel (`cloudflared`):
```powershell
cloudflared tunnel --url http://localhost:5173
```
Share the generated `https://*.trycloudflare.com` URL with coworkers — since Vite proxies `/__pvp/room` directly, the entire frontend **and** multiplayer sessions work right out of the box while your PC stays on!

## Notes on Accounts
- Each browser/device currently isolates its own local accounts and decks in `localStorage` (`sigil_vault_<accountId>`), so testing with coworkers will never mix decks or collections.
- Cross-device cloud account login (Google, Discord, Apple, Email) can be layered on later via Supabase Auth or Firebase Auth.
