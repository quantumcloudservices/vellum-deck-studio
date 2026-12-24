# Vellum Deck Studio — Public Launch & SSO Checklist

## 1. Firebase SSO / Google Sign-In (`sigil-mtg-vault`)
- [x] Firebase Spark project created (`sigil-mtg-vault`, \$0 free tier)
- [x] Web App registered & Firestore `(default)` DB created
- [x] Per-UID `firestore.rules` compiled & deployed
- [x] **Google Provider Enabled** (Public-facing name: **Vellum Deck Studio**)
- [x] **Email/Password Provider Enabled**
- [x] **In-App Delete Cloud Account + Data Control** (`AccountModal` deletes Firestore vault doc + Auth user)
- [x] **Privacy Policy & Terms of Service pages** hosted live:
  - Privacy: `https://quantumcloudservices.github.io/vellum-deck-studio/privacy.html`
  - Terms: `https://quantumcloudservices.github.io/vellum-deck-studio/terms.html`
- [ ] **Authorized Domains** — Firebase Console → Authentication → Settings → Authorized domains:
  - Keep `localhost` and `sigil-mtg-vault.firebaseapp.com`
  - **Add `quantumcloudservices.github.io`** (required for Google Sign-In on GitHub Pages!)
- [ ] **Google Cloud OAuth Consent Screen** (for external users):
  - Set App Name: `Vellum Deck Studio`, Support Email, Privacy Policy URL (`.../privacy.html`), and Terms URL (`.../terms.html`)
  - Switch publishing status from *Testing* to *In Production*

## 2. GitHub Pages Deployment
- [x] Public GitHub repo created: `https://github.com/quantumcloudservices/vellum-deck-studio`
- [x] All 6 `VITE_FIREBASE_*` GitHub Actions variables configured
- [x] GitHub Pages enabled (`build_type: workflow`, HTTPS enforced)
- [x] Live URL deployed: `https://quantumcloudservices.github.io/vellum-deck-studio/`

## 3. Legal, Attribution & Optional Hosted Extras
- [x] **WotC Fan Content Policy** & **Scryfall** attribution footer live in app
- [x] **1-Click Online PvP & Free Neural TTS Relay Live:** `https://vellum-pvp-relay.onrender.com` (wired via `VITE_PVP_RELAY_URL`)
- [ ] *(Optional — keep relay warm during game nights)* Ping `https://vellum-pvp-relay.onrender.com/health` every **14 min** on free [UptimeRobot](https://uptimerobot.com) or [Cron-job.org](https://cron-job.org) to eliminate Render's 15-min free-tier sleep cold start.
- [ ] *(Optional before high traffic)* **Firebase App Check (reCAPTCHA v3)** — protects Firestore Spark quota from automated abuse
- [ ] **Combat Caster TTS note:** Local Python `edge-tts` `/__caster/tts` runs only in local Vite dev; public users use built-in Arena SFX + subtitles or their own OpenAI / ElevenLabs API key
