import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Flag,
  Heart,
  Layers,
  Loader2,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  Sparkles,
  Trash2,
  Undo2,
  UserPlus,
  Users,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  addPostComment,
  createTradeProposal,
  deleteCommunityPost,
  deletePostComment,
  fetchCommunityFeed,
  fetchFriendTradeBinders,
  fetchMyTradeBinder,
  fetchPostMeta,
  getMyPublicProfile,
  lookupUserForFriend,
  normalizeHandle,
  publishCommunityPost,
  respondToFriendRequest,
  savePublicProfile,
  sendDirectMessage,
  sendFriendRequest,
  submitReport,
  subscribeConversationMessages,
  syncMyTradeBinder,
  togglePostReaction,
  updateTradeProposal,
} from '../services/communityService.js';
import { computeMutualMatches, evaluateTradeFairness } from '../services/tradeTransfer.js';
import { formatUSD } from '../services/scryfall.js';
import { CardArtwork } from '../components/CardArtwork.jsx';
import { TradeProposalCard } from '../components/community/TradeProposalCard.jsx';

const POST_KINDS = [
  { id: 'note', label: 'Update' },
  { id: 'deck', label: 'Deck' },
  { id: 'idea', label: 'Deck Idea' },
  { id: 'pull', label: 'Pull' },
  { id: 'trade', label: 'Looking For' },
];

function AvatarCircle({ name = 'P', photoURL = null, size = 'w-8 h-8' }) {
  if (photoURL) {
    return (
      <img
        src={photoURL}
        alt=""
        className={`${size} rounded-full object-cover border border-[var(--line)] shrink-0`}
        referrerPolicy="no-referrer"
      />
    );
  }
  return (
    <span className={`${size} rounded-full bg-[var(--surface-subtle)] border border-[var(--line)] text-[var(--ink)] font-semibold text-[12px] flex items-center justify-center shrink-0`}>
      {String(name || 'P').slice(0, 1).toUpperCase()}
    </span>
  );
}

export function CommunityView({
  firebaseUser,
  firebaseConfigured = false,
  onGoToAccount,
  collection = [],
  binders = [],
  decks = [],
  atlasDecks = [],
  atlasPool = [],
  wishlist = [],
  ownedMap = {},
  friendships = [],
  proposals = [],
  tradeHistory = [],
  getCard,
  onSaveSharedDeck,
  onPlaytestDeck,
  onUndoTrade,
  onInspectCard,
  onNotify,
  initialSubTab = 'feed',
  initialFriendLookup = '',
  initialPostDraft = null,
  onClearPostDraft,
}) {
  const [subTab, setSubTab] = useState(initialSubTab); // 'feed' | 'messages' | 'trades' | 'proposals' | 'friends'
  const [myProfile, setMyProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);

  // Profile setup / edit form
  const [handleInput, setHandleInput] = useState('');
  const [bioInput, setBioInput] = useState('');
  const [formatInput, setFormatInput] = useState('Commander');
  const [rateInput, setRateInput] = useState(90);
  const [discoverableEmail, setDiscoverableEmail] = useState(true);
  const [editingProfile, setEditingProfile] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Friends lookup
  const [friendQuery, setFriendQuery] = useState(initialFriendLookup || '');
  const [friendLookupResult, setFriendLookupResult] = useState(null);
  const [friendBusy, setFriendBusy] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  // Feed
  const [feedScope, setFeedScope] = useState('friends'); // 'friends' | 'public'
  const [feedKindFilter, setFeedKindFilter] = useState('all');
  const [posts, setPosts] = useState([]);
  const [feedLoading, setFeedLoading] = useState(false);
  const [postMetaMap, setPostMetaMap] = useState({}); // postId -> { comments, likeCount, likedByMe }
  const [openCommentsId, setOpenCommentsId] = useState(null);
  const [commentDrafts, setCommentDrafts] = useState({}); // postId -> draft text

  // Composer
  const [composeKind, setComposeKind] = useState(initialPostDraft?.kind || 'note');
  const [composeVis, setComposeVis] = useState('friends');
  const [composeTitle, setComposeTitle] = useState(initialPostDraft?.title || '');
  const [composeBody, setComposeBody] = useState(initialPostDraft?.body || '');
  const [composeDeckId, setComposeDeckId] = useState(initialPostDraft?.deckId || '');
  const [composeBusy, setComposeBusy] = useState(false);

  // Direct Messaging
  const [activeFriendUid, setActiveFriendUid] = useState(null);
  const [messages, setMessages] = useState([]);
  const [msgDraft, setMsgDraft] = useState('');
  const [msgCardName, setMsgCardName] = useState('');
  const [msgDeckId, setMsgDeckId] = useState('');
  const [msgBusy, setMsgBusy] = useState(false);
  const [showAttachBar, setShowAttachBar] = useState(false);
  const msgEndRef = useRef(null);

  // Trade Binders & Proposal Composer
  const [myBinder, setMyBinder] = useState(null);
  const [friendBinders, setFriendBinders] = useState([]);
  const [binderVis, setBinderVis] = useState('friends');
  const [includeWants, setIncludeWants] = useState(true);
  const [binderBusy, setBinderBusy] = useState(false);
  const [binderSearch, setBinderSearch] = useState('');

  const [proposalDraft, setProposalDraft] = useState(null); // { friend, offerCards, requestCards, cash, note, sendFrom, deckEmptyAction, receiveTo }
  const [customOfferName, setCustomOfferName] = useState('');
  const [customRequestName, setCustomRequestName] = useState('');
  const [proposalBusy, setProposalBusy] = useState(false);

  // Load own public profile on sign-in
  useEffect(() => {
    if (!firebaseUser?.uid) {
      setMyProfile(null);
      return;
    }
    let alive = true;
    setProfileLoading(true);
    getMyPublicProfile(firebaseUser.uid)
      .then((p) => {
        if (!alive) return;
        setMyProfile(p);
        if (p) {
          setHandleInput(p.handle || '');
          setBioInput(p.bio || '');
          setFormatInput(p.favoriteFormat || 'Commander');
          setRateInput(p.tradeRatePct ?? 90);
          setDiscoverableEmail(p.discoverableByEmail !== false);
        } else {
          const suggested = normalizeHandle(
            (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'player')
          );
          setHandleInput(suggested.length >= 3 ? suggested : `player_${firebaseUser.uid.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6)}`);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setProfileLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [firebaseUser?.uid]);

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (initialFriendLookup) {
      setFriendQuery(initialFriendLookup);
      setSubTab('friends');
    }
  }, [initialFriendLookup]);

  useEffect(() => {
    if (initialPostDraft) {
      setComposeKind(initialPostDraft.kind || 'deck');
      setComposeTitle(initialPostDraft.title || '');
      setComposeBody(initialPostDraft.body || '');
      setComposeDeckId(initialPostDraft.deckId || '');
      setSubTab('feed');
    }
  }, [initialPostDraft]);

  // Derived friendship lists
  const acceptedFriends = useMemo(() => {
    const myUid = firebaseUser?.uid;
    return (friendships || [])
      .filter((f) => f.status === 'accepted')
      .map((f) => {
        const iAmFrom = f.fromUid === myUid;
        return {
          pairId: f.id,
          uid: iAmFrom ? f.toUid : f.fromUid,
          handle: iAmFrom ? f.toHandle : f.fromHandle,
          displayName: iAmFrom ? f.toName : f.fromName,
          photoURL: iAmFrom ? f.toPhoto : f.fromPhoto,
        };
      });
  }, [friendships, firebaseUser?.uid]);

  const incomingRequests = useMemo(
    () => (friendships || []).filter((f) => f.status === 'pending' && f.toUid === firebaseUser?.uid),
    [friendships, firebaseUser?.uid]
  );

  const outgoingRequests = useMemo(
    () => (friendships || []).filter((f) => f.status === 'pending' && f.fromUid === firebaseUser?.uid),
    [friendships, firebaseUser?.uid]
  );

  const friendUids = useMemo(() => acceptedFriends.map((f) => f.uid), [acceptedFriends]);

  // My tradable cards & missing/want names for matching
  const tradableEntries = useMemo(() => {
    const tradableBinders = new Set(binders.filter((b) => b.tradable).map((b) => b.name));
    if (!tradableBinders.size) tradableBinders.add('Trade Binder');
    return collection.filter((e) => tradableBinders.has(e.binder));
  }, [collection, binders]);

  const myWantNames = useMemo(() => {
    const wants = new Set();
    for (const w of wishlist || []) {
      if (w?.name) wants.add(w.name);
    }
    for (const d of decks || []) {
      for (const c of d.cards || []) {
        if (c.proxy || c.board === 'sideboard') continue;
        const owned = ownedMap[c.name] || 0;
        if (owned < (c.qty || 1)) wants.add(c.name);
      }
    }
    return Array.from(wants);
  }, [wishlist, decks, ownedMap]);

  const mutualMatches = useMemo(
    () =>
      computeMutualMatches({
        myWantNames,
        myTradableCards: tradableEntries.map((e) => {
          const c = getCard?.(e.name) || {};
          return {
            ...e,
            usd: e.foil ? Number(c.usdFoil ?? (c.usd || 0) * 1.65) : Number(c.usd || 0),
          };
        }),
        friendBinders,
      }),
    [myWantNames, tradableEntries, friendBinders, getCard]
  );

  const pendingProposalsCount = useMemo(
    () =>
      (proposals || []).filter((p) => {
        const lastActor = p.lastActionBy || p.fromUid;
        return (
          ((p.status === 'pending' || p.status === 'countered') && lastActor !== firebaseUser?.uid) ||
          (p.status === 'accepted' && ((p.fromUid === firebaseUser?.uid && !p.fromConfirmed) || (p.toUid === firebaseUser?.uid && !p.toConfirmed)))
        );
      }).length,
    [proposals, firebaseUser?.uid]
  );

  // Load feed on tab switch / scope change
  const loadFeed = useCallback(async () => {
    if (!firebaseUser?.uid || !myProfile) return;
    setFeedLoading(true);
    setErrorMsg('');
    try {
      const list = await fetchCommunityFeed({ myUid: firebaseUser.uid, friendUids, scope: feedScope });
      setPosts(list);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not load feed.');
    } finally {
      setFeedLoading(false);
    }
  }, [firebaseUser?.uid, myProfile, friendUids, feedScope]);

  useEffect(() => {
    if (subTab === 'feed' && myProfile) loadFeed();
  }, [subTab, feedScope, myProfile?.uid, friendUids.length]);

  // Load trade binders when entering Trades tab
  const loadBinders = useCallback(async () => {
    if (!firebaseUser?.uid || !myProfile) return;
    setBinderBusy(true);
    try {
      const [mine, friendsList] = await Promise.all([
        fetchMyTradeBinder(firebaseUser.uid),
        fetchFriendTradeBinders(friendUids),
      ]);
      setMyBinder(mine);
      if (mine?.visibility) setBinderVis(mine.visibility);
      setFriendBinders(friendsList);
    } finally {
      setBinderBusy(false);
    }
  }, [firebaseUser?.uid, myProfile, friendUids]);

  useEffect(() => {
    if (subTab === 'trades' && myProfile) loadBinders();
  }, [subTab, myProfile?.uid, friendUids.length]);

  // Subscribe ONLY to the currently open 1:1 chat thread (Spark-safe!)
  useEffect(() => {
    if (subTab !== 'messages' || !firebaseUser?.uid || !activeFriendUid) {
      setMessages([]);
      return;
    }
    let unsub = () => {};
    let alive = true;
    subscribeConversationMessages(firebaseUser.uid, activeFriendUid, (list) => {
      if (!alive) return;
      setMessages(list);
      setTimeout(() => msgEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    })
      .then((fn) => {
        if (alive && typeof fn === 'function') unsub = fn;
        else if (typeof fn === 'function') fn();
      })
      .catch(() => {});
    return () => {
      alive = false;
      unsub();
    };
  }, [subTab, firebaseUser?.uid, activeFriendUid]);

  // Auto-select first accepted friend when opening Messages
  useEffect(() => {
    if (subTab === 'messages' && !activeFriendUid && acceptedFriends[0]?.uid) {
      setActiveFriendUid(acceptedFriends[0].uid);
    }
  }, [subTab, activeFriendUid, acceptedFriends]);

  // Actions
  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setProfileBusy(true);
    try {
      const saved = await savePublicProfile({
        user: firebaseUser,
        handle: handleInput,
        bio: bioInput,
        favoriteFormat: formatInput,
        tradeRatePct: rateInput,
        discoverableByEmail: discoverableEmail,
        existingProfile: myProfile,
      });
      setMyProfile(saved);
      setEditingProfile(false);
      onNotify?.(`Community profile saved (@${saved.handle} · ${saved.friendCode})`);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not save profile.');
    } finally {
      setProfileBusy(false);
    }
  };

  const handleLookupFriend = async (e) => {
    e?.preventDefault();
    setErrorMsg('');
    setFriendLookupResult(null);
    setFriendBusy(true);
    try {
      const hit = await lookupUserForFriend(friendQuery);
      setFriendLookupResult(hit);
    } catch (err) {
      setErrorMsg(err?.message || 'User not found.');
    } finally {
      setFriendBusy(false);
    }
  };

  const handleSendRequest = async (target) => {
    setErrorMsg('');
    setFriendBusy(true);
    try {
      await sendFriendRequest(myProfile, target);
      setFriendLookupResult(null);
      setFriendQuery('');
      onNotify?.(`Friend request sent to @${target.handle}`);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not send request.');
    } finally {
      setFriendBusy(false);
    }
  };

  const handlePublishPost = async (e) => {
    e.preventDefault();
    if (!composeBody.trim() && !composeDeckId && !composeTitle.trim()) {
      setErrorMsg('Write a note, title, or attach a deck to share.');
      return;
    }
    setComposeBusy(true);
    setErrorMsg('');
    try {
      const attachedDeck = decks.find((d) => d.id === composeDeckId) || null;
      const cards = attachedDeck ? attachedDeck.cards : initialPostDraft?.cards || [];
      const estUsd = cards.reduce((s, c) => s + (getCard?.(c.name)?.usd || 0) * (c.qty || 1), 0);
      const created = await publishCommunityPost({
        myProfile,
        kind: attachedDeck && composeKind === 'note' ? 'deck' : composeKind,
        visibility: composeVis,
        title: composeTitle || attachedDeck?.name || '',
        body: composeBody,
        format: attachedDeck?.format || initialPostDraft?.format || formatInput,
        commander: attachedDeck?.commander || initialPostDraft?.commander || null,
        colors: attachedDeck?.colors || initialPostDraft?.colors || [],
        cards,
        estUsd: +estUsd.toFixed(2),
      });
      setPosts((prev) => [created, ...prev]);
      setComposeTitle('');
      setComposeBody('');
      setComposeDeckId('');
      setComposeKind('note');
      onClearPostDraft?.();
      onNotify?.('Shared to Community feed!');
    } catch (err) {
      setErrorMsg(err?.message || 'Could not publish post.');
    } finally {
      setComposeBusy(false);
    }
  };

  const handleToggleComments = async (postId) => {
    if (openCommentsId === postId) {
      setOpenCommentsId(null);
      return;
    }
    setOpenCommentsId(postId);
    try {
      const meta = await fetchPostMeta(postId, firebaseUser.uid);
      setPostMetaMap((prev) => ({ ...prev, [postId]: meta }));
    } catch {
      // ignore
    }
  };

  const handleToggleLike = async (postId) => {
    const cur = postMetaMap[postId] || { comments: [], likeCount: 0, likedByMe: false };
    try {
      const nowLiked = await togglePostReaction(postId, firebaseUser.uid, cur.likedByMe);
      setPostMetaMap((prev) => ({
        ...prev,
        [postId]: {
          ...cur,
          likedByMe: nowLiked,
          likeCount: Math.max(0, cur.likeCount + (nowLiked ? 1 : -1)),
        },
      }));
    } catch {
      onNotify?.('Could not update like right now.');
    }
  };

  const handleAddComment = async (postId) => {
    const draft = String(commentDrafts[postId] || '');
    if (!draft.trim()) return;
    try {
      const added = await addPostComment(postId, myProfile, draft);
      setPostMetaMap((prev) => {
        const cur = prev[postId] || { comments: [], likeCount: 0, likedByMe: false };
        return { ...prev, [postId]: { ...cur, comments: [...cur.comments, added] } };
      });
      setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
    } catch (err) {
      setErrorMsg(err?.message || 'Could not post comment.');
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!activeFriendUid) return;
    setMsgBusy(true);
    setErrorMsg('');
    try {
      const cardAtt = msgCardName.trim()
        ? {
            name: msgCardName.trim(),
            set: getCard?.(msgCardName.trim())?.set || '',
            usd: getCard?.(msgCardName.trim())?.usd || 0,
          }
        : null;
      const deckAtt = msgDeckId ? decks.find((d) => d.id === msgDeckId) || null : null;
      await sendDirectMessage({
        myProfile,
        friendUid: activeFriendUid,
        text: msgDraft,
        cardAttachment: cardAtt,
        deckAttachment: deckAtt,
      });
      setMsgDraft('');
      setMsgCardName('');
      setMsgDeckId('');
      setShowAttachBar(false);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not send message.');
    } finally {
      setMsgBusy(false);
    }
  };

  const handleSyncBinder = async () => {
    setBinderBusy(true);
    setErrorMsg('');
    try {
      const synced = await syncMyTradeBinder({
        myProfile,
        visibility: binderVis,
        title: `${myProfile.displayName}'s Trades`,
        note: myProfile.bio || '',
        ratePct: myProfile.tradeRatePct || 90,
        tradableEntries,
        wantNames: includeWants ? myWantNames : [],
        getCard,
      });
      setMyBinder(synced);
      onNotify?.(`Synced ${synced.cards.length} tradable cards to Community`);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not sync trade binder.');
    } finally {
      setBinderBusy(false);
    }
  };

  const openProposalComposer = (friend, presetOffer = [], presetRequest = []) => {
    setProposalDraft({
      friend,
      offerCards: presetOffer.map((c) => ({ ...c })),
      requestCards: presetRequest.map((c) => ({ ...c })),
      cash: '0',
      note: '',
      sendFrom: 'collection',
      deckEmptyAction: 'missing',
      receiveTo: 'collection',
    });
    setSubTab('proposals');
  };

  const handleAddDraftCard = (side, rawName) => {
    const clean = rawName.trim();
    if (!clean || !proposalDraft) return;
    const card = getCard?.(clean) || { name: clean, usd: 0 };
    const entry = {
      n: card.name || clean,
      q: 1,
      f: false,
      c: 'NM',
      set: card.set || '',
      collectorNumber: card.collectorNumber || '',
      usd: Number(card.usd || 0),
    };
    setProposalDraft((prev) => ({
      ...prev,
      [side]: [...prev[side], entry],
    }));
    if (side === 'offerCards') setCustomOfferName('');
    else setCustomRequestName('');
  };

  const handleSubmitProposal = async (e) => {
    e.preventDefault();
    if (!proposalDraft || (!proposalDraft.offerCards.length && !proposalDraft.requestCards.length)) {
      setErrorMsg('Add at least one card to offer or request.');
      return;
    }
    setProposalBusy(true);
    setErrorMsg('');
    try {
      await createTradeProposal({
        myProfile,
        friendProfile: proposalDraft.friend,
        offerCards: proposalDraft.offerCards,
        requestCards: proposalDraft.requestCards,
        cashAdjustmentUsd: Number(proposalDraft.cash) || 0,
        note: proposalDraft.note,
        fromRouting: {
          sendFrom: proposalDraft.sendFrom,
          deckEmptyAction: proposalDraft.deckEmptyAction,
          receiveTo: proposalDraft.receiveTo,
        },
      });
      setProposalDraft(null);
      onNotify?.(`Trade proposal sent to @${proposalDraft.friend.handle}`);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not send trade proposal.');
    } finally {
      setProposalBusy(false);
    }
  };

  const filteredPosts = useMemo(
    () => posts.filter((p) => feedKindFilter === 'all' || p.kind === feedKindFilter),
    [posts, feedKindFilter]
  );

  // 1. Signed-out state
  if (!firebaseUser) {
    return (
      <div className="animate-view max-w-2xl py-10 space-y-6">
        <div className="space-y-2">
          <h1 className="text-[28px] font-semibold tracking-[-0.03em]">Community</h1>
          <p className="text-[15px] text-[var(--ink-secondary)] leading-relaxed">
            Connect with friends by email or Friend ID, share decks and deck ideas in a calm feed, message directly, and trade cards with automatic vault updates.
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 space-y-4">
          <ul className="space-y-2.5 text-[14px] text-[var(--ink)]">
            <li className="flex items-start gap-2.5"><Users className="w-4 h-4 text-[var(--positive)] shrink-0 mt-0.5" /><span>Add friends by email (SHA-256 blinded) or short <span className="font-mono-num">VEL-XXXX</span> Friend ID with mutual acceptance</span></li>
            <li className="flex items-start gap-2.5"><MessageCircle className="w-4 h-4 text-[var(--positive)] shrink-0 mt-0.5" /><span>Private 1:1 messaging between accepted friends with card and deck attachments</span></li>
            <li className="flex items-start gap-2.5"><ArrowLeftRight className="w-4 h-4 text-[var(--positive)] shrink-0 mt-0.5" /><span>Mutual trade matcher and two-party card transfers between collections, binders, and decks</span></li>
          </ul>
          <button
            type="button"
            onClick={onGoToAccount}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13.5px] font-medium hover:opacity-90 cursor-pointer"
          >
            {firebaseConfigured ? 'Sign in or create free account' : 'Connect cloud account'}
          </button>
        </div>
      </div>
    );
  }

  // 2. Loading profile
  if (profileLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-[var(--ink-muted)] gap-2 text-[14px]">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading Community profile…
      </div>
    );
  }

  // 3. First-time Community profile setup (or editing)
  if (!myProfile || editingProfile) {
    return (
      <div className="animate-view max-w-xl space-y-6 pb-12">
        <div className="space-y-1.5">
          <h1 className="text-[28px] font-semibold tracking-[-0.03em]">
            {myProfile ? 'Edit Community Profile' : 'Set up your Community Profile'}
          </h1>
          <p className="text-[14px] text-[var(--ink-secondary)]">
            Choose a unique handle. Your private vault and email address are never published.
          </p>
        </div>

        <form onSubmit={handleSaveProfile} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 space-y-4">
          <div>
            <label className="block text-[12px] font-medium text-[var(--ink-secondary)] mb-1">Handle</label>
            <div className="flex items-center rounded-lg border border-[var(--line-strong)] bg-[var(--bg)] px-3">
              <span className="text-[var(--ink-muted)] text-[14px] mr-1">@</span>
              <input
                value={handleInput}
                onChange={(e) => setHandleInput(normalizeHandle(e.target.value))}
                placeholder="planeswalker"
                className="flex-1 py-2 bg-transparent text-[14px] focus:outline-none"
                required
              />
            </div>
            <div className="text-[11px] text-[var(--ink-muted)] mt-1">3–20 lowercase letters, numbers, or underscores.</div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[var(--ink-secondary)] mb-1">Short Bio / Playgroup Note</label>
            <textarea
              rows={2}
              value={bioInput}
              onChange={(e) => setBioInput(e.target.value.slice(0, 240))}
              placeholder="Mostly Commander B3–B4. Always looking for fetchlands and foils."
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[13.5px] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[var(--ink-secondary)] mb-1">Favorite Format</label>
              <select
                value={formatInput}
                onChange={(e) => setFormatInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[13px] cursor-pointer"
              >
                <option value="Commander">Commander</option>
                <option value="Modern">Modern</option>
                <option value="Standard">Standard</option>
                <option value="Pioneer">Pioneer</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[var(--ink-secondary)] mb-1">Default Trade Rate %</label>
              <input
                type="number"
                min={50}
                max={150}
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[13px] font-mono-num"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-[13px] text-[var(--ink-secondary)] cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={discoverableEmail}
              onChange={(e) => setDiscoverableEmail(e.target.checked)}
              className="mt-0.5 accent-[var(--ink)] cursor-pointer"
            />
            <span>
              <strong className="text-[var(--ink)]">Allow friends to find me by email</strong>
              <span className="block text-[11.5px] text-[var(--ink-muted)] mt-0.5">
                Stored only as a one-way SHA-256 hash — cannot be listed or read in plain text. Turn off anytime.
              </span>
            </span>
          </label>

          {errorMsg && (
            <div className="flex items-start gap-2 text-[12.5px] text-[var(--danger)]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-2">
            <button
              type="submit"
              disabled={profileBusy}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13.5px] font-medium cursor-pointer disabled:opacity-50"
            >
              {profileBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {myProfile ? 'Save changes' : 'Enter Community'}
            </button>
            {myProfile && (
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="px-4 py-2 rounded-full text-[13px] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </div>
    );
  }

  const activeFriend = acceptedFriends.find((f) => f.uid === activeFriendUid) || null;
  const draftFairness = proposalDraft
    ? evaluateTradeFairness(proposalDraft.offerCards, proposalDraft.requestCards, Number(proposalDraft.cash) || 0, 100)
    : null;

  const tabs = [
    { id: 'feed', label: 'Feed', icon: Sparkles },
    { id: 'messages', label: 'Messages', icon: MessageCircle },
    { id: 'trades', label: 'Trades & Binders', icon: ArrowLeftRight, badge: mutualMatches.length || null },
    { id: 'proposals', label: 'Proposals', icon: Layers, badge: pendingProposalsCount || null },
    { id: 'friends', label: 'Friends', icon: Users, badge: incomingRequests.length || null },
  ];

  return (
    <div className="animate-view space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em]">Community</h1>
          <p className="text-[13.5px] text-[var(--ink-secondary)] mt-0.5">
            Signed in as <strong className="text-[var(--ink)]">@{myProfile.handle}</strong> ·{' '}
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(myProfile.friendCode);
                setCopiedId(true);
                onNotify?.(`Copied Friend ID ${myProfile.friendCode}`);
                setTimeout(() => setCopiedId(false), 1600);
              }}
              className="inline-flex items-center gap-1 font-mono-num text-[12px] text-[var(--ink)] underline underline-offset-2 cursor-pointer"
            >
              {myProfile.friendCode}
              {copiedId ? <Check className="w-3 h-3 text-[var(--positive)]" /> : <Copy className="w-3 h-3" />}
            </button>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setEditingProfile(true)}
          className="px-3.5 py-1.5 rounded-full border border-[var(--line-strong)] text-[12.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
        >
          Edit profile
        </button>
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-[var(--line)]">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSubTab(t.id);
                setErrorMsg('');
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer -mb-[1px] ${
                active ? 'border-[var(--ink)] text-[var(--ink)]' : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
              {t.badge ? (
                <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)]">
                  {t.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--danger-soft)] text-[var(--danger)] text-[13px]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* ==================== TAB 1: FEED ==================== */}
      {subTab === 'feed' && (
        <div className="space-y-6 max-w-3xl">
          {/* Composer */}
          <form onSubmit={handlePublishPost} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {POST_KINDS.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => setComposeKind(k.id)}
                    className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium cursor-pointer transition-colors ${
                      composeKind === k.id
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
              <select
                value={composeVis}
                onChange={(e) => setComposeVis(e.target.value)}
                className="px-2.5 py-1 rounded-full bg-[var(--bg)] border border-[var(--line)] text-[11.5px] cursor-pointer"
              >
                <option value="friends">Friends Only</option>
                <option value="public">Public</option>
              </select>
            </div>

            {(composeKind === 'deck' || composeKind === 'idea' || composeKind === 'trade') && (
              <input
                value={composeTitle}
                onChange={(e) => setComposeTitle(e.target.value.slice(0, 90))}
                placeholder={composeKind === 'idea' ? 'Deck idea title (e.g., Grixis Pirate Treasures)' : 'Post title (optional)'}
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line)] text-[13px] focus:outline-none"
              />
            )}

            <textarea
              rows={2}
              value={composeBody}
              onChange={(e) => setComposeBody(e.target.value.slice(0, 1000))}
              placeholder="Share a deck thought, pull, brewing question, or card you’re looking for…"
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line)] text-[13.5px] focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <select
                value={composeDeckId}
                onChange={(e) => setComposeDeckId(e.target.value)}
                className="px-3 py-1.5 rounded-full bg-[var(--bg)] border border-[var(--line-strong)] text-[12px] cursor-pointer max-w-[260px]"
              >
                <option value="">Attach a deck (optional)</option>
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({d.format})</option>
                ))}
              </select>

              <button
                type="submit"
                disabled={composeBusy}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium cursor-pointer disabled:opacity-50"
              >
                {composeBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Post
              </button>
            </div>
          </form>

          {/* Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setFeedScope('friends')}
                className={`px-3 py-1 rounded-full text-[12px] font-medium cursor-pointer border ${
                  feedScope === 'friends' ? 'bg-[var(--ink)] text-[var(--accent-ink)] border-[var(--ink)]' : 'border-[var(--line)] text-[var(--ink-secondary)]'
                }`}
              >
                Friends Feed
              </button>
              <button
                type="button"
                onClick={() => setFeedScope('public')}
                className={`px-3 py-1 rounded-full text-[12px] font-medium cursor-pointer border ${
                  feedScope === 'public' ? 'bg-[var(--ink)] text-[var(--accent-ink)] border-[var(--ink)]' : 'border-[var(--line)] text-[var(--ink-secondary)]'
                }`}
              >
                Public Discover
              </button>
              <select
                value={feedKindFilter}
                onChange={(e) => setFeedKindFilter(e.target.value)}
                className="px-2.5 py-1 rounded-full border border-[var(--line)] bg-[var(--surface)] text-[12px] cursor-pointer"
              >
                <option value="all">All types</option>
                {POST_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </select>
            </div>
            <button
              type="button"
              onClick={loadFeed}
              className="inline-flex items-center gap-1 text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${feedLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {/* Posts */}
          {feedLoading ? (
            <div className="py-12 text-center text-[13px] text-[var(--ink-muted)]">Loading feed…</div>
          ) : filteredPosts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--line-strong)] p-8 text-center space-y-2">
              <div className="text-[14px] font-medium text-[var(--ink)]">
                {feedScope === 'friends' ? 'Your friends feed is quiet so far' : 'No public posts yet'}
              </div>
              <p className="text-[12.5px] text-[var(--ink-muted)]">
                {feedScope === 'friends'
                  ? 'Add a friend in the Friends tab or share your first deck update above.'
                  : 'Switch a post to Public to share deck ideas with everyone.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredPosts.map((post) => {
                const meta = postMetaMap[post.id];
                const isMine = post.ownerUid === firebaseUser.uid;
                const isFriend = friendUids.includes(post.ownerUid);
                const coverCard = post.commander || post.cards?.[0]?.[0];
                return (
                  <article key={post.id} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarCircle name={post.ownerName} photoURL={post.ownerPhoto} />
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-semibold text-[var(--ink)] truncate">
                            {post.ownerName}
                            <span className="font-normal text-[var(--ink-muted)] ml-1.5">@{post.ownerHandle}</span>
                          </div>
                          <div className="text-[11px] text-[var(--ink-muted)]">
                            {new Date(post.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            {' · '}
                            {post.visibility === 'public' ? 'Public' : 'Friends'}
                            {' · '}
                            <span className="capitalize">{post.kind}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isMine && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (!window.confirm('Delete this post from the Community feed?')) return;
                              try {
                                await deleteCommunityPost(post.id);
                                setPosts((p) => p.filter((x) => x.id !== post.id));
                                onNotify?.('Post deleted');
                              } catch (err) {
                                setErrorMsg(err?.message || 'Could not delete post.');
                              }
                            }}
                            className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
                            title="Delete post"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!isMine && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await submitReport({ reporterUid: firebaseUser.uid, targetType: 'post', targetId: post.id, reason: 'Reported from feed' });
                                onNotify?.('Report sent for review.');
                              } catch (err) {
                                setErrorMsg(err?.message || 'Could not submit report.');
                              }
                            }}
                            className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--warning)] cursor-pointer"
                            title="Report post"
                          >
                            <Flag className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {post.title && <h3 className="text-[15.5px] font-semibold text-[var(--ink)]">{post.title}</h3>}
                    {post.body && <p className="text-[14px] text-[var(--ink-secondary)] whitespace-pre-wrap leading-relaxed">{post.body}</p>}

                    {post.cards?.length > 0 && (
                      <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 p-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {coverCard && (
                            <div className="w-10 h-14 rounded-md overflow-hidden border border-[var(--line)] shrink-0">
                              <CardArtwork card={getCard?.(coverCard) || { name: coverCard }} variant="thumb" className="w-full h-full" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium text-[var(--ink)] truncate">{post.title || 'Shared Deck'}</div>
                            <div className="text-[11.5px] font-mono-num text-[var(--ink-muted)]">
                              {post.format} · {post.cardCount || post.cards.length} cards
                              {post.estUsd ? ` · ${formatUSD(post.estUsd)}` : ''}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const deckObj = {
                                id: `comm-${post.id}`,
                                name: post.title || `${post.ownerName}'s Deck`,
                                subtitle: `Shared by @${post.ownerHandle}`,
                                format: post.format || 'Commander',
                                commander: post.commander || null,
                                coverCard: post.commander || post.cards[0]?.[0] || null,
                                colors: post.colors || [],
                                cards: post.cards.map(([name, qty, b]) => ({
                                  name,
                                  qty: qty || 1,
                                  board: b === 'c' ? 'commander' : b === 's' ? 'sideboard' : 'main',
                                  proxy: false,
                                })),
                              };
                              onSaveSharedDeck?.(deckObj);
                            }}
                            className="px-3 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[11.5px] font-medium cursor-pointer"
                          >
                            Save Copy
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const deckObj = {
                                id: `comm-${post.id}`,
                                name: post.title || `${post.ownerName}'s Deck`,
                                format: post.format || 'Commander',
                                commander: post.commander || null,
                                colors: post.colors || [],
                                cards: post.cards.map(([name, qty, b]) => ({
                                  name,
                                  qty: qty || 1,
                                  board: b === 'c' ? 'commander' : b === 's' ? 'sideboard' : 'main',
                                  proxy: false,
                                })),
                              };
                              onPlaytestDeck?.(deckObj);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[11.5px] font-medium cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            Playtest
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-[var(--line)] text-[12px] text-[var(--ink-muted)]">
                      <button
                        type="button"
                        onClick={() => handleToggleLike(post.id)}
                        className={`inline-flex items-center gap-1.5 cursor-pointer ${meta?.likedByMe ? 'text-[var(--danger)] font-medium' : 'hover:text-[var(--ink)]'}`}
                      >
                        <Heart className="w-3.5 h-3.5" fill={meta?.likedByMe ? 'currentColor' : 'none'} />
                        {meta ? meta.likeCount || 'Like' : 'Like'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleComments(post.id)}
                        className="inline-flex items-center gap-1.5 hover:text-[var(--ink)] cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Comments{meta ? ` (${meta.comments.length})` : ''}
                      </button>
                      {isFriend && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveFriendUid(post.ownerUid);
                            setSubTab('messages');
                          }}
                          className="inline-flex items-center gap-1 hover:text-[var(--ink)] cursor-pointer ml-auto"
                        >
                          Reply in DM
                        </button>
                      )}
                    </div>

                    {openCommentsId === post.id && (
                      <div className="pt-2 space-y-2 border-t border-[var(--line)]">
                        {(meta?.comments || []).map((c) => (
                          <div key={c.id} className="flex items-start justify-between gap-2 text-[12.5px]">
                            <div>
                              <strong className="text-[var(--ink)]">@{c.authorHandle}</strong>{' '}
                              <span className="text-[var(--ink-secondary)]">{c.text}</span>
                            </div>
                            {(c.authorUid === firebaseUser.uid || isMine) && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await deletePostComment(post.id, c.id);
                                    setPostMetaMap((prev) => ({
                                      ...prev,
                                      [post.id]: {
                                        ...prev[post.id],
                                        comments: (prev[post.id]?.comments || []).filter((x) => x.id !== c.id),
                                      },
                                    }));
                                  } catch (err) {
                                    setErrorMsg(err?.message || 'Could not delete comment.');
                                  }
                                }}
                                className="text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer shrink-0"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        ))}
                        <div className="flex items-center gap-2 pt-1">
                          <input
                            value={commentDrafts[post.id] || ''}
                            onChange={(e) => setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))}
                            onKeyDown={(e) => e.key === 'Enter' && handleAddComment(post.id)}
                            placeholder="Write a comment…"
                            className="flex-1 px-3 py-1.5 rounded-full bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px]"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddComment(post.id)}
                            className="px-3 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium cursor-pointer"
                          >
                            Send
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: MESSAGES ==================== */}
      {subTab === 'messages' && (
        <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-4 min-h-[460px]">
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-1.5">
            <div className="px-2 py-1 text-[11px] font-medium text-[var(--ink-muted)]">Accepted Friends</div>
            {acceptedFriends.length === 0 ? (
              <div className="p-3 text-[12.5px] text-[var(--ink-muted)]">
                Add &amp; accept a friend first to start private messaging.
              </div>
            ) : (
              acceptedFriends.map((f) => (
                <button
                  key={f.uid}
                  type="button"
                  onClick={() => setActiveFriendUid(f.uid)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left cursor-pointer transition-colors ${
                    activeFriendUid === f.uid ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <AvatarCircle name={f.displayName} photoURL={f.photoURL} size="w-7 h-7" />
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium truncate">{f.displayName}</div>
                    <div className={`text-[10.5px] truncate ${activeFriendUid === f.uid ? 'opacity-75' : 'text-[var(--ink-muted)]'}`}>
                      @{f.handle}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] flex flex-col overflow-hidden min-h-[420px]">
            {!activeFriend ? (
              <div className="flex-1 flex items-center justify-center p-8 text-[13.5px] text-[var(--ink-muted)]">
                Select a friend to open a private conversation.
              </div>
            ) : (
              <>
                <div className="px-4 py-3 border-b border-[var(--line)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AvatarCircle name={activeFriend.displayName} photoURL={activeFriend.photoURL} />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold truncate">{activeFriend.displayName}</div>
                      <div className="text-[11px] text-[var(--ink-muted)]">@{activeFriend.handle} · Friends-only chat</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openProposalComposer(activeFriend)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    Propose trade
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-2.5 max-h-[380px]">
                  {messages.length === 0 ? (
                    <div className="text-center py-10 text-[12.5px] text-[var(--ink-muted)]">
                      No messages yet — say hi or share a deck or card below.
                    </div>
                  ) : (
                    messages.map((m) => {
                      const mine = m.senderUid === firebaseUser.uid;
                      return (
                        <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                          <div
                            className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-[13px] space-y-1.5 ${
                              mine ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'bg-[var(--surface-subtle)] text-[var(--ink)]'
                            }`}
                          >
                            <p className="whitespace-pre-wrap leading-snug">{m.text}</p>
                            {m.cardAttachment && (
                              <button
                                type="button"
                                onClick={() => onInspectCard?.(m.cardAttachment.name)}
                                className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-black/15 text-[11.5px] font-mono-num cursor-pointer"
                              >
                                {m.cardAttachment.name} · {formatUSD(m.cardAttachment.usd)}
                              </button>
                            )}
                            {m.deckAttachment && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSaveSharedDeck?.({
                                    id: `dm-${m.id}`,
                                    name: m.deckAttachment.name,
                                    format: m.deckAttachment.format || 'Commander',
                                    commander: m.deckAttachment.commander || null,
                                    cards: (m.deckAttachment.cards || []).map(([name, qty, b]) => ({
                                      name,
                                      qty: qty || 1,
                                      board: b === 'c' ? 'commander' : b === 's' ? 'sideboard' : 'main',
                                      proxy: false,
                                    })),
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/15 text-[11.5px] cursor-pointer"
                              >
                                <Layers className="w-3 h-3" />
                                Save “{m.deckAttachment.name}”
                              </button>
                            )}
                          </div>
                          <span className="text-[10px] text-[var(--ink-muted)] mt-0.5 px-1">
                            {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      );
                    })
                  )}
                  <div ref={msgEndRef} />
                </div>

                <form onSubmit={handleSendMessage} className="p-3 border-t border-[var(--line)] space-y-2">
                  {showAttachBar && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        value={msgCardName}
                        onChange={(e) => setMsgCardName(e.target.value)}
                        placeholder="Attach card name (e.g., Rhystic Study)"
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12px]"
                      />
                      <select
                        value={msgDeckId}
                        onChange={(e) => setMsgDeckId(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12px] cursor-pointer"
                      >
                        <option value="">Attach deck (optional)</option>
                        {decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAttachBar((s) => !s)}
                      className="p-2 rounded-full border border-[var(--line-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer shrink-0"
                      title="Attach card or deck"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <input
                      value={msgDraft}
                      onChange={(e) => setMsgDraft(e.target.value)}
                      placeholder={`Message @${activeFriend.handle}…`}
                      className="flex-1 px-3.5 py-2 rounded-full bg-[var(--bg)] border border-[var(--line-strong)] text-[13px]"
                    />
                    <button
                      type="submit"
                      disabled={msgBusy}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium cursor-pointer shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: TRADES & BINDERS ==================== */}
      {subTab === 'trades' && (
        <div className="space-y-6">
          {/* Sync my binder */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-[15px] font-semibold">My Community Trade Binder</div>
              <p className="text-[12.5px] text-[var(--ink-secondary)]">
                Syncs <strong>{tradableEntries.length}</strong> tradable binder rows
                {includeWants ? ` and ${myWantNames.length} wanted cards` : ''} for friend matching.
                {myBinder?.updatedAt && (
                  <span className="font-mono-num text-[var(--ink-muted)] ml-1.5">
                    Last synced {new Date(myBinder.updatedAt).toLocaleDateString()}
                  </span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ink-secondary)] cursor-pointer">
                <input type="checkbox" checked={includeWants} onChange={(e) => setIncludeWants(e.target.checked)} className="accent-[var(--ink)]" />
                Include Buy List as wants
              </label>
              <select
                value={binderVis}
                onChange={(e) => setBinderVis(e.target.value)}
                className="px-2.5 py-1.5 rounded-full bg-[var(--bg)] border border-[var(--line-strong)] text-[12px] cursor-pointer"
              >
                <option value="friends">Friends Only</option>
                <option value="public">Public</option>
              </select>
              <button
                type="button"
                disabled={binderBusy}
                onClick={handleSyncBinder}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium cursor-pointer"
              >
                {binderBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                Sync Binder
              </button>
            </div>
          </div>

          {/* Automatic Mutual Matches */}
          {mutualMatches.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-[16px] font-semibold">Mutual Trade Matches</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {mutualMatches.map((m) => (
                  <div key={m.friendUid} className="rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarCircle name={m.displayName} photoURL={m.photoURL} />
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold truncate">{m.displayName}</div>
                          <div className="text-[11px] text-[var(--ink-muted)]">@{m.handle}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          openProposalComposer(
                            { uid: m.friendUid, handle: m.handle, displayName: m.displayName },
                            m.iHaveForThem.slice(0, 8),
                            m.theyHaveForMe.slice(0, 8)
                          )
                        }
                        className="px-3.5 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium cursor-pointer shrink-0"
                      >
                        Propose trade
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[12px]">
                      <div className="text-[var(--ink-secondary)]">
                        <strong className="text-[var(--positive)]">{m.theyHaveForMe.length}</strong> they have for you
                      </div>
                      <div className="text-[var(--ink-secondary)]">
                        <strong className="text-[var(--ink)]">{m.iHaveForThem.length}</strong> you have for them
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Cross-friend binder browser */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold">Friends’ Trading Binders</h2>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={binderSearch}
                  onChange={(e) => setBinderSearch(e.target.value)}
                  placeholder="Search a card across friends…"
                  className="pl-8 pr-3 py-1.5 rounded-full bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px] w-60"
                />
              </div>
            </div>

            {friendBinders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--line-strong)] p-8 text-center text-[13px] text-[var(--ink-muted)]">
                No friend trade binders synced yet. Invite friends to sync their Tradable Binder inside Community.
              </div>
            ) : (
              <div className="space-y-3">
                {friendBinders.map((fb) => {
                  const q = binderSearch.trim().toLowerCase();
                  const cards = (fb.cards || []).filter((c) => !q || String(c.n).toLowerCase().includes(q));
                  if (q && cards.length === 0) return null;
                  return (
                    <div key={fb.ownerUid} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AvatarCircle name={fb.displayName} photoURL={fb.photoURL} />
                          <div>
                            <div className="text-[14px] font-semibold">{fb.title || `${fb.displayName}'s Binder`}</div>
                            <div className="text-[11px] text-[var(--ink-muted)]">@{fb.handle} · {cards.length} cards · {fb.ratePct}% rate</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openProposalComposer({ uid: fb.ownerUid, handle: fb.handle, displayName: fb.displayName })}
                          className="px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
                        >
                          Start trade
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {cards.slice(0, 12).map((c, idx) => (
                          <button
                            key={`${c.n}-${idx}`}
                            type="button"
                            onClick={() =>
                              openProposalComposer(
                                { uid: fb.ownerUid, handle: fb.handle, displayName: fb.displayName },
                                [],
                                [c]
                              )
                            }
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[var(--line)] hover:border-[var(--ink)] bg-[var(--bg)]/50 text-left text-[12.5px] cursor-pointer"
                          >
                            <span className="truncate">
                              <span className="font-mono-num text-[var(--ink-muted)] mr-1">{c.q}×</span>
                              {c.n}
                              {c.f ? <span className="text-[10px] font-mono-num text-[var(--warning)] ml-1">Foil</span> : null}
                            </span>
                            <span className="font-mono-num text-[11px] text-[var(--ink-muted)] shrink-0">{formatUSD(c.usd)}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: PROPOSALS & HISTORY ==================== */}
      {subTab === 'proposals' && (
        <div className="space-y-6 max-w-3xl">
          {/* Proposal composer */}
          {proposalDraft && (
            <form onSubmit={handleSubmitProposal} className="rounded-2xl border border-[var(--ink)]/30 bg-[var(--surface)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[16px] font-semibold">New Trade Proposal with {proposalDraft.friend.displayName}</h2>
                  <div className="text-[11.5px] text-[var(--ink-muted)]">@{proposalDraft.friend.handle} · {draftFairness?.verdict} ({draftFairness?.diff >= 0 ? '+' : ''}{formatUSD(draftFairness?.diff)})</div>
                </div>
                <button type="button" onClick={() => setProposalDraft(null)} className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"><X className="w-4 h-4" /></button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <div className="text-[12px] font-medium text-[var(--ink-secondary)]">Cards You Offer</div>
                  <div className="flex gap-1.5">
                    <input
                      value={customOfferName}
                      onChange={(e) => setCustomOfferName(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddDraftCard('offerCards', customOfferName))}
                      placeholder="Card name…"
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px]"
                    />
                    <button type="button" onClick={() => handleAddDraftCard('offerCards', customOfferName)} className="px-2.5 rounded-lg border border-[var(--line-strong)] cursor-pointer"><Plus className="w-3.5 h-3.5" /></button>
                  </div>
                  <div className="space-y-1">
                    {proposalDraft.offerCards.map((c, idx) => (
                      <div key={idx} className="flex items-center justify-between text-[12px] px-2.5 py-1 rounded-lg bg-[var(--bg)]">
                        <span className="truncate">{c.q}× {c.n}</span>
                        <button type="button" onClick={() => setProposalDraft((p) => ({ ...p, offerCards: p.offerCards.filter((_, i) => i !== idx) }))} className="text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"><X className="w-3 h-3" /></button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[12px] font-medium text-[var(--ink-secondary)]">Cards You Request</div>
                  <div className="flex gap-1.5">
                    <input
                      value={customRequestName}
                      onChange={(e) => setCustomRequestName(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddDraftCard('requestCards', customRequestName))}
                      placeholder="Card name…"
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px]"
                    />
                    <button type="button" onClick={() => handleAddDraftCard('requestCards', customRequestName)} className="px-2.5 rounded-lg border border-[var(--line-strong)] cursor-pointer"><Plus className="w-3.5 h-3.5" /></button>
                  </div>
                  <div className="space-y-1">
                    {proposalDraft.requestCards.map((c, idx) => (
                      <div key={idx} className="flex items-center justify-between text-[12px] px-2.5 py-1 rounded-lg bg-[var(--bg)]">
                        <span className="truncate">{c.q}× {c.n}</span>
                        <button type="button" onClick={() => setProposalDraft((p) => ({ ...p, requestCards: p.requestCards.filter((_, i) => i !== idx) }))} className="text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"><X className="w-3 h-3" /></button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Pull outgoing cards from</label>
                  <select
                    value={proposalDraft.sendFrom}
                    onChange={(e) => setProposalDraft((p) => ({ ...p, sendFrom: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12px] cursor-pointer"
                  >
                    <option value="collection">Auto (Collection / Trade Binder)</option>
                    {binders.map((b) => <option key={b.id || b.name} value={`binder:${b.name}`}>Binder: {b.name}</option>)}
                    {decks.map((d) => <option key={d.id} value={`deck:${d.id}`}>Deck: {d.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Put incoming cards into</label>
                  <select
                    value={proposalDraft.receiveTo}
                    onChange={(e) => setProposalDraft((p) => ({ ...p, receiveTo: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12px] cursor-pointer"
                  >
                    <option value="collection">General Collection</option>
                    {binders.map((b) => <option key={b.id || b.name} value={`binder:${b.name}`}>Binder: {b.name}</option>)}
                    {decks.map((d) => <option key={d.id} value={`deck:${d.id}`}>Collection + Deck: {d.name}</option>)}
                    <option value="atlas_pool">Collection + Atlas Global Pool</option>
                    {atlasDecks.map((d) => <option key={d.id} value={`atlas_core:${d.id}`}>Collection + Atlas Core: {d.name}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-2">
                <input
                  type="number"
                  step="0.5"
                  value={proposalDraft.cash}
                  onChange={(e) => setProposalDraft((p) => ({ ...p, cash: e.target.value }))}
                  placeholder="Cash (+/- $)"
                  className="px-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px] font-mono-num"
                />
                <input
                  value={proposalDraft.note}
                  onChange={(e) => setProposalDraft((p) => ({ ...p, note: e.target.value }))}
                  placeholder="Note (shipping, FNM meetup, sleeve details)…"
                  className="px-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px]"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={() => setProposalDraft(null)} className="px-4 py-1.5 rounded-full text-[12.5px] text-[var(--ink-secondary)] cursor-pointer">Cancel</button>
                <button type="submit" disabled={proposalBusy} className="px-5 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium cursor-pointer">
                  Send Proposal
                </button>
              </div>
            </form>
          )}

          {/* Active & past proposals */}
          {proposals.length === 0 && !proposalDraft ? (
            <div className="rounded-2xl border border-dashed border-[var(--line-strong)] p-8 text-center text-[13px] text-[var(--ink-muted)]">
              No trade proposals yet. Start one from <strong>Trades &amp; Binders</strong> or inside a friend’s chat.
            </div>
          ) : (
            <div className="space-y-4">
              {proposals.map((p) => (
                <TradeProposalCard
                  key={p.id}
                  proposal={p}
                  myUid={firebaseUser.uid}
                  binders={binders}
                  decks={decks}
                  atlasDecks={atlasDecks}
                  atlasPool={atlasPool}
                  onAccept={(id) =>
                    updateTradeProposal(id, { status: 'accepted', lastActionBy: firebaseUser.uid })
                      .then(() => onNotify?.('Trade accepted! Choose routing & confirm once cards change hands.'))
                      .catch((err) => setErrorMsg(err?.message || 'Could not accept trade.'))
                  }
                  onDecline={(id) =>
                    updateTradeProposal(id, { status: 'declined', lastActionBy: firebaseUser.uid })
                      .then(() => onNotify?.('Trade declined'))
                      .catch((err) => setErrorMsg(err?.message || 'Could not decline trade.'))
                  }
                  onCancel={(id) =>
                    updateTradeProposal(id, { status: 'cancelled', lastActionBy: firebaseUser.uid })
                      .then(() => onNotify?.('Proposal cancelled'))
                      .catch((err) => setErrorMsg(err?.message || 'Could not cancel proposal.'))
                  }
                  onCounter={(orig, cash, note) =>
                    updateTradeProposal(orig.id, {
                      status: 'countered',
                      lastActionBy: firebaseUser.uid,
                      cashAdjustmentUsd: Number(cash) || 0,
                      note: String(note || orig.note || '').slice(0, 400),
                      fromConfirmed: false,
                      toConfirmed: false,
                    })
                      .then(() => onNotify?.('Counter-offer sent!'))
                      .catch((err) => setErrorMsg(err?.message || 'Could not send counter-offer.'))
                  }
                  onUpdateRouting={(id, sideKey, routing) =>
                    updateTradeProposal(id, { [sideKey]: routing })
                      .catch((err) => setErrorMsg(err?.message || 'Could not save routing.'))
                  }
                  onConfirmComplete={(orig, myConfirmKey, otherAlreadyConfirmed) =>
                    updateTradeProposal(orig.id, {
                      [myConfirmKey]: true,
                      ...(otherAlreadyConfirmed ? { status: 'completed' } : {}),
                    })
                      .then(() =>
                        onNotify?.(
                          otherAlreadyConfirmed
                            ? 'Trade completed! Moving cards inside your vault…'
                            : 'Confirmed! Waiting for your friend to confirm.'
                        )
                      )
                      .catch((err) => setErrorMsg(err?.message || 'Could not confirm trade.'))
                  }
                  onOpenChat={(uid) => {
                    setActiveFriendUid(uid);
                    setSubTab('messages');
                  }}
                />
              ))}
            </div>
          )}

          {/* Local Trade History + Undo */}
          {tradeHistory.length > 0 && (
            <div className="space-y-2.5 pt-2">
              <h2 className="text-[15px] font-semibold">Recent Vault Transfers</h2>
              <div className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
                {tradeHistory.slice(0, 8).map((h) => (
                  <div key={h.proposalId} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                    <div>
                      <strong className="text-[var(--ink)]">{h.counterparty}</strong>{' '}
                      <span className="text-[var(--ink-muted)]">· Sent {h.gaveCount} · Received {h.receivedCount}</span>
                      <div className="text-[10.5px] font-mono-num text-[var(--ink-muted)]">{new Date(h.appliedAt).toLocaleString()}</div>
                    </div>
                    {(h.canUndo || h.snapshot) && (
                      <button
                        type="button"
                        onClick={() => onUndoTrade?.(h.proposalId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--line-strong)] text-[11.5px] hover:bg-[var(--surface-subtle)] cursor-pointer"
                      >
                        <Undo2 className="w-3 h-3" />
                        Undo
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 5: FRIENDS ==================== */}
      {subTab === 'friends' && (
        <div className="space-y-6 max-w-3xl">
          {/* Your shareable ID */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-[13px] font-medium text-[var(--ink-muted)]">Your Friend ID &amp; Handle</div>
              <div className="text-[20px] font-mono-num font-semibold text-[var(--ink)] mt-0.5">
                {myProfile.friendCode} <span className="text-[var(--ink-muted)] font-sans text-[14px] font-normal ml-2">@{myProfile.handle}</span>
              </div>
              <div className="text-[11.5px] text-[var(--ink-muted)] mt-1 inline-flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[var(--positive)]" />
                {myProfile.discoverableByEmail !== false ? 'Findable by email (hashed SHA-256) or Friend ID' : 'Findable by Friend ID or @handle only'}
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                const url = `${window.location.origin}${window.location.pathname}#friend=${encodeURIComponent(myProfile.friendCode)}`;
                try {
                  await navigator.clipboard.writeText(url);
                  onNotify?.('Copied friend invite link!');
                } catch {
                  setErrorMsg('Clipboard blocked — copy your Friend ID manually: ' + myProfile.friendCode);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--line-strong)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy Invite Link
            </button>
          </div>

          {/* Add friend by email or Friend ID / handle */}
          <form onSubmit={handleLookupFriend} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-3">
            <div className="text-[15px] font-semibold">Add a Friend</div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={friendQuery}
                onChange={(e) => setFriendQuery(e.target.value)}
                placeholder="Friend's email, @handle, or VEL-XXXX ID…"
                className="flex-1 px-3.5 py-2 rounded-full bg-[var(--bg)] border border-[var(--line-strong)] text-[13.5px]"
              />
              <button
                type="submit"
                disabled={friendBusy}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium cursor-pointer shrink-0"
              >
                {friendBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                Find player
              </button>
            </div>

            {friendLookupResult && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-[var(--line-strong)] bg-[var(--bg)]/60">
                <div className="flex items-center gap-3 min-w-0">
                  <AvatarCircle name={friendLookupResult.displayName} photoURL={friendLookupResult.photoURL} />
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold truncate">{friendLookupResult.displayName}</div>
                    <div className="text-[12px] text-[var(--ink-muted)] font-mono-num">@{friendLookupResult.handle} · {friendLookupResult.friendCode}</div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={friendBusy}
                  onClick={() => handleSendRequest(friendLookupResult)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Send Request
                </button>
              </div>
            )}
          </form>

          {/* Incoming Requests */}
          {incomingRequests.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-[15px] font-semibold">Incoming Friend Requests ({incomingRequests.length})</h2>
              <div className="space-y-2">
                {incomingRequests.map((req) => (
                  <div key={req.id} className="rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <AvatarCircle name={req.fromName} photoURL={req.fromPhoto} />
                      <div>
                        <div className="text-[13.5px] font-semibold">{req.fromName}</div>
                        <div className="text-[11.5px] text-[var(--ink-muted)]">@{req.fromHandle}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          respondToFriendRequest(req.id, 'declined', firebaseUser.uid)
                            .then(() => onNotify?.('Request declined'))
                            .catch((err) => setErrorMsg(err?.message || 'Could not decline request.'))
                        }
                        className="px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] text-[var(--ink-secondary)] cursor-pointer"
                      >
                        Decline
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          respondToFriendRequest(req.id, 'accepted', firebaseUser.uid)
                            .then(() => onNotify?.(`You and @${req.fromHandle} are now friends!`))
                            .catch((err) => setErrorMsg(err?.message || 'Could not accept request.'))
                        }
                        className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Accept
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Outgoing Requests */}
          {outgoingRequests.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-[14px] font-semibold text-[var(--ink-secondary)]">Sent Requests ({outgoingRequests.length})</h2>
              <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                {outgoingRequests.map((req) => (
                  <div key={req.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-[13px]">
                    <span><strong>{req.toName}</strong> <span className="text-[var(--ink-muted)]">@{req.toHandle} · Pending</span></span>
                    <button
                      type="button"
                      onClick={() =>
                        respondToFriendRequest(req.id, 'cancel', firebaseUser.uid)
                          .then(() => onNotify?.('Request cancelled'))
                          .catch((err) => setErrorMsg(err?.message || 'Could not cancel request.'))
                      }
                      className="text-[11.5px] text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Accepted Friends */}
          <div className="space-y-2.5">
            <h2 className="text-[15px] font-semibold">Friends ({acceptedFriends.length})</h2>
            {acceptedFriends.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--line-strong)] p-7 text-center text-[13px] text-[var(--ink-muted)]">
                No friends added yet. Share your <strong>{myProfile.friendCode}</strong> ID or search by email above.
              </div>
            ) : (
              <div className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
                {acceptedFriends.map((f) => (
                  <div key={f.uid} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarCircle name={f.displayName} photoURL={f.photoURL} />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold truncate">{f.displayName}</div>
                        <div className="text-[11.5px] text-[var(--ink-muted)]">@{f.handle}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveFriendUid(f.uid);
                          setSubTab('messages');
                        }}
                        className="px-3 py-1 rounded-full border border-[var(--line-strong)] text-[12px] cursor-pointer hover:bg-[var(--surface-subtle)]"
                      >
                        Message
                      </button>
                      <button
                        type="button"
                        onClick={() => openProposalComposer(f)}
                        className="px-3 py-1 rounded-full border border-[var(--line-strong)] text-[12px] cursor-pointer hover:bg-[var(--surface-subtle)]"
                      >
                        Trade
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!window.confirm(`Remove @${f.handle} from your friends list?`)) return;
                          respondToFriendRequest(f.pairId, 'remove', firebaseUser.uid)
                            .then(() => onNotify?.(`Removed @${f.handle}`))
                            .catch((err) => setErrorMsg(err?.message || 'Could not remove friend.'));
                        }}
                        className="text-[11.5px] text-[var(--ink-muted)] hover:text-[var(--danger)] px-2 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
