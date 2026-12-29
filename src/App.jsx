import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  LayoutGrid,
  Library,
  Layers,
  Play,
  ShoppingBag,
  Search,
  Sun,
  Moon,
  RotateCcw,
  RefreshCw,
  Check,
  Plus,
  Wand2,
  Share2,
  ScanLine,
  Download,
  X,
  Compass,
  MessageSquarePlus,
  Users,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import {
  CARD_CATALOG,
  INITIAL_BINDERS,
  INITIAL_COLLECTION,
  INITIAL_DECKS,
  INITIAL_WISHLIST,
} from './data/seedData.js';
import {
  downloadTextFile,
  fetchCardPrintBySet,
  getPrintTreatmentLabel,
  getPrintVariantKey,
  hydrateCardsFromScryfall,
  hydrateExactPrintsFromScryfall,
  loadLastPricesSyncedAt,
  loadScryfallCache,
  PRICE_REFRESH_TTL_MS,
} from './services/scryfall.js';
import { decodeDeckPayload } from './services/deckShare.js';
import { VellumMark } from './components/ManaSymbols.jsx';
import { CardInspectorModal } from './components/CardInspectorModal.jsx';
import { AddCardModal } from './components/AddCardModal.jsx';
import { ImportExportModal } from './components/ImportExportModal.jsx';
import { CommandPalette } from './components/CommandPalette.jsx';
import { UpdatesModal } from './components/UpdatesModal.jsx';
import { APP_VERSION } from './data/changelog.js';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import {
  buildVaultBackup,
  createLocalAccount,
  getActiveAccountId,
  getDeviceId,
  loadAccounts,
  loadAccountVault,
  loadAccountVaultFromIdb,
  parseVaultBackup,
  renameAccount,
  saveAccountVault,
  setActiveAccountId,
} from './services/accountService.js';
import { OverviewView } from './views/OverviewView.jsx';
import { decodeTradePayload, parseCatalogHash } from './services/tradeShare.js';
import { fetchPublicCatalog } from './services/catalogService.js';
import { LandingView } from './views/LandingView.jsx';

const CollectionView = lazy(() => import('./views/CollectionView.jsx').then((m) => ({ default: m.CollectionView })));
const ScannerView = lazy(() => import('./views/ScannerView.jsx').then((m) => ({ default: m.ScannerView })));
const DecksView = lazy(() => import('./views/DecksView.jsx').then((m) => ({ default: m.DecksView })));
const SmartDeckView = lazy(() => import('./views/SmartDeckView.jsx').then((m) => ({ default: m.SmartDeckView })));
const PlaytestView = lazy(() => import('./views/PlaytestView.jsx').then((m) => ({ default: m.PlaytestView })));
const TradeListView = lazy(() => import('./views/TradeListView.jsx').then((m) => ({ default: m.TradeListView })));
const BuyListView = lazy(() => import('./views/BuyListView.jsx').then((m) => ({ default: m.BuyListView })));
const AtlasView = lazy(() => import('./views/AtlasView.jsx').then((m) => ({ default: m.AtlasView })));
const AccountView = lazy(() => import('./views/AccountView.jsx').then((m) => ({ default: m.AccountView })));
const CommunityView = lazy(() => import('./views/CommunityView.jsx').then((m) => ({ default: m.CommunityView })));
const PublicCatalogView = lazy(() => import('./components/trade/PublicCatalogView.jsx').then((m) => ({ default: m.PublicCatalogView })));
import {
  subscribeMyFriendships,
  subscribeMyTradeProposals,
  updateTradeProposal,
} from './services/communityService.js';
import { applyTradeTransferToVault } from './services/tradeTransfer.js';
import {
  buildPlayableAtlasDeck,
  suggestAtlasCategory,
  suggestAtlasDeckMark,
} from './services/atlasEngine.js';
import { getRelayBaseUrl, parseInviteHash } from './services/pvpSession.js';
import {
  clearFirebaseConfig,
  completeGoogleRedirectFirebase,
  deleteCloudAccountAndVault,
  getFirebaseConfig,
  isFirebaseEnvConfigured,
  pullVaultFromFirestore,
  pushVaultToFirestore,
  resendVerificationEmailFirebase,
  saveFirebaseConfig,
  sendPasswordResetFirebase,
  signInWithEmailFirebase,
  signInWithGoogleFirebase,
  signOutFirebase,
  subscribeFirebaseAuth,
  updateCloudProfileFirebase,
} from './services/firebaseService.js';

const STORAGE_KEY = 'sigil_mtg_state_v1';

function loadPersistedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', short: 'Home', desc: 'Vault summary & recent activity', tip: 'Track total collection value, deck progress, color balance, and recent activity in one view.', icon: LayoutDashboard },
  { id: 'collection', label: 'Collection', short: 'Vault', desc: 'Cards, binders & progress', tip: 'Catalog owned cards by binder, foil finish, condition, and set completion with CSV/XLSX import.', icon: Library },
  { id: 'scanner', label: 'Scanner', short: 'Scan', desc: 'Camera & photo OCR import', tip: 'Scan physical cards with your camera or photos directly into your collection, deck, or price check.', icon: ScanLine },
  { id: 'decks', label: 'Decks', short: 'Decks', desc: 'Build lists, coach & proxies', tip: 'Build Commander or 60-card decks with live curve math, legality checks, Builder Coach, and proxy sheets.', icon: Layers },
  { id: 'atlas', label: 'Atlas', short: 'Atlas', desc: 'Shared staple pool', tip: 'Own one copy of expensive staples in a Global Pool and share them across decks using sleeve marks.', icon: Compass },
  { id: 'smartbrew', label: 'Smart Brew', short: 'Brew', desc: 'Prompt-to-deck builder', tip: 'Describe a strategy, colors, or budget and generate a playable deck idea powered by Scryfall.', icon: Wand2 },
  { id: 'playtest', label: 'Playtest', short: 'Play', desc: 'Bot & online PvP arena', tip: 'Goldfish solo, battle 1–3 AI bots, or join an online PvP room with real mana rules and combat.', icon: Play },
  { id: 'tradelist', label: 'Trade List', short: 'Trade', desc: 'Shareable trade binders', tip: 'Bundle tradable binder cards into a clean read-only link you can share with friends or shops.', icon: Share2 },
  { id: 'buylist', label: 'Buy List', short: 'Buy', desc: 'Missing cards & prices', tip: 'See every missing card across decks plus your wishlist with illustrative vendor comparisons.', icon: ShoppingBag },
  { id: 'community', label: 'Community', short: 'Social', desc: 'Friends, chat & trades', tip: 'Add friends by email or Friend ID, share decks in a feed, message directly, and trade cards.', icon: Users },
];

const MOBILE_PRIMARY_IDS = new Set(['overview', 'collection', 'scanner', 'decks']);
const MOBILE_PRIMARY_ITEMS = NAV_ITEMS.filter((item) => MOBILE_PRIMARY_IDS.has(item.id));
const MOBILE_MORE_ITEMS = NAV_ITEMS.filter((item) => !MOBILE_PRIMARY_IDS.has(item.id));

export default function App() {
  const deviceId = useMemo(() => getDeviceId(), []);
  const [accounts, setAccounts] = useState(() => loadAccounts());
  const [activeAccountId, setActiveAcctId] = useState(() => getActiveAccountId());
  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === activeAccountId) || accounts[0],
    [accounts, activeAccountId]
  );
  const [firebaseConfig, setFirebaseConfig] = useState(() => getFirebaseConfig());
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [authReady, setAuthReady] = useState(() => !getFirebaseConfig());
  const [guestEntered, setGuestEntered] = useState(() => {
    try {
      return localStorage.getItem('vellum_guest_entered') === '1';
    } catch {
      return false;
    }
  });
  const [accountInitialTab, setAccountInitialTab] = useState('signin');
  const [firebaseBusy, setFirebaseBusy] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState('idle'); // 'idle' | 'syncing' | 'synced' | 'error'
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [autoCloudSync, setAutoCloudSync] = useState(() => {
    try {
      return localStorage.getItem('vellum_auto_sync') !== '0';
    } catch {
      return true;
    }
  });
  const [onboardingPrompt, setOnboardingPrompt] = useState(null); // { user }
  const [showSignInBanner, setShowSignInBanner] = useState(() => {
    try {
      return sessionStorage.getItem('vellum_hide_signin_banner') !== '1';
    } catch {
      return true;
    }
  });
  const cloudHydratedUidRef = React.useRef(null);
  const checkedCloudUidRef = React.useRef(null);
  const appliedTransferIdsRef = React.useRef(new Set());
  const [friendships, setFriendships] = useState([]);
  const [tradeProposals, setTradeProposals] = useState([]);
  const [communityInitialTab, setCommunityInitialTab] = useState('feed');
  const [communityPostDraft, setCommunityPostDraft] = useState(null);
  const [communityFriendLookup, setCommunityFriendLookup] = useState(() => {
    const m = window.location.hash.match(/^#friend=([A-Za-z0-9@._%-]{3,120})$/);
    if (!m) return '';
    try { return decodeURIComponent(m[1]); } catch { return m[1]; }
  });
  const tradeSnapshotsRef = React.useRef(new Map());
  const [tradeHistory, setTradeHistory] = useState(() => {
    try {
      const raw = localStorage.getItem('vellum_trade_history_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const initial = useMemo(() => loadAccountVault(activeAccountId) || loadPersistedState(), []);
  const initialShared = useMemo(() => decodeTradePayload(window.location.hash), []);
  const initialCatalogSlug = useMemo(() => parseCatalogHash(window.location.hash), []);
  const initialSharedDeck = useMemo(() => decodeDeckPayload(window.location.hash), []);
  const hasDirectEntryHash = useMemo(() => {
    const h = window.location.hash;
    return Boolean(
      initialCatalogSlug ||
      parseInviteHash(h) ||
      h.startsWith('#friend=') ||
      ['#scan', '#brew', '#collection', '#atlas', '#account', '#community'].includes(h)
    );
  }, [initialCatalogSlug]);
  const initialRoute = useMemo(() => {
    if (initialCatalogSlug || initialShared) return 'tradelist';
    if (initialSharedDeck) return 'decks';
    const h = window.location.hash;
    if (parseInviteHash(h)) return 'playtest';
    if (h.startsWith('#friend=') || h === '#community') return 'community';
    if (h === '#scan') return 'scanner';
    if (h === '#brew') return 'smartbrew';
    if (h === '#collection') return 'collection';
    if (h === '#atlas') return 'atlas';
    if (h === '#account') return 'account';
    if (initial?.lastView && (NAV_ITEMS.some((n) => n.id === initial.lastView) || initial.lastView === 'account')) {
      return initial.lastView;
    }
    return 'overview';
  }, [initialCatalogSlug, initialShared, initialSharedDeck, initial]);

  const [view, setView] = useState(initialRoute);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [installPromptEvent, setInstallPromptEvent] = useState(null);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [isInstalled, setIsInstalled] = useState(
    () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator?.standalone === true
  );
  const [sharedTrade, setSharedTrade] = useState(initialShared);
  const [sharedCatalogSlug, setSharedCatalogSlug] = useState(initialCatalogSlug);
  const [sharedCatalog, setSharedCatalog] = useState(null);
  const [sharedCatalogStatus, setSharedCatalogStatus] = useState(initialCatalogSlug ? 'loading' : 'idle');
  const [sharedDeck, setSharedDeck] = useState(initialSharedDeck);
  const [printPrefs, setPrintPrefs] = useState(initial?.printPrefs ?? {});
  const [tradeCatalogs, setTradeCatalogs] = useState(initial?.tradeCatalogs ?? []);
  const [darkMode, setDarkMode] = useState(initial?.darkMode ?? false);
  const [currency, setCurrency] = useState(initial?.currency ?? 'USD');
  const [binders, setBinders] = useState(initial?.binders ?? INITIAL_BINDERS);
  const [collection, setCollection] = useState(initial?.collection ?? INITIAL_COLLECTION);
  const [decks, setDecks] = useState(initial?.decks ?? INITIAL_DECKS);
  const [wishlist, setWishlist] = useState(initial?.wishlist ?? INITIAL_WISHLIST);
  const [atlasPool, setAtlasPool] = useState(initial?.atlasPool ?? []);
  const [atlasDecks, setAtlasDecks] = useState(initial?.atlasDecks ?? []);
  const [atlasLoadedState, setAtlasLoadedState] = useState(initial?.atlasLoadedState ?? {});
  const [atlasPlaytestDeck, setAtlasPlaytestDeck] = useState(null);
  const [customCatalog, setCustomCatalog] = useState(initial?.customCatalog ?? {});

  const [scryfallCache, setScryfallCache] = useState(() => loadScryfallCache());
  const [syncState, setSyncState] = useState('syncing'); // 'syncing' | 'ready' | 'offline'
  const [pricesUpdatedAt, setPricesUpdatedAt] = useState(() => loadLastPricesSyncedAt());

  const [activeDeckId, setActiveDeckId] = useState(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setMobileMoreOpen(false);
  }, [view, activeDeckId]);

  useEffect(() => {
    if (!showInstallModal) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setShowInstallModal(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showInstallModal]);

  useEffect(() => {
    if (!mobileMoreOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setMobileMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMoreOpen]);
  const [lastAddedDeckCard, setLastAddedDeckCard] = useState(null);
  const [playtestDeckId, setPlaytestDeckId] = useState(INITIAL_DECKS[0].id);
  const [inCombatMode, setInCombatMode] = useState(false);
  const [buyListScope, setBuyListScope] = useState('all');

  const [inspectingCard, setInspectingCard] = useState(null);
  const [addModal, setAddModal] = useState({ open: false, mode: 'collection', deckId: null });
  const [createDeckOpen, setCreateDeckOpen] = useState(false);
  const [importExportModal, setImportExportModal] = useState({
    open: false,
    target: 'collection',
    tab: 'import',
    deckId: null,
    exportEntries: null,
    exportLabel: null,
  });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const [hasUnreadUpdates, setHasUnreadUpdates] = useState(() => {
    try {
      return localStorage.getItem('vellum_seen_version_v1') !== APP_VERSION;
    } catch {
      return false;
    }
  });
  const openUpdates = useCallback(() => {
    setUpdatesOpen(true);
    setHasUnreadUpdates(false);
    try {
      localStorage.setItem('vellum_seen_version_v1', APP_VERSION);
    } catch {
      // ignore storage errors
    }
  }, []);
  const [toast, setToast] = useState(null);

  const notify = useCallback((message) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  // Silently wake the online PvP + Neural TTS relay as soon as Playtest opens
  useEffect(() => {
    if (view !== 'playtest') return;
    const base = getRelayBaseUrl();
    if (!base) return;
    fetch(`${base}/health`).catch(() => {});
  }, [view]);

  // Apply light/dark theme class on root
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Lock body scroll only while full-screen Combat Mode is active (prevents iOS standalone PWA blank offset)
  useEffect(() => {
    if (view === 'playtest' && inCombatMode) {
      document.body.style.overflow = 'hidden';
      window.scrollTo(0, 0);
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [view, inCombatMode]);

  // Recover from IndexedDB mirror if localStorage was empty/evicted on startup
  const idbCheckedRef = React.useRef(false);
  useEffect(() => {
    if (idbCheckedRef.current) return;
    idbCheckedRef.current = true;
    if (loadAccountVault(activeAccountId)) return;
    loadAccountVaultFromIdb(activeAccountId)
      .then((mirrored) => {
        if (!mirrored || cloudHydratedUidRef.current) return;
        if (Array.isArray(mirrored.binders) && mirrored.binders.length) setBinders(mirrored.binders);
        if (Array.isArray(mirrored.collection)) setCollection(mirrored.collection);
        if (Array.isArray(mirrored.decks)) setDecks(mirrored.decks);
        if (Array.isArray(mirrored.wishlist)) setWishlist(mirrored.wishlist);
        if (Array.isArray(mirrored.atlasPool)) setAtlasPool(mirrored.atlasPool);
        if (Array.isArray(mirrored.atlasDecks)) setAtlasDecks(mirrored.atlasDecks);
        if (mirrored.atlasLoadedState && typeof mirrored.atlasLoadedState === 'object') setAtlasLoadedState(mirrored.atlasLoadedState);
        if (mirrored.printPrefs && typeof mirrored.printPrefs === 'object') setPrintPrefs(mirrored.printPrefs);
        if (Array.isArray(mirrored.tradeCatalogs)) setTradeCatalogs(mirrored.tradeCatalogs);
        if (mirrored.customCatalog && typeof mirrored.customCatalog === 'object') setCustomCatalog(mirrored.customCatalog);
      })
      .catch(() => {});
  }, [activeAccountId]);

  // Expose active currency for instant formatter switching
  useEffect(() => {
    window.__SIGIL_CURRENCY = currency;
  }, [currency]);

  // Persist user vault state scoped to the active local account (+ IndexedDB mirror & quota alert)
  useEffect(() => {
    const res = saveAccountVault(activeAccountId, {
      darkMode,
      currency,
      binders,
      collection,
      decks,
      wishlist,
      atlasPool,
      atlasDecks,
      atlasLoadedState,
      printPrefs,
      tradeCatalogs,
      customCatalog,
      lastView: view,
    });
    if (res?.quotaExceeded) {
      notify('Local storage full — export a Vault Backup (.json) from Accounts to avoid losing changes!');
    }
  }, [activeAccountId, darkMode, currency, binders, collection, decks, wishlist, atlasPool, atlasDecks, atlasLoadedState, printPrefs, tradeCatalogs, customCatalog, view]);

  // Subscribe to Firebase Spark auth state + complete mobile redirect sign-in
  useEffect(() => {
    let unsub = () => {};
    let alive = true;
    const readyTimer = setTimeout(() => {
      if (alive) setAuthReady(true);
    }, 1200);
    completeGoogleRedirectFirebase().catch(() => {});
    subscribeFirebaseAuth((u) => {
      if (!alive) return;
      clearTimeout(readyTimer);
      setFirebaseUser(u);
      setAuthReady(true);
      if (!u) {
        cloudHydratedUidRef.current = null;
        checkedCloudUidRef.current = null;
        setCloudSyncStatus('idle');
        setOnboardingPrompt(null);
      }
    })
      .then((fn) => {
        if (alive && typeof fn === 'function') unsub = fn;
        else if (typeof fn === 'function') fn();
      })
      .catch(() => {
        if (alive) {
          setFirebaseUser(null);
          setAuthReady(true);
        }
      });
    return () => {
      alive = false;
      clearTimeout(readyTimer);
      unsub();
    };
  }, [firebaseConfig?.projectId]);

  const applyCloudDataToState = useCallback((data) => {
    if (!data) return;
    if (Array.isArray(data.binders) && data.binders.length) setBinders(data.binders);
    if (Array.isArray(data.collection)) setCollection(data.collection);
    if (Array.isArray(data.decks)) {
      setDecks(data.decks);
      if (data.decks[0]?.id) setPlaytestDeckId(data.decks[0].id);
    }
    if (Array.isArray(data.wishlist)) setWishlist(data.wishlist);
    if (Array.isArray(data.atlasPool)) setAtlasPool(data.atlasPool);
    if (Array.isArray(data.atlasDecks)) setAtlasDecks(data.atlasDecks);
    if (data.atlasLoadedState && typeof data.atlasLoadedState === 'object') {
      setAtlasLoadedState(data.atlasLoadedState);
    }
    if (data.printPrefs && typeof data.printPrefs === 'object') {
      setPrintPrefs(data.printPrefs);
      // Politely re-hydrate selected alt-art/showcase printings in small batches from Scryfall
      const pairs = Object.entries(data.printPrefs).filter(
        ([name, pref]) => name && pref?.set && pref?.collectorNumber
      );
      if (pairs.length > 0) {
        (async () => {
          const updates = [];
          for (let i = 0; i < Math.min(pairs.length, 40); i += 4) {
            const batch = pairs.slice(i, i + 4);
            const res = await Promise.all(
              batch.map(([, pref]) => fetchCardPrintBySet(pref.set, pref.collectorNumber))
            );
            for (const c of res) {
              if (c?.name) updates.push(c);
            }
            if (i + 4 < pairs.length) await new Promise((r) => setTimeout(r, 120));
          }
          if (updates.length) {
            setCustomCatalog((prev) => {
              const next = { ...prev };
              for (const c of updates) next[c.name] = c;
              return next;
            });
            setScryfallCache((prev) => {
              const next = { ...prev };
              for (const c of updates) next[c.name] = c;
              return next;
            });
          }
        })();
      }
    }
    if (Array.isArray(data.tradeCatalogs)) setTradeCatalogs(data.tradeCatalogs);
    if (typeof data.darkMode === 'boolean') setDarkMode(data.darkMode);
    if (data.currency === 'USD' || data.currency === 'EUR') setCurrency(data.currency);
    if (data.updatedAt) setLastSyncedAt(data.updatedAt);
  }, []);

  // Lightweight inbox listeners for Community pending requests & trade proposals
  useEffect(() => {
    if (!firebaseUser?.uid) {
      setFriendships([]);
      setTradeProposals([]);
      return;
    }
    let unsubF = () => {};
    let unsubP = () => {};
    let alive = true;
    subscribeMyFriendships(firebaseUser.uid, (list) => {
      if (alive) setFriendships(list);
    })
      .then((fn) => {
        if (alive && typeof fn === 'function') unsubF = fn;
        else if (typeof fn === 'function') fn();
      })
      .catch(() => {});
    subscribeMyTradeProposals(firebaseUser.uid, (list) => {
      if (alive) setTradeProposals(list);
    })
      .then((fn) => {
        if (alive && typeof fn === 'function') unsubP = fn;
        else if (typeof fn === 'function') fn();
      })
      .catch(() => {});
    return () => {
      alive = false;
      unsubF();
      unsubP();
    };
  }, [firebaseUser?.uid]);

  // Persist compact trade history audit log (snapshots live in memory to avoid 5 MB quota blowout)
  useEffect(() => {
    try {
      const compact = tradeHistory.slice(0, 15).map(({ snapshot: _s, ...rest }) => {
        void _s;
        return rest;
      });
      localStorage.setItem('vellum_trade_history_v1', JSON.stringify(compact));
    } catch {
      // ignore
    }
  }, [tradeHistory]);

  // Auto-apply completed two-phase trade transfers once per proposal (strictly inside own vault & after cloud hydration!)
  useEffect(() => {
    if (!firebaseUser?.uid || cloudHydratedUidRef.current !== firebaseUser.uid || !tradeProposals.length) return;
    const myUid = firebaseUser.uid;
    const existingIds = new Set(tradeHistory.map((h) => h.proposalId));
    for (const p of tradeProposals) {
      if (p.status !== 'completed') continue;
      const isSender = p.fromUid === myUid;
      const appliedKey = isSender ? 'fromApplied' : 'toApplied';
      if (p[appliedKey] || appliedTransferIdsRef.current.has(p.id) || existingIds.has(p.id)) continue;

      appliedTransferIdsRef.current.add(p.id);
      const routing = (isSender ? p.fromRouting : p.toRouting) || {
        sendFrom: 'collection',
        deckEmptyAction: 'missing',
        receiveTo: 'collection',
      };
      const giveCards = isSender ? p.offerCards || [] : p.requestCards || [];
      const receiveCards = isSender ? p.requestCards || [] : p.offerCards || [];
      tradeSnapshotsRef.current.set(p.id, { collection, decks, binders, atlasPool, atlasDecks });
      const res = applyTradeTransferToVault({
        collection,
        decks,
        binders,
        atlasPool,
        atlasDecks,
        giveCards,
        receiveCards,
        sendFrom: routing.sendFrom,
        deckEmptyAction: routing.deckEmptyAction,
        receiveTo: routing.receiveTo,
        proposalId: p.id,
      });
      setCollection(res.collection);
      setDecks(res.decks);
      setBinders(res.binders);
      setAtlasPool(res.atlasPool);
      setAtlasDecks(res.atlasDecks);
      setTradeHistory((prev) => [
        {
          proposalId: p.id,
          counterparty: isSender ? p.toName : p.fromName,
          gaveCount: giveCards.reduce((s, c) => s + (Number(c.q) || 1), 0),
          receivedCount: receiveCards.reduce((s, c) => s + (Number(c.q) || 1), 0),
          appliedAt: new Date().toISOString(),
          canUndo: true,
        },
        ...prev,
      ]);
      updateTradeProposal(p.id, { [appliedKey]: true }).catch((err) => {
        notify(`Trade synced locally, but cloud flag failed: ${err?.message || 'retrying on reload'}`);
      });
      notify(
        res.warnings?.length
          ? `Trade synced! Note: ${res.warnings[0]}`
          : `Trade completed — moved cards with ${isSender ? p.toName : p.fromName}!`
      );
      break; // apply one per tick cleanly
    }
  }, [firebaseUser?.uid, tradeProposals, tradeHistory, collection, decks, binders, atlasPool, atlasDecks, notify]);

  const handleUndoTrade = useCallback(
    (proposalId) => {
      const snap = tradeSnapshotsRef.current.get(proposalId);
      const entry = tradeHistory.find((h) => h.proposalId === proposalId);
      const restored = snap || entry?.snapshot;
      if (!restored) {
        notify('Undo is only available during the current session after a trade completes.');
        return;
      }
      setCollection(restored.collection);
      setDecks(restored.decks);
      setBinders(restored.binders);
      setAtlasPool(restored.atlasPool);
      setAtlasDecks(restored.atlasDecks);
      tradeSnapshotsRef.current.delete(proposalId);
      setTradeHistory((prev) => prev.map((h) => (h.proposalId === proposalId ? { ...h, snapshot: null, canUndo: false } : h)));
      notify('Reverted vault changes from that trade.');
    },
    [tradeHistory, notify]
  );

  const communityBadgeCount = useMemo(() => {
    if (!firebaseUser?.uid) return 0;
    const reqs = friendships.filter((f) => f.status === 'pending' && f.toUid === firebaseUser.uid).length;
    const props = tradeProposals.filter((p) => {
      const lastActor = p.lastActionBy || p.fromUid;
      return (
        ((p.status === 'pending' || p.status === 'countered') && lastActor !== firebaseUser.uid) ||
        (p.status === 'accepted' &&
          ((p.fromUid === firebaseUser.uid && !p.fromConfirmed) || (p.toUid === firebaseUser.uid && !p.toConfirmed)))
      );
    }).length;
    return reqs + props;
  }, [firebaseUser?.uid, friendships, tradeProposals]);

  // Hydrate cloud vault automatically once per signed-in UID (covers reloads & Google redirect sign-in!)
  useEffect(() => {
    if (!firebaseUser || checkedCloudUidRef.current === firebaseUser.uid) return;
    checkedCloudUidRef.current = firebaseUser.uid;
    pullVaultFromFirestore(firebaseUser.uid)
      .then((data) => {
        if (!data) {
          setOnboardingPrompt({ user: firebaseUser });
          setCloudSyncStatus('idle');
        } else {
          applyCloudDataToState(data);
          cloudHydratedUidRef.current = firebaseUser.uid;
          setLastSyncedAt(data.updatedAt || null);
          setCloudSyncStatus('synced');
        }
      })
      .catch(() => {
        setCloudSyncStatus('error');
      });
  }, [firebaseUser, applyCloudDataToState]);

  // Debounced auto-sync to Firestore ONLY after cloud hydration/onboarding choice completed
  useEffect(() => {
    if (!firebaseUser || !autoCloudSync || cloudHydratedUidRef.current !== firebaseUser.uid) return;
    const t = setTimeout(async () => {
      setCloudSyncStatus('syncing');
      try {
        const ts = await pushVaultToFirestore(firebaseUser.uid, {
          darkMode,
          currency,
          binders,
          collection,
          decks,
          wishlist,
          atlasPool,
          atlasDecks,
          atlasLoadedState,
          printPrefs,
          tradeCatalogs,
          profile: {
            displayName: firebaseUser.displayName,
            email: firebaseUser.email,
          },
        });
        setLastSyncedAt(ts);
        setCloudSyncStatus('synced');
      } catch {
        setCloudSyncStatus('error');
      }
    }, 1800);
    return () => clearTimeout(t);
  }, [
    firebaseUser,
    autoCloudSync,
    darkMode,
    currency,
    binders,
    collection,
    decks,
    wishlist,
    atlasPool,
    atlasDecks,
    atlasLoadedState,
    printPrefs,
    tradeCatalogs,
  ]);

  const handleToggleAutoSync = (enabled) => {
    setAutoCloudSync(enabled);
    try {
      localStorage.setItem('vellum_auto_sync', enabled ? '1' : '0');
    } catch {
      // ignore
    }
    notify(enabled ? 'Cloud auto-sync enabled' : 'Cloud auto-sync paused');
  };

  const handleConfigureFirebase = (cfg) => {
    const clean = saveFirebaseConfig(cfg);
    setFirebaseConfig(clean);
    notify(`Connected Firebase project "${clean.projectId}" (Spark Free Tier)`);
  };

  const handleDisconnectFirebase = async () => {
    try {
      await signOutFirebase();
    } catch {
      // ignore
    }
    clearFirebaseConfig();
    setFirebaseUser(null);
    setFirebaseConfig(null);
    notify('Disconnected Firebase config — back to local device vault.');
  };

  const handleGoogleSignIn = async () => {
    setFirebaseBusy(true);
    try {
      const user = await signInWithGoogleFirebase();
      if (!user) return; // redirect flow triggered
      const label = user.displayName || user.email || 'Planeswalker';
      checkedCloudUidRef.current = user.uid;
      try {
        const existing = await pullVaultFromFirestore(user.uid);
        if (existing) {
          applyCloudDataToState(existing);
          cloudHydratedUidRef.current = user.uid;
          setCloudSyncStatus('synced');
          notify(`Welcome back, ${label}! Synced your cloud vault (${existing.collection?.length || 0} entries, ${existing.decks?.length || 0} decks).`);
        } else {
          setOnboardingPrompt({ user });
          notify(`Welcome, ${label}! Choose whether to start fresh or keep starter samples.`);
        }
      } catch {
        notify(`Signed in as ${label} via Google`);
      }
    } finally {
      setFirebaseBusy(false);
    }
  };

  const handleEmailSignIn = async (email, password, createNew, displayName = '') => {
    setFirebaseBusy(true);
    try {
      const user = await signInWithEmailFirebase(email, password, createNew, displayName);
      if (!user) return;
      checkedCloudUidRef.current = user.uid;
      if (createNew) {
        setOnboardingPrompt({ user });
        notify(`Account created! Verification email sent to ${user.email}.`);
      } else {
        const existing = await pullVaultFromFirestore(user.uid);
        if (existing) {
          applyCloudDataToState(existing);
          cloudHydratedUidRef.current = user.uid;
          setCloudSyncStatus('synced');
          notify(`Welcome back, ${user.displayName}! Cloud vault loaded.`);
        } else {
          setOnboardingPrompt({ user });
          notify(`Signed in as ${user.displayName}`);
        }
      }
    } finally {
      setFirebaseBusy(false);
    }
  };

  const handlePasswordReset = async (email) => {
    setFirebaseBusy(true);
    try {
      await sendPasswordResetFirebase(email);
    } finally {
      setFirebaseBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setFirebaseBusy(true);
    try {
      await resendVerificationEmailFirebase();
    } finally {
      setFirebaseBusy(false);
    }
  };

  const handleUpdateCloudProfile = async ({ displayName }) => {
    setFirebaseBusy(true);
    try {
      const updated = await updateCloudProfileFirebase({ displayName });
      setFirebaseUser(updated);
      notify(`Updated display name to "${updated.displayName}"`);
    } finally {
      setFirebaseBusy(false);
    }
  };

  const handleStartFreshVault = useCallback(
    async (pushImmediately = false) => {
      const emptyBinders = [
        { id: `binder-main-${Date.now()}`, name: 'Main Case', description: 'Personal cards & binders', color: '#d8a962', tradable: false },
      ];
      setBinders(emptyBinders);
      setCollection([]);
      setDecks([]);
      setWishlist([]);
      setAtlasPool([]);
      setAtlasDecks([]);
      setAtlasLoadedState({});
      setPrintPrefs({});
      setTradeCatalogs([]);
      setCustomCatalog({});
      setActiveDeckId(null);
      setOnboardingPrompt(null);
      if (firebaseUser) {
        cloudHydratedUidRef.current = firebaseUser.uid;
        if (pushImmediately) {
          setCloudSyncStatus('syncing');
          try {
            const ts = await pushVaultToFirestore(firebaseUser.uid, {
              darkMode,
              currency,
              binders: emptyBinders,
              collection: [],
              decks: [],
              wishlist: [],
              atlasPool: [],
              atlasDecks: [],
              atlasLoadedState: {},
              tradeCatalogs: [],
              profile: { displayName: firebaseUser.displayName, email: firebaseUser.email },
            });
            setLastSyncedAt(ts);
            setCloudSyncStatus('synced');
          } catch {
            setCloudSyncStatus('error');
          }
        }
      }
      notify('Ready! Fresh empty vault created with Main Case binder.');
    },
    [firebaseUser, darkMode, currency, notify]
  );

  const handleKeepSamplesForNewUser = async () => {
    setOnboardingPrompt(null);
    if (!firebaseUser) return;
    cloudHydratedUidRef.current = firebaseUser.uid;
    await handlePushCloudVault();
  };

  const handleCloudSignOut = async () => {
    setFirebaseBusy(true);
    try {
      await signOutFirebase();
      cloudHydratedUidRef.current = null;
      checkedCloudUidRef.current = null;
      setCloudSyncStatus('idle');
      setGuestEntered(false);
      try {
        localStorage.removeItem('vellum_guest_entered');
      } catch {
        // ignore
      }
      setView('overview');
      notify('Signed out of Vellum Cloud');
    } finally {
      setFirebaseBusy(false);
    }
  };

  const handleDeleteCloudAccount = async () => {
    setFirebaseBusy(true);
    try {
      await deleteCloudAccountAndVault();
      cloudHydratedUidRef.current = null;
      checkedCloudUidRef.current = null;
      setFirebaseUser(null);
      setCloudSyncStatus('idle');
      notify('Deleted cloud account & Firestore vault (local vault kept intact).');
    } finally {
      setFirebaseBusy(false);
    }
  };

  const handlePushCloudVault = async () => {
    if (!firebaseUser) return;
    setFirebaseBusy(true);
    setCloudSyncStatus('syncing');
    try {
      const ts = await pushVaultToFirestore(firebaseUser.uid, {
        darkMode,
        currency,
        binders,
        collection,
        decks,
        wishlist,
        atlasPool,
        atlasDecks,
        atlasLoadedState,
        printPrefs,
        tradeCatalogs,
        profile: {
          displayName: firebaseUser.displayName,
          email: firebaseUser.email,
        },
      });
      cloudHydratedUidRef.current = firebaseUser.uid;
      setLastSyncedAt(ts);
      setCloudSyncStatus('synced');
      notify(`Synced vault to cloud (${collection.length} entries, ${decks.length} decks)`);
    } catch (err) {
      setCloudSyncStatus('error');
      notify(err?.message || 'Cloud sync failed — check firestore.rules & Spark quota.');
    } finally {
      setFirebaseBusy(false);
    }
  };

  const handlePullCloudVault = async () => {
    if (!firebaseUser) return;
    setFirebaseBusy(true);
    setCloudSyncStatus('syncing');
    try {
      const data = await pullVaultFromFirestore(firebaseUser.uid);
      if (!data) {
        setOnboardingPrompt({ user: firebaseUser });
        setCloudSyncStatus('idle');
        notify('No cloud vault saved yet — choose Start Fresh or Keep Starter Samples.');
        return;
      }
      applyCloudDataToState(data);
      cloudHydratedUidRef.current = firebaseUser.uid;
      setCloudSyncStatus('synced');
      notify(`Pulled cloud vault (${data.collection?.length || 0} entries, ${data.decks?.length || 0} decks)`);
    } catch (err) {
      setCloudSyncStatus('error');
      notify(err?.message || 'Cloud pull failed.');
    } finally {
      setFirebaseBusy(false);
    }
  };

  const handleExportVaultBackup = () => {
    const backup = buildVaultBackup(activeAccount, {
      collection,
      binders,
      decks,
      wishlist,
      atlasPool,
      atlasDecks,
      atlasLoadedState,
      printPrefs,
      tradeCatalogs,
      customCatalog,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    const safeName = (activeAccount?.name || 'player').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadTextFile(
      `vellum-vault-${safeName}-${stamp}.json`,
      JSON.stringify(backup, null, 2),
      'application/json;charset=utf-8'
    );
    notify(`Exported full vault backup (${collection.length} entries, ${decks.length} decks, ${atlasDecks.length} Atlas decks)`);
  };

  const handleRestoreVaultBackup = (jsonText) => {
    const res = parseVaultBackup(jsonText);
    if (!res.ok) {
      notify(res.error || 'Invalid backup file.');
      return;
    }
    const {
      collection: col,
      binders: bnd,
      decks: dks,
      wishlist: wl,
      atlasPool: ap,
      atlasDecks: ad,
      atlasLoadedState: als,
      printPrefs: pp,
      tradeCatalogs: tc,
      customCatalog: cat,
    } = res.data;
    if (bnd.length) setBinders(bnd);
    setCollection(col);
    setDecks(dks);
    setWishlist(wl);
    setAtlasPool(ap || []);
    setAtlasDecks(ad || []);
    setAtlasLoadedState(als || {});
    if (pp && typeof pp === 'object') setPrintPrefs(pp);
    if (Array.isArray(tc)) setTradeCatalogs(tc);
    setCustomCatalog((prev) => ({ ...prev, ...cat }));
    if (dks[0]?.id) setPlaytestDeckId(dks[0].id);
    notify(`Restored vault backup (${col.length} entries, ${dks.length} decks, ${(ad || []).length} Atlas decks)`);
  };

  const loadVaultIntoState = useCallback((acctId, isBrandNew = false) => {
    const saved = loadAccountVault(acctId);
    setBuyListScope('all');
    setInspectingCard(null);
    setSharedDeck(null);
    setSharedTrade(null);
    setAtlasPlaytestDeck(null);
    setActiveDeckId(null);
    if (saved) {
      setBinders(saved.binders ?? INITIAL_BINDERS);
      setCollection(saved.collection ?? []);
      setDecks(saved.decks ?? []);
      setWishlist(saved.wishlist ?? []);
      setAtlasPool(saved.atlasPool ?? []);
      setAtlasDecks(saved.atlasDecks ?? []);
      setAtlasLoadedState(saved.atlasLoadedState ?? {});
      setPrintPrefs(saved.printPrefs ?? {});
      setTradeCatalogs(Array.isArray(saved.tradeCatalogs) ? saved.tradeCatalogs : []);
      setCustomCatalog(saved.customCatalog ?? {});
      setPlaytestDeckId(saved.decks?.[0]?.id || null);
    } else {
      setBinders(
        isBrandNew
          ? [{ id: `binder-${Date.now()}`, name: 'Staples', description: 'Personal vault', color: '#2864a8', tradable: false }]
          : INITIAL_BINDERS
      );
      setCollection([]);
      setDecks([]);
      setWishlist([]);
      setAtlasPool([]);
      setAtlasDecks([]);
      setAtlasLoadedState({});
      setPrintPrefs({});
      setTradeCatalogs([]);
      setCustomCatalog({});
      setPlaytestDeckId(null);
    }
  }, []);

  const handleSwitchAccount = useCallback(
    (nextId) => {
      setActiveAccountId(nextId);
      setActiveAcctId(nextId);
      loadVaultIntoState(nextId, false);
      const target = accounts.find((a) => a.id === nextId);
      notify(`Switched to ${target?.name || 'account'}`);
    },
    [accounts, loadVaultIntoState, notify]
  );

  const handleCreateLocalAccount = useCallback(
    ({ name, email, provider }) => {
      const { account, accounts: nextList } = createLocalAccount({ name, email, provider });
      setAccounts(nextList);
      setActiveAcctId(account.id);
      loadVaultIntoState(account.id, true);
      notify(`Created isolated local vault for "${account.name}"`);
    },
    [loadVaultIntoState, notify]
  );

  const handleRenameLocalAccount = useCallback((id, nextName) => {
    const nextList = renameAccount(id, nextName);
    setAccounts(nextList);
  }, []);

  // Fetch live public catalog from Firestore when visiting #catalog=<slug>
  useEffect(() => {
    if (!sharedCatalogSlug) {
      setSharedCatalog(null);
      setSharedCatalogStatus('idle');
      return;
    }
    let alive = true;
    setSharedCatalogStatus('loading');
    setSharedCatalog(null);
    fetchPublicCatalog(sharedCatalogSlug)
      .then((cat) => {
        if (!alive) return;
        if (cat && (cat.isPublic || cat.ownerUid === firebaseUser?.uid)) {
          setSharedCatalog(cat);
          setSharedCatalogStatus('ready');
        } else {
          setSharedCatalogStatus('missing');
        }
      })
      .catch((err) => {
        if (!alive) return;
        if (err?.code === 'permission-denied') {
          setSharedCatalogStatus('missing');
        } else {
          setSharedCatalogStatus('error');
        }
      });
    return () => {
      alive = false;
    };
  }, [sharedCatalogSlug, firebaseUser?.uid]);

  // React to share & deep-link hashes dynamically
  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash;
      const catalogSlug = parseCatalogHash(h);
      if (catalogSlug) {
        setSharedCatalogSlug(catalogSlug);
        setSharedTrade(null);
        return;
      }
      const decoded = decodeTradePayload(h);
      if (decoded) {
        setSharedCatalogSlug(null);
        setSharedCatalog(null);
        setSharedCatalogStatus('idle');
        setSharedTrade(decoded);
        setView('tradelist');
        return;
      }
      const deckPayload = decodeDeckPayload(h);
      if (deckPayload) {
        setSharedDeck(deckPayload);
        setView('decks');
        return;
      }
      if (parseInviteHash(h)) {
        setView('playtest');
        return;
      }
      const friendMatch = h.match(/^#friend=([A-Za-z0-9@._%-]{3,120})$/);
      if (friendMatch) {
        try { setCommunityFriendLookup(decodeURIComponent(friendMatch[1])); } catch { setCommunityFriendLookup(friendMatch[1]); }
        setCommunityInitialTab('friends');
        setView('community');
        return;
      }
      const hashRoutes = {
        '#community': 'community',
        '#scan': 'scanner',
        '#brew': 'smartbrew',
        '#collection': 'collection',
        '#atlas': 'atlas',
        '#account': 'account',
      };
      if (hashRoutes[h]) setView(hashRoutes[h]);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Capture browser PWA install prompt (Chrome/Edge/Android)
  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setInstallPromptEvent(null);
      notify('Vellum Deck Studio installed to your device');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [notify]);

  const handleInstallClick = async () => {
    if (installPromptEvent) {
      installPromptEvent.prompt();
      const choice = await installPromptEvent.userChoice;
      if (choice?.outcome === 'accepted') {
        setIsInstalled(true);
        setInstallPromptEvent(null);
      }
    } else {
      setShowInstallModal(true);
    }
  };

  // Keyboard shortcut: Cmd/Ctrl + K
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Build seed lookup map
  const seedMap = useMemo(() => {
    const m = {};
    for (const c of CARD_CATALOG) m[c.name] = c;
    return m;
  }, []);

  // Hydrate missing or >24h-stale cards from Scryfall (preserves chosen prints)
  const scryfallCacheRef = React.useRef(scryfallCache);
  scryfallCacheRef.current = scryfallCache;
  const printPrefsRef = React.useRef(printPrefs);
  printPrefsRef.current = printPrefs;
  const allCardNamesRef = React.useRef([]);
  allCardNamesRef.current = [
    ...CARD_CATALOG.map((c) => c.name),
    ...collection.map((e) => e.name),
    ...wishlist.map((w) => w.name),
    ...decks.flatMap((d) => d.cards.map((c) => c.name)),
    ...atlasPool.map((p) => p.name),
    ...atlasDecks.flatMap((d) => [
      ...(d.coreCards || []).map((c) => c.name),
      ...(d.poolCards || []).map((c) => (typeof c === 'string' ? c : c.name)),
    ]),
  ].filter(Boolean);

  const exactPrintEntriesRef = React.useRef([]);
  exactPrintEntriesRef.current = [
    ...collection.filter((e) => e.set && e.collectorNumber),
    ...decks.flatMap((d) => (d.cards || []).filter((c) => c.set && c.collectorNumber)),
  ];

  const runDailyPriceRefresh = useCallback(async ({ force = false, quiet = true } = {}) => {
    setSyncState('syncing');
    const baseUpdated = await hydrateCardsFromScryfall(
      allCardNamesRef.current,
      scryfallCacheRef.current,
      { force, printPrefs: printPrefsRef.current }
    );
    const updated = exactPrintEntriesRef.current.length > 0
      ? await hydrateExactPrintsFromScryfall(exactPrintEntriesRef.current, baseUpdated, { force })
      : baseUpdated;
    setScryfallCache(updated);
    const anyArt = Object.values(updated).some((v) => v?.imageNormal);
    setSyncState(anyArt ? 'ready' : 'offline');
    const nextTs = loadLastPricesSyncedAt();
    if (nextTs) setPricesUpdatedAt(nextTs);
    if (!quiet) {
      notify(anyArt ? 'Refreshed Scryfall prices (daily sync reset)' : 'Offline — keeping cached prices');
    }
  }, [notify]);

  useEffect(() => {
    runDailyPriceRefresh({ force: false, quiet: true });

    // If tab stays open past 24h, re-check once when returning to the app
    const onVisChange = () => {
      if (document.visibilityState !== 'visible') return;
      const last = loadLastPricesSyncedAt();
      if (!last || Date.now() - last >= PRICE_REFRESH_TTL_MS) {
        runDailyPriceRefresh({ force: false, quiet: true });
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, [runDailyPriceRefresh]);

  const pricesUpdatedLabel = useMemo(() => {
    if (syncState === 'syncing') return 'Syncing prices…';
    if (syncState === 'offline') return 'Offline cache';
    if (!pricesUpdatedAt) return 'Daily sync ready';
    const mins = Math.floor((Date.now() - pricesUpdatedAt) / 60000);
    if (mins < 2) return 'Prices just updated';
    if (mins < 60) return `Prices ${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `Prices ${hrs}h ago`;
    return `Prices ${Math.floor(hrs / 24)}d ago`;
  }, [syncState, pricesUpdatedAt]);

  const getCard = useCallback(
    (name, printHint = null) => {
      const seed = seedMap[name] || customCatalog[name] || {};
      const hintSet = printHint?.set || '';
      const hintCn = printHint?.collectorNumber || '';
      const vKey = hintSet && hintCn ? getPrintVariantKey(name, hintSet, hintCn) : '';
      const liveVariant = vKey ? (scryfallCache[vKey] || customCatalog[vKey] || null) : null;
      const live = liveVariant || scryfallCache[name] || {};
      return {
        name,
        manaCost: live.manaCost ?? seed.manaCost ?? '',
        cmc: live.cmc ?? seed.cmc ?? 0,
        colors: live.colors?.length ? live.colors : seed.colors ?? [],
        colorIdentity: live.colorIdentity?.length ? live.colorIdentity : seed.colorIdentity ?? [],
        typeLine: live.typeLine ?? seed.typeLine ?? 'Card',
        superType: live.superType ?? seed.superType ?? 'Other',
        rarity: live.rarity ?? seed.rarity ?? 'common',
        set: live.set ?? (hintSet || seed.set || 'MTG'),
        setName: live.setName ?? seed.setName ?? '',
        collectorNumber: live.collectorNumber ?? (hintCn || seed.collectorNumber || ''),
        oracleText: live.oracleText ?? seed.oracleText ?? '',
        power: live.power ?? seed.power ?? null,
        toughness: live.toughness ?? seed.toughness ?? null,
        loyalty: live.loyalty ?? seed.loyalty ?? null,
        defense: live.defense ?? seed.defense ?? null,
        usd: live.usd ?? seed.usd ?? 0,
        usdFoil: live.usdFoil ?? seed.usdFoil,
        eur: live.eur ?? seed.eur,
        eurFoil: live.eurFoil ?? seed.eurFoil,
        releasedAt: live.releasedAt ?? seed.releasedAt ?? '',
        borderColor: live.borderColor ?? seed.borderColor ?? 'black',
        frameEffects: live.frameEffects?.length ? live.frameEffects : seed.frameEffects ?? [],
        promoTypes: live.promoTypes?.length ? live.promoTypes : seed.promoTypes ?? [],
        finishes: live.finishes?.length ? live.finishes : seed.finishes ?? [],
        backFace: live.backFace ?? seed.backFace ?? null,
        legalities: { ...(seed.legalities || {}), ...(live.legalities || {}) },
        imageNormal: live.imageNormal ?? null,
        imageSmall: live.imageSmall ?? null,
        imageArtCrop: live.imageArtCrop ?? null,
        artist: live.artist ?? null,
        scryfallUri: live.scryfallUri ?? seed.scryfallUri ?? null,
        purchaseUris: live.purchaseUris ?? seed.purchaseUris ?? null,
      };
    },
    [seedMap, customCatalog, scryfallCache]
  );

  // Owned quantities lookup map
  const ownedMap = useMemo(() => {
    const m = {};
    for (const e of collection) {
      m[e.name] = (m[e.name] || 0) + e.qty;
    }
    return m;
  }, [collection]);

  // Missing cards across all decks (for badges)
  const totalMissingCount = useMemo(() => {
    const need = {};
    for (const d of decks) {
      for (const c of d.cards) {
        if (c.board === 'sideboard' || c.proxy) continue;
        const miss = Math.max(0, c.qty - (ownedMap[c.name] || 0));
        if (miss > 0) need[c.name] = Math.max(need[c.name] || 0, miss);
      }
    }
    return Object.values(need).reduce((a, b) => a + b, 0);
  }, [decks, ownedMap]);

  const combinedCatalog = useMemo(() => {
    const byName = new Map();
    for (const c of CARD_CATALOG) byName.set(c.name, c);
    for (const [k, v] of Object.entries(customCatalog)) byName.set(k, v);
    return [...byName.values()];
  }, [customCatalog]);

  const handleSelectPrint = useCallback((print) => {
    if (!print?.name) return;
    setCustomCatalog((prev) => ({ ...prev, [print.name]: print }));
    setScryfallCache((prev) => ({ ...prev, [print.name]: print }));
    if (print.set && print.collectorNumber) {
      setPrintPrefs((prev) => ({
        ...prev,
        [print.name]: {
          set: String(print.set).toLowerCase(),
          collectorNumber: String(print.collectorNumber),
        },
      }));
    }
  }, []);

  const cacheDiscoveredCards = useCallback((cards) => {
    if (!cards?.length) return;
    setCustomCatalog((prev) => {
      const next = { ...prev };
      for (const c of cards) {
        if (!c?.name) continue;
        next[c.name] = c;
        const vKey = getPrintVariantKey(c.name, c.set, c.collectorNumber);
        if (vKey) next[vKey] = c;
      }
      return next;
    });
    setScryfallCache((prev) => {
      const next = { ...prev };
      for (const c of cards) {
        if (!c?.name) continue;
        next[c.name] = c;
        const vKey = getPrintVariantKey(c.name, c.set, c.collectorNumber);
        if (vKey) next[vKey] = c;
      }
      return next;
    });
  }, []);

  // --- Mutations ---
  const handleAddCollectionEntry = useCallback(
    (name, opts = {}) => {
      const qty = opts.qty || 1;
      const foil = Boolean(opts.foil);
      const condition = opts.condition || 'NM';
      const binder = opts.binder || 'Staples';
      const finish = opts.finish || (foil ? 'foil' : 'nonfoil');
      const setCode = opts.set || '';
      const collectorNumber = opts.collectorNumber || '';
      const treatment = opts.treatment || '';

      setCollection((prev) => {
        const idx = prev.findIndex(
          (e) =>
            e.name === name &&
            e.foil === foil &&
            e.condition === condition &&
            e.binder === binder &&
            (!setCode || !e.set || (e.set === setCode && String(e.collectorNumber || '') === String(collectorNumber)))
        );
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = {
            ...copy[idx],
            qty: copy[idx].qty + qty,
            ...(setCode ? { set: setCode, collectorNumber, finish, treatment } : {}),
          };
          return copy;
        }
        return [
          {
            id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name,
            qty,
            foil,
            finish,
            condition,
            binder,
            ...(setCode ? { set: setCode, collectorNumber, treatment } : {}),
            favorite: false,
            addedAt: new Date().toISOString().slice(0, 10),
          },
          ...prev,
        ];
      });
      notify(`Added ${qty}× ${name} to ${binder}`);
    },
    [notify]
  );

  const handleUpdateCollectionEntry = useCallback((id, patch) => {
    setCollection((prev) =>
      prev.map((e) => (e.id === id ? { ...e, ...patch } : e))
    );
  }, []);

  const handleImportCollectionEntries = useCallback(
    (entries) => {
      if (!entries?.length) return;
      const palette = ['#2864a8', '#6f5a8a', '#c7a24b', '#c44a32', '#7c8087'];

      // Create any new binders referenced in the imported file automatically
      setBinders((prev) => {
        const existingLower = new Set(prev.map((b) => b.name.toLowerCase()));
        const additions = [];
        for (const e of entries) {
          const bName = (e.binder || '').trim();
          if (!bName || existingLower.has(bName.toLowerCase())) continue;
          existingLower.add(bName.toLowerCase());
          additions.push({
            id: `binder-${Date.now()}-${additions.length}`,
            name: bName,
            description: 'Created from import',
            color: palette[(prev.length + additions.length) % palette.length],
            tradable: false,
          });
        }
        return additions.length ? [...prev, ...additions] : prev;
      });

      setCollection((prev) => {
        const next = [...prev];
        for (const e of entries) {
          const qty = Math.max(1, e.qty || 1);
          const finish = e.finish || (e.foil ? 'foil' : 'nonfoil');
          const foil = finish !== 'nonfoil';
          const condition = e.condition || 'NM';
          const binder = e.binder || binders[0]?.name || 'Staples';
          const setCode = e.set ? String(e.set).toUpperCase() : '';
          const collectorNumber = e.collectorNumber ? String(e.collectorNumber) : '';
          const treatment = e.treatment || '';
          const idx = next.findIndex(
            (x) =>
              x.name.toLowerCase() === e.name.toLowerCase() &&
              (x.finish || (x.foil ? 'foil' : 'nonfoil')) === finish &&
              x.condition === condition &&
              (x.binder || '').toLowerCase() === binder.toLowerCase() &&
              (!setCode || !x.set || (String(x.set).toUpperCase() === setCode && String(x.collectorNumber || '') === collectorNumber))
          );
          if (idx >= 0) {
            next[idx] = {
              ...next[idx],
              qty: next[idx].qty + qty,
              ...(setCode ? { set: setCode, collectorNumber, finish, treatment } : {}),
            };
          } else {
            next.unshift({
              id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              name: e.name,
              qty,
              foil,
              finish,
              condition,
              binder,
              ...(setCode ? { set: setCode, collectorNumber, treatment } : {}),
              favorite: false,
              addedAt: new Date().toISOString().slice(0, 10),
            });
          }
        }
        return next;
      });

      const total = entries.reduce((s, e) => s + (e.qty || 1), 0);
      notify(`Imported ${total} ${total === 1 ? 'card' : 'cards'} into Collection`);
    },
    [binders, notify]
  );

  const handleImportDeckEntries = useCallback(
    ({ mode, targetDeckId, name, format, folder, entries, updatedCache }) => {
      if (!entries?.length) return;
      const total = entries.reduce((s, e) => s + (e.qty || 1), 0);

      // Persist every imported exact print variant under its own cache key so different decks
      // never overwrite each other's Moxfield artwork, prices, or store links!
      const variantCards = [];
      const prefsAdditions = {};
      for (const e of entries) {
        const setCode = e.set ? String(e.set).toUpperCase() : '';
        const cn = e.collectorNumber ? String(e.collectorNumber) : '';
        const cardObj = e._card || updatedCache?.[e.name] || null;
        if (cardObj?.imageNormal) variantCards.push(cardObj);
        if (setCode && cn && !prefsAdditions[e.name]) {
          prefsAdditions[e.name] = { set: setCode.toLowerCase(), collectorNumber: cn };
        }
      }
      if (variantCards.length) {
        setScryfallCache((prev) => {
          const next = { ...prev };
          for (const c of variantCards) {
            const vKey = getPrintVariantKey(c.name, c.set, c.collectorNumber);
            if (vKey) next[vKey] = c;
            if (!next[c.name]?.imageNormal) next[c.name] = c;
          }
          return next;
        });
        setCustomCatalog((prev) => {
          const next = { ...prev };
          for (const c of variantCards) {
            const vKey = getPrintVariantKey(c.name, c.set, c.collectorNumber);
            if (vKey) next[vKey] = c;
            if (!next[c.name]) next[c.name] = c;
          }
          return next;
        });
      }
      if (Object.keys(prefsAdditions).length) {
        setPrintPrefs((prev) => {
          const next = { ...prev };
          for (const [k, v] of Object.entries(prefsAdditions)) {
            if (!next[k]) next[k] = v;
          }
          return next;
        });
      }

      const normalizeDeckCard = (e) => {
        const finish = e.finish || (e.foil ? 'foil' : 'nonfoil');
        const foil = finish !== 'nonfoil';
        const setCode = e.set ? String(e.set).toUpperCase() : '';
        const cn = e.collectorNumber ? String(e.collectorNumber) : '';
        return {
          name: e.name,
          qty: Math.max(1, e.qty || 1),
          board: e.board || 'main',
          proxy: Boolean(e.proxy),
          ...(setCode ? { set: setCode, collectorNumber: cn } : {}),
          ...(foil ? { foil: true, finish } : { finish: 'nonfoil' }),
        };
      };

      if (mode === 'existing' && targetDeckId) {
        setDecks((prev) =>
          prev.map((d) => {
            if (d.id !== targetDeckId) return d;
            const nextCards = [...d.cards];
            for (const e of entries) {
              const incoming = normalizeDeckCard(e);
              const idx = nextCards.findIndex(
                (c) =>
                  c.name.toLowerCase() === incoming.name.toLowerCase() &&
                  c.board === incoming.board &&
                  String(c.set || '').toUpperCase() === String(incoming.set || '').toUpperCase() &&
                  String(c.collectorNumber || '') === String(incoming.collectorNumber || '') &&
                  (c.finish || (c.foil ? 'foil' : 'nonfoil')) === incoming.finish
              );
              if (idx >= 0) {
                nextCards[idx] = { ...nextCards[idx], qty: nextCards[idx].qty + incoming.qty };
              } else {
                nextCards.push(incoming);
              }
            }
            return {
              ...d,
              updatedAt: new Date().toISOString().slice(0, 10),
              coverCard: d.coverCard || entries[0]?.name || null,
              cards: nextCards,
            };
          })
        );
        const dest = decks.find((d) => d.id === targetDeckId);
        setActiveDeckId(targetDeckId);
        setView('decks');
        notify(`Imported ${total} ${total === 1 ? 'card' : 'cards'} into "${dest?.name || 'deck'}"`);
        return;
      }

      const cmdr = entries.find((c) => c.board === 'commander')?.name || null;
      const colorSet = new Set();
      for (const entry of entries) {
        const card = entry._card || updatedCache?.[entry.name];
        (card?.colorIdentity || []).forEach((c) => colorSet.add(c));
      }
      const newDeck = {
        id: `deck-${Date.now()}`,
        name: name || (cmdr ? `${cmdr.split(',')[0]} Brew` : 'Imported Deck'),
        subtitle: `Imported · ${total} cards`,
        format: format || 'Commander',
        folder: folder || 'Brewing',
        commander: cmdr,
        coverCard: cmdr || entries[0]?.name || null,
        colors: colorSet.size ? [...colorSet] : ['C'],
        updatedAt: new Date().toISOString().slice(0, 10),
        cards: entries.map(normalizeDeckCard),
      };
      setDecks((prev) => [newDeck, ...prev]);
      setActiveDeckId(newDeck.id);
      setView('decks');
      notify(`Imported "${newDeck.name}" (${total} cards)`);
    },
    [decks, notify]
  );

  const handleDeleteCollectionEntry = useCallback(
    (id) => {
      setCollection((prev) => prev.filter((e) => e.id !== id));
      notify('Removed entry from collection');
    },
    [notify]
  );

  const handleAddCardToDeck = useCallback(
    (deckId, cardName, qty = 1, board = 'main', opts = {}) => {
      setLastAddedDeckCard({ deckId, name: cardName, ts: Date.now() });
      const printPatch = opts?.set
        ? {
            set: opts.set,
            collectorNumber: opts.collectorNumber ? String(opts.collectorNumber) : '',
            ...(opts.foil ? { foil: true } : {}),
            ...(opts.finish ? { finish: opts.finish } : {}),
            ...(opts.treatment ? { treatment: opts.treatment } : {}),
          }
        : opts?.foil
        ? { foil: true, finish: opts.finish || 'foil' }
        : {};
      setDecks((prev) =>
        prev.map((d) => {
          if (d.id !== deckId) return d;
          const idx = d.cards.findIndex((c) => c.name.toLowerCase() === cardName.toLowerCase() && c.board === board);
          let nextCards;
          if (idx >= 0) {
            nextCards = [...d.cards];
            nextCards[idx] = { ...nextCards[idx], qty: nextCards[idx].qty + qty, ...printPatch };
          } else {
            nextCards = [...d.cards, { name: cardName, qty, board, proxy: false, ...printPatch }];
          }
          return {
            ...d,
            updatedAt: new Date().toISOString().slice(0, 10),
            coverCard: d.coverCard || cardName,
            cards: nextCards,
          };
        })
      );
      const target = decks.find((d) => d.id === deckId);
      notify(`Added ${qty}× ${cardName} to ${target?.name || 'deck'}`);
    },
    [decks, notify]
  );

  const handleUpdateDeckCardQty = useCallback((deckId, cardName, board, delta) => {
    setDecks((prev) =>
      prev.map((d) => {
        if (d.id !== deckId) return d;
        const nextCards = d.cards
          .map((c) => {
            if (c.name !== cardName || c.board !== board) return c;
            return { ...c, qty: c.qty + delta };
          })
          .filter((c) => c.qty > 0);
        return { ...d, cards: nextCards };
      })
    );
  }, []);

  const handleToggleDeckCardProxy = useCallback((deckId, cardName, board) => {
    setDecks((prev) =>
      prev.map((d) => {
        if (d.id !== deckId) return d;
        return {
          ...d,
          cards: d.cards.map((c) =>
            c.name === cardName && c.board === board ? { ...c, proxy: !c.proxy } : c
          ),
        };
      })
    );
  }, []);

  const handleMoveDeckCardBoard = useCallback((deckId, cardName, fromBoard, toBoard) => {
    setDecks((prev) =>
      prev.map((d) => {
        if (d.id !== deckId) return d;
        const item = d.cards.find((c) => c.name === cardName && c.board === fromBoard);
        if (!item) return d;
        const without = d.cards.filter((c) => !(c.name === cardName && c.board === fromBoard));
        const destIdx = without.findIndex((c) => c.name === cardName && c.board === toBoard);
        if (destIdx >= 0) {
          without[destIdx] = { ...without[destIdx], qty: without[destIdx].qty + item.qty };
        } else {
          without.push({ ...item, board: toBoard });
        }
        return { ...d, cards: without };
      })
    );
  }, []);

  const handleCreateDeck = useCallback(
    ({ name, subtitle, format, colors, commanderCard = null }) => {
      const id = `deck-${Date.now()}`;
      if (commanderCard) {
        cacheDiscoveredCards([commanderCard]);
      }
      const derivedColors =
        format === 'Commander' && commanderCard
          ? commanderCard.colorIdentity?.length
            ? commanderCard.colorIdentity
            : ['C']
          : colors?.length
          ? colors
          : [];
      const newDeck = {
        id,
        name,
        subtitle,
        format,
        commander: commanderCard?.name || null,
        coverCard: commanderCard?.name || null,
        colors: derivedColors,
        updatedAt: new Date().toISOString().slice(0, 10),
        cards: commanderCard
          ? [{ name: commanderCard.name, qty: 1, board: 'commander', proxy: false }]
          : [],
      };
      setDecks((prev) => [newDeck, ...prev]);
      setActiveDeckId(id);
      setView('decks');
      notify(
        commanderCard
          ? `Created "${name}" led by ${commanderCard.name}`
          : `Created deck "${name}"`
      );
    },
    [cacheDiscoveredCards, notify]
  );

  const handleSetDeckCommander = useCallback(
    (deckId, commanderCard) => {
      if (!deckId || !commanderCard) return;
      cacheDiscoveredCards([commanderCard]);
      const nextColors = commanderCard.colorIdentity?.length
        ? commanderCard.colorIdentity
        : ['C'];
      setDecks((prev) =>
        prev.map((d) => {
          if (d.id !== deckId) return d;
          const remaining = d.cards.filter(
            (c) => c.board !== 'commander' && c.name !== commanderCard.name
          );
          return {
            ...d,
            commander: commanderCard.name,
            coverCard: commanderCard.name,
            colors: nextColors,
            updatedAt: new Date().toISOString().slice(0, 10),
            cards: [
              { name: commanderCard.name, qty: 1, board: 'commander', proxy: false },
              ...remaining,
            ],
          };
        })
      );
      notify(`Assigned ${commanderCard.name} as commander & updated color identity`);
    },
    [cacheDiscoveredCards, notify]
  );

  const handleDeleteDeck = useCallback(
    (id) => {
      setDecks((prev) => prev.filter((d) => d.id !== id));
      if (activeDeckId === id) setActiveDeckId(null);
      notify('Deleted deck');
    },
    [activeDeckId, notify]
  );

  const handleAddToWishlist = useCallback(
    (name, qty = 1) => {
      setWishlist((prev) => {
        const idx = prev.findIndex((w) => w.name === name);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = { ...copy[idx], qty: copy[idx].qty + qty };
          return copy;
        }
        return [{ name, qty, priority: 'Medium', note: '' }, ...prev];
      });
      notify(`Added ${name} to Buy List`);
    },
    [notify]
  );

  const handleUpdateWishlistQty = useCallback((name, qty) => {
    setWishlist((prev) => prev.map((w) => (w.name === name ? { ...w, qty } : w)));
  }, []);

  const handleRemoveWishlist = useCallback((name) => {
    setWishlist((prev) => prev.filter((w) => w.name !== name));
  }, []);

  // --- Atlas Independent Shared-Staple Mutations ---
  const handleAddToAtlasPool = useCallback(
    (cardOrName, _qty = 1, opts = {}) => {
      const card = typeof cardOrName === 'string' ? getCard(cardOrName) : cardOrName;
      const name = card?.name || String(cardOrName);
      const alreadyExists = atlasPool.some((p) => p.name === name);
      const foil = Boolean(opts.foil);
      const finish = opts.finish || (foil ? 'foil' : 'nonfoil');
      const setCode = opts.set || card?.set || '';
      const collectorNumber = opts.collectorNumber || card?.collectorNumber || '';
      const treatment = opts.treatment || getPrintTreatmentLabel(card) || '';
      const printPatch = setCode
        ? { set: setCode, collectorNumber, foil, finish, treatment }
        : { foil, finish, ...(treatment ? { treatment } : {}) };

      // Global Pool is always strictly 1 shared copy per staple
      setAtlasPool((prev) => {
        const idx = prev.findIndex((p) => p.name === name);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = {
            ...copy[idx],
            qty: 1,
            ...(opts.category ? { category: opts.category } : {}),
            ...(opts.set || opts.finish !== undefined ? printPatch : {}),
          };
          return copy;
        }
        return [
          ...prev,
          {
            id: `ap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name,
            qty: 1,
            category: opts.category || suggestAtlasCategory(card),
            ...printPatch,
            addedAt: new Date().toISOString().slice(0, 10),
          },
        ];
      });
      if (!alreadyExists && !opts.skipCollection) {
        const targetBinder = opts.binder || 'Atlas Pool';
        if (targetBinder === 'Atlas Pool') {
          setBinders((prev) =>
            prev.some((b) => b.name === 'Atlas Pool')
              ? prev
              : [
                  ...prev,
                  {
                    id: 'binder-atlas-pool',
                    name: 'Atlas Pool',
                    description: 'Shared staples across Atlas decks (1× per staple)',
                    color: '#d8a962',
                    tradable: false,
                  },
                ]
          );
        }
        handleAddCollectionEntry(name, {
          qty: 1,
          foil,
          finish,
          set: setCode,
          collectorNumber,
          treatment,
          condition: opts.condition || 'NM',
          binder: targetBinder,
        });
      }
      if (alreadyExists) {
        notify(
          opts.set || opts.finish !== undefined
            ? `Updated print for ${name} in Atlas Global Pool (1× shared staple)`
            : `${name} is already in Atlas Global Pool (1× shared staple)`
        );
      } else {
        notify(`Added ${name} to Atlas Global Pool (1× shared staple)`);
      }
    },
    [atlasPool, getCard, handleAddCollectionEntry, notify]
  );

  const handleUpdateAtlasPoolEntry = useCallback((name, patch) => {
    setAtlasPool((prev) => prev.map((e) => (e.name === name ? { ...e, ...patch } : e)));
  }, []);

  const handleRemoveAtlasPoolEntry = useCallback(
    (name) => {
      setAtlasPool((prev) => prev.filter((e) => e.name !== name));
      setAtlasDecks((prev) =>
        prev.map((d) => ({
          ...d,
          poolCards: (d.poolCards || []).filter((c) => c.name !== name),
        }))
      );
      setAtlasLoadedState((prev) => {
        const copy = { ...prev };
        delete copy[name];
        return copy;
      });
      notify(`Removed ${name} from Atlas Global Pool (kept in Collection)`);
    },
    [notify]
  );

  const handleCreateAtlasDeck = useCallback(
    ({ name, format = 'Commander', color, markStyle }) => {
      const id = `atlas-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      setAtlasDecks((prev) => {
        const sug = suggestAtlasDeckMark(prev);
        return [
          ...prev,
          {
            id,
            name,
            format,
            commander: null,
            color: color || sug.color,
            markStyle: markStyle || sug.markStyle,
            markSlot: prev.length,
            coreCards: [],
            poolCards: [],
            createdAt: new Date().toISOString().slice(0, 10),
          },
        ];
      });
      notify(`Created Atlas Deck "${name}"`);
      return id;
    },
    [notify]
  );

  const handleUpdateAtlasDeck = useCallback((id, patch) => {
    setAtlasDecks((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  }, []);

  const handleDeleteAtlasDeck = useCallback(
    (id) => {
      setAtlasDecks((prev) => prev.filter((d) => d.id !== id));
      setAtlasLoadedState((prev) => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(next)) {
          if (v === id) delete next[k];
        }
        return next;
      });
      notify('Deleted Atlas Deck');
    },
    [notify]
  );

  const handleAddCoreCardToAtlasDeck = useCallback(
    (atlasDeckId, cardOrName, qty = 1, opts = {}) => {
      const card = typeof cardOrName === 'string' ? getCard(cardOrName) : cardOrName;
      const name = card?.name || (typeof cardOrName === 'string' ? cardOrName : '');
      if (!name || !atlasDeckId) return;
      const safeQty = Math.max(1, Number(qty) || 1);
      const foil = Boolean(opts.foil);
      const finish = opts.finish || (foil ? 'foil' : 'nonfoil');
      const setCode = opts.set || card?.set || '';
      const collectorNumber = opts.collectorNumber || card?.collectorNumber || '';
      const treatment = opts.treatment || getPrintTreatmentLabel(card) || '';
      const printPatch = setCode
        ? { set: setCode, collectorNumber, foil, finish, treatment }
        : { foil, finish, ...(treatment ? { treatment } : {}) };

      setAtlasDecks((prev) =>
        prev.map((d) => {
          if (d.id !== atlasDeckId) return d;
          const idx = (d.coreCards || []).findIndex((c) => c.name === name);
          const nextCore = [...(d.coreCards || [])];
          if (idx >= 0) {
            nextCore[idx] = {
              ...nextCore[idx],
              qty: (nextCore[idx].qty || 1) + safeQty,
              ...(opts.set || opts.finish !== undefined ? printPatch : {}),
            };
          } else {
            nextCore.push({ name, qty: safeQty, board: 'main', ...printPatch });
          }
          return { ...d, coreCards: nextCore };
        })
      );
      if (!opts.skipCollection) {
        handleAddCollectionEntry(name, {
          qty: safeQty,
          foil,
          finish,
          set: setCode,
          collectorNumber,
          treatment,
          condition: opts.condition || 'NM',
          binder: opts.binder || 'Staples',
        });
      }
      const target = atlasDecks.find((d) => d.id === atlasDeckId);
      notify(`Added ${safeQty}× ${name} to ${target?.name || 'Atlas Deck'} Core`);
    },
    [atlasDecks, getCard, handleAddCollectionEntry, notify]
  );

  const handleUpdateAtlasCoreQty = useCallback((atlasDeckId, cardName, delta) => {
    setAtlasDecks((prev) =>
      prev.map((d) => {
        if (d.id !== atlasDeckId) return d;
        const nextCore = (d.coreCards || [])
          .map((c) => (c.name === cardName ? { ...c, qty: (c.qty || 1) + delta } : c))
          .filter((c) => c.qty > 0);
        return { ...d, coreCards: nextCore };
      })
    );
  }, []);

  const handleRemoveAtlasCoreCard = useCallback((atlasDeckId, cardName) => {
    setAtlasDecks((prev) =>
      prev.map((d) =>
        d.id === atlasDeckId
          ? { ...d, coreCards: (d.coreCards || []).filter((c) => c.name !== cardName) }
          : d
      )
    );
  }, []);

  const handleTogglePoolCardInAtlasDeck = useCallback((atlasDeckId, cardName) => {
    setAtlasDecks((prev) =>
      prev.map((d) => {
        if (d.id !== atlasDeckId) return d;
        const exists = (d.poolCards || []).some((c) => c.name === cardName);
        return {
          ...d,
          poolCards: exists
            ? (d.poolCards || []).filter((c) => c.name !== cardName)
            : [...(d.poolCards || []), { name: cardName, qty: 1 }],
        };
      })
    );
  }, []);

  const handleSetAtlasLoadedLocation = useCallback((cardName, locationId) => {
    setAtlasLoadedState((prev) => {
      const next = { ...prev };
      if (!locationId || locationId === 'pool') delete next[cardName];
      else next[cardName] = locationId;
      return next;
    });
  }, []);

  const handleReturnAtlasDeckToPool = useCallback(
    (atlasDeckId) => {
      let returned = 0;
      setAtlasLoadedState((prev) => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(next)) {
          if (v === atlasDeckId) {
            delete next[k];
            returned += 1;
          }
        }
        return next;
      });
      notify(returned ? `Returned ${returned} staples back to Atlas Global Pool` : 'No staples currently loaded in this deck');
    },
    [notify]
  );

  const handlePlaytestAtlasDeck = useCallback((atlasDeck) => {
    const playable = buildPlayableAtlasDeck(atlasDeck);
    if (!playable) return;
    setAtlasPlaytestDeck(playable);
    setPlaytestDeckId(playable.id);
    setInCombatMode(false);
    setView('playtest');
  }, []);

  const handlePromoteCoreToPool = useCallback(
    (atlasDeckId, cardName) => {
      handleRemoveAtlasCoreCard(atlasDeckId, cardName);
      handleAddToAtlasPool(cardName, 1);
      setAtlasDecks((prev) =>
        prev.map((d) => {
          if (d.id !== atlasDeckId) return d;
          if ((d.poolCards || []).some((c) => c.name === cardName)) return d;
          return { ...d, poolCards: [...(d.poolCards || []), { name: cardName, qty: 1 }] };
        })
      );
      notify(`Promoted "${cardName}" to Atlas Global Pool`);
    },
    [handleAddToAtlasPool, handleRemoveAtlasCoreCard, notify]
  );

  const handleDemotePoolToCore = useCallback(
    (atlasDeckId, cardName) => {
      setAtlasDecks((prev) =>
        prev.map((d) => {
          if (d.id !== atlasDeckId) return d;
          const nextPool = (d.poolCards || []).filter((c) => c.name !== cardName);
          const hasCore = (d.coreCards || []).some((c) => c.name === cardName);
          const nextCore = hasCore
            ? d.coreCards
            : [...(d.coreCards || []), { name: cardName, qty: 1, board: 'main' }];
          return { ...d, poolCards: nextPool, coreCards: nextCore };
        })
      );
      notify(`Moved "${cardName}" into Core Cards (kept staple in Global Pool)`);
    },
    [notify]
  );

  const handleImportAtlasBundle = useCallback(
    ({
      targetMode = 'new',
      targetDeckId = null,
      newDeck = null,
      core = [],
      poolExisting = [],
      poolPromote = [],
      buyListItems = [],
      syncMissingToCollection = false,
    }) => {
      const deckId =
        targetMode === 'new'
          ? `atlas-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`
          : targetDeckId;
      if (!deckId) return null;

      // 1. Promote newly designated shared staples into Atlas Global Pool (strictly 1× each)
      if (poolPromote.length > 0) {
        setAtlasPool((prev) => {
          const next = [...prev];
          const seen = new Set(next.map((p) => p.name.toLowerCase()));
          for (const item of poolPromote) {
            const key = item.name.toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            const setCode = item.set || item.card?.set || '';
            const collectorNumber = item.collectorNumber || item.card?.collectorNumber || '';
            const foil = Boolean(item.foil);
            next.push({
              id: `ap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: item.name,
              qty: 1,
              category: item.category || suggestAtlasCategory(item.card),
              foil,
              finish: foil ? 'foil' : 'nonfoil',
              ...(setCode ? { set: setCode, collectorNumber } : {}),
              addedAt: new Date().toISOString().slice(0, 10),
            });
          }
          return next;
        });
      }

      // 2. Create or update the target Atlas Deck in a single atomic state write
      const poolLinks = [
        ...poolExisting.map((p) => p.name),
        ...poolPromote.map((p) => p.name),
      ];
      setAtlasDecks((prev) => {
        if (targetMode === 'new') {
          const sug = suggestAtlasDeckMark(prev);
          const nextCore = [];
          for (const item of core) {
            const idx = nextCore.findIndex((c) => c.name.toLowerCase() === item.name.toLowerCase());
            if (idx >= 0) nextCore[idx] = { ...nextCore[idx], qty: Math.max(nextCore[idx].qty || 1, item.qty || 1) };
            else {
              nextCore.push({
                name: item.name,
                qty: Math.max(1, item.qty || 1),
                board: item.board || 'main',
                ...(item.set ? { set: item.set, collectorNumber: item.collectorNumber || '' } : {}),
                ...(item.foil ? { foil: true, finish: 'foil' } : {}),
              });
            }
          }
          const uniquePool = [];
          const seenPool = new Set();
          for (const name of poolLinks) {
            const k = name.toLowerCase();
            if (seenPool.has(k)) continue;
            seenPool.add(k);
            uniquePool.push({ name, qty: 1 });
          }
          return [
            ...prev,
            {
              id: deckId,
              name: newDeck?.name || 'Imported Atlas Deck',
              format: newDeck?.format || 'Commander',
              commander: newDeck?.commander || null,
              color: newDeck?.color || sug.color,
              markStyle: newDeck?.markStyle || sug.markStyle,
              markSlot: prev.length,
              coreCards: nextCore,
              poolCards: uniquePool,
              createdAt: new Date().toISOString().slice(0, 10),
            },
          ];
        }

        return prev.map((d) => {
          if (d.id !== deckId) return d;
          const nextCore = [...(d.coreCards || [])];
          for (const item of core) {
            const idx = nextCore.findIndex((c) => c.name.toLowerCase() === item.name.toLowerCase());
            if (idx >= 0) nextCore[idx] = { ...nextCore[idx], qty: Math.max(nextCore[idx].qty || 1, item.qty || 1) };
            else {
              nextCore.push({
                name: item.name,
                qty: Math.max(1, item.qty || 1),
                board: item.board || 'main',
                ...(item.set ? { set: item.set, collectorNumber: item.collectorNumber || '' } : {}),
                ...(item.foil ? { foil: true, finish: 'foil' } : {}),
              });
            }
          }
          const nextPool = [...(d.poolCards || [])];
          for (const name of poolLinks) {
            if (!nextPool.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
              nextPool.push({ name, qty: 1 });
            }
          }
          return {
            ...d,
            commander: d.commander || newDeck?.commander || null,
            coreCards: nextCore,
            poolCards: nextPool,
          };
        });
      });

      // 3. Optionally add unowned imports into Collection (OFF by default — ownership check stays non-destructive)
      if (syncMissingToCollection) {
        const toAdd = [
          ...core.filter((item) => (item.ownedQty || 0) < (item.qty || 1)).map((item) => ({
            name: item.name,
            qty: Math.max(1, (item.qty || 1) - (item.ownedQty || 0)),
            binder: 'Staples',
            foil: Boolean(item.foil),
            set: item.set || '',
            collectorNumber: item.collectorNumber || '',
          })),
          ...poolPromote.filter((item) => (item.ownedQty || 0) < 1).map((item) => ({
            name: item.name,
            qty: 1,
            binder: 'Atlas Pool',
            foil: Boolean(item.foil),
            set: item.set || '',
            collectorNumber: item.collectorNumber || '',
          })),
        ];
        if (toAdd.length > 0 && toAdd.some((x) => x.binder === 'Atlas Pool')) {
          setBinders((prev) =>
            prev.some((b) => b.name === 'Atlas Pool')
              ? prev
              : [
                  ...prev,
                  {
                    id: 'binder-atlas-pool',
                    name: 'Atlas Pool',
                    description: 'Shared staples across Atlas decks (1× per staple)',
                    color: '#d8a962',
                    tradable: false,
                  },
                ]
          );
        }
        for (const item of toAdd) {
          handleAddCollectionEntry(item.name, {
            qty: item.qty,
            binder: item.binder,
            condition: 'NM',
            foil: item.foil,
            set: item.set,
            collectorNumber: item.collectorNumber,
          });
        }
      }

      // 4. Add checked missing cards to Buy List
      if (buyListItems.length > 0) {
        const noteLabel =
          targetMode === 'new'
            ? `Atlas: ${newDeck?.name || 'Imported Deck'}`
            : `Atlas: ${atlasDecks.find((d) => d.id === deckId)?.name || 'Imported Deck'}`;
        setWishlist((prev) => {
          const next = [...prev];
          for (const m of buyListItems) {
            const idx = next.findIndex((w) => w.name.toLowerCase() === m.name.toLowerCase());
            if (idx >= 0) next[idx] = { ...next[idx], qty: Math.max(next[idx].qty, m.qty) };
            else next.push({ name: m.name, qty: m.qty, priority: 'Needed', note: noteLabel });
          }
          return next;
        });
      }

      const label =
        targetMode === 'new'
          ? newDeck?.name || 'New Atlas Deck'
          : atlasDecks.find((d) => d.id === deckId)?.name || 'Atlas Deck';
      const parts = [
        `${core.length} Core`,
        poolExisting.length ? `${poolExisting.length} linked from Pool` : null,
        poolPromote.length ? `${poolPromote.length} promoted to Pool` : null,
        buyListItems.length ? `${buyListItems.length} → Buy List` : null,
      ].filter(Boolean);
      notify(`Imported "${label}": ${parts.join(' · ')}`);
      return deckId;
    },
    [atlasDecks, handleAddCollectionEntry, notify]
  );

  const handleImportAtlasDeckCards = useCallback(
    (atlasDeckId, parsed, syncCoreToCollection = true) => {
      const { core = [], pool = [] } = parsed || {};
      setAtlasDecks((prev) =>
        prev.map((d) => {
          if (d.id !== atlasDeckId) return d;
          const nextCore = [...(d.coreCards || [])];
          for (const item of core) {
            const idx = nextCore.findIndex((c) => c.name.toLowerCase() === item.name.toLowerCase());
            if (idx >= 0) nextCore[idx] = { ...nextCore[idx], qty: Math.max(nextCore[idx].qty || 1, item.qty || 1) };
            else nextCore.push({ name: item.name, qty: item.qty || 1, board: 'main' });
          }
          const nextPool = [...(d.poolCards || [])];
          for (const item of pool) {
            if (!nextPool.some((c) => c.name.toLowerCase() === item.name.toLowerCase())) {
              nextPool.push({ name: item.name, qty: item.qty || 1 });
            }
          }
          return { ...d, coreCards: nextCore, poolCards: nextPool };
        })
      );
      if (syncCoreToCollection && core.length) {
        for (const item of core) {
          handleAddCollectionEntry(item.name, { qty: item.qty || 1, binder: 'Staples', condition: 'NM', foil: false });
        }
      }
      notify(`Imported ${core.length} Core · ${pool.length} linked from Global Pool`);
    },
    [handleAddCollectionEntry, notify]
  );

  const handleSaveSharedDeck = useCallback(
    (deckObj) => {
      if (!deckObj) return;
      const copyId = `deck-${Date.now()}`;
      setDecks((prev) => [
        {
          ...deckObj,
          id: copyId,
          isShared: false,
          updatedAt: new Date().toISOString().slice(0, 10),
        },
        ...prev,
      ]);
      setSharedDeck(null);
      if (window.location.hash.startsWith('#deck=')) {
        history.replaceState(null, '', window.location.pathname);
      }
      setActiveDeckId(copyId);
      setView('decks');
      notify(`Saved a copy of "${deckObj.name}" to your Decks`);
    },
    [notify]
  );

  const handleMarkPurchased = useCallback(
    (boughtItems, allocOpts = {}) => {
      const target = allocOpts?.target || 'collection';
      const binder = target === 'atlas_pool' ? 'Atlas Pool' : 'Staples';
      for (const b of boughtItems) {
        handleAddCollectionEntry(b.name, { qty: target === 'atlas_pool' ? 1 : b.qty, binder, condition: 'NM', foil: false });
        if (target === 'atlas_pool') {
          handleAddToAtlasPool(b.name, 1, { skipCollection: true });
        } else if (target === 'atlas_core' && allocOpts?.atlasDeckId) {
          handleAddCoreCardToAtlasDeck(allocOpts.atlasDeckId, b.name, b.qty, { skipCollection: true });
        }
      }
      const boughtNames = new Set(boughtItems.map((b) => b.name));
      setWishlist((prev) => prev.filter((w) => !boughtNames.has(w.name)));
      const totalQty = boughtItems.reduce((s, b) => s + b.qty, 0);
      const destLabel =
        target === 'atlas_pool'
          ? 'Atlas Global Pool (+ Collection)'
          : target === 'atlas_core'
          ? 'Atlas Deck Core (+ Collection)'
          : 'your vault';
      notify(`Moved ${totalQty} purchased cards into ${destLabel}`);
    },
    [handleAddCollectionEntry, handleAddCoreCardToAtlasDeck, handleAddToAtlasPool, notify]
  );

  const handleAddModalSelect = (card, opts) => {
    cacheDiscoveredCards([card]);
    const printMeta = {
      set: opts.set || card?.set || '',
      collectorNumber: opts.collectorNumber || card?.collectorNumber || '',
      foil: Boolean(opts.foil),
      finish: opts.finish || (opts.foil ? 'foil' : 'nonfoil'),
      treatment: opts.treatment ?? getPrintTreatmentLabel(card) ?? '',
    };
    const mergedOpts = { ...opts, ...printMeta };
    if (card?.set && card?.collectorNumber) {
      setCustomCatalog((prev) => ({ ...prev, [card.name]: card }));
      setPrintPrefs((prev) => ({
        ...prev,
        [card.name]: { set: card.set, collectorNumber: card.collectorNumber },
      }));
    }
    if (addModal.mode === 'deck' && addModal.deckId) {
      handleAddCardToDeck(addModal.deckId, card.name, opts.qty, 'main', mergedOpts);
    } else if (addModal.mode === 'atlas_pool') {
      handleAddToAtlasPool(card, 1, mergedOpts);
    } else if (addModal.mode === 'atlas_core' && addModal.deckId) {
      handleAddCoreCardToAtlasDeck(addModal.deckId, card, opts.qty, mergedOpts);
    } else if (addModal.mode === 'wishlist') {
      handleAddToWishlist(card.name, opts.qty);
    } else {
      const isPoolAlloc = opts.allocation === 'atlas_pool' || opts.allocation === 'atlas_deck_pool';
      handleAddCollectionEntry(card.name, { ...mergedOpts, qty: isPoolAlloc ? 1 : opts.qty });
      if (opts.allocation === 'regular_deck' && opts.allocDeckId) {
        handleAddCardToDeck(opts.allocDeckId, card.name, opts.qty, 'main', mergedOpts);
      } else if (opts.allocation === 'atlas_pool') {
        handleAddToAtlasPool(card, 1, { ...mergedOpts, skipCollection: true });
      } else if (opts.allocation === 'atlas_core' && opts.allocDeckId) {
        handleAddCoreCardToAtlasDeck(opts.allocDeckId, card, opts.qty, { ...mergedOpts, skipCollection: true });
      } else if (opts.allocation === 'atlas_deck_pool' && opts.allocDeckId) {
        handleAddToAtlasPool(card, 1, { ...mergedOpts, skipCollection: true });
        setAtlasDecks((prev) =>
          prev.map((d) => {
            if (d.id !== opts.allocDeckId) return d;
            const list = d.poolCards || [];
            if (list.some((p) => (typeof p === 'string' ? p : p.name).toLowerCase() === card.name.toLowerCase())) return d;
            return { ...d, poolCards: [...list, { name: card.name, qty: 1 }] };
          })
        );
      }
    }
    setAddModal({ open: false, mode: 'collection', deckId: null });
  };

  const handleResetDemo = () => {
    if (!window.confirm('Reset binders, collection, decks, and wishlist to the starter demo data?')) return;
    setBinders(INITIAL_BINDERS);
    setCollection(INITIAL_COLLECTION);
    setDecks(INITIAL_DECKS);
    setWishlist(INITIAL_WISHLIST);
    setActiveDeckId(null);
    setBuyListScope('all');
    setSharedTrade(null);
    notify('Restored starter demo vault');
  };

  const handleSaveBinder = useCallback(
    (data) => {
      if (data.id) {
        const old = binders.find((b) => b.id === data.id);
        setBinders((prev) => prev.map((b) => (b.id === data.id ? { ...b, ...data } : b)));
        if (old && old.name !== data.name) {
          setCollection((prev) =>
            prev.map((e) => (e.binder === old.name ? { ...e, binder: data.name } : e))
          );
        }
        notify(`Updated binder "${data.name}"`);
      } else {
        if (binders.some((b) => b.name.toLowerCase() === data.name.toLowerCase())) {
          notify(`A binder named "${data.name}" already exists`);
          return;
        }
        setBinders((prev) => [
          ...prev,
          { ...data, id: `binder-${Date.now()}` },
        ]);
        notify(`Created binder "${data.name}"`);
      }
    },
    [binders, notify]
  );

  const handleDeleteBinder = useCallback(
    (id) => {
      const target = binders.find((b) => b.id === id);
      if (!target || binders.length <= 1) return;
      const fallback = binders.find((b) => b.id !== id)?.name || 'Staples';
      setBinders((prev) => prev.filter((b) => b.id !== id));
      setCollection((prev) =>
        prev.map((e) => (e.binder === target.name ? { ...e, binder: fallback } : e))
      );
      notify(`Deleted "${target.name}" (moved cards to ${fallback})`);
    },
    [binders, notify]
  );

  const handleCommitScannedBatch = useCallback(
    (items) => {
      for (const item of items) {
        handleSelectPrint(item.card);
        handleAddCollectionEntry(item.card.name, {
          qty: item.qty,
          foil: item.foil,
          condition: item.condition,
          binder: item.binder,
        });
      }
      const total = items.reduce((s, i) => s + i.qty, 0);
      notify(`Saved ${total} scanned ${total === 1 ? 'card' : 'cards'} to your vault`);
      setView('collection');
    },
    [handleAddCollectionEntry, handleSelectPrint, notify]
  );

  const handleCommitScannedBatchToDeck = useCallback(
    (deckId, items, alsoSaveVault = true) => {
      for (const item of items) {
        handleSelectPrint(item.card);
        handleAddCardToDeck(deckId, item.card.name, item.qty);
        if (alsoSaveVault) {
          handleAddCollectionEntry(item.card.name, {
            qty: item.qty,
            foil: item.foil,
            condition: item.condition,
            binder: item.binder,
          });
        }
      }
      const total = items.reduce((s, i) => s + i.qty, 0);
      const target = decks.find((d) => d.id === deckId);
      notify(`Added ${total} scanned ${total === 1 ? 'card' : 'cards'} to ${target?.name || 'deck'}`);
      setActiveDeckId(deckId);
      setView('decks');
    },
    [decks, handleAddCardToDeck, handleAddCollectionEntry, handleSelectPrint, notify]
  );

  const handleSaveGeneratedDeck = useCallback(
    (deckObj) => {
      setDecks((prev) => [deckObj, ...prev]);
      notify(`Saved "${deckObj.name}" to Decks`);
    },
    [notify]
  );

  const handlePlaytestGeneratedDeck = useCallback(
    (deckObj) => {
      const existing = decks.find((d) => d.name === deckObj.name && d.format === deckObj.format);
      if (existing) {
        setPlaytestDeckId(existing.id);
      } else {
        setDecks((prev) => [deckObj, ...prev]);
        setPlaytestDeckId(deckObj.id);
      }
      setView('playtest');
    },
    [decks]
  );

  const handleAddMissingToWishlist = useCallback(
    (missingItems, noteLabel = 'Smart Brew') => {
      setWishlist((prev) => {
        const next = [...prev];
        for (const m of missingItems) {
          const idx = next.findIndex((w) => w.name.toLowerCase() === m.name.toLowerCase());
          if (idx >= 0) next[idx] = { ...next[idx], qty: Math.max(next[idx].qty, m.qty) };
          else next.push({ name: m.name, qty: m.qty, priority: 'Needed', note: noteLabel });
        }
        return next;
      });
      notify(`Added ${missingItems.length} missing ${missingItems.length === 1 ? 'card' : 'cards'} to Buy List`);
    },
    [notify]
  );

  const openDeck = (deckId) => {
    setActiveDeckId(deckId);
    setView('decks');
  };

  const playtestDeck = (deckId) => {
    setPlaytestDeckId(deckId);
    setInCombatMode(false);
    setView('playtest');
  };

  const openBuyListForDeck = (deckId) => {
    setBuyListScope(deckId);
    setView('buylist');
  };

  const targetDeckForModal =
    addModal.mode === 'atlas_core'
      ? atlasDecks.find((d) => d.id === addModal.deckId)
      : decks.find((d) => d.id === addModal.deckId);

  const playtestDecksList = useMemo(() => {
    const base = [...decks];
    if (sharedDeck) base.unshift(sharedDeck);
    if (atlasPlaytestDeck) base.unshift(atlasPlaytestDeck);
    return base;
  }, [atlasPlaytestDeck, sharedDeck, decks]);

  const handleExitPublicCatalog = useCallback(() => {
    setSharedCatalogSlug(null);
    setSharedCatalog(null);
    setSharedCatalogStatus('idle');
    setSharedTrade(null);
    if (window.location.hash.startsWith('#catalog=') || window.location.hash.startsWith('#trade=')) {
      history.replaceState(null, '', window.location.pathname);
    }
    setView(firebaseUser || guestEntered ? 'tradelist' : 'overview');
  }, [firebaseUser, guestEntered]);

  const handleCreateOwnCatalogFromPublic = useCallback(() => {
    setSharedCatalogSlug(null);
    setSharedCatalog(null);
    setSharedCatalogStatus('idle');
    setSharedTrade(null);
    if (window.location.hash.startsWith('#catalog=') || window.location.hash.startsWith('#trade=')) {
      history.replaceState(null, '', window.location.pathname);
    }
    setAccountInitialTab('signup');
    setGuestEntered(true);
    setView(firebaseUser ? 'tradelist' : 'account');
  }, [firebaseUser]);

  const hideAppChrome = view === 'playtest' && inCombatMode;
  const showStandalonePublicCatalog = Boolean(sharedCatalogSlug || (sharedTrade && !firebaseUser && !guestEntered));
  const showLanding = !firebaseUser && !guestEntered && !sharedTrade && !sharedCatalogSlug && !sharedDeck && !hasDirectEntryHash;

  if (showStandalonePublicCatalog) {
    const activePublicCatalog = sharedCatalogSlug ? sharedCatalog : sharedTrade;
    return (
      <>
        {sharedCatalogSlug && (sharedCatalogStatus === 'loading' || sharedCatalogStatus === 'idle') ? (
          <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-4 bg-[var(--bg)] text-[var(--ink)]">
            <VellumMark className="w-8 h-8 opacity-75 animate-pulse" />
            <p className="text-[13px] text-[var(--ink-secondary)]">Loading public catalog…</p>
          </div>
        ) : sharedCatalogSlug && (sharedCatalogStatus === 'missing' || sharedCatalogStatus === 'error') ? (
          <div className="min-h-screen flex items-center justify-center px-4 bg-[var(--bg)] text-[var(--ink)]">
            <div className="vellum-panel max-w-md w-full rounded-3xl p-7 text-center space-y-4">
              <div className="w-11 h-11 rounded-2xl bg-[var(--surface-subtle)] inline-flex items-center justify-center mx-auto">
                <VellumMark className="w-6 h-6 text-[var(--ink)]" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-[20px] font-semibold tracking-[-0.02em]">
                  {sharedCatalogStatus === 'error' ? 'Could not load catalog' : 'Catalog unavailable'}
                </h1>
                <p className="text-[13px] text-[var(--ink-secondary)] leading-relaxed">
                  {sharedCatalogStatus === 'error'
                    ? 'A network error interrupted loading this live catalog. Try refreshing in a moment.'
                    : 'This link may have been unpublished, renamed, or deleted by its owner.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {sharedCatalogStatus === 'error' && (
                  <button
                    type="button"
                    onClick={() => {
                      const slug = sharedCatalogSlug;
                      setSharedCatalogSlug(null);
                      setTimeout(() => setSharedCatalogSlug(slug), 0);
                    }}
                    className="px-4 py-2 rounded-full border border-[var(--line-strong)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExitPublicCatalog}
                  className="px-4 py-2 rounded-full border border-[var(--line-strong)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  Open Vellum
                </button>
                <button
                  type="button"
                  onClick={handleCreateOwnCatalogFromPublic}
                  className="px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium hover:opacity-90 cursor-pointer"
                >
                  Create Free Catalog
                </button>
              </div>
            </div>
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center bg-[var(--bg)]">
                <VellumMark className="w-8 h-8 text-[var(--ink)] opacity-60 animate-pulse" />
              </div>
            }
          >
            <PublicCatalogView
              catalog={activePublicCatalog}
              getCard={getCard}
              standalone={true}
              isSignedIn={Boolean(firebaseUser)}
              darkMode={darkMode}
              onToggleDark={() => setDarkMode((d) => !d)}
              onExit={handleExitPublicCatalog}
              onCreateOwnCatalog={handleCreateOwnCatalogFromPublic}
              onNotify={notify}
            />
          </Suspense>
        )}
        {toast && (
          <div
            className="animate-modal fixed top-[calc(env(safe-area-inset-top,0px)+64px)] lg:top-auto lg:bottom-6 right-4 lg:right-6 left-4 lg:left-auto z-50 pointer-events-none inline-flex items-center justify-center lg:justify-start gap-2 px-4 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium"
            style={{ boxShadow: 'var(--shadow-float)' }}
            role="status"
          >
            <Check className="w-3.5 h-3.5" />
            {toast}
          </div>
        )}
      </>
    );
  }

  if (showLanding && !authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <VellumMark className="w-8 h-8 text-[var(--ink)] opacity-60 animate-pulse" />
      </div>
    );
  }

  if (showLanding) {
    return (
      <>
        <LandingView
          getCard={getCard}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          firebaseConfigured={Boolean(firebaseConfig)}
          firebaseBusy={firebaseBusy}
          isInstalled={isInstalled}
          onInstallClick={handleInstallClick}
          onGoogleSignIn={handleGoogleSignIn}
          onEmailAuth={(mode) => {
            setAccountInitialTab(mode === 'signup' ? 'signup' : 'signin');
            setGuestEntered(true);
            setView('account');
          }}
          onEnterGuest={(targetView = 'overview') => {
            setGuestEntered(true);
            try {
              localStorage.setItem('vellum_guest_entered', '1');
            } catch {
              // ignore
            }
            setView(targetView);
          }}
        />
        {showInstallModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setShowInstallModal(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Install Vellum Deck Studio"
          >
            <div
              className="animate-modal w-full max-w-md rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
              style={{ boxShadow: 'var(--shadow-float)' }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="Vellum icon" className="w-11 h-11 rounded-xl border border-[var(--line)]" />
                  <div>
                    <h2 className="text-[18px] font-semibold tracking-[-0.02em]">Install Vellum</h2>
                    <p className="text-[12px] text-[var(--ink-muted)]">Native app feel · Offline vault access</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowInstallModal(false)}
                  className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 text-[13px] text-[var(--ink-secondary)]">
                <div className="p-3 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 space-y-1">
                  <div className="font-semibold text-[var(--ink)]">iPhone / iPad (Safari)</div>
                  <p className="text-[12.5px]">Tap the <strong>Share</strong> button, then choose <strong>Add to Home Screen</strong>. Vellum launches full-screen with its own icon and camera scanner.</p>
                </div>
                <div className="p-3 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 space-y-1">
                  <div className="font-semibold text-[var(--ink)]">Android / Chrome / Edge</div>
                  <p className="text-[12.5px]">Open the browser menu and select <strong>Install app</strong> (or click the install icon in the address bar).</p>
                </div>
              </div>
              <button
                onClick={() => setShowInstallModal(false)}
                className="w-full py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:opacity-90 cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar (hidden in Playtest Combat Mode) */}
      {!hideAppChrome && (
      <aside className="hidden lg:flex lg:flex-col lg:w-[232px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:z-30 border-r border-[var(--line)] glass-panel">
        {/* Brand */}
        <div className="px-5 pt-6 pb-5 flex items-center justify-between">
          <button
            onClick={() => setView('overview')}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <VellumMark className="w-6 h-6 text-[var(--ink)] transition-transform duration-300 group-hover:rotate-45" />
            <div className="leading-none text-left">
              <div className="text-[17px] font-semibold tracking-[-0.03em] text-[var(--ink)]">
                Vellum
              </div>
              <div className="font-mono-num text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)] mt-0.5">
                Deck Studio
              </div>
            </div>
          </button>
        </div>

        {/* Command Palette Trigger */}
        <div className="px-4 mb-5">
          <button
            onClick={() => setPaletteOpen(true)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--bg)]/70 text-[12.5px] text-[var(--ink-muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)] transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Search className="w-3.5 h-3.5" />
              Quick jump…
            </span>
            <kbd className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--line)]">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Nav Links */}
        <nav className="flex-1 px-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            const badge =
              item.id === 'collection'
                ? collection.length
                : item.id === 'decks'
                ? decks.length
                : item.id === 'atlas'
                ? atlasPool.length
                : item.id === 'buylist'
                ? totalMissingCount + wishlist.length
                : item.id === 'community'
                ? communityBadgeCount
                : null;
            return (
              <div key={item.id} className="relative group/nav">
                <button
                  onClick={() => {
                    if (item.id === 'buylist') setBuyListScope('all');
                    if (item.id === 'decks') {
                      setActiveDeckId(null);
                      setSharedDeck(null);
                    }
                    setView(item.id);
                  }}
                  aria-describedby={`nav-tip-${item.id}`}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13.5px] font-medium transition-all duration-200 cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] nav-pill-active'
                      : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-3">
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </span>
                  {badge !== null && badge > 0 && (
                    <span
                      className="font-mono-num text-[10.5px] px-1.5 py-0.5 rounded-full"
                      style={
                        active
                          ? {
                              backgroundColor: 'color-mix(in srgb, var(--accent-ink) 18%, transparent)',
                              color: 'var(--accent-ink)',
                            }
                          : {
                              backgroundColor: 'var(--surface-subtle)',
                              color: 'var(--ink-muted)',
                            }
                      }
                    >
                      {badge}
                    </span>
                  )}
                </button>
                <div
                  id={`nav-tip-${item.id}`}
                  role="tooltip"
                  className="pointer-events-none opacity-0 translate-x-1 group-hover/nav:opacity-100 group-hover/nav:translate-x-0 group-focus-within/nav:opacity-100 group-focus-within/nav:translate-x-0 transition-all duration-150 delay-150 absolute left-full ml-3 top-1/2 -translate-y-1/2 z-50 w-[224px] rounded-xl border border-[var(--line-strong)] bg-[var(--surface-solid)] px-3 py-2.5 text-left"
                  style={{ boxShadow: 'var(--shadow-float)' }}
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-[5px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 bg-[var(--surface-solid)] border-l border-b border-[var(--line-strong)]"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-[var(--ink)]">{item.label}</span>
                    {badge !== null && badge > 0 && (
                      <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
                        {badge}
                      </span>
                    )}
                  </div>
                  <p className="text-[11.5px] text-[var(--ink-secondary)] leading-snug mt-1">
                    {item.tip}
                  </p>
                </div>
              </div>
            );
          })}
        </nav>

        {/* Bottom Utility Controls */}
        <div className="p-4 border-t border-[var(--line)] space-y-2.5">
          <button
            onClick={() => setView('account')}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl border transition-colors cursor-pointer text-left ${
              view === 'account'
                ? 'border-[var(--ink)] bg-[var(--accent-soft)]'
                : 'border-[var(--line)] bg-[var(--surface-subtle)] hover:border-[var(--line-strong)]'
            }`}
            title={firebaseUser ? `Account & Sync (${firebaseUser.email})` : 'Sign in or create account'}
          >
            {firebaseUser?.photoURL ? (
              <img
                src={firebaseUser.photoURL}
                alt=""
                className="w-7 h-7 rounded-full object-cover border border-[var(--line-strong)] shrink-0"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span
                className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[12px] font-semibold shrink-0"
                style={{ backgroundColor: activeAccount?.avatarColor || '#6366f1' }}
              >
                {(firebaseUser?.displayName || activeAccount?.name || 'P').slice(0, 1).toUpperCase()}
              </span>
            )}
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-[12px] font-medium text-[var(--ink)] truncate">
                {firebaseUser?.displayName || 'Sign In / Account'}
              </div>
              <div className="font-mono-num text-[9.5px] text-[var(--ink-muted)] truncate">
                {firebaseUser
                  ? cloudSyncStatus === 'syncing'
                    ? 'Cloud · Syncing…'
                    : cloudSyncStatus === 'error'
                    ? 'Cloud · Sync issue'
                    : cloudSyncStatus === 'synced'
                    ? 'Cloud · Synced'
                    : 'Cloud · Connecting…'
                  : `Guest · ${deviceId.slice(-4).toUpperCase()}`}
              </div>
            </div>
          </button>

          {!isInstalled && (
            <button
              onClick={handleInstallClick}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[var(--accent-soft)] text-[var(--ink)] text-[12px] font-medium hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Install Mobile App
            </button>
          )}
          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)] px-1">
            <span className="inline-flex items-center gap-2 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  syncState === 'ready'
                    ? 'bg-[var(--positive)]'
                    : syncState === 'syncing'
                    ? 'bg-[var(--warning)] animate-pulse'
                    : 'bg-[var(--ink-muted)]'
                }`}
              />
              <span className="truncate" title="Scryfall market snapshot auto-refreshes every 24 hours">
                {pricesUpdatedLabel}
              </span>
            </span>
            <button
              type="button"
              disabled={syncState === 'syncing'}
              onClick={() => runDailyPriceRefresh({ force: true, quiet: false })}
              className="p-1 rounded-md text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-45 cursor-pointer shrink-0"
              title="Refresh Scryfall prices now"
              aria-label="Refresh Scryfall prices"
            >
              <RefreshCw className={`w-3 h-3 ${syncState === 'syncing' ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <button
            type="button"
            onClick={openUpdates}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)]/55 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:border-[var(--line-strong)] transition-colors cursor-pointer"
            title="See what changed in recent deploys"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">What&apos;s New</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono-num text-[10.5px] text-[var(--ink-muted)] shrink-0">
              {hasUnreadUpdates && (
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)]" aria-label="New update available" />
              )}
              v{APP_VERSION}
            </span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setDarkMode((d) => !d)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-[var(--line)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
              title="Switch appearance"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {darkMode ? 'Light' : 'Dark'}
            </button>
            <button
              onClick={() => {
                const next = currency === 'USD' ? 'EUR' : 'USD';
                setCurrency(next);
                window.__SIGIL_CURRENCY = next;
                notify(`Switched pricing to ${next}`);
              }}
              className="px-2.5 py-2 rounded-lg border border-[var(--line)] font-mono-num text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
              title="Toggle USD / EUR currency"
            >
              {currency === 'USD' ? 'USD' : 'EUR'}
            </button>
            <button
              onClick={handleResetDemo}
              className="p-2 rounded-lg border border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
              title="Reset starter data"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <a
              href={`https://github.com/quantumcloudservices/vellum-deck-studio/issues/new?title=${encodeURIComponent(`[Beta Feedback] ${view}`)}&body=${encodeURIComponent(`**Module:** ${view}\n**URL:** ${typeof window !== 'undefined' ? window.location.origin + window.location.pathname : ''}\n\n**What happened / suggestion:**\n`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-lg border border-[var(--line)] text-[var(--ink-muted)] hover:text-[#d8a962] hover:bg-[var(--surface-subtle)] transition-colors"
              title="Send bug report or feature idea"
              aria-label="Send feedback"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </aside>
      )}

      {/* Mobile Top Header (hidden in Playtest Combat Mode) */}
      {!hideAppChrome && (
      <header className="lg:hidden sticky top-0 z-30 safe-top flex items-center justify-between px-4 pb-2.5 border-b border-[var(--line)] bg-[var(--surface)]/92 backdrop-blur-md">
        <button
          onClick={() => setView('overview')}
          className="flex items-center gap-2 min-h-[40px] cursor-pointer"
        >
          <VellumMark className="w-5 h-5 text-[var(--ink)]" />
          <span className="text-[16px] font-semibold tracking-[-0.025em]">Vellum</span>
        </button>
        <div className="flex items-center gap-1">
          {!isInstalled && (
            <button
              onClick={handleInstallClick}
              className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[34px] rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[11.5px] font-medium mr-0.5 cursor-pointer"
              aria-label="Install app"
            >
              <Download className="w-3.5 h-3.5" />
              Install
            </button>
          )}
          <button
            onClick={() => setPaletteOpen(true)}
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-[var(--surface-subtle)] cursor-pointer"
            aria-label="Quick search"
          >
            <Search className="w-[18px] h-[18px]" />
          </button>
          <button
            onClick={() => setDarkMode((d) => !d)}
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-[var(--surface-subtle)] cursor-pointer"
            aria-label="Toggle theme"
          >
            {darkMode ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
          </button>
          <button
            onClick={() => setView('account')}
            className="w-8 h-8 ml-0.5 rounded-full flex items-center justify-center text-white text-[12px] font-semibold cursor-pointer shrink-0 overflow-hidden ring-1 ring-[var(--line-strong)]"
            style={{ backgroundColor: activeAccount?.avatarColor || '#6366f1' }}
            aria-label="Account profile"
          >
            {firebaseUser?.photoURL ? (
              <img src={firebaseUser.photoURL} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
            ) : (
              (firebaseUser?.displayName || activeAccount?.name || 'P').slice(0, 1).toUpperCase()
            )}
          </button>
        </div>
      </header>
      )}

      {/* Main Content Workspace */}
      <main
        className={
          hideAppChrome
            ? 'flex-1 min-w-0 w-full h-[100dvh] overflow-hidden'
            : 'flex-1 min-w-0 px-4 sm:px-6 lg:px-10 pt-4 sm:pt-6 lg:pt-9 pb-28 lg:pb-12 max-w-[1440px] w-full mx-auto'
        }
      >
        <Suspense
          fallback={
            <div className="flex items-center justify-center py-24 text-[13px] font-mono-num text-[var(--ink-muted)]">
              Loading view…
            </div>
          }
        >
        {view === 'overview' && (
          <>
            {!firebaseUser && firebaseConfig && showSignInBanner && (
              <div className="mb-5 rounded-2xl border border-[#d8a962]/40 bg-[#d8a962]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-[13px] text-[var(--ink)]">
                  <strong>Save your collection &amp; cases across devices:</strong>{' '}
                  <span className="text-[var(--ink-secondary)]">Create a free Vellum account with Google or Email to sync your vault automatically.</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setView('account')}
                    className="px-3.5 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-semibold cursor-pointer"
                  >
                    Sign Up / Log In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSignInBanner(false);
                      try {
                        sessionStorage.setItem('vellum_hide_signin_banner', '1');
                      } catch {
                        // ignore
                      }
                    }}
                    className="p-1 rounded-full text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                    aria-label="Dismiss sign-in prompt"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
            <OverviewView
            key={currency}
            activeAccountId={activeAccountId}
            collection={collection}
            decks={decks}
            getCard={getCard}
            ownedMap={ownedMap}
            totalMissingCount={totalMissingCount}
            onNavigate={setView}
            onOpenDeck={openDeck}
            onPlaytestDeck={playtestDeck}
            onInspectCard={setInspectingCard}
            onOpenAddCard={() => setAddModal({ open: true, mode: 'collection', deckId: null })}
            onOpenCreateDeck={() => {
              setActiveDeckId(null);
              setView('decks');
              setCreateDeckOpen(true);
            }}
          />
          </>
        )}

        {view === 'account' && (
          <AccountView
            firebaseConfig={firebaseConfig}
            firebaseEnvConfigured={isFirebaseEnvConfigured()}
            firebaseUser={firebaseUser}
            firebaseBusy={firebaseBusy}
            cloudSyncStatus={cloudSyncStatus}
            lastSyncedAt={lastSyncedAt}
            autoCloudSync={autoCloudSync}
            onToggleAutoSync={handleToggleAutoSync}
            onConfigureFirebase={handleConfigureFirebase}
            onDisconnectFirebase={handleDisconnectFirebase}
            onGoogleSignIn={handleGoogleSignIn}
            onEmailSignIn={handleEmailSignIn}
            onPasswordReset={handlePasswordReset}
            onResendVerification={handleResendVerification}
            onUpdateCloudProfile={handleUpdateCloudProfile}
            onCloudSignOut={handleCloudSignOut}
            onDeleteCloudAccount={handleDeleteCloudAccount}
            onPushCloud={handlePushCloudVault}
            onPullCloud={handlePullCloudVault}
            onStartFreshVault={() => handleStartFreshVault(true)}
            accounts={accounts}
            activeAccount={activeAccount}
            deviceId={deviceId}
            onSwitchAccount={handleSwitchAccount}
            onCreateLocalAccount={handleCreateLocalAccount}
            onRenameLocalAccount={handleRenameLocalAccount}
            collectionCount={collection.length}
            casesCount={binders.length}
            decksCount={decks.length}
            atlasPoolCount={atlasPool.length}
            onExportVault={handleExportVaultBackup}
            onRestoreVault={handleRestoreVaultBackup}
            onNotify={notify}
            initialAuthTab={accountInitialTab}
          />
        )}

        {view === 'collection' && (
          <CollectionView
            collection={collection}
            binders={binders}
            getCard={getCard}
            onInspectCard={setInspectingCard}
            onUpdateEntry={handleUpdateCollectionEntry}
            onDeleteEntry={handleDeleteCollectionEntry}
            onSaveBinder={handleSaveBinder}
            onDeleteBinder={handleDeleteBinder}
            onOpenAddCard={() => setAddModal({ open: true, mode: 'collection', deckId: null })}
            onOpenImportExport={({ tab, entries, label }) =>
              setImportExportModal({
                open: true,
                target: 'collection',
                tab,
                deckId: null,
                exportEntries: entries,
                exportLabel: label,
              })
            }
            onAddToWishlist={(name) => handleAddToWishlist(name)}
            onNotify={notify}
          />
        )}

        {view === 'scanner' && (
          <ScannerView
            binders={binders}
            decks={decks}
            ownedMap={ownedMap}
            onCacheCards={cacheDiscoveredCards}
            onSelectPrint={handleSelectPrint}
            onCommitBatch={handleCommitScannedBatch}
            onCommitBatchToDeck={handleCommitScannedBatchToDeck}
            onAddToWishlist={(name) => handleAddToWishlist(name)}
            onNotify={notify}
          />
        )}

        {view === 'smartbrew' && (
          <SmartDeckView
            getCard={getCard}
            ownedMap={ownedMap}
            onCacheCards={cacheDiscoveredCards}
            onSelectPrint={handleSelectPrint}
            onSaveDeck={handleSaveGeneratedDeck}
            onPlaytestGeneratedDeck={handlePlaytestGeneratedDeck}
            onAddMissingToWishlist={handleAddMissingToWishlist}
            onInspectCard={setInspectingCard}
            onNotify={notify}
            onShareDeckToCommunity={(deck) => {
              setCommunityPostDraft({
                kind: 'idea',
                title: deck.name,
                body: `Brewed with Smart Brew — ${deck.format} (${deck.cards.length} cards). Thoughts or cuts?`,
                format: deck.format,
                commander: deck.commander || null,
                colors: deck.colors || [],
                cards: deck.cards || [],
              });
              setCommunityInitialTab('feed');
              setView('community');
            }}
          />
        )}

        {view === 'tradelist' && (
          <TradeListView
            collection={collection}
            binders={binders}
            getCard={getCard}
            firebaseUser={firebaseUser}
            firebaseConfigured={Boolean(firebaseConfig)}
            tradeCatalogs={tradeCatalogs}
            onSaveTradeCatalogs={setTradeCatalogs}
            sharedSnapshot={sharedTrade}
            onExitShared={handleExitPublicCatalog}
            onOpenCommunityTrades={() => {
              setCommunityInitialTab('trades');
              setView('community');
            }}
            onInspectCard={setInspectingCard}
            onNotify={notify}
          />
        )}

        {view === 'community' && (
          <CommunityView
            firebaseUser={firebaseUser}
            firebaseConfigured={Boolean(firebaseConfig)}
            onGoToAccount={() => {
              setAccountInitialTab('signup');
              setView('account');
            }}
            collection={collection}
            binders={binders}
            decks={decks}
            atlasDecks={atlasDecks}
            atlasPool={atlasPool}
            wishlist={wishlist}
            ownedMap={ownedMap}
            friendships={friendships}
            proposals={tradeProposals}
            tradeHistory={tradeHistory}
            getCard={getCard}
            onSaveSharedDeck={handleSaveSharedDeck}
            onPlaytestDeck={(deckObj) => {
              setSharedDeck(deckObj);
              setPlaytestDeckId(deckObj.id);
              setView('playtest');
            }}
            onUndoTrade={handleUndoTrade}
            onInspectCard={setInspectingCard}
            onNotify={notify}
            initialSubTab={communityInitialTab}
            initialFriendLookup={communityFriendLookup}
            initialPostDraft={communityPostDraft}
            onClearPostDraft={() => setCommunityPostDraft(null)}
          />
        )}

        {view === 'decks' && (
          <DecksView
            decks={decks}
            activeDeckId={activeDeckId}
            sharedDeck={sharedDeck}
            onSaveSharedDeck={handleSaveSharedDeck}
            onExitSharedDeck={() => {
              setSharedDeck(null);
              if (window.location.hash.startsWith('#deck=')) {
                history.replaceState(null, '', window.location.pathname);
              }
            }}
            onSelectDeck={setActiveDeckId}
            getCard={getCard}
            ownedMap={ownedMap}
            onCreateDeck={handleCreateDeck}
            onSetDeckCommander={handleSetDeckCommander}
            onDeleteDeck={handleDeleteDeck}
            onUpdateDeckCardQty={handleUpdateDeckCardQty}
            onToggleDeckCardProxy={handleToggleDeckCardProxy}
            onMoveDeckCardBoard={handleMoveDeckCardBoard}
            onOpenAddCardToDeck={(deckId) => setAddModal({ open: true, mode: 'deck', deckId })}
            onAddSuggestedToDeck={(deckId, card) => {
              cacheDiscoveredCards([card]);
              if (card?.set && card?.collectorNumber) {
                setCustomCatalog((prev) => ({ ...prev, [card.name]: card }));
                setPrintPrefs((prev) => ({
                  ...prev,
                  [card.name]: { set: card.set, collectorNumber: card.collectorNumber },
                }));
              }
              handleAddCardToDeck(deckId, card.name, 1, 'main');
            }}
            onCacheCards={cacheDiscoveredCards}
            lastAddedDeckCard={lastAddedDeckCard}
            onInspectCard={setInspectingCard}
            onPlaytestDeck={playtestDeck}
            onOpenBuyListForDeck={openBuyListForDeck}
            onOpenImportDeck={() =>
              setImportExportModal({
                open: true,
                target: 'deck',
                tab: 'import',
                deckId: activeDeckId,
                exportEntries: null,
                exportLabel: null,
              })
            }
            onOpenImportExport={({ tab, deckId }) =>
              setImportExportModal({
                open: true,
                target: 'deck',
                tab,
                deckId: deckId ?? activeDeckId,
                exportEntries: null,
                exportLabel: null,
              })
            }
            onShareToCommunity={(deck) => {
              setCommunityPostDraft({
                kind: 'deck',
                title: deck.name,
                body: `Sharing my ${deck.format} deck — let me know what you'd tweak!`,
                deckId: deck.id,
              });
              setCommunityInitialTab('feed');
              setView('community');
            }}
            onNotify={notify}
            createModalOpen={createDeckOpen}
            setCreateModalOpen={setCreateDeckOpen}
          />
        )}

        {view === 'atlas' && (
          <AtlasView
            atlasPool={atlasPool}
            atlasDecks={atlasDecks}
            atlasLoadedState={atlasLoadedState}
            ownedMap={ownedMap}
            wishlist={wishlist}
            scryfallCache={scryfallCache}
            getCard={getCard}
            onCacheCards={cacheDiscoveredCards}
            onAddToWishlist={(name, qty = 1) => handleAddToWishlist(name, qty)}
            onAddMissingToWishlist={(items, noteLabel) => handleAddMissingToWishlist(items, noteLabel)}
            onOpenAddPoolCard={() => setAddModal({ open: true, mode: 'atlas_pool', deckId: null })}
            onOpenAddCoreCard={(deckId) => setAddModal({ open: true, mode: 'atlas_core', deckId })}
            onUpdatePoolEntry={handleUpdateAtlasPoolEntry}
            onRemovePoolEntry={handleRemoveAtlasPoolEntry}
            onCreateAtlasDeck={handleCreateAtlasDeck}
            onUpdateAtlasDeck={handleUpdateAtlasDeck}
            onDeleteAtlasDeck={handleDeleteAtlasDeck}
            onTogglePoolCardInDeck={handleTogglePoolCardInAtlasDeck}
            onUpdateCoreCardQty={handleUpdateAtlasCoreQty}
            onRemoveCoreCard={handleRemoveAtlasCoreCard}
            onPromoteCoreToPool={handlePromoteCoreToPool}
            onDemotePoolToCore={handleDemotePoolToCore}
            onImportAtlasDeckCards={handleImportAtlasDeckCards}
            onImportAtlasBundle={handleImportAtlasBundle}
            onSetLoadedLocation={handleSetAtlasLoadedLocation}
            onReturnDeckToPool={handleReturnAtlasDeckToPool}
            onPlaytestAtlasDeck={handlePlaytestAtlasDeck}
            onInspectCard={setInspectingCard}
            onNotify={notify}
          />
        )}

        {view === 'playtest' && (
          <ErrorBoundary onReset={() => setInCombatMode(false)}>
            <PlaytestView
              decks={playtestDecksList}
              activeDeckId={playtestDeckId}
              onSelectDeck={setPlaytestDeckId}
              getCard={getCard}
              scryfallCache={scryfallCache}
              onCacheCards={cacheDiscoveredCards}
              onInspectCard={setInspectingCard}
              activeAccountName={activeAccount?.name}
              appDarkMode={darkMode}
              onSetAppDarkMode={setDarkMode}
              inCombatMode={inCombatMode}
              onEnterCombat={() => {
                window.scrollTo(0, 0);
                setInCombatMode(true);
              }}
              onExit={() => {
                window.scrollTo(0, 0);
                setInCombatMode(false);
              }}
            />
          </ErrorBoundary>
        )}

        {view === 'buylist' && (
          <BuyListView
            key={buyListScope}
            decks={decks}
            atlasDecks={atlasDecks}
            wishlist={wishlist}
            ownedMap={ownedMap}
            getCard={getCard}
            initialScope={buyListScope}
            onOpenAddWishlist={() => setAddModal({ open: true, mode: 'wishlist', deckId: null })}
            onUpdateWishlistQty={handleUpdateWishlistQty}
            onRemoveWishlist={handleRemoveWishlist}
            onMarkPurchased={handleMarkPurchased}
            onSelectPrint={handleSelectPrint}
            onInspectCard={setInspectingCard}
            onNotify={notify}
          />
        )}
        </Suspense>
        {!hideAppChrome && (
          <footer className="mt-12 pt-5 border-t border-[var(--line)]/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
            <span>
              Vellum Deck Studio is unofficial Fan Content permitted under the Wizards of the Coast Fan Content Policy. Not approved/endorsed by Wizards.
            </span>
            <span className="inline-flex items-center gap-3">
              {!firebaseUser && (
                <button
                  type="button"
                  onClick={() => {
                    setGuestEntered(false);
                    try {
                      localStorage.removeItem('vellum_guest_entered');
                    } catch {
                      // ignore
                    }
                    window.scrollTo(0, 0);
                  }}
                  className="underline hover:text-[var(--ink)] cursor-pointer"
                >
                  About Vellum
                </button>
              )}
              <a href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--ink)]">
                Privacy
              </a>
              <a href={`${import.meta.env.BASE_URL}terms.html`} target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--ink)]">
                Terms
              </a>
              <button
                type="button"
                onClick={openUpdates}
                className="inline-flex items-center gap-1 font-mono-num underline hover:text-[var(--ink)] cursor-pointer"
              >
                {hasUnreadUpdates && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)]" aria-hidden="true" />
                )}
                v{APP_VERSION}
              </button>
              <span>
                Card data &amp; prices via{' '}
                <a
                  href="https://scryfall.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-[var(--ink)]"
                >
                  Scryfall
                </a>
              </span>
            </span>
          </footer>
        )}
      </main>

      {/* Mobile 5-Slot Bottom Tab Bar + More Drawer (hidden in Playtest Combat Mode) */}
      {!hideAppChrome && (() => {
        const moreActive = MOBILE_MORE_ITEMS.some((m) => m.id === view) || view === 'account';
        const moreBadge = communityBadgeCount;
        const orderedTabs = [
          MOBILE_PRIMARY_ITEMS[0], // Home
          MOBILE_PRIMARY_ITEMS[1], // Vault
          MOBILE_PRIMARY_ITEMS[2], // Scan (center thumb slot)
          MOBILE_PRIMARY_ITEMS[3], // Decks
        ];
        return (
          <>
            <nav
              aria-label="Primary navigation"
              className="lg:hidden fixed bottom-0 inset-x-0 z-30 safe-bottom grid grid-cols-5 items-end border-t border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur-md px-2 pt-1.5"
            >
              {orderedTabs.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                const isScan = item.id === 'scanner';
                if (isScan) {
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setMobileMoreOpen(false);
                        setView(item.id);
                      }}
                      className="flex flex-col items-center justify-center gap-1 pb-1 cursor-pointer group"
                      aria-current={active ? 'page' : undefined}
                    >
                      <span
                        className={`-mt-4 w-12 h-12 rounded-2xl flex items-center justify-center transition-transform active:scale-95 ${
                          active
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)] ring-2 ring-[var(--accent-glow)]'
                            : 'bg-[var(--accent)] text-[var(--accent-ink)]'
                        }`}
                        style={{ boxShadow: 'var(--shadow-float)' }}
                      >
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className={`text-[10.5px] font-medium leading-none ${active ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)]'}`}>
                        {item.short}
                      </span>
                    </button>
                  );
                }
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      if (item.id === 'decks') {
                        setActiveDeckId(null);
                        setSharedDeck(null);
                      }
                      setMobileMoreOpen(false);
                      setView(item.id);
                    }}
                    className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl pb-1 text-[10.5px] font-medium leading-none cursor-pointer transition-colors ${
                      active ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)]'
                    }`}
                    aria-current={active ? 'page' : undefined}
                  >
                    <span
                      className={`px-3 py-1 rounded-full transition-all duration-200 ${
                        active ? 'bg-[var(--accent-soft)] scale-105' : ''
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px]" />
                    </span>
                    <span>{item.short}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setMobileMoreOpen((o) => !o)}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl pb-1 text-[10.5px] font-medium leading-none cursor-pointer transition-colors ${
                  mobileMoreOpen || moreActive ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)]'
                }`}
                aria-expanded={mobileMoreOpen}
                aria-label="More modules and settings"
              >
                <span
                  className={`relative px-3 py-1 rounded-full transition-all duration-200 ${
                    mobileMoreOpen || moreActive ? 'bg-[var(--accent-soft)] scale-105' : ''
                  }`}
                >
                  <LayoutGrid className="w-[18px] h-[18px]" />
                  {moreBadge > 0 && (
                    <span className="absolute top-0.5 right-2 w-2 h-2 rounded-full bg-[var(--danger)] ring-2 ring-[var(--surface)]" />
                  )}
                </span>
                <span>More</span>
              </button>
            </nav>

            {mobileMoreOpen && (
              <div
                className="lg:hidden fixed inset-0 z-40 flex items-end bg-black/48 backdrop-blur-[2px]"
                onClick={() => setMobileMoreOpen(false)}
                role="dialog"
                aria-modal="true"
                aria-label="All modules"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="animate-sheet safe-bottom w-full rounded-t-[24px] border-t border-[var(--line-strong)] bg-[var(--surface)] px-4 pt-3 pb-5 space-y-4 max-h-[85dvh] overflow-y-auto overscroll-contain"
                  style={{ boxShadow: 'var(--shadow-float)' }}
                >
                  <div className="w-10 h-1 rounded-full bg-[var(--line-strong)] mx-auto" />

                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Modules</h2>
                    <button
                      type="button"
                      onClick={() => setMobileMoreOpen(false)}
                      className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-subtle)] cursor-pointer"
                      aria-label="Close menu"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {MOBILE_MORE_ITEMS.map((item) => {
                      const Icon = item.icon;
                      const active = view === item.id;
                      const badge =
                        item.id === 'atlas'
                          ? atlasPool.length
                          : item.id === 'buylist'
                          ? totalMissingCount + wishlist.length
                          : item.id === 'community'
                          ? communityBadgeCount
                          : null;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            if (item.id === 'buylist') setBuyListScope('all');
                            if (item.id === 'decks') {
                              setActiveDeckId(null);
                              setSharedDeck(null);
                            }
                            setMobileMoreOpen(false);
                            setView(item.id);
                          }}
                          className={`min-h-[68px] p-3.5 rounded-2xl border text-left flex flex-col justify-between gap-2 cursor-pointer transition-colors ${
                            active
                              ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                              : 'bg-[var(--bg)]/70 border-[var(--line)] text-[var(--ink)] hover:border-[var(--line-strong)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Icon className="w-[18px] h-[18px] shrink-0" />
                            {badge !== null && badge > 0 && (
                              <span
                                className={`font-mono-num text-[10.5px] px-1.5 py-0.5 rounded-full ${
                                  active
                                    ? 'bg-white/20 text-inherit'
                                    : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)]'
                                }`}
                              >
                                {badge}
                              </span>
                            )}
                          </div>
                          <div>
                            <div className="text-[13.5px] font-semibold leading-tight">{item.label}</div>
                            <div
                              className={`text-[11px] mt-0.5 leading-snug truncate ${
                                active ? 'opacity-80' : 'text-[var(--ink-muted)]'
                              }`}
                            >
                              {item.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Account Row */}
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      setView('account');
                    }}
                    className={`w-full flex items-center gap-3 p-3 rounded-2xl border text-left cursor-pointer transition-colors ${
                      view === 'account'
                        ? 'border-[var(--ink)] bg-[var(--accent-soft)]'
                        : 'border-[var(--line)] bg-[var(--bg)]/70'
                    }`}
                  >
                    {firebaseUser?.photoURL ? (
                      <img
                        src={firebaseUser.photoURL}
                        alt=""
                        className="w-9 h-9 rounded-full object-cover border border-[var(--line-strong)] shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span
                        className="w-9 h-9 rounded-full flex items-center justify-center text-white text-[13px] font-semibold shrink-0"
                        style={{ backgroundColor: activeAccount?.avatarColor || '#6366f1' }}
                      >
                        {(firebaseUser?.displayName || activeAccount?.name || 'P').slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-semibold text-[var(--ink)] truncate">
                        {firebaseUser?.displayName || 'Account & Cloud Sync'}
                      </div>
                      <div className="text-[11.5px] text-[var(--ink-muted)] truncate">
                        {firebaseUser
                          ? cloudSyncStatus === 'syncing'
                            ? 'Syncing vault…'
                            : cloudSyncStatus === 'error'
                            ? 'Sync issue · Tap to retry'
                            : cloudSyncStatus === 'synced'
                            ? 'Cloud synced · Tap to manage'
                            : 'Connecting cloud… · Tap to manage'
                          : `Guest device · ${deviceId.slice(-4).toUpperCase()}`}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
                  </button>

                  {/* What's New Row */}
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      openUpdates();
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--ink)]">
                      <Sparkles className="w-4 h-4 text-[var(--ink-secondary)]" />
                      What&apos;s New
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono-num text-[11px] text-[var(--ink-muted)]">
                      {hasUnreadUpdates && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)]" aria-hidden="true" />
                      )}
                      v{APP_VERSION}
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </button>

                  {/* Quick Preferences Row */}
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setDarkMode((d) => !d)}
                      className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] text-[12.5px] font-medium text-[var(--ink-secondary)] cursor-pointer"
                    >
                      {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                      {darkMode ? 'Light' : 'Dark'}
                    </button>
                    <button
                      type="button"
                      disabled={syncState === 'syncing'}
                      onClick={() => runDailyPriceRefresh({ force: true, quiet: false })}
                      className="min-h-[42px] px-3.5 rounded-xl border border-[var(--line)] inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--ink-secondary)] disabled:opacity-45 cursor-pointer"
                      title={pricesUpdatedLabel}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncState === 'syncing' ? 'animate-spin' : ''}`} />
                      Prices
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = currency === 'USD' ? 'EUR' : 'USD';
                        setCurrency(next);
                        window.__SIGIL_CURRENCY = next;
                        notify(`Switched pricing to ${next}`);
                      }}
                      className="min-h-[42px] px-3.5 rounded-xl border border-[var(--line)] font-mono-num text-[12.5px] font-medium text-[var(--ink-secondary)] cursor-pointer"
                    >
                      {currency}
                    </button>
                    <a
                      href={`https://github.com/quantumcloudservices/vellum-deck-studio/issues/new?title=${encodeURIComponent(`[Beta Feedback] ${view}`)}&body=${encodeURIComponent(`**Module:** ${view}\n**URL:** ${typeof window !== 'undefined' ? window.location.origin + window.location.pathname : ''}\n\n**What happened / suggestion:**\n`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-3.5 rounded-xl border border-[var(--line)] inline-flex items-center justify-center text-[var(--ink-secondary)]"
                      aria-label="Send feedback"
                    >
                      <MessageSquarePlus className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              </div>
            )}
          </>
        );
      })()}

      {/* Slide-Over Card Inspector */}
      <CardInspectorModal
        cardName={inspectingCard}
        getCard={getCard}
        collection={collection}
        binders={binders}
        decks={decks}
        wishlist={wishlist}
        onClose={() => setInspectingCard(null)}
        onUpdateCollectionEntry={handleUpdateCollectionEntry}
        onAddCollectionEntry={handleAddCollectionEntry}
        onDeleteCollectionEntry={handleDeleteCollectionEntry}
        onAddCardToDeck={handleAddCardToDeck}
        onAddToWishlist={(name) => handleAddToWishlist(name)}
        onSelectPrint={handleSelectPrint}
        onNotify={notify}
      />

      {/* Unified Import / Export Modal (TXT / CSV / XLSX) */}
      <ImportExportModal
        open={importExportModal.open}
        initialTab={importExportModal.tab}
        target={importExportModal.target}
        activeDeckId={importExportModal.deckId}
        binders={binders}
        decks={decks}
        collection={collection}
        exportEntries={importExportModal.exportEntries}
        exportLabel={importExportModal.exportLabel}
        getCard={getCard}
        scryfallCache={scryfallCache}
        onClose={() => setImportExportModal((s) => ({ ...s, open: false }))}
        onCacheCards={cacheDiscoveredCards}
        onImportCollection={handleImportCollectionEntries}
        onImportDeck={handleImportDeckEntries}
        onNotify={notify}
      />

      {/* Scryfall Live Add Card Modal */}
      <AddCardModal
        open={addModal.open}
        mode={addModal.mode}
        targetDeckName={targetDeckForModal?.name}
        catalogCards={combinedCatalog}
        binders={binders}
        decks={decks}
        atlasDecks={atlasDecks}
        ownedMap={ownedMap}
        wishlist={wishlist}
        atlasPool={atlasPool}
        onAddToWishlist={(name, qty = 1) => handleAddToWishlist(name, qty)}
        onClose={() => setAddModal({ open: false, mode: 'collection', deckId: null })}
        onSelectCard={handleAddModalSelect}
        onCacheCards={cacheDiscoveredCards}
      />

      {/* New Cloud Account Onboarding Choice (Start Fresh vs Keep Samples) */}
      {onboardingPrompt && (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[3px]"
          role="dialog"
          aria-modal="true"
          aria-label="Set up your new Vellum vault"
        >
          <div
            className="animate-modal w-full max-w-md rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] p-6 space-y-4"
            style={{ boxShadow: 'var(--shadow-float)' }}
          >
            <div>
              <div className="font-mono-num text-[10px] uppercase tracking-[0.12em] text-[#d8a962] mb-1">
                Welcome to Vellum Deck Studio
              </div>
              <h2 className="text-[20px] font-semibold tracking-[-0.02em]">
                Hi {onboardingPrompt.user?.displayName || 'Planeswalker'}!
              </h2>
              <p className="text-[13px] text-[var(--ink-secondary)] mt-1 leading-relaxed">
                This is a brand-new cloud account. How would you like to initialize your vault?
              </p>
            </div>
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={firebaseBusy}
                onClick={() => handleStartFreshVault(true)}
                className="w-full p-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-left cursor-pointer hover:opacity-90 disabled:opacity-50"
              >
                <div className="text-[13.5px] font-semibold">Start Fresh (Empty Vault)</div>
                <div className="text-[11.5px] opacity-80 mt-0.5">
                  Clear starter demo cards and begin adding your own collection, cases, and decks.
                </div>
              </button>
              <button
                type="button"
                disabled={firebaseBusy}
                onClick={handleKeepSamplesForNewUser}
                className="w-full p-3.5 rounded-xl border border-[var(--line-strong)] bg-[var(--bg)] text-left cursor-pointer hover:bg-[var(--surface-subtle)] disabled:opacity-50"
              >
                <div className="text-[13.5px] font-semibold text-[var(--ink)]">Keep Starter Samples</div>
                <div className="text-[11.5px] text-[var(--ink-muted)] mt-0.5">
                  Save the sample decks &amp; cards to explore features first — edit or clear anytime.
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Versioned Updates / Changelog Modal */}
      <UpdatesModal
        open={updatesOpen}
        onClose={() => setUpdatesOpen(false)}
      />

      {/* Command Palette */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={setView}
        onOpenDeck={openDeck}
        onPlaytestDeck={(deckId) => {
          setPlaytestDeckId(deckId);
          setView('playtest');
        }}
        onInspectCard={setInspectingCard}
        onOpenAddCard={() => setAddModal({ open: true, mode: 'collection', deckId: null })}
        decks={decks}
        catalog={combinedCatalog}
        getCard={getCard}
      />

      {/* Install App Instructions Modal (iOS Safari / Desktop fallback) */}
      {showInstallModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-black/45 backdrop-blur-[2px]"
          onClick={() => setShowInstallModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Install Vellum Deck Studio"
        >
          <div
            className="animate-modal w-full max-w-md rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
            style={{ boxShadow: 'var(--shadow-float)' }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="Vellum icon" className="w-11 h-11 rounded-xl border border-[var(--line)]" />
                <div>
                  <h2 className="text-[18px] font-semibold tracking-[-0.02em]">Install Vellum</h2>
                  <p className="text-[12px] text-[var(--ink-muted)]">Native app feel · Offline vault access</p>
                </div>
              </div>
              <button
                onClick={() => setShowInstallModal(false)}
                className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-[13px] text-[var(--ink-secondary)]">
              <div className="p-3 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 space-y-1">
                <div className="font-semibold text-[var(--ink)]">iPhone / iPad (Safari)</div>
                <p className="text-[12.5px]">Tap the <strong>Share</strong> button, then choose <strong>Add to Home Screen</strong>. Vellum launches full-screen with its own icon and camera scanner.</p>
              </div>
              <div className="p-3 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 space-y-1">
                <div className="font-semibold text-[var(--ink)]">Android / Chrome / Edge</div>
                <p className="text-[12.5px]">Open the browser menu and select <strong>Install app</strong> (or click the install icon in the address bar).</p>
              </div>
              <div className="p-3 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 space-y-1">
                <div className="font-semibold text-[var(--ink)]">Native App Store / Play Store Ready</div>
                <p className="text-[12px]">Includes <code className="font-mono-num">capacitor.config.json</code> for packaging directly via <code className="font-mono-num">npx cap add ios android</code>.</p>
              </div>
            </div>

            <button
              onClick={() => setShowInstallModal(false)}
              className="w-full py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:opacity-90 cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          className="animate-modal fixed top-[calc(env(safe-area-inset-top,0px)+64px)] lg:top-auto lg:bottom-6 right-4 lg:right-6 left-4 lg:left-auto z-50 pointer-events-none inline-flex items-center justify-center lg:justify-start gap-2 px-4 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium"
          style={{ boxShadow: 'var(--shadow-float)' }}
          role="status"
        >
          <Check className="w-3.5 h-3.5" />
          {toast}
        </div>
      )}
    </div>
  );
}
