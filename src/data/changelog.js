// Single source of truth for Vellum Deck Studio versioned release notes.
// Bump APP_VERSION and prepend a new entry whenever deploying user-facing changes.

export const APP_VERSION = '1.5.0';

export const CHANGELOG = [
  {
    version: '1.5.0',
    date: 'Dec 25, 2026',
    title: 'Atlas Upgrades, Exact-Print Buy List Links & Updates Log',
    summary:
      'Single-copy Atlas Global Pool rules, unrestricted Scryfall filters, multi-format Atlas import, non-destructive ownership checks, and direct store listings.',
    changes: [
      {
        type: 'new',
        text: 'Single-copy Atlas Global Pool (1× shared per staple) with print, finish & treatment tracking and foil-accurate pricing.',
      },
      {
        type: 'new',
        text: 'Curated staple suggestions on open plus unrestricted Scryfall filters (Mana ID with Includes / Exact / Within, Multicolor 2+, Card Type, and Mechanic).',
      },
      {
        type: 'new',
        text: 'Non-destructive Collection Ownership Checker in Atlas Decks and the Add Card modal, with inline + Buy List actions.',
      },
      {
        type: 'new',
        text: 'Multi-format Atlas Deck Import & Review window (.txt, .csv, .xlsx, .xls, Arena / MTGO / Moxfield / Archidekt) sorting In Global Pool, In Collection, To Acquire, and Suggest Staples → Pool.',
      },
      {
        type: 'new',
        text: 'Visual Learn Atlas sleeve-marking guide, left sidebar hover tooltips, and this versioned What’s New changelog.',
      },
      {
        type: 'fixed',
        text: 'Restored Scryfall purchase_uris so Buy List and Card Inspector show direct exact-print links for TCGplayer, Cardmarket, and Cardhoarder (with Card Kingdom search fallback) plus clickable set/collector # print switching.',
      },
    ],
  },
  {
    version: '1.4.0',
    date: 'Dec 25, 2026',
    title: '3P/4P Pod Playmats, Bot Pacing & Matte Charcoal Dark Mode',
    summary:
      'Multi-opponent tabletop readability, natural bot turn timing, and a unified dark palette across the app and Combat Mode.',
    changes: [
      {
        type: 'new',
        text: 'Swappable 3P/4P opponent mini-playmats with live Scryfall art hydration, pulsing ON TURN highlight, and proportional 1:1 card sizing.',
      },
      {
        type: 'new',
        text: 'Sequential bot thinking delay simulation for smoother pacing across automated turns.',
      },
      {
        type: 'improved',
        text: 'Redesigned dark mode in Matte Charcoal + Frosted Silver across all modules and Combat Mode.',
      },
      {
        type: 'fixed',
        text: 'Bidirectional Light / Dark theme sync between the Lobby and Playtest Combat Mode.',
      },
    ],
  },
  {
    version: '1.3.0',
    date: 'Dec 25, 2026',
    title: 'In-App Proxy Sheets, Mobile Navigation & Daily Prices',
    summary:
      'Reliable proxy printing, cleaner phone navigation, and automated daily market snapshots.',
    changes: [
      {
        type: 'new',
        text: 'In-app Proxy Sheet modal supporting All, Missing, and Proxy-Tagged filters with print-ready 3×3 63×88mm sheets.',
      },
      {
        type: 'improved',
        text: 'Streamlined 5-slot mobile bottom bar (Home, Vault, Scan, Decks, More) with slide-up drawer, collapsible Collection filters, and 16px mobile inputs to avoid iOS zoom.',
      },
      {
        type: 'improved',
        text: 'Lowered Scryfall price cache to a 24-hour daily refresh preserving exact chosen prints, plus a manual Prices refresh button.',
      },
    ],
  },
  {
    version: '1.2.0',
    date: 'Dec 24, 2026',
    title: 'Deck Builder Coach, Print Picker & Advanced Playtest Mechanics',
    summary:
      'Guided deck building, exact printing selection, mobile overflow fixes, and deeper Commander mechanics.',
    changes: [
      {
        type: 'new',
        text: 'Interactive Deck Builder Coach with bracket baselines, live card feedback, and Scryfall suggestions.',
      },
      {
        type: 'new',
        text: 'Commander-first deck creation that derives color identity automatically from your chosen Commander.',
      },
      {
        type: 'new',
        text: 'Print Picker filters for Set, Print Type (Borderless, Showcase, Extended, Retro, Etched), and Finish (Non-Foil / Foil / Etched), plus persistent card delete actions.',
      },
      {
        type: 'new',
        text: 'Playtest support for double-faced card transforms, Phyrexian mana, Etali exile-cast, Locke Mug triggers, and poison/infect combat.',
      },
      {
        type: 'fixed',
        text: 'Eliminated mobile horizontal overflow across views and portaled modals out of transformed scroll containers.',
      },
    ],
  },
  {
    version: '1.1.0',
    date: 'Dec 24, 2026',
    title: 'Community Hub, Landing Page, Accounts & Online Relay',
    summary:
      'Social trading and messaging, signed-out onboarding, full cloud accounts, and online PvP relay infrastructure.',
    changes: [
      {
        type: 'new',
        text: 'Community hub with friend requests (by email or ID), feed, direct messages, trade binders, and two-phase card transfers with undo.',
      },
      {
        type: 'new',
        text: 'Minimalist signed-out landing page with guest demo entry and Google / Email sign-up.',
      },
      {
        type: 'new',
        text: 'Full Account & Sync module (sign-up, login, password reset, email verification, onboarding, auto-sync), #deck= sharing links, and Beta Feedback shortcut.',
      },
      {
        type: 'new',
        text: 'Docker PvP + rate-limited free Neural TTS relay service and Capacitor config for mobile packaging.',
      },
      {
        type: 'fixed',
        text: 'Empty-vault charts and sets display, last-deck deletion, and online relay wake-up behavior.',
      },
    ],
  },
  {
    version: '1.0.0',
    date: 'Dec 24, 2026',
    title: 'Vellum Deck Studio Initial Release',
    summary:
      'Public web launch on GitHub Pages with Firebase Spark cloud authentication and Atlas.',
    changes: [
      {
        type: 'new',
        text: 'Launched Vellum Deck Studio with Vault Collection, Scanner, Decks, Smart Brew, Playtest Arena, Trade List, Buy List, and Atlas.',
      },
      {
        type: 'new',
        text: 'Published Privacy Policy, Terms, Delete Account flow, and automated GitHub Pages deployment.',
      },
    ],
  },
];
