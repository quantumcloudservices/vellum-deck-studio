// Public-facing Trading Binder & Sell Catalog Firestore service.
// Stores sanitized read-only storefronts at publicCatalogs/{slug} so non-users and users
// can browse via #catalog=<slug> with zero login required. Never stores email or private vault data.

import { getFirebaseClients, isFirebaseConfigured } from './firebaseService.js';
import {
  buildCatalogSnapshotPayload,
  isValidCatalogSlug,
  normalizeCatalogItem,
} from './tradeShare.js';

const COLLECTION = 'publicCatalogs';

export async function publishPublicCatalog(uid, catalog, resolvedItems, { isPublic = true } = {}) {
  if (!isFirebaseConfigured()) {
    throw new Error('Sign in with a Vellum account to publish live links (or use Snapshot Link to share offline).');
  }
  if (!uid) throw new Error('Sign in to publish a live public catalog link.');
  const slug = String(catalog?.slug || '').trim().toLowerCase();
  if (!isValidCatalogSlug(slug)) {
    throw new Error('Slug must be 4–62 characters (lowercase letters, numbers, and hyphens only).');
  }

  const { db } = await getFirebaseClients();
  const { doc, getDoc, setDoc } = await import('firebase/firestore');
  const ref = doc(db, COLLECTION, slug);

  // Prevent accidentally hijacking another user's slug with a clear error message
  const existing = await getDoc(ref).catch(() => null);
  if (existing?.exists() && existing.data()?.ownerUid && existing.data().ownerUid !== uid) {
    throw new Error(`The link "${slug}" is already claimed by another collector. Pick a different slug.`);
  }

  const snapshot = buildCatalogSnapshotPayload(catalog, resolvedItems);
  const now = new Date().toISOString();
  const body = {
    slug,
    ownerUid: uid,
    isPublic: Boolean(isPublic),
    ...snapshot,
    updatedAt: now,
    createdAt: existing?.exists() && existing.data()?.createdAt ? existing.data().createdAt : now,
  };

  const byteSize = new TextEncoder().encode(JSON.stringify(body)).length;
  if (byteSize > 850_000) {
    throw new Error('Catalog is too large for a single live link. Trim it to 250 cards or fewer.');
  }

  await setDoc(ref, body);
  return body;
}

export async function unpublishPublicCatalog(uid, slug) {
  if (!uid || !isValidCatalogSlug(slug) || !isFirebaseConfigured()) return;
  const { db } = await getFirebaseClients();
  const { doc, deleteDoc } = await import('firebase/firestore');
  await deleteDoc(doc(db, COLLECTION, slug));
}

export async function fetchPublicCatalog(slug) {
  const clean = String(slug || '').trim().toLowerCase();
  if (!isValidCatalogSlug(clean) || !isFirebaseConfigured()) return null;
  const { db } = await getFirebaseClients();
  const { doc, getDoc } = await import('firebase/firestore');
  const snap = await getDoc(doc(db, COLLECTION, clean));
  if (!snap.exists()) return null;
  const data = snap.data() || {};
  return {
    slug: data.slug || clean,
    ownerUid: data.ownerUid || '',
    isPublic: Boolean(data.isPublic),
    title: typeof data.title === 'string' ? data.title : 'Trades & Singles',
    handle: typeof data.handle === 'string' ? data.handle : '@collector',
    contact: typeof data.contact === 'string' ? data.contact : '',
    note: typeof data.note === 'string' ? data.note : '',
    type: ['trade', 'sell', 'both'].includes(data.type) ? data.type : 'trade',
    ratePct: Math.min(200, Math.max(10, Number(data.ratePct) || 90)),
    groupBy: ['sections', 'binder', 'type', 'color', 'rarity', 'none'].includes(data.groupBy)
      ? data.groupBy
      : 'sections',
    sortBy: ['custom', 'price_desc', 'price_asc', 'name_asc', 'rarity_desc', 'mv_asc'].includes(data.sortBy)
      ? data.sortBy
      : 'custom',
    showMarkets: data.showMarkets !== false,
    sections: Array.isArray(data.sections) ? data.sections.filter((s) => typeof s === 'string') : [],
    items: Array.isArray(data.items)
      ? data.items.map((it, idx) => normalizeCatalogItem(it, idx)).filter(Boolean)
      : [],
    updatedAt: data.updatedAt || null,
    source: 'live',
  };
}
