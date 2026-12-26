import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Cloud,
  Compass,
  Download,
  Layers,
  Library,
  Loader2,
  Moon,
  Play,
  ScanLine,
  Share2,
  Sun,
  Wand2,
  AlertCircle,
} from 'lucide-react';
import { VellumMark, ManaCost } from '../components/ManaSymbols.jsx';
import { CardArtwork } from '../components/CardArtwork.jsx';
import { formatUSD } from '../services/scryfall.js';

function GoogleGMark() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

const PROBLEMS_FIXED = [
  {
    problem: 'Buying four copies of every tutor, fetchland, and staple.',
    solution: 'Atlas Shared-Staple Pool keeps one physical copy indexed by slot code (A-01, A-02…) and pairs it with independent Core Decks using simple colored sleeve dots or lines.',
    target: 'atlas',
    action: 'Atlas',
  },
  {
    problem: 'Spreadsheets that drift out of sync with your real binders.',
    solution: 'Scan stacks straight from your phone or desk webcam (100% local browser OCR), or import TXT, CSV, and Excel lists with hover card previews and typo fixing before saving.',
    target: 'scanner',
    action: 'Scanner',
  },
  {
    problem: 'Goldfishing hands that ignore mana, triggers, or opponents.',
    solution: 'Playtest solo, against B1–B5 AI bots in 2–4 player pods, or online with friends — enforcing real mana lockouts, 7-stage turns, alternate costs, tokens, Coach tips, and live voice casting.',
    target: 'playtest',
    action: 'Playtest',
  },
  {
    problem: 'Guessing missing singles or losing fairness on trades.',
    solution: 'Missing deck cards flow directly into Buy List vendor comparisons (TCGplayer, Card Kingdom, Cardmarket), while shareable #trade= binders calculate deal fairness automatically.',
    target: 'buylist',
    action: 'Buy & Trade',
  },
];

const MODULE_TABS = [
  {
    id: 'collection',
    label: 'Vault & Cases',
    icon: Library,
    title: 'Every binder, box, foil, and printing — accounted for.',
    copy: 'Organize physical storage cases and trade binders with exact condition grading, foil finishes, and cloud-synced alternate art printings powered by live Scryfall data.',
    points: [
      'Track USD or EUR portfolio value, color spread, and set completion',
      'Assign new cards to a deck, Atlas pool, or general vault in one step',
      'Bulk import or export TXT, CSV, and .xlsx spreadsheets with name checking',
    ],
    cta: 'Open Collection',
    view: 'collection',
  },
  {
    id: 'scanner',
    label: 'Scanner',
    icon: ScanLine,
    title: 'Scan stacks in seconds without scrolling on your phone.',
    copy: 'Point your phone camera or overhead webcam at physical cards. Vellum reads both the title and bottom collector number locally in your browser — nothing is uploaded.',
    points: [
      'Three modes: To Collection, To Deck, and instant Price Check & Combos',
      'Auto-detects mirrored webcams plus Desk Mode for hands-free capture',
      'Pinned Camera, Queue, and Insight tabs keep mobile scanning effortless',
    ],
    cta: 'Try Camera Scanner',
    view: 'scanner',
  },
  {
    id: 'decks',
    label: 'Decks',
    icon: Layers,
    title: 'Visual deckbuilding tied directly to what you own.',
    copy: 'Build 100-card Commander and 60-card Modern, Standard, or Pioneer lists with live legality pills, opening-hand math, and zero-login sharing.',
    points: [
      'Interactive mana curve, color pip balance, and cross-deck overlap badges',
      'Share read-only #deck= links friends can preview or copy without signing in',
      'Print cut-ready 3×3 proxy sheets sized accurately to 63×88mm',
    ],
    cta: 'Explore Decks',
    view: 'decks',
  },
  {
    id: 'atlas',
    label: 'Atlas Pool',
    icon: Compass,
    title: 'One staple binder. Every deck at full strength.',
    copy: 'Separate your shared staples from dedicated deck cores so you spend less on duplicate copies while still keeping your regular deck library untouched.',
    points: [
      'Deterministic A-01 binder slots with live estimated savings math',
      'Drag and drop between Core Cards and Global Pool, or auto-split pasted lists',
      'Print 3×3 placeholder slips with colored inner-sleeve dot & line guides',
    ],
    cta: 'Open Atlas',
    view: 'atlas',
  },
  {
    id: 'smartbrew',
    label: 'Smart Brew',
    icon: Wand2,
    title: 'Describe a deck idea. Tune budget and printings live.',
    copy: 'Type a tribe, synergy, or budget constraint in plain English. Smart Brew pulls matching cards from Scryfall and keeps regenerating fresh ideas even on the same prompt.',
    points: [
      'Filter by format, Budget (≤$6/card), Balanced, or cards you already own',
      'Select exact art printings per card before saving or playtesting',
      'Send unowned singles straight to Buy List in a single click',
    ],
    cta: 'Launch Smart Brew',
    view: 'smartbrew',
  },
  {
    id: 'playtest',
    label: 'Playtest',
    icon: Play,
    title: 'A real tabletop arena — solo, vs AI pods, or online PvP.',
    copy: 'Clear away every menu and enter a calm, stitched playmat arena built for real rules testing instead of imaginary goldfishing.',
    points: [
      '2–4 player pods against B1 Exhibition through B5 cEDH bots or online #pvp= rooms',
      'Handles Evoke, Dash, Blitz, Ninjutsu, Flashback, Amass, doublers, and Rule 707 copies',
      'Live Tactical Coach plus free built-in Neural Combat Caster commentary',
    ],
    cta: 'Enter Playtest Lobby',
    view: 'playtest',
  },
  {
    id: 'tradelist',
    label: 'Trade & Buy',
    icon: Share2,
    title: 'Fair trades with friends and smarter checkout splits.',
    copy: 'Publish clean trade binders that need no account to browse, and compare missing deck singles across stores with direct listing links.',
    points: [
      'Shareable #trade= binders with built-in deal fairness calculator & cash/trade rate',
      'TCGplayer Mass Entry plus vendor links for TCGplayer, Card Kingdom, and Cardmarket',
      'Route purchased cards straight into Collection, Atlas Pool, or an Atlas Core',
    ],
    cta: 'Open Trade List',
    view: 'tradelist',
  },
];

const CURVE_SAMPLE = [
  { mv: '1', count: 14, h: 52 },
  { mv: '2', count: 22, h: 86 },
  { mv: '3', count: 16, h: 64 },
  { mv: '4', count: 9, h: 36 },
  { mv: '5', count: 4, h: 18 },
  { mv: '6+', count: 2, h: 10 },
];

const ATLAS_SWATCHES = [
  { name: 'Cobalt', shape: 'dot', color: '#3b82f6' },
  { name: 'Amber', shape: 'line', color: '#d8a962' },
  { name: 'Crimson', shape: 'dot', color: '#cf6d66' },
  { name: 'Sage', shape: 'line', color: '#74ba95' },
];

export function LandingView({
  getCard,
  darkMode,
  onToggleDark,
  firebaseConfigured = false,
  firebaseBusy = false,
  isInstalled = false,
  onInstallClick,
  onGoogleSignIn,
  onEmailAuth,
  onEnterGuest,
}) {
  const [activeModule, setActiveModule] = useState('atlas');
  const [fanFocus, setFanFocus] = useState(null); // 0 | 1 | 2 | null
  const [authError, setAuthError] = useState('');

  const heroCards = useMemo(() => {
    const names = [
      { name: 'Alela, Cunning Conqueror', foil: true },
      { name: 'Rhystic Study', foil: true },
      { name: 'Cyclonic Rift', foil: false },
    ];
    return names.map((item) => ({ ...item, card: getCard?.(item.name) || { name: item.name } }));
  }, [getCard]);

  const vaultCards = useMemo(
    () =>
      [
        { name: 'The One Ring', cond: 'NM', foil: true, caseName: 'Trade Binder' },
        { name: 'Polluted Delta', cond: 'NM', foil: false, caseName: 'Staples' },
        { name: 'Bitterblossom', cond: 'LP', foil: false, caseName: 'Staples' },
        { name: 'Skullclamp', cond: 'NM', foil: false, caseName: 'Staples' },
      ].map((x) => ({ ...x, card: getCard?.(x.name) || { name: x.name } })),
    [getCard]
  );

  const brewCards = useMemo(
    () =>
      ['Alela, Cunning Conqueror', 'Faerie Mastermind', 'Spellstutter Sprite'].map(
        (n) => getCard?.(n) || { name: n }
      ),
    [getCard]
  );

  const selectedTab = MODULE_TABS.find((t) => t.id === activeModule) || MODULE_TABS[0];

  const handleGoogleClick = async () => {
    setAuthError('');
    if (!firebaseConfigured) {
      onEmailAuth?.('signin');
      return;
    }
    try {
      await onGoogleSignIn?.();
    } catch (err) {
      setAuthError(err?.message || 'Could not start Google sign-in. Try email sign-in instead.');
    }
  };

  const renderModulePreview = () => {
    switch (activeModule) {
      case 'collection':
        return (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] pb-2 border-b border-[var(--line)]">
              <span>Sample Vault Plates</span>
              <span className="font-mono-num">Scryfall snapshots</span>
            </div>
            <div className="divide-y divide-[var(--line)]">
              {vaultCards.map((item) => (
                <div key={item.name} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-12 rounded-md overflow-hidden border border-[var(--line)] shrink-0">
                      <CardArtwork card={item.card} variant="thumb" foil={item.foil} className="w-full h-full" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[var(--ink)] truncate">{item.name}</div>
                      <div className="text-[11px] text-[var(--ink-muted)] truncate">
                        {item.caseName} · {item.cond}
                        {item.foil ? ' · Foil' : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono-num text-[12.5px] font-medium text-[var(--ink)]">
                      {formatUSD(item.foil ? item.card?.usdFoil ?? item.card?.usd : item.card?.usd)}
                    </div>
                    <div className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                      {item.card?.set || 'MTG'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );

      case 'scanner':
        return (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-1.5 rounded-full border border-[var(--line)] bg-[var(--bg)] p-1 text-[11px] font-medium">
              <span className="flex-1 text-center py-1 rounded-full bg-[var(--accent)] text-[var(--accent-ink)]">
                Camera
              </span>
              <span className="flex-1 text-center py-1 text-[var(--ink-muted)]">Queue (3)</span>
              <span className="flex-1 text-center py-1 text-[var(--ink-muted)]">Insight</span>
            </div>
            <div className="relative mx-auto w-full max-w-[260px] aspect-[63/82] rounded-2xl border border-[var(--line-strong)] bg-[#101216] p-4 flex flex-col justify-between overflow-hidden scan-laser">
              <div className="rounded-lg border border-white/45 bg-white/8 px-2.5 py-2 flex items-center justify-between">
                <span className="text-[11px] font-medium text-white/90">Title crop zone</span>
                <span className="font-mono-num text-[9.5px] text-white/60">OCR</span>
              </div>
              <div className="text-center text-[11px] text-white/55 px-2">
                Reads upright or mirrored frames locally in your browser
              </div>
              <div className="rounded-lg border border-[#d8a962]/70 bg-[#d8a962]/15 px-2.5 py-1.5 flex items-center justify-between">
                <span className="text-[10.5px] font-medium text-[#f1ddb7]">Collector code</span>
                <span className="font-mono-num text-[9.5px] text-[#f1ddb7]">WOT · #25</span>
              </div>
            </div>
            <div className="flex items-center justify-center gap-2 text-[11px] text-[var(--ink-muted)]">
              <span className="px-2.5 py-1 rounded-full border border-[var(--line)]">To Collection</span>
              <span className="px-2.5 py-1 rounded-full border border-[var(--line)]">To Deck</span>
              <span className="px-2.5 py-1 rounded-full border border-[var(--line)]">Price Check</span>
            </div>
          </div>
        );

      case 'decks':
        return (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--line)]">
              <div>
                <div className="text-[15px] font-semibold text-[var(--ink)] tracking-[-0.02em]">
                  Sovereign Skies
                </div>
                <div className="text-[11.5px] text-[var(--ink-muted)] mt-0.5">
                  Commander · 100 cards · Legal
                </div>
              </div>
              <ManaCost cost="{2}{U}{B}" size="sm" />
            </div>
            <div>
              <div className="flex items-end justify-between gap-2 h-24 pt-2">
                {CURVE_SAMPLE.map((bar) => (
                  <div key={bar.mv} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">{bar.count}</span>
                    <div
                      className="w-full rounded-t-md bg-[var(--ink)]/82 transition-all duration-300"
                      style={{ height: `${bar.h}%` }}
                    />
                    <span className="font-mono-num text-[10px] text-[var(--ink-secondary)]">{bar.mv}</span>
                  </div>
                ))}
              </div>
              <div className="text-[10.5px] text-[var(--ink-muted)] mt-2">
                Illustrative curve preview · live decks compute hypergeometric draw odds
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--line)] text-[11px] font-mono-num">
              <span className="px-2 py-0.5 rounded-full bg-[var(--positive-soft)] text-[var(--positive)]">Owned</span>
              <span className="px-2 py-0.5 rounded-full bg-[var(--danger-soft)] text-[var(--danger)]">Missing 2</span>
              <span className="px-2 py-0.5 rounded-full bg-[var(--warning-soft)] text-[var(--warning)]">Proxy</span>
              <span className="ml-auto text-[var(--ink-muted)]">#deck= share link</span>
            </div>
          </div>
        );

      case 'atlas':
        return (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#111014] border border-white/10 p-4 text-[#f2efe8] space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-[11px] text-[#d8a962] font-semibold">Slot A-04</span>
                <span className="text-[11px] text-[#a7a196]">Inner sleeve · top edge</span>
              </div>
              <div className="rounded-lg bg-[#1d1c22] border border-white/10 p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {ATLAS_SWATCHES.map((s) =>
                    s.shape === 'dot' ? (
                      <span
                        key={s.name}
                        className="w-3.5 h-3.5 rounded-full border border-black/40"
                        style={{ backgroundColor: s.color }}
                        title={s.name}
                      />
                    ) : (
                      <span
                        key={s.name}
                        className="w-2 h-4 rounded-sm border border-black/40"
                        style={{ backgroundColor: s.color }}
                        title={s.name}
                      />
                    )
                  )}
                </div>
                <span className="text-[12.5px] font-medium">Rhystic Study</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#b9b2a7]">
                <span>1 copy in Global Pool</span>
                <span>Shared across 4 Atlas Decks</span>
              </div>
            </div>
            <div className="divide-y divide-[var(--line)] text-[12px]">
              {[
                { slot: 'A-01', name: 'Fierce Guardianship', state: 'In Binder Pool' },
                { slot: 'A-02', name: 'Mystic Remora', state: 'Loaded: Dimir Control' },
                { slot: 'A-03', name: 'Polluted Delta', state: 'In Binder Pool' },
              ].map((row) => (
                <div key={row.slot} className="py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono-num text-[11px] text-[var(--ink-muted)] w-9 shrink-0">{row.slot}</span>
                    <span className="text-[var(--ink)] truncate">{row.name}</span>
                  </div>
                  <span className="text-[11px] text-[var(--ink-muted)] shrink-0">{row.state}</span>
                </div>
              ))}
            </div>
          </div>
        );

      case 'smartbrew':
        return (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--line-strong)] bg-[var(--bg)] px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-[13px] text-[var(--ink)]">dimir faerie flash control</span>
              <span className="font-mono-num text-[10.5px] px-2 py-0.5 rounded-full bg-[var(--positive-soft)] text-[var(--positive)]">
                Budget ≤$6
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {brewCards.map((c) => (
                <div key={c.name} className="space-y-1.5">
                  <div className="aspect-[63/88] rounded-lg overflow-hidden border border-[var(--line)]">
                    <CardArtwork card={c} className="w-full h-full" />
                  </div>
                  <div className="text-[10.5px] font-medium text-[var(--ink)] truncate">{c.name}</div>
                </div>
              ))}
            </div>
            <div className="text-[11px] text-[var(--ink-muted)]">
              Regenerate builds fresh alternate lists even when your prompt stays unchanged.
            </div>
          </div>
        );

      case 'playtest':
        return (
          <div className="rounded-xl bg-[#0e0d12] border border-white/10 p-3.5 space-y-2 text-[#efe9dc]">
            <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 flex items-center justify-between text-[10.5px] font-mono-num text-[#b8b1a5]">
              <span>OPPONENT MAT</span>
              <span>CMDR · Lib · GY · Exl</span>
            </div>
            <div className="rounded-lg border border-[#d8a962]/45 bg-[#d8a962]/10 px-3 py-1.5 flex items-center justify-between gap-2 text-[10px] font-mono-num">
              <span className="text-[#74ba95] font-semibold">YOUR TURN · T3</span>
              <span className="text-[#e8e0cf] truncate">UNTAP · UPKEEP · DRAW · MAIN 1</span>
            </div>
            <div className="grid grid-cols-[1fr_76px] gap-2">
              <div className="space-y-1.5">
                <div className="rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-2 text-[10px] text-[#dcd6cc]">
                  Creatures · Planeswalkers · Commander
                </div>
                <div className="rounded-md border border-white/10 bg-white/[0.02] px-2.5 py-1.5 text-[10px] text-[#a7a095]">
                  Artifacts · Spells · Tokens · Auras
                </div>
                <div className="rounded-md border border-white/10 bg-white/[0.02] px-2.5 py-1.5 text-[10px] text-[#8f897f]">
                  Lands · Mana pip tally
                </div>
              </div>
              <div className="rounded-md border border-white/10 bg-white/[0.03] p-2 flex flex-col justify-between text-[9.5px] font-mono-num text-[#d8a962]">
                <span>CMDR +2</span>
                <span className="text-[#9e978c]">Lib 89<br />GY 2<br />Exl 0</span>
              </div>
            </div>
            <div className="flex items-center justify-between text-[10px] text-[#9e978c] pt-1">
              <span>Strict Rules · Coach · Neural Caster</span>
              <span>2P–4P · #pvp=</span>
            </div>
          </div>
        );

      case 'tradelist':
      default:
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-[var(--line)]">
              <span className="text-[12.5px] font-medium text-[var(--ink)]">Illustrative vendor split</span>
              <span className="font-mono-num text-[10.5px] px-2 py-0.5 rounded-full bg-[var(--positive-soft)] text-[var(--positive)]">
                Fair trade · +$1.20
              </span>
            </div>
            <div className="divide-y divide-[var(--line)] text-[12.5px]">
              {[
                { vendor: 'Lowest Combined', note: 'Best price per card', price: '$62.40' },
                { vendor: 'TCGplayer', note: 'Mass Entry ready', price: '$64.85' },
                { vendor: 'Card Kingdom', note: 'Single package', price: '$69.10' },
                { vendor: 'Cardmarket', note: 'EU estimate', price: '€58.20' },
              ].map((row) => (
                <div key={row.vendor} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-[var(--ink)]">{row.vendor}</div>
                    <div className="text-[11px] text-[var(--ink-muted)]">{row.note}</div>
                  </div>
                  <span className="font-mono-num font-medium text-[var(--ink)]">{row.price}</span>
                </div>
              ))}
            </div>
            <div className="text-[10.5px] text-[var(--ink-muted)] pt-1">
              Illustrative snapshot values derived from Scryfall pricing data.
            </div>
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen w-full text-[var(--ink)] flex flex-col">
      {/* Top Minimal Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--bg)]/95 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <a href="#top" className="flex items-center gap-2.5 group shrink-0">
            <VellumMark className="w-6 h-6 text-[var(--ink)] transition-transform duration-300 group-hover:rotate-45" />
            <div className="leading-none">
              <div className="text-[16px] font-semibold tracking-[-0.03em]">Vellum</div>
              <div className="font-mono-num text-[9px] uppercase tracking-[0.14em] text-[var(--ink-muted)] mt-0.5">
                Deck Studio
              </div>
            </div>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-[13px] text-[var(--ink-secondary)]">
            <a href="#fixes" className="hover:text-[var(--ink)] transition-colors">
              What it fixes
            </a>
            <a href="#modules" className="hover:text-[var(--ink)] transition-colors">
              Modules
            </a>
            <a href="#account-benefits" className="hover:text-[var(--ink)] transition-colors">
              Why sign up
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleDark}
              className="p-2 rounded-full border border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onEmailAuth?.('signin')}
              className="hidden sm:inline-flex px-3.5 py-1.5 rounded-full text-[13px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onEmailAuth?.('signup')}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:opacity-90 transition-opacity cursor-pointer"
            >
              Get started
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* HERO — First Viewport */}
        <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-9 sm:pt-16 lg:pt-20 pb-14 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-8 sm:gap-12 lg:gap-10 items-center">
            <div className="space-y-4 sm:space-y-6">
              <h1 className="text-[clamp(2.45rem,5vw,4.15rem)] font-semibold leading-[1.03] tracking-[-0.035em] text-balance text-[var(--ink)]">
                Your Magic collection, decks, and table — in one calm studio.
              </h1>

              <p className="text-[16px] sm:text-[17.5px] leading-[1.58] text-[var(--ink-secondary)] max-w-[54ch]">
                Vellum Deck Studio replaces scattered spreadsheets, blind goldfishing, and duplicate staple purchases with a minimalist vault, local camera scanner, shared-staple Atlas pool, and online Commander playtest arena.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={firebaseBusy}
                  onClick={handleGoogleClick}
                  className="inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[14px] font-medium hover:opacity-92 disabled:opacity-60 transition-opacity cursor-pointer"
                >
                  {firebaseBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <GoogleGMark />}
                  Continue with Google
                </button>
                <button
                  type="button"
                  onClick={() => onEmailAuth?.('signup')}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] text-[14px] font-medium hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
                >
                  Sign up with email
                </button>
              </div>

              {authError && (
                <div className="flex items-start gap-2 text-[12.5px] text-[var(--danger)] max-w-md">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-[13px] text-[var(--ink-muted)]">
                <button
                  type="button"
                  onClick={() => onEnterGuest?.('overview')}
                  className="inline-flex items-center gap-1.5 text-[var(--ink)] font-medium underline underline-offset-4 decoration-[var(--line-strong)] hover:decoration-[var(--ink)] transition-colors cursor-pointer"
                >
                  Explore as guest without an account
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                {!isInstalled && onInstallClick && (
                  <button
                    type="button"
                    onClick={onInstallClick}
                    className="inline-flex items-center gap-1.5 hover:text-[var(--ink)] transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Install app
                  </button>
                )}
              </div>

              <p className="text-[12px] text-[var(--ink-muted)] pt-1">
                Free to use · Private cloud sync · No ads · Desktop, iPhone &amp; Android
              </p>
            </div>

            {/* Signature Interactive Real Card Fan */}
            <div className="flex flex-col items-center lg:items-end justify-center pt-2 lg:pt-0">
              <div
                className="relative w-full max-w-[400px] h-[300px] sm:h-[360px] flex items-center justify-center"
                onMouseLeave={() => setFanFocus(null)}
              >
                {heroCards.map((item, idx) => {
                  const isFocused = fanFocus === idx;
                  const baseTransforms = [
                    { x: -78, y: 22, r: -11, z: 10 },
                    { x: 0, y: -4, r: 0, z: 20 },
                    { x: 78, y: 26, r: 11, z: 12 },
                  ];
                  const spreadTransforms = [
                    { x: -102, y: 18, r: -14, z: isFocused ? 40 : 10 },
                    { x: 0, y: isFocused ? -18 : -4, r: 0, z: isFocused ? 40 : 20 },
                    { x: 102, y: 20, r: 14, z: isFocused ? 40 : 12 },
                  ];
                  const t = fanFocus === null ? baseTransforms[idx] : spreadTransforms[idx];
                  const scale = isFocused ? 1.07 : fanFocus !== null ? 0.98 : 1;
                  return (
                    <div
                      key={item.name}
                      onMouseEnter={() => setFanFocus(idx)}
                      className="absolute w-[162px] sm:w-[192px] aspect-[63/88] bg-transparent cursor-pointer transition-all duration-300 ease-out"
                      style={{
                        transform: `translate(${t.x}px, ${t.y}px) rotate(${t.r}deg) scale(${scale})`,
                        zIndex: t.z,
                        borderRadius: '4.8% / 3.45%',
                      }}
                    >
                      <CardArtwork
                        card={item.card}
                        foil={item.foil}
                        tilt={isFocused}
                        loading="eager"
                        className="w-full h-full drop-shadow-[0_18px_30px_rgba(16,18,22,0.28)]"
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 w-full max-w-[400px] flex items-center justify-center lg:justify-between gap-3 text-[11px] font-mono-num text-[var(--ink-muted)] flex-wrap">
                <span>Live Scryfall art</span>
                <span>
                  {heroCards
                    .map((h) => `${h.card?.set || 'MTG'} ${formatUSD(h.foil ? h.card?.usdFoil ?? h.card?.usd : h.card?.usd)}`)
                    .join(' · ')}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION: WHAT ISSUES IT FIXES — Clean Hairline Ledger */}
        <section id="fixes" className="scroll-mt-16 border-t border-[var(--line)]">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 lg:py-22">
            <div className="max-w-2xl mb-10">
              <h2 className="text-[clamp(1.75rem,3vw,2.5rem)] font-semibold leading-[1.12] tracking-[-0.03em] text-balance">
                Built for the friction every Magic player actually hits.
              </h2>
              <p className="text-[15px] text-[var(--ink-secondary)] mt-3 leading-relaxed">
                Most tools solve one piece in isolation. Vellum links your physical binders, decklists, playtesting, and buying decisions into a single calm workflow.
              </p>
            </div>

            <div className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
              {PROBLEMS_FIXED.map((row) => (
                <div
                  key={row.action}
                  className="py-6 grid grid-cols-1 md:grid-cols-[0.9fr_1.4fr_auto] gap-3 md:gap-8 items-start"
                >
                  <p className="text-[15.5px] font-medium text-[var(--ink)] leading-snug">
                    “{row.problem}”
                  </p>
                  <p className="text-[14.5px] text-[var(--ink-secondary)] leading-relaxed">
                    {row.solution}
                  </p>
                  <button
                    type="button"
                    onClick={() => onEnterGuest?.(row.target)}
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--ink)] hover:opacity-70 transition-opacity shrink-0 pt-0.5 cursor-pointer"
                  >
                    Try {row.action}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION: WHAT IT DOES — Interactive Module Showcase */}
        <section id="modules" className="scroll-mt-16 border-t border-[var(--line)] bg-[var(--surface-subtle)]/45">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 lg:py-22 space-y-8">
            <div className="max-w-2xl">
              <h2 className="text-[clamp(1.75rem,3vw,2.5rem)] font-semibold leading-[1.12] tracking-[-0.03em] text-balance">
                Everything inside, connected automatically.
              </h2>
              <p className="text-[15px] text-[var(--ink-secondary)] mt-3 leading-relaxed">
                Explore each module below. Changes flow straight from your collection to legality checks, playtesting, and checkout lists.
              </p>
            </div>

            {/* Horizontal Hairline Tabs */}
            <div
              role="tablist"
              aria-label="Vellum modules"
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 border-b border-[var(--line)]"
            >
              {MODULE_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = tab.id === activeModule;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveModule(tab.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer -mb-[1px] ${
                      active
                        ? 'border-[var(--ink)] text-[var(--ink)]'
                        : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Active Module Canvas */}
            <div
              key={selectedTab.id}
              className="animate-view grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-8 lg:gap-12 items-center pt-2"
            >
              <div className="space-y-5">
                <h3 className="text-[clamp(1.35rem,2.3vw,1.9rem)] font-semibold leading-[1.18] tracking-[-0.025em] text-balance">
                  {selectedTab.title}
                </h3>
                <p className="text-[15px] leading-relaxed text-[var(--ink-secondary)] max-w-[54ch]">
                  {selectedTab.copy}
                </p>
                <ul className="space-y-2.5 pt-1">
                  {selectedTab.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5 text-[14px] text-[var(--ink)]">
                      <Check className="w-4 h-4 text-[var(--positive)] shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => onEnterGuest?.(selectedTab.view)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                  >
                    {selectedTab.cta}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6">
                {renderModulePreview()}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION: WHY SIGN UP — Honest Guest vs. Account Comparison */}
        <section id="account-benefits" className="scroll-mt-16 border-t border-[var(--line)]">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 lg:py-22 space-y-10">
            <div className="max-w-2xl">
              <h2 className="text-[clamp(1.75rem,3vw,2.5rem)] font-semibold leading-[1.12] tracking-[-0.03em] text-balance">
                Try without an account. Sign up to keep everything synced.
              </h2>
              <p className="text-[15px] text-[var(--ink-secondary)] mt-3 leading-relaxed">
                Every core tool works right away as a guest. Creating a free account unlocks private cross-device sync so your desktop vault and phone scanner stay identical.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/50 p-6 sm:p-7 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[var(--line)]">
                    <h3 className="text-[18px] font-semibold tracking-[-0.02em]">Guest mode</h3>
                    <span className="text-[12px] text-[var(--ink-muted)]">This browser only</span>
                  </div>
                  <ul className="space-y-2.5 text-[14px] text-[var(--ink-secondary)]">
                    <li className="flex items-start gap-2.5"><Check className="w-4 h-4 shrink-0 mt-0.5 text-[var(--ink-muted)]" />Explore starter decks and the sample vault</li>
                    <li className="flex items-start gap-2.5"><Check className="w-4 h-4 shrink-0 mt-0.5 text-[var(--ink-muted)]" />Scan cards locally with camera OCR</li>
                    <li className="flex items-start gap-2.5"><Check className="w-4 h-4 shrink-0 mt-0.5 text-[var(--ink-muted)]" />Brew lists, goldfish hands, and join PvP rooms</li>
                    <li className="flex items-start gap-2.5"><Check className="w-4 h-4 shrink-0 mt-0.5 text-[var(--ink-muted)]" />Export local JSON, CSV, TXT, or Excel backups</li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => onEnterGuest?.('overview')}
                  className="w-full py-2.5 rounded-full border border-[var(--line-strong)] text-[13.5px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
                >
                  Continue as guest
                </button>
              </div>

              <div className="rounded-2xl border border-[var(--ink)]/28 bg-[var(--surface)] p-6 sm:p-7 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[var(--line)]">
                    <h3 className="text-[18px] font-semibold tracking-[-0.02em] inline-flex items-center gap-2">
                      <Cloud className="w-4 h-4 text-[var(--positive)]" />
                      Free Vellum account
                    </h3>
                    <span className="text-[12px] font-medium text-[var(--positive)]">$0 · Free tier</span>
                  </div>
                  <ul className="space-y-2.5 text-[14px] text-[var(--ink)]">
                    <li className="flex items-start gap-2.5"><Check className="w-4 h-4 shrink-0 mt-0.5 text-[var(--positive)]" />Auto-sync vault, cases, decks &amp; Atlas across PC and phone</li>
                    <li className="flex items-start gap-2.5"><Check className="w-4 h-4 shrink-0 mt-0.5 text-[var(--positive)]" />Syncs chosen alt-art &amp; showcase printings automatically</li>
                    <li className="flex items-start gap-2.5"><Check className="w-4 h-4 shrink-0 mt-0.5 text-[var(--positive)]" />Start Fresh wizard clears demo cards for your real binders</li>
                    <li className="flex items-start gap-2.5"><Check className="w-4 h-4 shrink-0 mt-0.5 text-[var(--positive)]" />Locked strictly to your UID — export or delete anytime</li>
                  </ul>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    disabled={firebaseBusy}
                    onClick={handleGoogleClick}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13.5px] font-medium hover:opacity-92 disabled:opacity-60 cursor-pointer"
                  >
                    <GoogleGMark />
                    Google
                  </button>
                  <button
                    type="button"
                    onClick={() => onEmailAuth?.('signup')}
                    className="flex-1 py-2.5 px-4 rounded-full border border-[var(--line-strong)] text-[13.5px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    Email sign up
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* CLOSING CTA */}
        <section className="border-t border-[var(--line)] bg-[var(--surface-subtle)]/40">
          <div className="max-w-3xl mx-auto px-5 sm:px-8 py-16 lg:py-20 text-center space-y-5">
            <h2 className="text-[clamp(1.8rem,3.4vw,2.7rem)] font-semibold leading-[1.1] tracking-[-0.03em] text-balance">
              Ready to clear the clutter off your deck table?
            </h2>
            <p className="text-[15px] text-[var(--ink-secondary)] max-w-[50ch] mx-auto leading-relaxed">
              Sign in with Google or Email in seconds, or open the workspace as a guest to test every feature first.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={firebaseBusy}
                onClick={handleGoogleClick}
                className="inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[14px] font-medium hover:opacity-92 disabled:opacity-60 cursor-pointer"
              >
                <GoogleGMark />
                Continue with Google
              </button>
              <button
                type="button"
                onClick={() => onEnterGuest?.('overview')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                Explore as guest
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--line)] py-6 px-5 sm:px-8">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 text-[11.5px] text-[var(--ink-muted)]">
          <span>
            Vellum Deck Studio is unofficial Fan Content permitted under the Wizards of the Coast Fan Content Policy. Not approved/endorsed by Wizards.
          </span>
          <span className="inline-flex items-center gap-4">
            <a href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--ink)]">
              Privacy
            </a>
            <a href={`${import.meta.env.BASE_URL}terms.html`} target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--ink)]">
              Terms
            </a>
            <a href="https://scryfall.com" target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--ink)]">
              Scryfall
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
