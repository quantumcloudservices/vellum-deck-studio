// Single source of truth for Vellum Deck Studio versioned release notes.
// Bump APP_VERSION and prepend a new entry whenever deploying user-facing changes.

export const APP_VERSION = '1.9.0';

export const CHANGELOG = [
  {
    version: '1.9.0',
    date: 'Dec 29, 2026',
    title: 'Public Trade Binders & Sell Catalogs',
    summary:
      'Create multiple shareable Trade Binders, Sell Catalogs, and Trade & Sell storefronts inside Trade List—open to anyone with a link (no Vellum login required) with custom organization, sorting, and top-3 market values.',
    changes: [
      {
        type: 'new',
        text: 'Multi-Catalog Studio in Trade List: Manage multiple Trade Binders, Sell Catalogs, or Trade & Sell lists with custom slugs (#catalog=<slug>), contact/payment info, source binders, individual collection card picker, custom sections, ↑/↓ card ordering, per-card notes, and decimal-safe custom asking price overrides.',
      },
      {
        type: 'new',
        text: 'Standalone Public Storefront: Visitors without an account land directly on a clean storefront (no login wall or sidebar) with live exact-print Scryfall hydration, visitor re-group/re-sort/filter controls, Grid ↔ Market Table views, tilted Card Quick View, and an Inquiry Cart with copyable formatted messages.',
      },
      {
        type: 'new',
        text: 'Top 3 Markets & Dual Link Sharing: Compare TCGplayer USD Market, Cardmarket EU Trend (real EUR snapshot where available with partial-coverage disclosure), and Card Kingdom illustrative retail est. (×1.12) with exact-print vendor links. Publish live Firestore links (#catalog=<slug>) or share self-contained #trade= Snapshot Links offline.',
      },
      {
        type: 'improved',
        text: 'Cloud Security & Backups: Added read-only publicCatalogs/{slug} Firestore rules (listing disabled, owner-only writes, payload validation) and persisted tradeCatalogs across cloud sync, IndexedDB mirror, and JSON vault backups.',
      },
    ],
  },
  {
    version: '1.8.4',
    date: 'Dec 26, 2026',
    title: 'Vault Overview Price Breakdown & Shared Tooltip',
    summary:
      'Added the same interactive Price Breakdown popover to Vault Valuation on Overview and upgraded Overview stats/cards to use exact imported prints.',
    changes: [
      {
        type: 'new',
        text: 'Extracted PriceBreakdownPopover and wired it into Vault Overview (Vault Valuation KPI) showing Low/Mid/High range, TCGplayer USD Market, Cardmarket real EUR trend, Card Kingdom est., finish counts, buylist est., and honest Scryfall API limits.',
      },
      {
        type: 'improved',
        text: 'Updated Vault Overview valuation, Highest Value Plates, and deck summary totals to honor exact per-entry prints and Foil/Etched finishes.',
      },
    ],
  },
  {
    version: '1.8.3',
    date: 'Dec 26, 2026',
    title: 'Interactive Deck Price Breakdown Tooltip',
    summary:
      'Hover or tap any deck total on the Deck Banner to inspect per-market totals (TCGplayer Scryfall USD Market, Cardmarket EU Trend, Card Kingdom retail est.), Low/Mid/High vendor range, foil/etched counts, and transparent data-source notes.',
    changes: [
      {
        type: 'new',
        text: 'Interactive portal popover on the Deck Banner price showing Low/Mid/High market estimate range bar, MarketLogo rows (TCGplayer, Cardmarket real EUR trend when available, Card Kingdom est.), buylist estimate, foil/etched/unpriced counts, and honest note on Scryfall API limits (no fabricated last-sale figures).',
      },
    ],
  },
  {
    version: '1.8.2',
    date: 'Dec 26, 2026',
    title: 'Decks Navigation Returns to Lobby',
    summary: 'Clicking Decks in the sidebar or mobile navigation now always returns straight to the main Decks lobby instead of staying inside the previously open deck.',
    changes: [
      {
        type: 'fixed',
        text: 'Cleared active and shared deck selection when clicking Decks in the left sidebar, mobile bottom tab bar, or More drawer.',
      },
    ],
  },
  {
    version: '1.8.1',
    date: 'Dec 26, 2026',
    title: 'Exact-Print & Foil/Etched Preservation Across Deck Imports',
    summary:
      'Fixed deck TXT/CSV/XLSX imports and rendering so every exact set, collector number, Foil (*F*), and Etched (*E*) treatment from Moxfield persists independently per deck and across cloud refreshes.',
    changes: [
      {
        type: 'fixed',
        text: 'Per-Deck Exact Print Caching: Stored imported prints under per-print keys (name::SET#CN) and added hydrateExactPrintsFromScryfall so two decks with different prints of the same card (e.g. Sol Ring BLC vs CMM) display their own artwork, collector numbers, and prices on every device.',
      },
      {
        type: 'fixed',
        text: 'Lossless Moxfield TXT & Treatment Parsing: Preserved exact finish (nonfoil, foil via *F*, etched via *E*), collector suffixes (like PLST AKH-4 or promo stars/letters), and inline category tags in both importExport.js and parseDecklistText/formatDecklistText.',
      },
      {
        type: 'fixed',
        text: 'Distinct Multi-Print Deck Entries: Stopped merging deck cards by name+board alone—multiple arts or finishes of the same card (such as different basic lands) now stay separate inside decks, with SET #CN and Foil/Etched badges shown in Deck grid & list views.',
      },
    ],
  },
  {
    version: '1.8.0',
    date: 'Dec 26, 2026',
    title: 'Centric Buy List Visualizer, Market Logos & Rigid 3D Card Motion',
    summary:
      'Redesigned Buy List around a live card showcase with inline printing switcher, self-contained market brand emblems, clearer dual-layer transitions across the app, mobile GPU optimizations, and crisp rounded card tilt corners.',
    changes: [
      {
        type: 'new',
        text: 'Centric Buy List Visualizer: Large spotlight card view above the remaining buy list queue with Back/Next navigation (plus ←/→ keyboard shortcuts), adjacent card artwork peeks, progress rail, inline Scryfall printing strip with auto-centering, Foil sheen preview, and Rest of Buy List click-to-focus rows.',
      },
      {
        type: 'new',
        text: 'Market Brand Logos & Price Bars: Added self-contained geometric SVG emblems for TCGplayer, Card Kingdom, Cardmarket, Cardhoarder, Scryfall, EDHREC, and Lowest Combined across Buy List, Card Inspector, Trade List, and Scanner, paired with live animated vendor comparison bars, price spread pills, and +$ delta badges.',
      },
      {
        type: 'improved',
        text: 'Clearer App-Wide Motion: Dual-layer card cross-slide and ambient art backdrop crossfade in Buy List, directional title slides, persistent gliding market bars, glint sweeps, animated Overview chart/set bars, animated Trade Fairness Meter bar, animated Decks mana curve bars, and softer mobile blur + touch-safe scroll behavior.',
      },
      {
        type: 'fixed',
        text: 'Card Tilt & Dark-Mode Contrast: Rebuilt CardArtwork so the entire card (rounded 4.8%/3.45% corners, image, foil, glare, and glint) tilts as one rigid plane with transparent backing—eliminating white corner triangles, white transition flashes, and floating corner ticks across every view. Fixed dark-mode contrast on Wishlist, Proxy, and combo pills.',
      },
    ],
  },
  {
    version: '1.7.0',
    date: 'Dec 25, 2026',
    title: 'Full Security, Rules, Engine & Performance Hardening Pass',
    summary:
      'End-to-end audit fixes across Firestore rules, cloud sync isolation, Trade counter-offers, Proxy duplex alignment, Playtest combat/mana/PvP accuracy, Scanner reliability, and lazy-loaded bundle speed.',
    changes: [
      {
        type: 'improved',
        text: 'Lazy-loaded all major views (Decks, Playtest, Atlas, Community, Scanner, Smart Brew, Collection, Buy List, Trade List, Account), cutting initial JS bundle size from ~1.15 MB down to ~419 kB (108 kB gzip).',
      },
      {
        type: 'fixed',
        text: 'Community & Security: Fixed profile edits failing on immutable handle/friendCode writes, fixed counter-offer turn deadlocks, gated reactions on post visibility, added strict trade proposal state-transition locks, hardened relay/dev-PvP token verification & payload limits, and routed BYO TTS keys directly from browser to provider (matching our Privacy Policy).',
      },
      {
        type: 'fixed',
        text: 'Cloud Sync & Isolation: Hydrated cloud vaults on reload/Google redirect, showed honest sync states, added Firestore 1 MB guard + rollback-safe account deletion + IndexedDB recovery fallback, isolated vaults/history charts per account, and fixed Atlas trade transfers (poolCards).',
      },
      {
        type: 'fixed',
        text: 'Proxy, Atlas, Buy List & Scanner: Corrected duplex short/long-edge card back alignment, added iOS filter fallback, image timeouts, 108-card warning, and jsPDF alias dedup. Fixed Atlas Import filename/fix-search/foil math, Scryfall pagination/etched prices/maybeboard skipping, full print/finish preservation, Buy List ownership decrements & exact CSV sets, live set completion, and Scanner Price-Check Queue + single-flight OCR.',
      },
      {
        type: 'fixed',
        text: 'Playtest, Mana, Bot AI & PvP: Fixed Gilded Lotus surplus mana, phased-out permanents, first/double strike, trample+lifelink, infect vs indestructible, menace blocking, completed Draconic Fury to 100 cards, pure React turn-draw state updates, strict PvP polling + multi-player action tracking, modal-safe keyboard shortcuts, and mobile Action Log drawer.',
      },
      {
        type: 'fixed',
        text: 'PWA & Accessibility: Preserved cached card art across shell updates, restricted HTML fallback to navigations, added chunk-error recovery, split manifest maskable icons, safe-area mobile toasts, and expanded reduced-motion & Escape handling.',
      },
    ],
  },
  {
    version: '1.6.0',
    date: 'Dec 25, 2026',
    title: 'Playtest Proxy Studio: Silhouette Cameo, Foil Layers & Editable Cut Files',
    summary:
      'Complete rebuild of proxy printing with true PDF generation, official Silhouette Studio Type-1 marks, Proxxied-parity print finishes, and dual-file editable cut exports.',
    changes: [
      {
        type: 'new',
        text: 'Client-side vector PDF export (lazy-loaded jsPDF) at exact 63×88 mm (MTG) or 63.5×88.9 mm (Poker) sizes on US Letter and A4 in both Portrait and Landscape.',
      },
      {
        type: 'new',
        text: '3-tab Proxy Studio (Setup, Cut, Layers) with Regular, Glossy Paper, Rainbow Foil, Surge Foil, and Clear Film Layer finish profiles plus Brightness, Contrast, Saturation, Darken Black Borders & Text, and DPI controls.',
      },
      {
        type: 'new',
        text: 'Full grid presets including 3×3 (9/pg), 4×2 (8/pg), 3×2 (6/pg), 2×3 (6/pg), and 2×2 (4/pg), with Edge-Mirrored / Solid Black / Solid White bleed, X/Y printer offset calibration, rounded corner punch guides, and a 50 mm scale check ruler.',
      },
      {
        type: 'new',
        text: 'Official Silhouette Studio Type-1 marks (top-left solid square, top-right & bottom-left L-brackets) with dual-unit mm/inch sliders, preview-only keep-out hatch, and 2-file delivery: Print PDF plus editable .DXF (free Basic Ed.) or .SVG (Designer+ / Cricut) cut templates matched to each sheet’s exact card count.',
      },
      {
        type: 'new',
        text: 'Optional Foil / White-Underbase Mask layer pages, horizontally mirrored clear-film mode, duplex-safe geometric VELLUM Playtest Card Backs, optional PLAYTEST COPY stamp, and personal-testing legend in the UI and every PDF footer.',
      },
      {
        type: 'fixed',
        text: 'Replaced the old browser-print popup with reliable in-app live paper preview and PDF downloads (keeping Quick Print as a fallback).',
      },
    ],
  },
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
