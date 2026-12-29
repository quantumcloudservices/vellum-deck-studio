// Per-device isolated local accounts + social sign-in scaffolding (Google, Discord, Apple, Email).
// During local development each browser/device keeps its own accounts & vaults in localStorage
// so testing across desktop and phone never mixes decks or collections.

const DEVICE_ID_KEY = 'sigil_device_id';
const ACCOUNTS_KEY = 'sigil_accounts_v1';
const ACTIVE_ACCOUNT_KEY = 'sigil_active_account_id';
const LEGACY_STORAGE_KEY = 'sigil_mtg_state_v1';

export function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = `dev-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return 'dev-local';
  }
}

export function getAccountStorageKey(accountId) {
  // Keep legacy key for the migrated default account so existing vault data is preserved
  if (accountId === 'acct-primary') return LEGACY_STORAGE_KEY;
  return `sigil_vault_${accountId}`;
}

export function loadAccounts() {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  const deviceId = getDeviceId();
  const def = [
    {
      id: 'acct-primary',
      name: `Player (${deviceId.slice(-4).toUpperCase()})`,
      email: '',
      provider: 'local',
      avatarColor: '#6366f1',
      deviceId,
      createdAt: new Date().toISOString().slice(0, 10),
    },
  ];
  saveAccounts(def);
  return def;
}

export function saveAccounts(accounts) {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // ignore
  }
}

export function getActiveAccountId(accounts = loadAccounts()) {
  try {
    const saved = localStorage.getItem(ACTIVE_ACCOUNT_KEY);
    if (saved && accounts.some((a) => a.id === saved)) return saved;
  } catch {
    // ignore
  }
  const first = accounts[0]?.id || 'acct-primary';
  setActiveAccountId(first);
  return first;
}

export function setActiveAccountId(accountId) {
  try {
    localStorage.setItem(ACTIVE_ACCOUNT_KEY, accountId);
  } catch {
    // ignore
  }
}

const AVATAR_PALETTE = ['#6366f1', '#2864a8', '#8a5a8c', '#c7a24b', '#c44a32', '#6e7380'];

export function createLocalAccount({ name, email = '', provider = 'local' }) {
  const existing = loadAccounts();
  const cleanName = String(name || '').trim() || `Player ${existing.length + 1}`;
  const acct = {
    id: `acct-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    email: String(email || '').trim(),
    provider,
    avatarColor: AVATAR_PALETTE[existing.length % AVATAR_PALETTE.length],
    deviceId: getDeviceId(),
    createdAt: new Date().toISOString().slice(0, 10),
  };
  const next = [...existing, acct];
  saveAccounts(next);
  setActiveAccountId(acct.id);
  return { account: acct, accounts: next };
}

export function renameAccount(accountId, nextName) {
  const existing = loadAccounts();
  const next = existing.map((a) =>
    a.id === accountId ? { ...a, name: String(nextName || '').trim() || a.name } : a
  );
  saveAccounts(next);
  return next;
}

const IDB_NAME = 'sigil_vault_idb_v1';
const IDB_STORE = 'vaults';

function openVaultIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function mirrorVaultToIdb(accountId, state) {
  try {
    const db = await openVaultIdb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(state, getAccountStorageKey(accountId));
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // non-fatal mirror
  }
}

export function loadAccountVault(accountId) {
  try {
    const raw = localStorage.getItem(getAccountStorageKey(accountId));
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function loadAccountVaultFromIdb(accountId) {
  try {
    const db = await openVaultIdb();
    const data = await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(getAccountStorageKey(accountId));
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

export function saveAccountVault(accountId, state) {
  mirrorVaultToIdb(accountId, state);
  try {
    localStorage.setItem(getAccountStorageKey(accountId), JSON.stringify(state));
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    const quotaExceeded =
      err?.name === 'QuotaExceededError' || err?.code === 22 || err?.code === 1014;
    return { ok: false, quotaExceeded };
  }
}

export function buildVaultBackup(account, state) {
  return {
    app: 'vellum-deck-studio',
    version: 2,
    exportedAt: new Date().toISOString(),
    accountName: account?.name || 'Player',
    collection: Array.isArray(state?.collection) ? state.collection : [],
    binders: Array.isArray(state?.binders) ? state.binders : [],
    decks: Array.isArray(state?.decks) ? state.decks : [],
    wishlist: Array.isArray(state?.wishlist) ? state.wishlist : [],
    atlasPool: Array.isArray(state?.atlasPool) ? state.atlasPool : [],
    atlasDecks: Array.isArray(state?.atlasDecks) ? state.atlasDecks : [],
    atlasLoadedState:
      state?.atlasLoadedState && typeof state.atlasLoadedState === 'object'
        ? state.atlasLoadedState
        : {},
    printPrefs:
      state?.printPrefs && typeof state.printPrefs === 'object'
        ? state.printPrefs
        : {},
    tradeCatalogs: Array.isArray(state?.tradeCatalogs) ? state.tradeCatalogs : [],
    customCatalog:
      state?.customCatalog && typeof state.customCatalog === 'object'
        ? state.customCatalog
        : {},
  };
}

export function parseVaultBackup(jsonText) {
  if (typeof jsonText !== 'string' || jsonText.length > 25_000_000) {
    return { ok: false, error: 'Backup file is invalid or exceeds 25 MB.' };
  }
  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || !['vellum-deck-studio', 'sigil-mtg'].includes(parsed.app)) {
      return { ok: false, error: 'Not a valid Vellum vault backup (.json).' };
    }
    return {
      ok: true,
      data: {
        collection: Array.isArray(parsed.collection) ? parsed.collection : [],
        binders: Array.isArray(parsed.binders) ? parsed.binders : [],
        decks: Array.isArray(parsed.decks) ? parsed.decks : [],
        wishlist: Array.isArray(parsed.wishlist) ? parsed.wishlist : [],
        atlasPool: Array.isArray(parsed.atlasPool) ? parsed.atlasPool : [],
        atlasDecks: Array.isArray(parsed.atlasDecks) ? parsed.atlasDecks : [],
        atlasLoadedState:
          parsed.atlasLoadedState && typeof parsed.atlasLoadedState === 'object' && !Array.isArray(parsed.atlasLoadedState)
            ? parsed.atlasLoadedState
            : {},
        printPrefs:
          parsed.printPrefs && typeof parsed.printPrefs === 'object' && !Array.isArray(parsed.printPrefs)
            ? parsed.printPrefs
            : {},
        tradeCatalogs: Array.isArray(parsed.tradeCatalogs) ? parsed.tradeCatalogs : [],
        customCatalog:
          parsed.customCatalog && typeof parsed.customCatalog === 'object' && !Array.isArray(parsed.customCatalog)
            ? parsed.customCatalog
            : {},
      },
    };
  } catch {
    return { ok: false, error: 'Could not parse JSON backup file.' };
  }
}
