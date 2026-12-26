// Firebase Spark-tier Community service for Vellum Deck Studio:
// - Public profiles (@handle + short VEL-XXXX Friend ID + blinded SHA-256 email lookup)
// - Mutual friend requests (by email, Friend ID, or @handle)
// - Friend activity & deck/idea feed with likes & comments
// - Private 1:1 direct messaging (strictly accepted friends only)
// - Opt-in trading binder sync & two-phase trade proposals

import { getFirebaseClients } from './firebaseService.js';

export function makePairId(uidA, uidB) {
  return String(uidA) < String(uidB) ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

export function normalizeHandle(raw = '') {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 20);
}

export function generateFriendCode(uid = '') {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let seed = 0;
  for (let i = 0; i < uid.length; i++) seed = (seed * 31 + uid.charCodeAt(i)) >>> 0;
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += alphabet[(seed + Math.floor(Math.random() * alphabet.length)) % alphabet.length];
    seed = (seed * 1103515245 + 12345) >>> 0;
  }
  return `VEL-${code}`;
}

export async function sha256Hex(text = '') {
  const clean = String(text || '').trim().toLowerCase();
  const data = new TextEncoder().encode(clean);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ---------------------------------------------------------------------------
// 1. PUBLIC PROFILES, @HANDLES, FRIEND ID & BLINDED EMAIL LOOKUP
// ---------------------------------------------------------------------------

export async function getMyPublicProfile(uid) {
  const { db } = await getFirebaseClients();
  const { doc, getDoc } = await import('firebase/firestore');
  const snap = await getDoc(doc(db, 'publicProfiles', uid));
  return snap.exists() ? snap.data() : null;
}

export async function savePublicProfile({
  user,
  handle,
  bio = '',
  favoriteFormat = 'Commander',
  tradeRatePct = 90,
  discoverableByEmail = true,
  existingProfile = null,
}) {
  if (!user?.uid) throw new Error('Sign in to set up your Community profile.');
  const cleanHandle = normalizeHandle(handle);
  if (cleanHandle.length < 3) {
    throw new Error('Handle must be at least 3 characters (letters, numbers, or _).');
  }
  const { db } = await getFirebaseClients();
  const { doc, getDoc, writeBatch } = await import('firebase/firestore');

  // Verify handle availability if changed
  const oldHandle = existingProfile?.handle || '';
  if (cleanHandle !== oldHandle) {
    const hSnap = await getDoc(doc(db, 'handles', cleanHandle));
    if (hSnap.exists() && hSnap.data()?.uid !== user.uid) {
      throw new Error(`@${cleanHandle} is already taken. Try another handle.`);
    }
  }

  let friendCode = existingProfile?.friendCode || generateFriendCode(user.uid);
  if (!existingProfile?.friendCode) {
    // Retry once if collision
    const cSnap = await getDoc(doc(db, 'friendCodes', friendCode));
    if (cSnap.exists() && cSnap.data()?.uid !== user.uid) {
      friendCode = `VEL-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    }
  }

  const batch = writeBatch(db);
  const now = new Date().toISOString();
  const profileData = {
    uid: user.uid,
    handle: cleanHandle,
    friendCode,
    displayName: String(user.displayName || cleanHandle).slice(0, 60),
    photoURL: user.photoURL || null,
    bio: String(bio || '').trim().slice(0, 240),
    favoriteFormat: String(favoriteFormat || 'Commander').slice(0, 24),
    tradeRatePct: Math.min(150, Math.max(50, Number(tradeRatePct) || 90)),
    discoverableByEmail: Boolean(discoverableByEmail),
    updatedAt: now,
  };

  batch.set(doc(db, 'publicProfiles', user.uid), profileData, { merge: true });
  if (cleanHandle !== oldHandle) {
    batch.set(doc(db, 'handles', cleanHandle), { uid: user.uid, createdAt: now });
    if (oldHandle) {
      batch.delete(doc(db, 'handles', oldHandle));
    }
  }
  if (!existingProfile?.friendCode) {
    batch.set(doc(db, 'friendCodes', friendCode), { uid: user.uid, createdAt: now });
  }

  // Blinded email hash lookup (never stores raw email anywhere in Community!)
  if (user.email) {
    const emailHash = await sha256Hex(user.email);
    const emailRef = doc(db, 'emailLookups', emailHash);
    if (discoverableByEmail) {
      batch.set(emailRef, {
        uid: user.uid,
        handle: cleanHandle,
        displayName: profileData.displayName,
        photoURL: profileData.photoURL,
        updatedAt: now,
      });
    } else if (existingProfile?.discoverableByEmail) {
      batch.delete(emailRef);
    }
  }

  await batch.commit();
  return profileData;
}

export async function lookupUserForFriend(identifier) {
  const raw = String(identifier || '').trim();
  if (!raw) throw new Error('Enter an email, @handle, or Friend ID (VEL-XXXX).');
  const { db } = await getFirebaseClients();
  const { doc, getDoc } = await import('firebase/firestore');

  let targetUid = null;
  if (raw.includes('@') && raw.includes('.')) {
    const hash = await sha256Hex(raw);
    const snap = await getDoc(doc(db, 'emailLookups', hash));
    if (snap.exists()) targetUid = snap.data()?.uid;
  } else if (/^VEL-[A-Z0-9]{4,8}$/i.test(raw)) {
    const snap = await getDoc(doc(db, 'friendCodes', raw.toUpperCase()));
    if (snap.exists()) targetUid = snap.data()?.uid;
  } else {
    const h = normalizeHandle(raw);
    if (h.length >= 3) {
      const snap = await getDoc(doc(db, 'handles', h));
      if (snap.exists()) targetUid = snap.data()?.uid;
    }
  }

  if (!targetUid) {
    throw new Error('No Vellum user found for that email, @handle, or Friend ID.');
  }
  const pSnap = await getDoc(doc(db, 'publicProfiles', targetUid));
  if (!pSnap.exists()) {
    throw new Error('That player has not set up their Community profile yet.');
  }
  return pSnap.data();
}

// ---------------------------------------------------------------------------
// 2. FRIENDS & REQUESTS (MUTUAL ACCEPTANCE)
// ---------------------------------------------------------------------------

export async function sendFriendRequest(myProfile, targetProfile) {
  if (!myProfile?.uid || !targetProfile?.uid) throw new Error('Missing profile details.');
  if (myProfile.uid === targetProfile.uid) throw new Error('You cannot add yourself as a friend.');
  const { db } = await getFirebaseClients();
  const { doc, getDoc, setDoc } = await import('firebase/firestore');
  const pairKey = makePairId(myProfile.uid, targetProfile.uid);
  const ref = doc(db, 'friendRequests', pairKey);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    const st = existing.data()?.status;
    if (st === 'accepted') throw new Error(`You are already friends with @${targetProfile.handle}.`);
    if (st === 'pending') throw new Error(`A friend request with @${targetProfile.handle} is already pending.`);
    if (st === 'blocked') throw new Error('Unable to send friend request to this user.');
  }
  const now = new Date().toISOString();
  const payload = {
    id: pairKey,
    participants: [myProfile.uid, targetProfile.uid].sort(),
    fromUid: myProfile.uid,
    toUid: targetProfile.uid,
    fromHandle: myProfile.handle,
    fromName: myProfile.displayName,
    fromPhoto: myProfile.photoURL || null,
    toHandle: targetProfile.handle,
    toName: targetProfile.displayName,
    toPhoto: targetProfile.photoURL || null,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  };
  await setDoc(ref, payload);
  return payload;
}

export async function listMyFriendships(uid) {
  const { db } = await getFirebaseClients();
  const { collection, getDocs, query, where } = await import('firebase/firestore');
  const q = query(collection(db, 'friendRequests'), where('participants', 'array-contains', uid));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function subscribeMyFriendships(uid, cb) {
  const { db } = await getFirebaseClients();
  const { collection, onSnapshot, query, where } = await import('firebase/firestore');
  const q = query(collection(db, 'friendRequests'), where('participants', 'array-contains', uid));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export async function respondToFriendRequest(pairKey, status, actorUid = null) {
  const { db } = await getFirebaseClients();
  const { doc, updateDoc, deleteDoc } = await import('firebase/firestore');
  const ref = doc(db, 'friendRequests', pairKey);
  if (status === 'remove' || status === 'cancel' || status === 'declined') {
    await deleteDoc(ref);
    return;
  }
  const patch = { status, updatedAt: new Date().toISOString() };
  if (status === 'blocked' && actorUid) patch.blockedBy = actorUid;
  await updateDoc(ref, patch);
}

// ---------------------------------------------------------------------------
// 3. COMMUNITY FEED (NOTES, DECKS, IDEAS, PULLS, TRADE ALERTS)
// ---------------------------------------------------------------------------

export async function publishCommunityPost({
  myProfile,
  kind = 'note', // 'note' | 'deck' | 'idea' | 'pull' | 'trade'
  visibility = 'friends', // 'friends' | 'public'
  body = '',
  title = '',
  format = 'Commander',
  bracket = 'B3',
  commander = null,
  colors = [],
  cards = [],
  tags = [],
  estUsd = 0,
}) {
  if (!myProfile?.uid) throw new Error('Set up your Community profile first.');
  const { db } = await getFirebaseClients();
  const { addDoc, collection } = await import('firebase/firestore');
  const compactCards = (cards || []).slice(0, 150).map((c) => {
    if (Array.isArray(c)) return c;
    return [
      String(c.name || c.n || '').slice(0, 120),
      Math.max(1, Number(c.qty ?? c.q ?? 1) || 1),
      c.board === 'commander' ? 'c' : c.board === 'sideboard' ? 's' : 'm',
    ];
  });
  const now = new Date().toISOString();
  const post = {
    ownerUid: myProfile.uid,
    ownerHandle: myProfile.handle,
    ownerName: myProfile.displayName,
    ownerPhoto: myProfile.photoURL || null,
    kind,
    visibility: visibility === 'public' ? 'public' : 'friends',
    title: String(title || '').trim().slice(0, 90),
    body: String(body || '').trim().slice(0, 1000),
    format: String(format || 'Commander').slice(0, 24),
    bracket: String(bracket || 'B3').slice(0, 4),
    commander: commander ? String(commander).slice(0, 120) : null,
    colors: Array.isArray(colors) ? colors.slice(0, 5) : [],
    cards: compactCards,
    cardCount: compactCards.reduce((s, r) => s + (Number(r[1]) || 1), 0),
    tags: Array.isArray(tags) ? tags.slice(0, 6).map((t) => String(t).slice(0, 24)) : [],
    estUsd: Number(estUsd) || 0,
    createdAt: now,
    updatedAt: now,
  };
  const ref = await addDoc(collection(db, 'communityPosts'), post);
  return { id: ref.id, ...post };
}

export async function fetchCommunityFeed({ myUid, friendUids = [], scope = 'friends' }) {
  const { db } = await getFirebaseClients();
  const { collection, getDocs, limit, orderBy, query, where } = await import('firebase/firestore');
  const results = new Map();

  if (scope === 'public') {
    const q = query(
      collection(db, 'communityPosts'),
      where('visibility', '==', 'public'),
      orderBy('createdAt', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) results.set(d.id, { id: d.id, ...d.data() });
  } else {
    // Query own posts + each accepted friend individually (rule-provable, fast on small friend pods!)
    const targetUids = Array.from(new Set([myUid, ...friendUids].filter(Boolean))).slice(0, 20);
    let lastError = null;
    await Promise.all(
      targetUids.map(async (uid) => {
        try {
          const constraints = [where('ownerUid', '==', uid)];
          if (uid !== myUid) {
            constraints.push(where('visibility', 'in', ['friends', 'public']));
          }
          const q = query(
            collection(db, 'communityPosts'),
            ...constraints,
            orderBy('createdAt', 'desc'),
            limit(10)
          );
          const snap = await getDocs(q);
          for (const d of snap.docs) results.set(d.id, { id: d.id, ...d.data() });
        } catch (err) {
          lastError = err;
        }
      })
    );
    if (results.size === 0 && lastError) throw lastError;
  }

  return Array.from(results.values()).sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );
}

export async function deleteCommunityPost(postId) {
  const { db } = await getFirebaseClients();
  const { doc, deleteDoc } = await import('firebase/firestore');
  await deleteDoc(doc(db, 'communityPosts', postId));
}

export async function togglePostReaction(postId, uid, currentlyLiked) {
  const { db } = await getFirebaseClients();
  const { doc, setDoc, deleteDoc } = await import('firebase/firestore');
  const ref = doc(db, 'communityPosts', postId, 'reactions', uid);
  if (currentlyLiked) {
    await deleteDoc(ref);
    return false;
  }
  await setDoc(ref, { type: 'like', createdAt: new Date().toISOString() });
  return true;
}

export async function fetchPostMeta(postId, myUid) {
  const { db } = await getFirebaseClients();
  const { collection, getDocs, limit, orderBy, query } = await import('firebase/firestore');
  const [cSnap, rSnap] = await Promise.all([
    getDocs(query(collection(db, 'communityPosts', postId, 'comments'), orderBy('createdAt', 'asc'), limit(30))),
    getDocs(collection(db, 'communityPosts', postId, 'reactions')),
  ]);
  const comments = cSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const likeUids = rSnap.docs.map((d) => d.id);
  return { comments, likeCount: likeUids.length, likedByMe: Boolean(myUid && likeUids.includes(myUid)) };
}

export async function addPostComment(postId, myProfile, text) {
  const clean = String(text || '').trim().slice(0, 500);
  if (!clean) throw new Error('Comment cannot be empty.');
  const { db } = await getFirebaseClients();
  const { addDoc, collection } = await import('firebase/firestore');
  const payload = {
    authorUid: myProfile.uid,
    authorHandle: myProfile.handle,
    authorName: myProfile.displayName,
    text: clean,
    createdAt: new Date().toISOString(),
  };
  const ref = await addDoc(collection(db, 'communityPosts', postId, 'comments'), payload);
  return { id: ref.id, ...payload };
}

export async function deletePostComment(postId, commentId) {
  const { db } = await getFirebaseClients();
  const { doc, deleteDoc } = await import('firebase/firestore');
  await deleteDoc(doc(db, 'communityPosts', postId, 'comments', commentId));
}

// ---------------------------------------------------------------------------
// 4. PRIVATE 1:1 DIRECT MESSAGING (ACCEPTED FRIENDS ONLY)
// ---------------------------------------------------------------------------

export async function subscribeConversationMessages(myUid, friendUid, cb) {
  const pairKey = makePairId(myUid, friendUid);
  const { db } = await getFirebaseClients();
  const { collection, limit, onSnapshot, orderBy, query } = await import('firebase/firestore');
  const q = query(
    collection(db, 'conversations', pairKey, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(60)
  );
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export async function sendDirectMessage({ myProfile, friendUid, text, cardAttachment = null, deckAttachment = null }) {
  const clean = String(text || '').trim().slice(0, 1000);
  if (!clean && !cardAttachment && !deckAttachment) throw new Error('Write a message or attach a card/deck.');
  const pairKey = makePairId(myProfile.uid, friendUid);
  const { db } = await getFirebaseClients();
  const { addDoc, collection } = await import('firebase/firestore');
  const msg = {
    senderUid: myProfile.uid,
    senderHandle: myProfile.handle,
    senderName: myProfile.displayName,
    text: clean || (cardAttachment ? `Shared card: ${cardAttachment.name}` : `Shared deck: ${deckAttachment?.name}`),
    cardAttachment: cardAttachment
      ? {
          name: String(cardAttachment.name).slice(0, 120),
          set: String(cardAttachment.set || '').slice(0, 12),
          usd: Number(cardAttachment.usd || 0),
        }
      : null,
    deckAttachment: deckAttachment
      ? {
          name: String(deckAttachment.name).slice(0, 80),
          format: String(deckAttachment.format || 'Commander').slice(0, 24),
          commander: deckAttachment.commander ? String(deckAttachment.commander).slice(0, 120) : null,
          cards: (deckAttachment.cards || []).slice(0, 150).map((c) => [
            String(c.name || c[0] || '').slice(0, 120),
            Math.max(1, Number(c.qty ?? c[1] ?? 1) || 1),
            (c.board || c[2]) === 'commander' || c[2] === 'c' ? 'c' : (c.board || c[2]) === 'sideboard' || c[2] === 's' ? 's' : 'm',
          ]),
        }
      : null,
    createdAt: new Date().toISOString(),
  };
  const ref = await addDoc(collection(db, 'conversations', pairKey, 'messages'), msg);
  return { id: ref.id, ...msg };
}

// ---------------------------------------------------------------------------
// 5. TRADING BINDERS (OPT-IN SNAPSHOT + MUTUAL MATCHING)
// ---------------------------------------------------------------------------

export async function syncMyTradeBinder({
  myProfile,
  visibility = 'friends',
  title = 'Trades & Singles',
  note = '',
  ratePct = 90,
  tradableEntries = [],
  wantNames = [],
  getCard,
}) {
  if (!myProfile?.uid) throw new Error('Set up your Community profile first.');
  const { db } = await getFirebaseClients();
  const { doc, setDoc } = await import('firebase/firestore');

  const compactCards = (tradableEntries || []).slice(0, 200).map((e) => {
    const c = getCard?.(e.name) || {};
    const usd = e.foil ? Number(c.usdFoil ?? (c.usd || 0) * 1.65) : Number(c.usd || 0);
    return {
      n: String(e.name || '').slice(0, 120),
      q: Math.max(1, Number(e.qty) || 1),
      f: Boolean(e.foil),
      c: ['NM', 'LP', 'MP', 'HP'].includes(e.condition) ? e.condition : 'NM',
      b: String(e.binder || 'Trade Binder').slice(0, 48),
      set: String(e.set || c.set || '').slice(0, 12),
      collectorNumber: String(e.collectorNumber || c.collectorNumber || '').slice(0, 12),
      usd: +usd.toFixed(2),
    };
  });

  const cleanWants = Array.from(
    new Set((wantNames || []).map((w) => String(w || '').trim().slice(0, 120)).filter(Boolean))
  ).slice(0, 250);

  const docData = {
    ownerUid: myProfile.uid,
    handle: myProfile.handle,
    displayName: myProfile.displayName,
    photoURL: myProfile.photoURL || null,
    visibility: visibility === 'public' ? 'public' : 'friends',
    title: String(title || 'Trades & Singles').slice(0, 80),
    note: String(note || '').slice(0, 320),
    ratePct: Math.min(150, Math.max(50, Number(ratePct) || 90)),
    cards: compactCards,
    cardNames: Array.from(new Set(compactCards.map((c) => c.n))).slice(0, 200),
    wantNames: cleanWants,
    updatedAt: new Date().toISOString(),
  };

  await setDoc(doc(db, 'tradeBinders', myProfile.uid), docData);
  return docData;
}

export async function fetchFriendTradeBinders(friendUids = []) {
  const { db } = await getFirebaseClients();
  const { doc, getDoc } = await import('firebase/firestore');
  const results = [];
  await Promise.all(
    (friendUids || []).slice(0, 30).map(async (uid) => {
      try {
        const snap = await getDoc(doc(db, 'tradeBinders', uid));
        if (snap.exists()) results.push(snap.data());
      } catch {
        // skip private or missing binder
      }
    })
  );
  return results;
}

export async function fetchMyTradeBinder(uid) {
  const { db } = await getFirebaseClients();
  const { doc, getDoc } = await import('firebase/firestore');
  const snap = await getDoc(doc(db, 'tradeBinders', uid));
  return snap.exists() ? snap.data() : null;
}

// ---------------------------------------------------------------------------
// 6. TRADE PROPOSALS & TWO-PHASE IDEMPOTENT SETTLEMENT
// ---------------------------------------------------------------------------

export async function createTradeProposal({
  myProfile,
  friendProfile,
  offerCards = [],
  requestCards = [],
  cashAdjustmentUsd = 0,
  note = '',
  fromRouting = { sendFrom: 'collection', deckEmptyAction: 'missing', receiveTo: 'collection' },
}) {
  const { db } = await getFirebaseClients();
  const { addDoc, collection } = await import('firebase/firestore');
  const now = new Date().toISOString();
  const payload = {
    participants: [myProfile.uid, friendProfile.uid].sort(),
    fromUid: myProfile.uid,
    fromHandle: myProfile.handle,
    fromName: myProfile.displayName,
    toUid: friendProfile.uid,
    toHandle: friendProfile.handle,
    toName: friendProfile.displayName,
    offerCards: offerCards.slice(0, 50),
    requestCards: requestCards.slice(0, 50),
    cashAdjustmentUsd: Number(cashAdjustmentUsd) || 0,
    note: String(note || '').slice(0, 400),
    status: 'pending', // pending | countered | accepted | declined | completed | cancelled
    lastActionBy: myProfile.uid,
    fromRouting,
    toRouting: { sendFrom: 'collection', deckEmptyAction: 'missing', receiveTo: 'collection' },
    fromConfirmed: false,
    toConfirmed: false,
    fromApplied: false,
    toApplied: false,
    createdAt: now,
    updatedAt: now,
  };
  const ref = await addDoc(collection(db, 'tradeProposals'), payload);
  return { id: ref.id, ...payload };
}

export async function subscribeMyTradeProposals(uid, cb) {
  const { db } = await getFirebaseClients();
  const { collection, onSnapshot, query, where } = await import('firebase/firestore');
  const q = query(collection(db, 'tradeProposals'), where('participants', 'array-contains', uid));
  return onSnapshot(q, (snap) => {
    const items = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    cb(items);
  });
}

export async function updateTradeProposal(proposalId, patch) {
  const { db } = await getFirebaseClients();
  const { doc, updateDoc } = await import('firebase/firestore');
  await updateDoc(doc(db, 'tradeProposals', proposalId), {
    ...patch,
    updatedAt: new Date().toISOString(),
  });
}

export async function submitReport({ reporterUid, targetType, targetId, reason }) {
  const { db } = await getFirebaseClients();
  const { addDoc, collection } = await import('firebase/firestore');
  await addDoc(collection(db, 'reports'), {
    reporterUid,
    targetType: String(targetType || 'post').slice(0, 32),
    targetId: String(targetId || '').slice(0, 80),
    reason: String(reason || '').trim().slice(0, 300),
    createdAt: new Date().toISOString(),
  });
}
