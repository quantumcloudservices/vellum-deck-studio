# Vellum Deck Studio — Public Launch & SSO Checklist

## 1. Firebase SSO / Google Sign-In (`sigil-mtg-vault`)
- [x] Firebase Spark project created (`sigil-mtg-vault`, \$0 free tier)
- [x] Web App registered (`Sigil Web`) & Firestore `(default)` DB created
- [x] Per-UID `firestore.rules` compiled & deployed
- [ ] **Enable Google Provider** — Firebase Console → Authentication → Sign-in method → Google → Enable (Public-facing name: **Vellum Deck Studio**, select support email → Save)
- [ ] *(Optional)* **Enable Email/Password Provider** on the same screen
- [ ] **Authorized Domains** — Authentication → Settings → Authorized domains:
  - Keep `localhost` and `sigil-mtg-vault.firebaseapp.com`
  - **Add `<your-github-username>.github.io`** (required for Google Sign-In on GitHub Pages!)
  - *(Add any custom domain later too)*
- [ ] **Google Cloud OAuth Consent Screen** (for public users outside your account):
  - Set App Name: `Vellum Deck Studio`, Support Email, App Icon, Privacy Policy URL, and Terms URL
  - Switch publishing status from *Testing* to *In Production* once Privacy/Terms links are live

## 2. GitHub Pages Deployment (Repo Variables)
In GitHub repo → **Settings → Secrets and variables → Actions → Variables**, add:
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`

*(Firebase client Web SDK config values are intentionally public identifiers; Firestore security is enforced strictly by Auth + `firestore.rules`.)*

Enable **Settings → Pages → Source: GitHub Actions**. Every push to `main` deploys automatically.

## 3. Static-Host Notes & Optional Services
- **PvP Online Relay:** GitHub Pages serves static files only. To play PvP over the internet outside your home Wi-Fi, deploy `relay-server.mjs` to a free Node host (Render / Fly.io / Railway) with `CORS_ORIGIN=https://<your-github-username>.github.io` and paste its URL inside Playtest Lobby → Relay Server.
- **Combat Caster TTS:** The local Python `edge-tts` `/__caster/tts` route only exists in local Vite dev. On public static hosting, users can switch Caster Voice Studio to OpenAI or ElevenLabs (or keep Arena SFX + subtitles).
- **Legal / WotC Fan Content Policy:** Add a concise footer disclaimer stating Vellum Deck Studio is unofficial Fan Content permitted under the Wizards of the Coast Fan Content Policy (not approved/endorsed by Wizards).
- **Scryfall Attribution:** Include a visible credit/link to Scryfall API data & market pricing snapshots.
- **Abuse Protection (before scaling widely):** Enable **Firebase App Check (reCAPTCHA v3)** and consider an in-app **Privacy Policy & Delete Account** option (required for iOS App Store / Google Play if wrapping with Capacitor later).
