import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Shuffle,
  RotateCcw,
  ArrowRight,
  Eye,
  EyeOff,
  Layers,
  X,
  Bot,
  User,
  Users,
  Swords,
  Shield,
  ScrollText,
  Lock,
  Unlock,
  AlertCircle,
  Trophy,
  Skull,
  Ban,
  Sparkles,
  Volume2,
  VolumeX,
  Sun,
  Moon,
  Lightbulb,
  Copy,
  Check,
  Wifi,
  Play,
  Zap,
  Search,
  Link2,
  Globe,
  Paperclip,
  Clock,
  Pause,
  SlidersHorizontal,
  Undo2,
  Flame,
} from 'lucide-react';
import { CardArtwork } from '../components/CardArtwork.jsx';
import { CardHoverPreview } from '../components/CardHoverPreview.jsx';
import { ColorIdentityPips, ManaCost, ManaPip } from '../components/ManaSymbols.jsx';
import {
  CardBack,
  getPlaymatTheme,
  ManaRequirementPips,
  PlaymatWatermark,
  ZoneRail,
} from '../components/playtest/playtestVisuals.jsx';
import { TriggerBanner } from '../components/playtest/TriggerBanner.jsx';
import { TokensMenuModal } from '../components/playtest/TokensMenuModal.jsx';
import {
  buildTokenCopySpec,
  checkSpellPlayEffect,
  detectCopyEffect,
  getAttachmentBonuses,
  getCardMechanics,
  getEffectiveCardForItem,
  getExtraDrawModifiers,
  getTriggerMultiplier,
  hasPrimaryMechanic,
  hasTapAbility,
  isAuraCard,
  isBattleCard,
  isClassCard,
  isCurseCard,
  isEquipmentCard,
  isPlaneswalkerCard,
  isSagaCard,
  isUntargetable,
  isVehicleCard,
  KEYWORD_COUNTER_TYPES,
  matchesSearchFilter,
  matchesTargetFilter,
  parseAlternateCosts,
  parseAttackTriggers,
  parseCombatDamageTriggers,
  parseDeclarationChoice,
  parseDiesTriggers,
  parseModalSpell,
  parsePermanentEtbTriggers,
  parsePermanentEtbWorkflow,
  parseSpellWorkflow,
  parseStatusMechanics,
  parseTargetEffect,
  parseTokenCreation,
} from '../services/cardActions.js';
import { hydrateCardsFromScryfall } from '../services/scryfall.js';
import {
  evaluateManaPayment,
  getPermanentManaSource,
} from '../services/manaEngine.js';
import {
  BOT_BRACKETS,
  BOT_PRESETS,
  canBlockAttacker,
  chooseBotBlocks,
  getCreatureStats,
  isCreatureCard,
  resolveCombat,
  runBotMainPhase,
} from '../services/playtestBot.js';
import {
  announceAction,
  CASTER_ENGINES,
  ELEVENLABS_VOICE_PRESETS,
  getCasterConfig,
  LOCAL_VOICE_PRESETS,
  OPENAI_VOICE_PRESETS,
  previewCasterVoice,
  saveCasterConfig,
  stopCaster,
  subscribeCasterLine,
  warmupCasterPool,
} from '../services/combatCaster.js';
import { buildPlaytestCoach } from '../services/playtestCoach.js';
import {
  checkPvpRoomExists,
  fetchPvpRoom,
  generateSessionId,
  getInviteLink,
  getLocalPlayerId,
  getRelayBaseUrl,
  getSavedPlayerName,
  normalizeSessionId,
  parseInviteHash,
  pushPvpState,
  savePvpRules,
  sendPvpAction,
  savePlayerName,
  serializePublicPlayerState,
  setRelayBaseUrl,
} from '../services/pvpSession.js';

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

let uidCounter = 1;
function expandDeck(deck, getCard, prefix = 'p') {
  const library = [];
  const commandZone = [];
  for (const c of deck?.cards || []) {
    if (c.board === 'sideboard') continue;
    for (let i = 0; i < (c.qty || 1); i++) {
      const card = getCard(c.name);
      const isLand =
        (card.typeLine || '').toLowerCase().includes('land') || card.superType === 'Land';
      const item = {
        uid: `${prefix}-${uidCounter++}`,
        name: c.name,
        isLand,
        cmc: card.cmc || 0,
        tapped: false,
        summoningSick: false,
      };
      if (c.board === 'commander') commandZone.push(item);
      else library.push(item);
    }
  }
  return { library: shuffle(library), commandZone };
}

function makePlayerState(deck, getCard, prefix) {
  const { library: lib, commandZone } = expandDeck(deck, getCard, prefix);
  return {
    library: lib.slice(7),
    hand: lib.slice(0, 7),
    battlefield: [],
    graveyard: [],
    exile: [],
    commandZone,
    cmdrTax: 0,
    life: deck?.format === 'Commander' ? 40 : 20,
  };
}

export function PlaytestView({
  decks,
  activeDeckId,
  onSelectDeck,
  getCard,
  scryfallCache,
  onCacheCards,
  onInspectCard,
  activeAccountName = '',
  appDarkMode = false,
  onSetAppDarkMode,
  inCombatMode = false,
  onEnterCombat,
  onExit,
}) {
  const deck = decks.find((d) => d.id === activeDeckId) || decks[0];
  const isCommander = deck?.format === 'Commander';

  const [mode, setMode] = useState('bot'); // 'bot' | 'pvp' | 'solo'
  const [maxPlayers, setMaxPlayers] = useState(2); // 2 | 3 | 4
  const [strictRules, setStrictRules] = useState(true);
  const [botBracket, setBotBracket] = useState(2); // 1..5 Commander Bracket
  const [startingLifeOverride, setStartingLifeOverride] = useState('auto'); // 'auto' | 40 | 20 | 30
  const [botDeckId, setBotDeckId] = useState(
    deck?.format === 'Commander' ? 'bot-dragon-commander' : 'bot-gruul-aggro'
  );
  const [revealBotHand, setRevealBotHand] = useState(false);

  // Single source of truth for Light/Dark across App, Lobby & Combat Mode
  const arenaTheme = appDarkMode ? 'dark' : 'light';
  const setArenaTheme = (next) => {
    const clean = next === 'light' ? 'light' : 'dark';
    onSetAppDarkMode?.(clean === 'dark');
    try {
      localStorage.setItem('sigil_arena_theme', clean);
    } catch {
      // ignore
    }
  };

  // Combat Caster Voiceover toggle
  const [casterOn, setCasterOn] = useState(() => {
    try {
      return localStorage.getItem('sigil_caster_enabled') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('sigil_caster_enabled', casterOn ? '1' : '0');
    } catch {
      // ignore
    }
    if (!casterOn) stopCaster();
    else if (inCombatMode) warmupCasterPool();
  }, [casterOn, inCombatMode]);

  // PvP Session State
  const localPlayerId = useMemo(() => getLocalPlayerId(), []);
  const [playerName, setPlayerName] = useState(() => activeAccountName || getSavedPlayerName());
  useEffect(() => {
    if (activeAccountName) setPlayerName(activeAccountName);
  }, [activeAccountName]);
  const [sessionId, setSessionId] = useState('');
  const [joinInput, setJoinInput] = useState('');
  const [showPvpModal, setShowPvpModal] = useState(false);
  const [pvpOpponent, setPvpOpponent] = useState(null);
  const [pvpOpponents, setPvpOpponents] = useState([]);
  const [targetOppId, setTargetOppId] = useState(null);
  const [focusedOppId, setFocusedOppId] = useState(null); // which opponent mat is swapped to top
  const [extraBots, setExtraBots] = useState([]); // additional AI bots for 3P / 4P pods
  const [botThinkingId, setBotThinkingId] = useState(null);
  const [botThinkingName, setBotThinkingName] = useState('');
  const botRunTokenRef = useRef(0);
  useEffect(() => {
    return () => {
      botRunTokenRef.current += 1;
    };
  }, []);
  const [activeMechanicCard, setActiveMechanicCard] = useState(null); // { item, card }
  const [attachPicker, setAttachPicker] = useState(null); // { sourceItem, sourceCard, attachKind, equipCost }
  const [librarySearch, setLibrarySearch] = useState(null); // { filter, sourceItem, lifeCost, sacrifices }
  const [pendingCastWarning, setPendingCastWarning] = useState(null); // { item, card, reason }
  const [pendingTargetSpell, setPendingTargetSpell] = useState(null); // { kind, item, card, targetSpec, plan }
  const [handChoice, setHandChoice] = useState(null); // Brainstorm / Loot / Rummage workflow
  const [topSelect, setTopSelect] = useState(null); // Ponder / Preordain / Opt / Consider / Impulse / Dig / Stock Up / Expressive
  const [gyPick, setGyPick] = useState(null); // Reanimate / Regrowth
  const [xWipe, setXWipe] = useState(null); // Toxic Deluge
  const [farewellModal, setFarewellModal] = useState(null); // Farewell modal exile wipe
  const [overloadChoice, setOverloadChoice] = useState(null); // Cyclonic Rift / Vandalblast
  const [xDrainModal, setXDrainModal] = useState(null); // Exsanguinate / Torment of Hailfire
  const [declarationModal, setDeclarationModal] = useState(null); // "Choose a creature type / color / card type / name / number / odd-even / khans-dragons / player"
  const [modalSpell, setModalSpell] = useState(null); // "Choose one / two / three / one or more / both"
  const [monarchOwner, setMonarchOwner] = useState(null); // null | 'player' | 'bot'
  const [initiativeOwner, setInitiativeOwner] = useState(null); // null | 'player' | 'bot'
  const [dayNight, setDayNight] = useState(null); // null | 'day' | 'night'
  const [ringLevel, setRingLevel] = useState(0); // 0..4
  const [protectedPlayer, setProtectedPlayer] = useState(false); // Teferi's Protection
  const [extraTurnsQueued, setExtraTurnsQueued] = useState(0); // Time Warp
  const [searchText, setSearchText] = useState('');
  const [pvpGame, setPvpGame] = useState(null);
  const prevPvpActiveRef = React.useRef(null);
  const prevPvpSeqRef = React.useRef(0);
  const [pvpCopied, setPvpCopied] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [relayUrlInput, setRelayUrlInput] = useState(() => getRelayBaseUrl());
  const [relaySaved, setRelaySaved] = useState(false);
  const [showRelayConfig, setShowRelayConfig] = useState(() => Boolean(getRelayBaseUrl()));
  const autoJoinedHashRef = React.useRef(false);
  const [pvpChecking, setPvpChecking] = useState(false);
  const [pvpError, setPvpError] = useState('');
  const [preBattle, setPreBattle] = useState(null); // { sessionId, rules, hostName, selectedDeckId }
  const [battleCountdown, setBattleCountdown] = useState(null); // 3 | 2 | 1 | null
  const [lastLocalAction, setLastLocalAction] = useState('');
  const [lastOppActionSeen, setLastOppActionSeen] = useState('');

  // Atomic player & bot state objects
  const [player, setPlayer] = useState(() => makePlayerState(deck, getCard, 'p'));
  const [bot, setBot] = useState(() => {
    const startBot =
      BOT_PRESETS.find((b) => b.id === (deck?.format === 'Commander' ? 'bot-dragon-commander' : 'bot-gruul-aggro')) ||
      BOT_PRESETS[0];
    return makePlayerState(startBot, getCard, 'b');
  });

  const [turn, setTurn] = useState(1);
  const [turnOwner, setTurnOwner] = useState('player'); // 'player' | 'bot'
  const [drawsUsedThisTurn, setDrawsUsedThisTurn] = useState(1); // T1 opening hand counts as initial draw
  const [turnStepNotice, setTurnStepNotice] = useState(''); // brief Untap → Upkeep → Draw indicator
  // Turn Timer State (Off = 0, 30s, 1m = 60, 2m = 120)
  const [timerLimitSec, setTimerLimitSec] = useState(() => {
    try {
      const saved = parseInt(localStorage.getItem('sigil_turn_timer_limit'), 10);
      return [0, 30, 60, 120].includes(saved) ? saved : 60;
    } catch {
      return 60;
    }
  });
  const [timeLeftSec, setTimeLeftSec] = useState(() => {
    try {
      const saved = parseInt(localStorage.getItem('sigil_turn_timer_limit'), 10);
      return [0, 30, 60, 120].includes(saved) ? saved : 60;
    } catch {
      return 60;
    }
  });
  const [timerPaused, setTimerPaused] = useState(false);
  const [showTimerMenu, setShowTimerMenu] = useState(false);
  const [showCasterMenu, setShowCasterMenu] = useState(false);
  const [casterCfg, setCasterCfg] = useState(() => getCasterConfig());
  const [casterTestErr, setCasterTestErr] = useState('');
  const [casterTesting, setCasterTesting] = useState(false);
  const [copyNotLegendary, setCopyNotLegendary] = useState(false);
  const [copyGrantHaste, setCopyGrantHaste] = useState(false);
  // Commander Damage (21 lethal), Poison (10 lethal), Storm/Spells Cast This Turn, and Undo stack
  const [cmdrDamageTaken, setCmdrDamageTaken] = useState(0);
  const [poisonTaken, setPoisonTaken] = useState(0);
  const [botPoison, setBotPoison] = useState(0);
  const [impulseCastPool, setImpulseCastPool] = useState([]); // [{ uid, owner, item, card, freeCast, groupId, sourceName, maxGroup }]
  const [usedImpulseGroups, setUsedImpulseGroups] = useState({}); // { [groupId]: count }
  const [exileCastModal, setExileCastModal] = useState(null); // { sourceName, freeCast, cards: [{ uid, owner, item, card }], castUids: [] }
  const [spellsCastThisTurn, setSpellsCastThisTurn] = useState(0);
  const [undoStack, setUndoStack] = useState([]);
  const [mulligans, setMulligans] = useState(0);
  const [bottomMode, setBottomMode] = useState(0);
  const [landPlayedThisTurn, setLandPlayedThisTurn] = useState(false);
  const [manaPool, setManaPool] = useState({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
  const [tokens, setTokens] = useState([]);
  const [showTokensMenu, setShowTokensMenu] = useState(false);
  const [tokenPrompt, setTokenPrompt] = useState(null);
  const [customTokenName, setCustomTokenName] = useState('');
  const [customTokenStats, setCustomTokenStats] = useState('1/1');
  const openTokenMenu = (prompt = null) => {
    setTokenPrompt(prompt);
    setShowTokensMenu(true);
  };
  const closeTokenMenu = () => {
    setShowTokensMenu(false);
    setTokenPrompt(null);
  };

  // Combat & Phase
  const [phase, setPhase] = useState('main'); // 'main' | 'declare_attack' | 'declare_block'
  const [turnStage, setTurnStage] = useState('main1'); // 'untap' | 'upkeep' | 'draw' | 'main1' | 'combat' | 'main2' | 'end'
  const [triggerBanner, setTriggerBanner] = useState([]); // [{ id, source, effect, kind }]
  const [hoveredCardUid, setHoveredCardUid] = useState(null);
  const [playtestStats, setPlaytestStats] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('sigil_playtest_stats_v1') || '{}');
    } catch {
      return {};
    }
  });
  const savePlaytestStat = (deckId, updater) => {
    if (!deckId) return;
    setPlaytestStats((prev) => {
      const cur = prev[deckId] || { games: 0, wins: 0, losses: 0, mulligans: 0, cmdrTurnSum: 0, cmdrCasts: 0 };
      const next = { ...prev, [deckId]: updater(cur) };
      try {
        localStorage.setItem('sigil_playtest_stats_v1', JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  };
  const [selectedAttackers, setSelectedAttackers] = useState([]);
  const [botAttackers, setBotAttackers] = useState([]);
  const [playerBlockMap, setPlayerBlockMap] = useState({});
  const [activeBlockTarget, setActiveBlockTarget] = useState(null);

  // Drawers & Overlays
  const [peekZone, setPeekZone] = useState(null);
  const [showLog, setShowLog] = useState(false);
  const [showCoach, setShowCoach] = useState(false);
  const [gameLog, setGameLog] = useState([]);
  const [ruleAlert, setRuleAlert] = useState('');
  const [casterLine, setCasterLine] = useState('');
  const [zoneFx, setZoneFx] = useState([]); // [{ id, card, name, kind: 'grave' | 'exile' }]
  const [hoverPreview, setHoverPreview] = useState(null);

  const triggerZoneFx = (cardOrName, kind = 'grave') => {
    const card = typeof cardOrName === 'string' ? getCard(cardOrName) : cardOrName;
    const id = `fx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setZoneFx((prev) => [...prev.slice(-3), { id, card, name: card?.name || String(cardOrName), kind }]);
    setTimeout(() => {
      setZoneFx((prev) => prev.filter((x) => x.id !== id));
    }, 760);
  };

  const pushTriggers = (entries) => {
    const list = (Array.isArray(entries) ? entries : [entries]).filter(Boolean);
    if (!list.length) return;
    const stamped = list.map((e, idx) => ({
      id: `trg-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      source: e.source,
      effect: e.effect,
      kind: e.kind || 'attack',
    }));
    setTriggerBanner((prev) => [...prev, ...stamped].slice(-6));
    const ids = new Set(stamped.map((x) => x.id));
    setTimeout(() => {
      setTriggerBanner((prev) => prev.filter((x) => !ids.has(x.id)));
    }, 6800);
  };

  const attackerMatchesTribe = (att, tribe) => {
    if (!tribe) return false;
    const needle = String(tribe).toLowerCase();
    const effCard = att.isToken ? null : getEffectiveCardForItem(att, getCard);
    const typeLine = (effCard?.typeLine || '').toLowerCase();
    const oracle = (effCard?.oracleText || '').toLowerCase();
    const nameLow = (att.name || '').toLowerCase();
    const declared = String(att.chosenDeclaration || '').toLowerCase();
    if (oracle.includes('changeling')) return true;
    if (typeLine.includes(needle)) return true;
    if (att.isToken && nameLow.includes(needle)) return true;
    if (declared === needle) return true;
    return false;
  };

  // Live caster subtitle ticker (auto-fades after 3.2s)
  useEffect(() => {
    let t = null;
    const unsub = subscribeCasterLine((text) => {
      setCasterLine(text);
      if (t) clearTimeout(t);
      t = setTimeout(() => setCasterLine(''), 3400);
    });
    return () => {
      unsub();
      if (t) clearTimeout(t);
    };
  }, []);

  const botDeck = useMemo(() => {
    const preset = BOT_PRESETS.find((b) => b.id === botDeckId);
    if (preset) return preset;
    return decks.find((d) => d.id === botDeckId) || BOT_PRESETS[0];
  }, [botDeckId, decks]);

  const activeBracketObj =
    BOT_BRACKETS.find((b) => b.id === botBracket) || BOT_BRACKETS[1];

  const appendLog = (entries, turnOverride = turn) => {
    const list = Array.isArray(entries) ? entries : [entries];
    if (!list.length) return;
    setGameLog((prev) =>
      [...list.map((msg) => ({ id: `l-${uidCounter++}`, turn: turnOverride, msg })), ...prev].slice(0, 80)
    );
  };

  const castVoice = (event, data = {}, opts = {}) => {
    announceAction(casterOn, event, data, opts);
  };

  useEffect(() => {
    if (!ruleAlert) return;
    const t = setTimeout(() => setRuleAlert(''), 3000);
    return () => clearTimeout(t);
  }, [ruleAlert]);

  useEffect(() => {
    if (!turnStepNotice) return;
    const t = setTimeout(() => setTurnStepNotice(''), 3200);
    return () => clearTimeout(t);
  }, [turnStepNotice]);

  // Persist turn timer preference
  useEffect(() => {
    try {
      localStorage.setItem('sigil_turn_timer_limit', String(timerLimitSec));
    } catch {
      // ignore
    }
  }, [timerLimitSec]);

  // Minimalist 1s countdown while in Combat Mode
  useEffect(() => {
    if (!inCombatMode || timerLimitSec <= 0 || timerPaused) return;
    if (timeLeftSec <= 0) return;
    const id = setInterval(() => {
      setTimeLeftSec((prev) => {
        if (prev <= 1) {
          setRuleAlert('Turn timer reached 0:00 — consider passing the turn.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [inCombatMode, timerLimitSec, timerPaused, timeLeftSec]);

  const formatTimer = (sec) => {
    const s = Math.max(0, sec | 0);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  };

  // Hydrate bot deck & 3P/4P extra-bot cards from Scryfall
  useEffect(() => {
    if (mode !== 'bot' || !botDeck) return;
    const names = new Set((botDeck.cards || []).map((c) => c.name));
    for (const eb of extraBots) {
      const st = eb.state || {};
      for (const c of [
        ...(st.library || []),
        ...(st.hand || []),
        ...(st.battlefield || []),
        ...(st.commandZone || []),
        ...(st.graveyard || []),
        ...(st.exile || []),
      ]) {
        if (c?.name) names.add(c.name);
      }
    }
    const missing = [...names].filter((n) => !scryfallCache?.[n]?.imageNormal);
    if (!missing.length) return;
    hydrateCardsFromScryfall(missing, scryfallCache || {}).then((updated) => {
      const resolved = Object.values(updated).filter((v) => v?.imageNormal);
      if (resolved.length) onCacheCards?.(resolved);
    });
  }, [mode, botDeck?.id, extraBots.length]);

  // Hydrate ALL PvP opponents' cards (seats 2–4) when they play new ones
  const pvpOppCardSig = pvpOpponents
    .map((op) => `${op.playerId}:${op.updatedAt || 0}`)
    .join('|');
  useEffect(() => {
    if (mode !== 'pvp' || !pvpOpponents.length) return;
    const names = [];
    for (const op of pvpOpponents) {
      for (const c of [
        ...(op.battlefield || []),
        ...(op.graveyard || []),
        ...(op.exile || []),
        ...(op.commandZone || []),
      ]) {
        if (c?.name) names.push(c.name);
      }
    }
    const missing = [...new Set(names)].filter((n) => !scryfallCache?.[n]?.imageNormal);
    if (!missing.length) return;
    hydrateCardsFromScryfall(missing, scryfallCache || {}).then((updated) => {
      const resolved = Object.values(updated).filter((v) => v?.imageNormal);
      if (resolved.length) onCacheCards?.(resolved);
    });
  }, [mode, pvpOppCardSig]);

  // Push local player state to PvP room whenever anything changes
  useEffect(() => {
    if (mode !== 'pvp' || !sessionId) return;
    const snap = serializePublicPlayerState({
      playerId: localPlayerId,
      playerName,
      deckName: deck?.name || 'Deck',
      deckFormat: deck?.format || 'Commander',
      player,
      turn,
      lastAction: lastLocalAction,
      attackers: player.battlefield.filter((c) => selectedAttackers.includes(c.uid)),
    });
    pushPvpState(sessionId, snap);
  }, [mode, sessionId, localPlayerId, playerName, deck?.name, deck?.format, player, turn, lastLocalAction, selectedAttackers]);

  // Poll PvP room + BroadcastChannel instant local sync (strict > seq, multi-player safe, zero stale closures!)
  const pvpGameRef = useRef(pvpGame);
  pvpGameRef.current = pvpGame;
  const pvpOpponentsRef = useRef(pvpOpponents);
  pvpOpponentsRef.current = pvpOpponents;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const playerRef = useRef(player);
  playerRef.current = player;
  const lastOppActionMapRef = useRef(new Map());
  const pollInflightRef = useRef(false);

  useEffect(() => {
    if (mode !== 'pvp' || !sessionId) return;
    let active = true;

    const ingestRoom = (room) => {
      if (!active || !room) return;
      const playersMap = room.players || {};
      const opps = Object.values(playersMap).filter((p) => p?.playerId && p.playerId !== localPlayerId);
      if (opps.length > 0) {
        const hadAny = pvpOpponentsRef.current.length > 0;
        const mergedMap = new Map(pvpOpponentsRef.current.map((o) => [o.playerId, o]));
        for (const o of opps) {
          mergedMap.set(o.playerId, o);
          if (o.lastAction && lastOppActionMapRef.current.get(o.playerId) !== o.lastAction) {
            lastOppActionMapRef.current.set(o.playerId, o.lastAction);
            setLastOppActionSeen(o.lastAction);
            appendLog(`[${o.playerName}] ${o.lastAction}`, o.turn || turn);
          }
        }
        const merged = Array.from(mergedMap.values());
        setPvpOpponents(merged);
        const opp = merged[0] || null;
        if (opp && !hadAny) {
          castVoice('pvp_join', { name: opp.playerName, sessionId });
          appendLog(`${opp.playerName} joined session ${sessionId}!`);
        }
        if (opp) {
          setPvpOpponent(opp);
          setTargetOppId((curr) => (curr && merged.some((o) => o.playerId === curr) ? curr : opp.playerId));
        }
      }

      const g = room.game;
      const incomingSeq = g?.seq || 0;
      if (g && incomingSeq > prevPvpSeqRef.current) {
        prevPvpSeqRef.current = incomingSeq;
        setPvpGame(g);
        setTurn(g.turn || 1);

        if (
          prevPvpActiveRef.current &&
          prevPvpActiveRef.current !== localPlayerId &&
          g.activePlayerId === localPlayerId &&
          g.phase === 'main'
        ) {
          const snapPlayer = playerRef.current;
          const untappedBf = snapPlayer.battlefield.map((c) => ({
            ...c,
            phasedOut: false,
            tapped: false,
            summoningSick: false,
            crewed: false,
            manaSpentThisTurn: false,
            tappedForColor: null,
            tappedForAmount: 0,
          }));
          const mods = getExtraDrawModifiers(untappedBf, getCard);
          const totalToDraw = Math.min(1 + mods.extraDraws, snapPlayer.library.length);
          const drawnLabel =
            mods.extraDraws > 0
              ? `drew ${totalToDraw} (1 + ${mods.extraDraws} extra)`
              : `drew ${totalToDraw}`;
          setPlayer((prev) => {
            const bf = prev.battlefield.map((c) => ({
              ...c,
              phasedOut: false,
              tapped: false,
              summoningSick: false,
              crewed: false,
              manaSpentThisTurn: false,
              tappedForColor: null,
              tappedForAmount: 0,
            }));
            const drawCnt = Math.min(1 + mods.extraDraws, prev.library.length);
            return drawCnt > 0
              ? { ...prev, battlefield: bf, library: prev.library.slice(drawCnt), hand: [...prev.hand, ...prev.library.slice(0, drawCnt)] }
              : { ...prev, battlefield: bf };
          });
          setDrawsUsedThisTurn(1 + mods.extraDraws);
          setTurnStepNotice(
            mods.extraDraws > 0
              ? `U → U → D · Drew 1 + ${mods.extraDraws} extra`
              : 'U → U → D · Untap · Upkeep · Draw'
          );
          setTokens((prev) => prev.map((t) => ({ ...t, tapped: false })));
          setManaPool({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
          setLandPlayedThisTurn(false);
          setTurnOwner('player');
          setTimeLeftSec(timerLimitSec);
          setTimerPaused(false);
          setPhase('main');
          setTurnStage('main1');
          castVoice('turn', { turn: g.turn, actor: 'Your' }, { interrupt: false });
          appendLog(`Your turn begins (Turn ${g.turn}) — Untap → Upkeep → ${drawnLabel}`, g.turn);
        }

        if (g.phase === 'combat_block' && g.defenderId === localPlayerId) {
          setBotAttackers(g.attackers || []);
          setActiveBlockTarget(g.attackers?.[0]?.uid || null);
          setPhase('declare_block');
          setTurnStage('combat');
        } else if (g.phase === 'main' && phaseRef.current === 'declare_block') {
          setBotAttackers([]);
          setPlayerBlockMap({});
          setActiveBlockTarget(null);
          setPhase('main');
          setTurnStage('main2');
        }

        prevPvpActiveRef.current = g.activePlayerId;
      }
    };

    const poll = async () => {
      if (pollInflightRef.current) return;
      pollInflightRef.current = true;
      try {
        const room = await fetchPvpRoom(sessionId);
        if (room) ingestRoom(room);
      } finally {
        pollInflightRef.current = false;
      }
    };
    poll();
    const timer = setInterval(poll, 850);

    let ch = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        ch = new BroadcastChannel(`sigil_pvp_${sessionId}`);
        ch.onmessage = (ev) => {
          if (ev.data?.type === 'state' && ev.data?.snapshot?.playerId !== localPlayerId) {
            ingestRoom({ players: { [ev.data.snapshot.playerId]: ev.data.snapshot }, game: pvpGameRef.current });
          } else if (ev.data?.type === 'game' && ev.data?.game) {
            const pMap = {};
            for (const o of pvpOpponentsRef.current) pMap[o.playerId] = o;
            ingestRoom({ players: pMap, game: ev.data.game });
          }
        };
      }
    } catch {
      // ignore
    }

    return () => {
      active = false;
      clearInterval(timer);
      if (ch) ch.close();
    };
  }, [mode, sessionId, localPlayerId]);

  const startNewGame = (targetDeck = deck, keepMull = 0, targetBot = botDeck) => {
    if (!targetDeck) return;
    const resolvedLife =
      startingLifeOverride === 'auto'
        ? targetDeck.format === 'Commander'
          ? 40
          : 20
        : Number(startingLifeOverride);
    const nextPlayer = makePlayerState(targetDeck, getCard, 'p');
    nextPlayer.life = resolvedLife;
    // MTG Rule 103.8c: In Commander & multiplayer pods (3P/4P), players draw on Turn 1!
    const drawsOnTurnOne =
      keepMull === 0 && (targetDeck.format === 'Commander' || maxPlayers > 2);
    if (drawsOnTurnOne && nextPlayer.library.length > 0) {
      const [firstDraw, ...restLib] = nextPlayer.library;
      nextPlayer.hand = [...nextPlayer.hand, firstDraw];
      nextPlayer.library = restLib;
    }
    const nextBot = makePlayerState(targetBot || BOT_PRESETS[0], getCard, 'b');
    nextBot.life = resolvedLife;
    if (drawsOnTurnOne && nextBot.library.length > 0) {
      const [bDraw, ...bRest] = nextBot.library;
      nextBot.hand = [...nextBot.hand, bDraw];
      nextBot.library = bRest;
    }

    // Spawn additional AI bots for 3-Player & 4-Player pods
    const extras = [];
    const extraCount = mode === 'bot' ? Math.max(0, maxPlayers - 2) : 0;
    const otherPresets = BOT_PRESETS.filter((p) => p.id !== (targetBot?.id || ''));
    for (let i = 0; i < extraCount; i++) {
      const preset = otherPresets[i % otherPresets.length] || BOT_PRESETS[i % BOT_PRESETS.length];
      const st = makePlayerState(preset, getCard, `b${i + 2}`);
      st.life = resolvedLife;
      extras.push({
        id: `extra-bot-${i + 2}`,
        name: preset.name,
        colors: preset.colors || [],
        state: st,
      });
    }
    botRunTokenRef.current += 1;
    setBotThinkingId(null);
    setBotThinkingName('');
    setExtraBots(extras);
    setTargetOppId(null);
    setFocusedOppId(null);
    setActiveMechanicCard(null);
    setAttachPicker(null);
    setLibrarySearch(null);
    setHandChoice(null);
    setTopSelect(null);
    setGyPick(null);
    setXWipe(null);
    setFarewellModal(null);
    setOverloadChoice(null);
    setXDrainModal(null);
    setDeclarationModal(null);
    setModalSpell(null);
    setMonarchOwner(null);
    setInitiativeOwner(null);
    setDayNight(null);
    setRingLevel(0);
    setProtectedPlayer(false);
    setExtraTurnsQueued(0);
    setTriggerBanner([]);

    setPlayer(nextPlayer);
    setBot(nextBot);
    setTurn(1);
    setTurnOwner('player');
    setTurnStage('main1');
    setDrawsUsedThisTurn(1);
    setTurnStepNotice(drawsOnTurnOne ? 'T1 · U → U → D · Opening 7 + Draw 1' : '');
    setTimeLeftSec(timerLimitSec);
    setTimerPaused(false);
    setMulligans(keepMull);
    setBottomMode(keepMull);
    setLandPlayedThisTurn(false);
    setManaPool({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
    setTokens([]);
    setCmdrDamageTaken(0);
    setPoisonTaken(0);
    setBotPoison(0);
    setImpulseCastPool([]);
    setUsedImpulseGroups({});
    setExileCastModal(null);
    setSpellsCastThisTurn(0);
    setUndoStack([]);
    setPhase('main');
    setSelectedAttackers([]);
    setBotAttackers([]);
    setPlayerBlockMap({});
    setActiveBlockTarget(null);
    setPeekZone(null);
    setRuleAlert('');
    setLastLocalAction('Started a new game');
    setGameLog([
      {
        id: `l-${uidCounter++}`,
        turn: 1,
        msg: `Game started — ${targetDeck.name} (${drawsOnTurnOne ? '7 opening + 1 Turn 1 draw' : '7 cards'})${
          mode === 'bot' ? ` vs ${targetBot?.name || 'Bot'} [${activeBracketObj.code}]` : mode === 'pvp' ? ` · Session ${sessionId || 'Lobby'}` : ''
        }`,
      },
    ]);
    castVoice('game_start', {
      deck: targetDeck.name,
      opponent: mode === 'pvp' ? pvpOpponent?.playerName || 'a rival' : targetBot?.name || 'Bot',
    });
  };

  useEffect(() => {
    if (!deck) return;
    const suggested = deck.format === 'Commander' ? 'bot-dragon-commander' : 'bot-gruul-aggro';
    setBotDeckId(suggested);
    const bDeck = BOT_PRESETS.find((b) => b.id === suggested) || BOT_PRESETS[0];
    startNewGame(deck, 0, bDeck);
  }, [deck?.id]);

  // Unified list of ALL opponents in the pod (primary + extras in 3P/4P)
  const allOpponents = useMemo(() => {
    if (mode === 'pvp') {
      return pvpOpponents.map((op) => ({
        id: op.playerId,
        shortName: op.playerName || 'Opponent',
        fullLabel: `${op.playerName || 'Opponent'} · ${op.deckName || 'Deck'}`,
        state: op,
        colors: op.deckColors || [],
        handCount: op.handCount ?? 0,
        isCommander: Boolean(op.commandZone?.length || op.deckFormat === 'Commander'),
        isExtraBot: false,
      }));
    }
    if (mode === 'bot') {
      const list = [
        {
          id: botDeck.id,
          shortName: botDeck.name.replace(' (Bot)', '').replace(' (Bot Cmdr)', ''),
          fullLabel: botDeck.name,
          state: bot,
          colors: botDeck?.colors || [],
          handCount: bot.hand.length,
          isCommander: Boolean(
            botDeck?.format === 'Commander' ||
              bot.commandZone.length > 0 ||
              botDeck?.cards?.some((c) => c.board === 'commander')
          ),
          isExtraBot: false,
        },
        ...extraBots.map((eb) => ({
          id: eb.id,
          shortName: eb.name.replace(' (Bot)', '').replace(' (Bot Cmdr)', ''),
          fullLabel: eb.name,
          state: eb.state,
          colors: eb.colors || [],
          handCount: eb.state.hand.length,
          isCommander: true,
          isExtraBot: true,
        })),
      ];
      return list;
    }
    return [];
  }, [mode, pvpOpponents, botDeck, bot, extraBots]);

  // Which opponent currently holds the active turn (used to glow their mini-playmat!)
  const activeTurnOppId =
    mode === 'pvp'
      ? pvpGame?.activePlayerId && pvpGame.activePlayerId !== localPlayerId
        ? pvpGame.activePlayerId
        : null
      : mode === 'bot'
      ? botThinkingId || (turnOwner === 'bot' ? botDeck.id : null)
      : null;

  const focusedOpp = useMemo(() => {
    if (!allOpponents.length) return null;
    return (
      allOpponents.find((o) => o.id === focusedOppId) ||
      (activeTurnOppId ? allOpponents.find((o) => o.id === activeTurnOppId) : null) ||
      allOpponents[0]
    );
  }, [allOpponents, focusedOppId, activeTurnOppId]);

  const activeTurnOppObj = activeTurnOppId
    ? allOpponents.find((o) => o.id === activeTurnOppId) || null
    : null;
  const isViewingNonTurnOpp = Boolean(
    activeTurnOppObj && focusedOpp && focusedOpp.id !== activeTurnOppObj.id
  );

  // Unified opponent view object (swappable across all 2–4 pod opponents!)
  const oppState = focusedOpp?.state || (mode === 'pvp' && pvpOpponent ? pvpOpponent : bot);
  const oppIsCommander = focusedOpp
    ? focusedOpp.isCommander
    : mode === 'pvp'
    ? Boolean(pvpOpponent?.commandZone?.length || pvpOpponent?.deckFormat === 'Commander')
    : Boolean(
        botDeck?.format === 'Commander' ||
          bot.commandZone.length > 0 ||
          botDeck?.cards?.some((c) => c.board === 'commander')
      );
  const oppHandCount = focusedOpp
    ? focusedOpp.handCount
    : mode === 'pvp'
    ? pvpOpponent?.handCount ?? 0
    : bot.hand.length;
  const oppLabel = focusedOpp
    ? focusedOpp.fullLabel
    : mode === 'pvp'
    ? `Waiting in ${sessionId || 'Session'}…`
    : botDeck.name;

  // Battlefield extra-draw modifiers (Phyrexian Arena, Howling Mine, Font of Mythos, etc.)
  const extraDrawInfo = useMemo(
    () => getExtraDrawModifiers(player.battlefield, getCard),
    [player.battlefield, getCard]
  );
  const maxTurnDraws = 1 + extraDrawInfo.extraDraws;
  const remainingTurnDraws = Math.max(0, maxTurnDraws - drawsUsedThisTurn);
  const isTurnDrawLocked =
    strictRules &&
    ((mode === 'pvp' && pvpGame && pvpGame.activePlayerId !== localPlayerId) ||
      remainingTurnDraws <= 0);

  // Atomic draw (enforces Untap -> Upkeep -> Draw once per turn + battlefield extra-draw modifiers)
  const handleDraw = ({ fromEffect = false, source = '' } = {}) => {
    if (!fromEffect && strictRules) {
      if (mode === 'pvp' && pvpGame && pvpGame.activePlayerId !== localPlayerId) {
        setRuleAlert(`Not your turn — wait for ${pvpOpponent?.playerName || 'opponent'} to pass.`);
        return;
      }
      if (drawsUsedThisTurn >= maxTurnDraws) {
        const modNote =
          extraDrawInfo.extraDraws > 0
            ? ` (1 base + ${extraDrawInfo.extraDraws} from ${extraDrawInfo.sources.map((s) => s.name).join(', ')})`
            : '';
        setRuleAlert(
          `Already drew for turn (${drawsUsedThisTurn}/${maxTurnDraws}${modNote}). Next draw happens at Untap → Upkeep → Draw.`
        );
        return;
      }
    }
    setPlayer((prev) => {
      if (prev.library.length === 0) return prev;
      const [top, ...rest] = prev.library;
      return { ...prev, library: rest, hand: [...prev.hand, top] };
    });
    if (!fromEffect) {
      setDrawsUsedThisTurn((n) => n + 1);
      setLastLocalAction(
        extraDrawInfo.extraDraws > 0 && drawsUsedThisTurn >= 1
          ? `Drew extra card (${drawsUsedThisTurn + 1}/${maxTurnDraws})`
          : 'Drew a card for turn'
      );
    } else if (source) {
      setLastLocalAction(`Drew a card (${source})`);
    } else {
      setLastLocalAction('Drew a card');
    }
  };

  const handleMulligan = () => {
    startNewGame(deck, Math.min(mulligans + 1, 6), botDeck);
  };

  const handleUntapAll = () => {
    setPlayer((prev) => ({
      ...prev,
      battlefield: prev.battlefield.map((c) => {
        if (strictRules && c.manaSpentThisTurn) return c;
        return { ...c, tapped: false, tappedForColor: null, tappedForAmount: 0 };
      }),
    }));
    setTokens((prev) => prev.map((t) => ({ ...t, tapped: false })));
    if (strictRules && player.battlefield.some((c) => c.manaSpentThisTurn)) {
      setRuleAlert('Lands spent to cast spells stay tapped until your next turn.');
    }
  };

  const startPlayerNextTurn = (drawCard = true) => {
    const nextT = turn + 1;
    setTurn(nextT);
    setTurnOwner('player');
    const snapUntappedBf = player.battlefield.map((c) => ({
      ...c,
      phasedOut: false,
      tapped: false,
      summoningSick: false,
      crewed: false,
      manaSpentThisTurn: false,
      tappedForColor: null,
      tappedForAmount: 0,
    }));
    const mods = getExtraDrawModifiers(snapUntappedBf, getCard);
    const nextMaxDraws = 1 + mods.extraDraws;
    const extraSrcNames = mods.sources.map((s) => `${s.name} +${s.count}`);
    setPlayer((prev) => {
      // MTG Rule 702.26: Phased-out permanents phase IN before untap during your untap step!
      const untappedBf = prev.battlefield.map((c) => ({
        ...c,
        phasedOut: false,
        tapped: false,
        summoningSick: false,
        crewed: false,
        manaSpentThisTurn: false,
        tappedForColor: null,
        tappedForAmount: 0,
      }));
      const countToDraw = drawCard ? Math.min(nextMaxDraws, prev.library.length) : 0;
      if (countToDraw > 0) {
        const drawn = prev.library.slice(0, countToDraw);
        const rest = prev.library.slice(countToDraw);
        return {
          ...prev,
          battlefield: untappedBf,
          library: rest,
          hand: [...prev.hand, ...drawn],
        };
      }
      return { ...prev, battlefield: untappedBf };
    });
    setDrawsUsedThisTurn(drawCard ? nextMaxDraws : 0);
    setTurnStepNotice(
      drawCard
        ? extraSrcNames.length > 0
          ? `U → U → D · Drew ${nextMaxDraws} (${extraSrcNames.join(', ')})`
          : 'U → U → D · Untap · Upkeep · Draw'
        : 'U → U → D · Untap · Upkeep'
    );
    setTokens((prev) => prev.map((t) => ({ ...t, tapped: false })));
    setManaPool({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
    setLandPlayedThisTurn(false);
    setSpellsCastThisTurn(0);
    setProtectedPlayer(false);
    // Clear "until your next turn" goad & can't-block modifiers on opponents
    setBot((bs) => ({
      ...bs,
      battlefield: bs.battlefield.map((c) => ({ ...c, goaded: false, cantBlock: false })),
    }));
    setTimeLeftSec(timerLimitSec);
    setTimerPaused(false);
    setPhase('main');
    setTurnStage('main1');
    setSelectedAttackers([]);
    setBotAttackers([]);
    setPlayerBlockMap({});
    setActiveBlockTarget(null);
    setLastLocalAction(`Started Turn ${nextT}`);
    castVoice('turn', { turn: nextT, actor: 'Your' }, { interrupt: false });
  };

  const treasureCount = useMemo(
    () => tokens.filter((t) => t.name.toLowerCase() === 'treasure').reduce((s, t) => s + t.count, 0),
    [tokens]
  );

  const tokenCreatures = useMemo(() => {
    const out = [];
    for (const t of tokens) {
      const m = String(t.stats || '').match(/^(\d+)\s*\/\s*(\d+)$/);
      if (!m) continue;
      const power = parseInt(m[1], 10);
      const toughness = parseInt(m[2], 10);
      for (let i = 0; i < t.count; i++) {
        out.push({
          uid: `${t.uid}-i${i}`,
          parentTokenUid: t.uid,
          name: `${t.name} Token`,
          isToken: true,
          tapped: Boolean(t.tapped),
          summoningSick: false,
          tokenStats: {
            power,
            toughness,
            keywords:
              t.name.toLowerCase() === 'dragon' ||
              t.name.toLowerCase() === 'faerie' ||
              t.name.toLowerCase() === 'angel'
                ? ['flying']
                : [],
          },
        });
      }
    }
    return out;
  }, [tokens]);

  const deckColors = deck?.colors || [];

  const isItemLand = (item) => {
    if (!item) return false;
    if (item.isLand) return true;
    const c = getCard(item.name);
    return (c.typeLine || '').toLowerCase().includes('land') || c.superType === 'Land';
  };

  const getPlayerManaCheck = (item, extraGeneric = 0) => {
    const card = getCard(item.name);
    const landCard = isItemLand(item);
    const isPvpTurnLocked =
      mode === 'pvp' && pvpGame && pvpGame.activePlayerId !== localPlayerId;
    const isInstantSpeed =
      card.superType === 'Instant' ||
      (card.oracleText || '').toLowerCase().includes('flash');
    if (isPvpTurnLocked && strictRules && (landCard || !isInstantSpeed)) {
      return {
        playable: false,
        isLand: landCard,
        shortfallLabel: 'Opp turn',
      };
    }
    if (landCard) {
      return {
        playable: !landPlayedThisTurn,
        isLand: true,
        shortfallLabel: landPlayedThisTurn ? 'Land used' : '',
      };
    }
    return evaluateManaPayment({
      manaCost: card.manaCost,
      extraGeneric,
      manaPool,
      battlefield: player.battlefield,
      treasureCount,
      getCard,
      deckColors,
      life: player.life,
    });
  };

  const applyPaymentPlan = (plan) => {
    if (!plan) return;
    setManaPool({ ...plan.poolLeft });
    const tapSet = new Set(plan.tapUids || []);
    setPlayer((prev) => ({
      ...prev,
      life: plan.lifeCost > 0 ? Math.max(0, prev.life - plan.lifeCost) : prev.life,
      battlefield: prev.battlefield.map((c) => {
        // Lock lands/rocks that were auto-tapped OR manually tapped to pay for this spell
        if (tapSet.has(c.uid) || (c.tapped && c.tappedForColor)) {
          return {
            ...c,
            tapped: true,
            manaSpentThisTurn: true,
            tappedForColor: null,
            tappedForAmount: 0,
          };
        }
        return c;
      }),
    }));
    if (plan.treasuresUsed > 0) {
      let left = plan.treasuresUsed;
      setTokens((prev) =>
        prev
          .map((t) => {
            if (left <= 0 || t.name.toLowerCase() !== 'treasure') return t;
            const take = Math.min(t.count, left);
            left -= take;
            return { ...t, count: t.count - take };
          })
          .filter((t) => t.count > 0)
      );
    }
  };

  const getInitialPermanentCounters = (card) => {
    if (!card) return 0;
    if (isPlaneswalkerCard(card)) return parseInt(card.loyalty, 10) || 3;
    if (isBattleCard(card)) return parseInt(card.defense, 10) || 5;
    if (isSagaCard(card) || isClassCard(card)) return 1;
    return 0;
  };

  const detachFromRemovedUids = (battlefield = [], removedUidSet) => {
    const extraGraveyard = [];
    const nextBattlefield = [];
    for (const c of battlefield) {
      if (removedUidSet.has(c.uid)) continue;
      if (c.attachedTo && removedUidSet.has(c.attachedTo)) {
        const cCard = getCard(c.name);
        if (isAuraCard(cCard)) {
          extraGraveyard.push({ ...c, attachedTo: null, tapped: false });
          continue;
        }
        nextBattlefield.push({ ...c, attachedTo: null });
        continue;
      }
      nextBattlefield.push(c);
    }
    return { nextBattlefield, extraGraveyard };
  };

  const getEffectiveCreatureStats = (item, bf = player.battlefield) => {
    const card = getEffectiveCardForItem(item, getCard);
    const base = getCreatureStats(card, item.tokenStats);
    const bonus = getAttachmentBonuses(item.uid, bf, getCard);
    const counterMod =
      isCreatureCard(card) && !isPlaneswalkerCard(card) && !isSagaCard(card) && !isClassCard(card) && !isBattleCard(card)
        ? item.counters || 0
        : 0;
    const kwSet = new Set([
      ...(base.keywords || []),
      ...(bonus.keywords || []),
      ...(Array.isArray(item.keywordCounters) ? item.keywordCounters : []),
    ]);
    const basePow = bonus.baseOverride ? bonus.baseOverride.power : base.power;
    const baseTou = bonus.baseOverride ? bonus.baseOverride.toughness : base.toughness;
    return {
      ...base,
      power: Math.max(0, basePow + bonus.powerMod + counterMod),
      toughness: baseTou + bonus.toughnessMod + counterMod,
      keywords: [...kwSet],
      attached: bonus.attached,
      powerMod: bonus.powerMod,
      toughnessMod: bonus.toughnessMod,
      baseOverride: bonus.baseOverride,
      cantAttackOrBlock: bonus.cantAttackOrBlock,
      becomesColorlessLand: bonus.becomesColorlessLand,
    };
  };

  // MTG Rule 707 Token Copy creator (copies printed characteristics + explicit exceptions,
  // excludes non-copiable attachments, counters, tapped/crewed state, commander status, cast triggers)
  const handleCreateTokenCopy = (targetItem, options = {}) => {
    if (!targetItem) return;
    const baseCard = getCard(targetItem.name);
    const spec = buildTokenCopySpec(targetItem, baseCard, options);
    setPlayer((prev) => ({
      ...prev,
      battlefield: [...prev.battlefield, spec.item],
    }));
    const excNote = spec.excludedTraits.length
      ? ` · Not copied: ${spec.excludedTraits.join(', ')}`
      : '';
    appendLog(`Created token copy of ${targetItem.name} (${spec.copiedTraits.slice(0, 2).join(', ')})${excNote}`);
    if (spec.legendRuleWarning) {
      setRuleAlert(`Legend rule: you now control two legendary ${targetItem.name} permanents.`);
    }
    setLastLocalAction(`Copied ${targetItem.name}`);
    castVoice('cast', { actor: 'You', card: `token copy of ${targetItem.name}` });
    return spec;
  };

  const pushUndo = () => {
    setUndoStack((prev) => [
      ...prev.slice(-11),
      {
        player,
        bot,
        tokens,
        turn,
        landPlayedThisTurn,
        drawsUsedThisTurn,
        manaPool,
        cmdrDamageTaken,
        poisonTaken,
        spellsCastThisTurn,
      },
    ]);
  };

  const handleUndo = () => {
    if (!undoStack.length) {
      setRuleAlert('Nothing to undo yet.');
      return;
    }
    const snap = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setPlayer(snap.player);
    setBot(snap.bot);
    setTokens(snap.tokens);
    setTurn(snap.turn);
    setLandPlayedThisTurn(snap.landPlayedThisTurn);
    setDrawsUsedThisTurn(snap.drawsUsedThisTurn);
    setManaPool(snap.manaPool);
    setCmdrDamageTaken(snap.cmdrDamageTaken);
    setPoisonTaken(snap.poisonTaken);
    setSpellsCastThisTurn(snap.spellsCastThisTurn);
    setRuleAlert('');
    appendLog('Undid last action');
  };

  const showHover = (e, name, extra = {}) => {
    if (extra.uid) setHoveredCardUid(extra.uid);
    setHoverPreview({ card: getCard(name), name, foil: Boolean(extra.foil), x: e.clientX, y: e.clientY });
  };
  const moveHover = (e) => {
    setHoverPreview((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
  };
  const hideHover = () => {
    setHoveredCardUid(null);
    setHoverPreview(null);
  };

  const startSpellWorkflow = (wf, sourceName) => {
    if (!wf) return false;

    if (wf.kind === 'x_wipe') {
      setXWipe({ sourceName, x: Math.min(3, Math.max(1, player.life - 1)) });
      return true;
    }

    if (wf.kind === 'wheel') {
      setPlayer((prev) => {
        const myDiscarded = prev.hand.length;
        const nextGy = [...prev.hand.map((c) => ({ ...c, tapped: false })), ...prev.graveyard];
        const drawN = wf.drawCount ?? Math.max(myDiscarded, bot.hand.length);
        const take = Math.min(drawN, prev.library.length);
        return {
          ...prev,
          graveyard: nextGy,
          hand: prev.library.slice(0, take),
          library: prev.library.slice(take),
        };
      });
      if (mode === 'bot') {
        setBot((bs) => {
          const drawN = wf.drawCount ?? Math.max(player.hand.length, bs.hand.length);
          const nextGy = [...bs.hand, ...bs.graveyard];
          const take = Math.min(drawN, bs.library.length);
          return { ...bs, graveyard: nextGy, hand: bs.library.slice(0, take), library: bs.library.slice(take) };
        });
      }
      appendLog(`${sourceName}: discarded hand and wheeled fresh cards!`);
      castVoice('hype', { text: `${sourceName}! Fresh hands for everyone!` });
      return true;
    }

    if (wf.kind === 'hand_choice') {
      const drawFirst = wf.drawFirst || 0;
      if (drawFirst > 0) {
        setPlayer((prev) => {
          const take = Math.min(drawFirst, prev.library.length);
          return {
            ...prev,
            hand: [...prev.hand, ...prev.library.slice(0, take)],
            library: prev.library.slice(take),
          };
        });
      }
      setHandChoice({
        sourceName,
        mode: wf.mode, // 'top' | 'discard'
        pickCount: wf.pickCount || 1,
        selectedUids: [],
        drawAfter: wf.drawAfter || 0,
        untapLands: wf.untapLands || 0,
        prompt: wf.prompt || `Select ${wf.pickCount || 1} card(s) from your hand.`,
      });
      return true;
    }

    if (wf.kind === 'top_select') {
      const drawFirst = wf.drawFirst || 0;
      const cardsPool = player.library.slice(drawFirst, drawFirst + (wf.lookCount || 1));
      if (drawFirst > 0) {
        setPlayer((prev) => {
          const take = Math.min(drawFirst, prev.library.length);
          return {
            ...prev,
            hand: [...prev.hand, ...prev.library.slice(0, take)],
            library: prev.library.slice(take),
          };
        });
      }
      const assignments = {};
      cardsPool.forEach((c, idx) => {
        if (wf.mode === 'expressive') {
          assignments[c.uid] = idx === 0 ? 'hand' : idx === 1 ? 'bottom' : 'exile';
        } else if (wf.mode === 'pick') {
          assignments[c.uid] = idx < (wf.handCount || 1) ? 'hand' : wf.restDest || 'bottom';
        } else {
          assignments[c.uid] = 'top';
        }
      });
      setTopSelect({
        sourceName,
        mode: wf.mode,
        cards: cardsPool,
        assignments,
        handCount: wf.handCount || 0,
        exileCount: wf.exileCount || 0,
        restDest: wf.restDest || 'bottom',
        allowShuffle: Boolean(wf.allowShuffle),
        drawAfter: wf.drawAfter || 0,
      });
      return true;
    }

    if (wf.kind === 'gy_pick') {
      setGyPick({
        sourceName,
        dest: wf.dest || 'hand',
        filter: wf.filter || 'any',
        payLifeCmc: Boolean(wf.payLifeCmc),
      });
      return true;
    }

    if (wf.kind === 'mass_goad') {
      setBot((bs) => ({
        ...bs,
        battlefield: bs.battlefield.map((c) => {
          const isC = isCreatureCard(getCard(c.name));
          if (!isC || c.phasedOut) return c;
          return { ...c, goaded: true, cantBlock: Boolean(wf.cantBlock) };
        }),
      }));
      appendLog(`${sourceName}: goaded all opponent creatures${wf.cantBlock ? ' (can\'t block!)' : ''}!`);
      castVoice('attack', { actor: 'Goad', summary: 'every opponent creature is forced into combat!' });
      return true;
    }

    if (wf.kind === 'teferis_protection') {
      setProtectedPlayer(true);
      setPlayer((prev) => ({
        ...prev,
        battlefield: prev.battlefield.map((c) => ({ ...c, phasedOut: true })),
      }));
      appendLog(`${sourceName}: phased out all permanents & protected your life total until your next turn!`);
      castVoice('block');
      return true;
    }

    if (wf.kind === 'farewell') {
      setFarewellModal({
        sourceName,
        artifacts: true,
        creatures: true,
        enchantments: true,
        graveyards: false,
      });
      return true;
    }

    if (wf.kind === 'board_wipe') {
      const dmg = wf.wipeMode === 'damage_creatures' ? wf.amount || 13 : Infinity;
      const shouldDie = (item, bf, isOwn) => {
        if (item.phasedOut) return false;
        const c = isOwn ? getEffectiveCardForItem(item, getCard) : getCard(item.name);
        if (!isCreatureCard(c)) return false;
        const st = isOwn ? getEffectiveCreatureStats(item, bf) : getCreatureStats(c);
        if (st.keywords?.includes('indestructible')) return false;
        return dmg === Infinity || st.toughness <= dmg;
      };
      setPlayer((ps) => {
        const dead = new Set(ps.battlefield.filter((c) => shouldDie(c, ps.battlefield, true)).map((c) => c.uid));
        const deadCards = ps.battlefield.filter((c) => dead.has(c.uid));
        const { nextBattlefield, extraGraveyard } = detachFromRemovedUids(ps.battlefield, dead);
        return {
          ...ps,
          battlefield: nextBattlefield,
          graveyard: [...deadCards.filter((c) => !c.fromCmdr && !c.isTokenCopy), ...extraGraveyard, ...ps.graveyard],
          commandZone: [...ps.commandZone, ...deadCards.filter((c) => c.fromCmdr).map((c) => ({ ...c, tapped: false, attachedTo: null }))],
        };
      });
      if (mode === 'bot') {
        setBot((bs) => {
          const dead = new Set(bs.battlefield.filter((c) => shouldDie(c, bs.battlefield, false)).map((c) => c.uid));
          const deadCards = bs.battlefield.filter((c) => dead.has(c.uid));
          return {
            ...bs,
            battlefield: bs.battlefield.filter((c) => !dead.has(c.uid)),
            graveyard: [...deadCards.filter((c) => !c.fromCmdr), ...bs.graveyard],
            commandZone: [...bs.commandZone, ...deadCards.filter((c) => c.fromCmdr).map((c) => ({ ...c, tapped: false }))],
          };
        });
      }
      appendLog(`${sourceName}: ${dmg === Infinity ? 'destroyed all creatures' : `dealt ${dmg} damage to each creature`} (respects Indestructible & Phased Out)`);
      castVoice('removal', { card: 'the battlefield', exile: false });
      return true;
    }

    if (wf.kind === 'x_drain' || wf.kind === 'x_torment') {
      setXDrainModal({
        sourceName,
        kind: wf.kind,
        gainLife: Boolean(wf.gainLife),
        x: 4,
      });
      return true;
    }

    if (wf.kind === 'extra_turn') {
      setExtraTurnsQueued((n) => n + 1);
      appendLog(`${sourceName}: queued +1 extra turn after this one!`);
      castVoice('victory', { winner: 'Time Warp — extra turn queued!' });
      return true;
    }

    return false;
  };

  const handlePlayFromHand = (item, bypassEffectWarning = false) => {
    if (phase !== 'main') {
      setRuleAlert('Finish combat before playing cards from hand.');
      return;
    }
    if (bottomMode > 0) {
      setPlayer((prev) => ({
        ...prev,
        hand: prev.hand.filter((c) => c.uid !== item.uid),
        library: [...prev.library, item],
      }));
      setBottomMode((b) => Math.max(0, b - 1));
      return;
    }

    const card = getCard(item.name);
    const landCard = isItemLand(item);
    const isPvpTurnLocked =
      mode === 'pvp' && pvpGame && pvpGame.activePlayerId !== localPlayerId;
    const isInstantSpeed =
      card.superType === 'Instant' ||
      (card.oracleText || '').toLowerCase().includes('flash');
    if (isPvpTurnLocked && strictRules && (landCard || !isInstantSpeed)) {
      setRuleAlert(`Not your turn — wait for ${pvpOpponent?.playerName || 'opponent'} to pass.`);
      return;
    }
    if (landCard) {
      if (strictRules && landPlayedThisTurn) {
        setRuleAlert('Already played a land this turn (switch to Free Play to override).');
        return;
      }
      const landEtbs = parsePermanentEtbTriggers(card);
      const entersTapped = landEtbs.some((t) => t.kind === 'enters_tapped');
      const placedLand = { ...item, isLand: true, tapped: entersTapped, summoningSick: false };
      setPlayer((prev) => ({
        ...prev,
        hand: prev.hand.filter((c) => c.uid !== item.uid),
        battlefield: [...prev.battlefield, placedLand],
      }));
      setLandPlayedThisTurn(true);
      appendLog(`You play ${item.name}${entersTapped ? ' (tapped)' : ''}`);
      executePermanentEtbTriggers(placedLand, card, landEtbs);
      setLastLocalAction(`Played ${item.name}`);
      castVoice('land', { actor: 'You', card: item.name });
      return;
    }

    const check = getPlayerManaCheck(item, 0);
    if (strictRules && !check.playable) {
      setRuleAlert(`Cannot cast ${item.name} — ${check.shortfallLabel} (${card.manaCost || '0'}).`);
      return;
    }

    // Warn before casting an instant/sorcery that currently has no valid target or effect
    if (strictRules && !bypassEffectWarning) {
      const effectCheck = checkSpellPlayEffect(card, {
        oppBattlefield: mode === 'pvp' ? pvpOpponent?.battlefield || [] : bot.battlefield,
        playerBattlefield: player.battlefield,
        getCard,
        mode,
      });
      if (!effectCheck.hasEffect) {
        setPendingCastWarning({ item, card, reason: effectCheck.reason });
        return;
      }
    }

    const isInstantOrSorcery = card.superType === 'Instant' || card.superType === 'Sorcery';
    pushUndo();

    // Auto-apply tabletop status emblems (Monarch, Initiative, Day/Night, Ring Tempts You)
    const statusList = parseStatusMechanics(card);
    if (statusList.includes('monarch')) { setMonarchOwner('player'); appendLog(`${item.name}: You become the Monarch!`); }
    if (statusList.includes('initiative')) { setInitiativeOwner('player'); appendLog(`${item.name}: You take the Initiative!`); }
    if (statusList.includes('day_night')) { setDayNight((d) => d || 'day'); appendLog(`${item.name}: It becomes Day!`); }
    if (statusList.includes('ring')) { setRingLevel((n) => Math.min(4, n + 1)); appendLog(`${item.name}: The Ring tempts you!`); }

    if (isInstantOrSorcery) {
      const txt = (card.oracleText || '').toLowerCase();
      // Universal Modal Spell picker (Choose One / Two / Three / One or More / Both — 627+ cards!)
      const modalSpec = parseModalSpell(card);
      if (modalSpec && !parseSpellWorkflow(card)) {
        setModalSpell({
          sourceItem: item,
          sourceCard: card,
          spec: modalSpec,
          selected: [],
          plan: check.plan || null,
        });
        hideHover();
        return;
      }
      // Declaration spells (e.g. Extinction Event odd/even, Kindred Dominance creature type, Demonic Consultation card name)
      const spellDecl = parseDeclarationChoice(card);
      if (spellDecl) {
        if (check.plan) applyPaymentPlan(check.plan);
        setSpellsCastThisTurn((n) => n + 1);
        setPlayer((prev) => ({
          ...prev,
          hand: prev.hand.filter((c) => c.uid !== item.uid),
          graveyard: [item, ...prev.graveyard],
        }));
        triggerZoneFx(card, 'grave');
        setDeclarationModal({ sourceItem: item, sourceCard: card, decl: spellDecl, customInput: '', isSpell: true });
        appendLog(`You cast ${item.name} — ${spellDecl.label}`);
        castVoice('cast', { actor: 'You', card: item.name });
        setLastLocalAction(`Cast ${item.name}`);
        hideHover();
        return;
      }
      // Multi-step interactive spell workflows (Brainstorm, Ponder, Preordain, Opt, Consider,
      // Serum Visions, Faithless Looting, Frantic Search, Thrill of Possibility, Impulse,
      // Dig Through Time, Stock Up, Expressive Iteration, Wheel/Windfall, Reanimate, Regrowth, Toxic Deluge)
      const spellWf = parseSpellWorkflow(card);
      if (spellWf) {
        if (spellWf.kind === 'overload_choice') {
          setOverloadChoice({ sourceItem: item, sourceCard: card, wf: spellWf, regularPlan: check.plan || null });
          hideHover();
          return;
        }
        if (check.plan) applyPaymentPlan(check.plan);
        setSpellsCastThisTurn((n) => n + 1);
        const selfExile = spellWf.kind === 'teferis_protection';
        setPlayer((prev) => ({
          ...prev,
          hand: prev.hand.filter((c) => c.uid !== item.uid),
          graveyard: selfExile ? prev.graveyard : [item, ...prev.graveyard],
          exile: selfExile ? [item, ...prev.exile] : prev.exile,
        }));
        triggerZoneFx(card, selfExile ? 'exile' : 'grave');
        startSpellWorkflow(spellWf, item.name);
        appendLog(`You cast ${item.name} — ${spellWf.label}`);
        castVoice('cast', { actor: 'You', card: item.name });
        setLastLocalAction(`Cast ${item.name}`);
        hideHover();
        return;
      }
      const targetSpec = parseTargetEffect(card);
      if (targetSpec && mode !== 'solo') {
        const oppHits = (mode === 'pvp' ? pvpOpponent?.battlefield || [] : bot.battlefield).some((c) =>
          matchesTargetFilter(getCard(c.name), targetSpec.targetFilter)
        );
        const ownHits = player.battlefield.some((c) =>
          matchesTargetFilter(getEffectiveCardForItem(c, getCard), targetSpec.targetFilter)
        );
        if (oppHits || ownHits) {
          setPendingTargetSpell({
            kind: 'spell',
            sourceItem: item,
            sourceCard: card,
            targetSpec,
            plan: check.plan || null,
          });
          hideHover();
          return;
        }
      }
      if (check.plan) applyPaymentPlan(check.plan);
      setSpellsCastThisTurn((n) => n + 1);
      setPlayer((prev) => ({
        ...prev,
        hand: prev.hand.filter((c) => c.uid !== item.uid),
        graveyard: [item, ...prev.graveyard],
      }));
      triggerZoneFx(card, 'grave');
      const castSearch = getCardMechanics(card, item).find((a) => a.kind === 'search');
      if (castSearch) {
        setSearchText('');
        setLibrarySearch({
          filter: castSearch.filter,
          sourceItem: item,
          lifeCost: castSearch.lifeCost || 0,
          sacrifices: false,
        });
        appendLog(`You cast ${item.name} — searching library for ${castSearch.filter.label}`);
        castVoice('cast', { actor: 'You', card: item.name });
      } else if (mode === 'bot' && /deals? \d+ damage/.test(txt)) {
        const m = txt.match(/deals? (\d+) damage/);
        const dmg = m ? parseInt(m[1], 10) : 3;
        setBot((bs) => ({ ...bs, life: bs.life - dmg }));
        appendLog(`You cast ${item.name} (${dmg} damage to Bot)`);
        castVoice('damage', { amount: dmg, target: 'the bot' });
      } else if (/draw/.test(txt)) {
        handleDraw({ fromEffect: true, source: item.name });
        appendLog(`You cast ${item.name} and draw a card`);
        castVoice('cast', { actor: 'You', card: item.name });
      } else {
        appendLog(`You cast ${item.name}`);
        castVoice('cast', { actor: 'You', card: item.name });
      }
      // Contextual auto-open Create Token menu for any token-creating or copy instant/sorcery
      const rawTokSpec =
        parseTokenCreation(card.oracleText || '') ||
        (/\binvestigate\b/.test(txt) ? { name: 'Clue', stats: 'Artifact', count: 1, color: '#6f8fa8' } : null);
      const copySpell = detectCopyEffect(card);
      if (rawTokSpec || copySpell) {
        const { mult: tokMult, sources: tokDoublers } = getTriggerMultiplier(player.battlefield, 'token', getCard, item);
        const normStats = rawTokSpec?.stats === 'Art.' ? 'Artifact' : rawTokSpec?.stats || '1/1';
        const totalCnt = rawTokSpec ? (rawTokSpec.count || 1) * tokMult : 1;
        const doublerNote = tokMult > 1 ? `×${tokMult} via ${tokDoublers.join(', ')}` : '';
        openTokenMenu({
          sourceName: item.name,
          reason: copySpell ? 'Choose permanent to copy' : 'Spell creates tokens',
          token: rawTokSpec ? { ...rawTokSpec, stats: normStats, count: totalCnt } : null,
          isCopy: Boolean(copySpell),
          doublerNote,
        });
        if (rawTokSpec) {
          pushTriggers([{ source: item.name, effect: `Create ${totalCnt}× ${rawTokSpec.name} (${normStats}) — confirm in menu`, kind: 'token' }]);
        }
      }
    } else {
      if (check.plan) applyPaymentPlan(check.plan);
      const isCreature = isCreatureCard(card);
      const initCounters = getInitialPermanentCounters(card);
      const etbTriggers = parsePermanentEtbTriggers(card);
      const entersTapped = etbTriggers.some((t) => t.kind === 'enters_tapped');
      const isCurse = isCurseCard(card);
      const placedItem = {
        ...item,
        tapped: entersTapped,
        summoningSick: isCreature,
        counters: initCounters,
        attachedTo: null,
        attachedToPlayer: isCurse ? 'bot' : null,
        crewed: false,
      };
      setPlayer((prev) => ({
        ...prev,
        hand: prev.hand.filter((c) => c.uid !== item.uid),
        battlefield: [...prev.battlefield, placedItem],
      }));
      appendLog(`You cast ${item.name}${entersTapped ? ' (tapped)' : ''}`);
      executePermanentEtbTriggers(placedItem, card, etbTriggers);
      castVoice('cast', { actor: 'You', card: item.name });
    }
    setLastLocalAction(`Cast ${item.name}`);
    hideHover();
  };

  const executePermanentEtbTriggers = (placedItem, card, preParsed = null) => {
    const trigs = preParsed || parsePermanentEtbTriggers(card);
    if (!trigs.length) return;
    const { mult: etbMult, sources: etbDoublers } = getTriggerMultiplier(
      player.battlefield,
      'etb',
      getCard,
      placedItem
    );
    const { mult: tokMult, sources: tokDoublers } = getTriggerMultiplier(
      player.battlefield,
      'token',
      getCard,
      placedItem
    );
    const doublerNote = etbMult > 1 ? ` (×${etbMult} via ${etbDoublers.join(', ')})` : '';
    const bannerEntries = [];
    const logs = [];
    let pendingEtbToken = null;

    for (let pass = 0; pass < etbMult; pass++) {
      for (const trig of trigs) {
        if (trig.kind === 'draw') {
          for (let i = 0; i < (trig.amount || 1); i++) {
            handleDraw({ fromEffect: true, source: `${placedItem.name} ETB` });
          }
          if (pass === 0) {
            bannerEntries.push({ source: placedItem.name, effect: `${trig.label}${doublerNote}`, kind: 'etb' });
            logs.push(`✨ ${placedItem.name} (ETB): ${trig.label}${doublerNote}`);
          }
        } else if (trig.kind === 'token' && trig.token) {
          if (pass === 0) {
            const totalTok = (trig.token.count || 1) * tokMult * etbMult;
            const normStats = trig.token.stats === 'Art.' ? 'Artifact' : trig.token.stats;
            const tNote = tokMult > 1 ? `×${tokMult} via ${tokDoublers.join(', ')}` : '';
            const combinedNote = [tNote, etbMult > 1 ? `×${etbMult} via ${etbDoublers.join(', ')}` : ''].filter(Boolean).join(' · ');
            if (!pendingEtbToken) {
              pendingEtbToken = {
                sourceName: placedItem.name,
                reason: 'ETB trigger',
                token: { ...trig.token, stats: normStats, count: totalTok },
                isCopy: false,
                doublerNote: combinedNote,
              };
            } else if (pendingEtbToken.token?.name === trig.token.name) {
              pendingEtbToken.token.count += totalTok;
            }
            bannerEntries.push({
              source: placedItem.name,
              effect: `Create ${totalTok}× ${trig.token.name} (${normStats})${combinedNote ? ` (${combinedNote})` : ''} — confirm in menu`,
              kind: 'token',
            });
            logs.push(`✨ ${placedItem.name} (ETB): Create ${totalTok}× ${trig.token.name} (${normStats})${combinedNote ? ` [${combinedNote}]` : ''}`);
          }
        } else if (trig.kind === 'gain_life') {
          setPlayer((p) => ({ ...p, life: p.life + (trig.amount || 1) }));
          if (pass === 0) {
            bannerEntries.push({ source: placedItem.name, effect: `${trig.label}${doublerNote}`, kind: 'etb' });
            logs.push(`✨ ${placedItem.name} (ETB): ${trig.label}${doublerNote}`);
          }
        } else if (trig.kind === 'damage_opp' && mode === 'bot') {
          setBot((bs) => ({ ...bs, life: bs.life - (trig.amount || 1) }));
          if (pass === 0) {
            bannerEntries.push({ source: placedItem.name, effect: `${trig.label}${doublerNote}`, kind: 'etb' });
            logs.push(`✨ ${placedItem.name} (ETB): ${trig.label}${doublerNote}`);
          }
        } else if (trig.kind === 'mill') {
          setPlayer((p) => {
            const milled = p.library.slice(0, trig.amount || 1);
            return { ...p, library: p.library.slice(trig.amount || 1), graveyard: [...milled, ...p.graveyard] };
          });
          if (pass === 0) {
            bannerEntries.push({ source: placedItem.name, effect: `${trig.label}${doublerNote}`, kind: 'etb' });
            logs.push(`✨ ${placedItem.name} (ETB): ${trig.label}${doublerNote}`);
          }
        } else if (pass === 0 && (trig.kind === 'scry' || trig.kind === 'surveil')) {
          setPeekZone('scry');
          bannerEntries.push({ source: placedItem.name, effect: `${trig.label} — check top cards`, kind: 'etb' });
          logs.push(`✨ ${placedItem.name} (ETB): ${trig.label}`);
        } else if (pass === 0 && trig.kind === 'search_library') {
        setSearchText('');
        setLibrarySearch({
          filter: {
            ...trig.filter,
            destination: trig.filter.destination || trig.dest || 'hand',
            tapped: Boolean(trig.filter.tapped ?? trig.tapped),
          },
          sourceItem: placedItem,
          lifeCost: 0,
          sacrifices: false,
        });
        bannerEntries.push({ source: placedItem.name, effect: trig.label, kind: 'etb' });
        logs.push(`✨ ${placedItem.name} (ETB): ${trig.label}`);
      } else if (pass === 0 && trig.kind === 'gy_return') {
        setGyPick({
          sourceName: placedItem.name,
          dest: trig.dest || 'hand',
          filter: trig.filter || 'any',
          payLifeCmc: false,
        });
        bannerEntries.push({ source: placedItem.name, effect: trig.label, kind: 'etb' });
        logs.push(`✨ ${placedItem.name} (ETB): ${trig.label}`);
      } else if (pass === 0 && trig.kind === 'exile_until_nonland_each') {
        const takeUntilNonland = (lib) => {
          const exiled = [];
          let hit = null;
          let i = 0;
          while (i < lib.length) {
            const c = lib[i];
            const cd = getCard(c.name);
            exiled.push(c);
            i += 1;
            const tl = (cd?.typeLine || '').toLowerCase();
            if (!tl.includes('land') && cd?.superType !== 'Land') {
              hit = { item: c, card: cd };
              break;
            }
          }
          return { exiled, remaining: lib.slice(i), hit };
        };
        const pRes = takeUntilNonland(player.library);
        const bRes = mode === 'bot' ? takeUntilNonland(bot.library) : { exiled: [], remaining: [], hit: null };
        if (pRes.exiled.length) {
          setPlayer((p) => ({ ...p, library: pRes.remaining, exile: [...pRes.exiled, ...p.exile] }));
        }
        if (mode === 'bot' && bRes.exiled.length) {
          setBot((bs) => ({ ...bs, library: bRes.remaining, exile: [...bRes.exiled, ...bs.exile] }));
        }
        const hits = [
          pRes.hit ? { uid: pRes.hit.item.uid, owner: 'player', item: pRes.hit.item, card: pRes.hit.card } : null,
          bRes.hit ? { uid: bRes.hit.item.uid, owner: 'bot', item: bRes.hit.item, card: bRes.hit.card } : null,
        ].filter(Boolean);
        if (hits.length) {
          setExileCastModal({ sourceName: placedItem.name, freeCast: Boolean(trig.freeCast !== false), cards: hits, castUids: [] });
        }
        const eff = `Exiled until nonland: ${hits.map((h) => h.item.name).join(', ') || 'none'}${trig.freeCast !== false ? ' (cast free!)' : ''}`;
        bannerEntries.push({ source: placedItem.name, effect: eff, kind: 'etb' });
        logs.push(`✨ ${placedItem.name} (ETB): ${eff}`);
      } else if (pass === 0 && trig.kind === 'each_mill') {
        const amt = trig.amount || 1;
        const pMilled = player.library.slice(0, amt);
        const bMilled = mode === 'bot' ? bot.library.slice(0, amt) : [];
        if (pMilled.length) setPlayer((p) => ({ ...p, library: p.library.slice(amt), graveyard: [...pMilled, ...p.graveyard] }));
        if (mode === 'bot' && bMilled.length) setBot((bs) => ({ ...bs, library: bs.library.slice(amt), graveyard: [...bMilled, ...bs.graveyard] }));
        const allMilled = [
          ...pMilled.map((it) => ({ owner: 'player', item: it, card: getCard(it.name) })),
          ...bMilled.map((it) => ({ owner: 'bot', item: it, card: getCard(it.name) })),
        ];
        const landMilled = allMilled.some((x) => (x.card?.typeLine || '').toLowerCase().includes('land') || x.card?.superType === 'Land');
        if (trig.treasureIfLand && landMilled) {
          pendingEtbToken = { sourceName: placedItem.name, reason: 'Land card milled', token: { name: 'Treasure', stats: 'Artifact', count: tokMult, color: '#d8a962' }, isCopy: false, doublerNote: tokMult > 1 ? `×${tokMult}` : '' };
        }
        if (trig.castOneUntilEnd) {
          const nonlands = allMilled.filter((x) => !(x.card?.typeLine || '').toLowerCase().includes('land') && x.card?.superType !== 'Land');
          if (nonlands.length) {
            const gid = `imp-${Date.now()}`;
            setImpulseCastPool((prev) => [
              ...prev,
              ...nonlands.map((x) => ({ uid: x.item.uid, owner: x.owner, item: x.item, card: x.card, freeCast: false, groupId: gid, maxGroup: 1, sourceName: placedItem.name })),
            ]);
          }
        }
        const namesStr = allMilled.map((x) => x.item.name).join(', ') || 'nothing';
        bannerEntries.push({ source: placedItem.name, effect: `Each player milled: ${namesStr}${landMilled && trig.treasureIfLand ? ' (+Treasure!)' : ''}`, kind: 'etb' });
        logs.push(`✨ ${placedItem.name} (ETB): Each player milled ${namesStr}`);
      } else if (pass === 0 && trig.kind === 'monarch') {
        setMonarchOwner('player');
        bannerEntries.push({ source: placedItem.name, effect: 'You become the Monarch', kind: 'etb' });
        logs.push(`✨ ${placedItem.name} (ETB): You become the Monarch!`);
      } else if (pass === 0 && trig.kind === 'initiative') {
        setInitiativeOwner('player');
        bannerEntries.push({ source: placedItem.name, effect: 'You take the Initiative', kind: 'etb' });
        logs.push(`✨ ${placedItem.name} (ETB): You take the Initiative!`);
      } else if (pass === 0 && trig.kind === 'ring') {
        setRingLevel((n) => Math.min(4, n + 1));
        bannerEntries.push({ source: placedItem.name, effect: 'The Ring tempts you', kind: 'etb' });
        logs.push(`✨ ${placedItem.name} (ETB): The Ring tempts you!`);
      } else if (pass === 0 && trig.kind === 'shock_land') {
        bannerEntries.push({ source: placedItem.name, effect: 'Enters untapped (click -2 life if paying shock)', kind: 'etb' });
        logs.push(`✨ ${placedItem.name}: Shockland option (pay 2 life to enter untapped, or tap it)`);
      } else if (pass === 0 && trig.kind === 'mass_goad') {
        startSpellWorkflow({ kind: 'mass_goad', cantBlock: trig.cantBlock }, placedItem.name);
        bannerEntries.push({ source: placedItem.name, effect: 'Goaded all opponents', kind: 'etb' });
      } else if (pass === 0 && (trig.kind === 'banish_target' || trig.kind === 'target') && mode === 'bot') {
        const hasValidTarget = bot.battlefield.some((c) => {
          const cd = getCard(c.name);
          if (trig.targetSpec?.targetFilter === 'artifact_enchantment') {
            const tl = (cd?.typeLine || '').toLowerCase();
            return tl.includes('artifact') || tl.includes('enchantment');
          }
          return !c.phasedOut && isCreatureCard(cd) && !isUntargetable(cd, 'bot');
        });
        if (hasValidTarget) {
          setPendingTargetSpell({
            kind: 'ability',
            sourceItem: placedItem,
            sourceCard: card,
            targetSpec: trig.targetSpec,
            plan: null,
          });
          bannerEntries.push({ source: placedItem.name, effect: `${trig.label} — choose target`, kind: 'etb' });
          logs.push(`✨ ${placedItem.name} (ETB): ${trig.label} — choose target`);
        } else {
          bannerEntries.push({ source: placedItem.name, effect: `${trig.label} (no valid target)`, kind: 'etb' });
          logs.push(`✨ ${placedItem.name} (ETB): ${trig.label} (no valid target)`);
        }
      } else if (pass === 0 && trig.kind === 'curse_player') {
        bannerEntries.push({ source: placedItem.name, effect: 'Curse attached to Opponent', kind: 'etb' });
        logs.push(`✨ ${placedItem.name}: Curse attached to Opponent!`);
      } else if (pass === 0 && trig.kind === 'declare_choice') {
        setDeclarationModal({ sourceItem: placedItem, sourceCard: card, decl: trig.declaration, customInput: '', isSpell: false });
      }
      }
    }

    if (logs.length) appendLog(logs);
    if (bannerEntries.length) pushTriggers(bannerEntries);
    if (pendingEtbToken) {
      openTokenMenu(pendingEtbToken);
    } else if (detectCopyEffect(card) && player.battlefield.some((c) => c.uid !== placedItem.uid)) {
      openTokenMenu({
        sourceName: placedItem.name,
        reason: 'ETB copy effect — pick a permanent',
        token: null,
        isCopy: true,
        doublerNote: '',
      });
    }
  };

  // Cast card via alternate cost (Evoke from hand, Flashback/Escape from Graveyard)
  const handleCastAlternate = (item, altCost) => {
    const card = getCard(item.name);
    const isInstantSpeed =
      card.superType === 'Instant' ||
      (card.oracleText || '').toLowerCase().includes('flash');
    if (strictRules && mode === 'pvp' && pvpGame && pvpGame.activePlayerId !== localPlayerId && !isInstantSpeed) {
      setRuleAlert(`Not your turn — wait for ${pvpOpponent?.playerName || 'opponent'} to pass.`);
      return;
    }
    if (strictRules && phase !== 'main' && !isInstantSpeed) {
      setRuleAlert('Finish combat before casting sorcery-speed alternate costs.');
      return;
    }
    const fakeCardCheck = evaluateManaPayment({
      manaCost: altCost.cost,
      extraGeneric: 0,
      manaPool,
      battlefield: player.battlefield,
      treasureCount,
      getCard,
      deckColors,
    });
    if (strictRules && !fakeCardCheck.playable) {
      setRuleAlert(`Cannot ${altCost.label} ${item.name} — ${fakeCardCheck.shortfallLabel} (${altCost.cost}).`);
      return;
    }
    if (fakeCardCheck.plan) applyPaymentPlan(fakeCardCheck.plan);
    pushUndo();
    setSpellsCastThisTurn((n) => n + 1);

    if (altCost.kind === 'evoke') {
      const placed = { ...item, tapped: false, summoningSick: false, counters: 0, attachedTo: null };
      setPlayer((prev) => ({
        ...prev,
        hand: prev.hand.filter((c) => c.uid !== item.uid),
        graveyard: item.fromCmdr ? prev.graveyard : [placed, ...prev.graveyard],
        commandZone: item.fromCmdr ? [...prev.commandZone, placed] : prev.commandZone,
      }));
      executePermanentEtbTriggers(placed, card);
      // Fire dies triggers (e.g. if a permanent dies on evoke)
      for (const dt of parseDiesTriggers(card).filter((t) => !t.isEquipDies)) {
        if (dt.kind === 'draw') {
          for (let i = 0; i < (dt.amount || 1); i++) handleDraw({ fromEffect: true, source: `${item.name} (evoke dies)` });
        } else if (dt.kind === 'mill') {
          setPlayer((p) => ({
            ...p,
            library: p.library.slice(dt.amount || 1),
            graveyard: [...p.library.slice(0, dt.amount || 1), ...p.graveyard],
          }));
        }
      }
      triggerZoneFx(card, 'grave');
      appendLog(`Evoked ${item.name} for ${altCost.cost} — ETB triggered & sacrificed!`);
      pushTriggers([{ source: item.name, effect: `Evoked (${altCost.cost}) — sacrificed after ETB`, kind: 'dies' }]);
    } else if (altCost.kind === 'flashback') {
      setPlayer((prev) => ({
        ...prev,
        graveyard: prev.graveyard.filter((c) => c.uid !== item.uid),
        exile: [{ ...item, tapped: false }, ...prev.exile],
      }));
      triggerZoneFx(card, 'exile');
      const wf = parseSpellWorkflow(card);
      const lowOracle = (card.oracleText || '').toLowerCase();
      if (wf) startSpellWorkflow(wf, item.name);
      else if (/\bdraw (two|three|four|2|3|4) cards?\b/.test(lowOracle)) {
        const m = lowOracle.match(/\bdraw (two|three|four|2|3|4) cards?\b/);
        const wordMap = { two: 2, three: 3, four: 4 };
        const n = wordMap[m[1]] || parseInt(m[1], 10) || 1;
        for (let i = 0; i < n; i++) handleDraw({ fromEffect: true, source: item.name });
      } else if (/draw/.test(lowOracle)) handleDraw({ fromEffect: true, source: item.name });
      appendLog(`Cast ${item.name} via Flashback (${altCost.cost}) — exiled on resolution!`);
      pushTriggers([{ source: item.name, effect: `Flashback (${altCost.cost}) → exiled`, kind: 'etb' }]);
    } else if (altCost.kind === 'escape') {
      const isCreat = isCreatureCard(card);
      const placed = {
        ...item,
        tapped: false,
        summoningSick: isCreat,
        counters: getInitialPermanentCounters(card),
      };
      setPlayer((prev) => ({
        ...prev,
        graveyard: prev.graveyard.filter((c) => c.uid !== item.uid),
        battlefield: [...prev.battlefield, placed],
      }));
      executePermanentEtbTriggers(placed, card);
      appendLog(`Escaped ${item.name} from graveyard (${altCost.cost})!`);
    } else if (altCost.kind === 'dash') {
      const placed = {
        ...item,
        tapped: false,
        summoningSick: false,
        dashed: true,
        counters: getInitialPermanentCounters(card),
        attachedTo: null,
      };
      setPlayer((prev) => ({
        ...prev,
        hand: prev.hand.filter((c) => c.uid !== item.uid),
        battlefield: [...prev.battlefield, placed],
      }));
      executePermanentEtbTriggers(placed, card);
      appendLog(`Dashed ${item.name} (${altCost.cost}) — has haste, bounces to hand at end step!`);
      pushTriggers([{ source: item.name, effect: `Dashed (${altCost.cost}) — haste · returns to hand at end step`, kind: 'attack' }]);
    } else if (altCost.kind === 'blitz') {
      const placed = {
        ...item,
        tapped: false,
        summoningSick: false,
        blitzed: true,
        counters: getInitialPermanentCounters(card),
        attachedTo: null,
      };
      setPlayer((prev) => ({
        ...prev,
        hand: prev.hand.filter((c) => c.uid !== item.uid),
        battlefield: [...prev.battlefield, placed],
      }));
      executePermanentEtbTriggers(placed, card);
      appendLog(`Blitzed ${item.name} (${altCost.cost}) — has haste, sacrifices & draws 1 at end step!`);
      pushTriggers([{ source: item.name, effect: `Blitzed (${altCost.cost}) — haste · sac & draw 1 at end step`, kind: 'attack' }]);
    } else if (altCost.kind === 'ninjutsu' || altCost.kind === 'commander_ninjutsu') {
      const fromCmdr = altCost.kind === 'commander_ninjutsu';
      const placed = {
        ...item,
        fromCmdr: fromCmdr || item.fromCmdr,
        tapped: true,
        summoningSick: false,
        ninjutsuAttacking: true,
        counters: getInitialPermanentCounters(card),
        attachedTo: null,
      };
      setPlayer((prev) => ({
        ...prev,
        hand: fromCmdr ? prev.hand : prev.hand.filter((c) => c.uid !== item.uid),
        commandZone: fromCmdr ? prev.commandZone.filter((c) => c.uid !== item.uid) : prev.commandZone,
        battlefield: [...prev.battlefield, placed],
      }));
      if (phase === 'declare_attack') {
        setSelectedAttackers((prev) => (prev.includes(placed.uid) ? prev : [...prev, placed.uid]));
      }
      executePermanentEtbTriggers(placed, card);
      appendLog(
        `${altCost.label} ${item.name} (${altCost.cost}) — entered tapped & attacking${fromCmdr ? ' (no commander tax!)' : ''}!`
      );
      pushTriggers([
        {
          source: item.name,
          effect: `${altCost.label} (${altCost.cost}) — tapped & attacking`,
          kind: 'attack',
        },
      ]);
    }
    setLastLocalAction(`${altCost.label} ${item.name}`);
    castVoice('cast', { actor: 'You', card: `${item.name} (${altCost.label})` });
    setPeekZone(null);
    hideHover();
  };

  const handleCastCommander = (item) => {
    if (mode === 'pvp' && pvpGame && pvpGame.activePlayerId !== localPlayerId && strictRules) {
      setRuleAlert(`Not your turn — wait for ${pvpOpponent?.playerName || 'opponent'} to pass.`);
      return;
    }
    if (phase !== 'main') {
      setRuleAlert('Finish combat before casting your commander.');
      return;
    }
    const card = getCard(item.name);
    const check = getPlayerManaCheck(item, player.cmdrTax);
    if (strictRules && !check.playable) {
      setRuleAlert(`Cannot cast ${item.name} — ${check.shortfallLabel} (includes +${player.cmdrTax} tax).`);
      return;
    }
    if (check.plan) applyPaymentPlan(check.plan);
    pushUndo();
    setSpellsCastThisTurn((n) => n + 1);
    const placedCmdr = {
      ...item,
      fromCmdr: true,
      tapped: false,
      summoningSick: isCreatureCard(card),
      counters: getInitialPermanentCounters(card),
      attachedTo: null,
      crewed: false,
    };
    setPlayer((prev) => ({
      ...prev,
      commandZone: prev.commandZone.filter((c) => c.uid !== item.uid),
      battlefield: [...prev.battlefield, placedCmdr],
      cmdrTax: prev.cmdrTax + 2,
    }));
    appendLog(`You cast Commander ${item.name} (tax now +${player.cmdrTax + 2})`);
    executePermanentEtbTriggers(placedCmdr, card);
    setLastLocalAction(`Cast Commander ${item.name}`);
    castVoice('commander', { card: item.name });
    hideHover();
  };

  const handleMoveCardZone = (side, item, fromZone, toZone) => {
    if (side === 'bot' && mode === 'pvp') return; // opponent controls their own zones in PvP
    // Detect Dies triggers BEFORE removing item / detaching Equipment (Skullclamp, Solemn Simulacrum, Stitcher's Supplier!)
    const dyingTriggers = [];
    if (side === 'player' && fromZone === 'battlefield' && toZone === 'graveyard') {
      const deadCard = getEffectiveCardForItem(item, getCard);
      for (const dt of parseDiesTriggers(deadCard).filter((t) => !t.isEquipDies)) {
        dyingTriggers.push({ source: item.name, ...dt });
      }
      for (const eq of player.battlefield.filter((x) => x.attachedTo === item.uid)) {
        const eqCard = getCard(eq.name);
        for (const dt of parseDiesTriggers(eqCard).filter((t) => t.isEquipDies)) {
          dyingTriggers.push({ source: eq.name, ...dt });
        }
      }
    }
    const viewingExtraBotId =
      side === 'bot' && focusedOpp?.isExtraBot ? focusedOpp.id : null;
    const setter = viewingExtraBotId
      ? (updater) =>
          setExtraBots((prevExtras) =>
            prevExtras.map((eb) =>
              eb.id === viewingExtraBotId ? { ...eb, state: updater(eb.state) } : eb
            )
          )
      : side === 'bot'
      ? setBot
      : setPlayer;
    setter((prev) => {
      let src = prev[fromZone].filter((c) => c.uid !== item.uid);
      let extraGrave = [];
      if (fromZone === 'battlefield') {
        const res = detachFromRemovedUids(prev.battlefield, new Set([item.uid]));
        src = res.nextBattlefield;
        extraGrave = res.extraGraveyard;
        // Return cards exiled under Banishing Light / Oblivion Ring!
        if (item.exiledCards?.length && side === 'player') {
          setBot((bs) => ({
            ...bs,
            exile: bs.exile.filter((e) => !item.exiledCards.some((x) => x.uid === e.uid)),
            battlefield: [...bs.battlefield, ...item.exiledCards.map((x) => ({ ...x, tapped: false }))],
          }));
          appendLog(`${item.name} left play — returned ${item.exiledCards.map((x) => x.name).join(', ')} to battlefield!`);
        }
      }
      // MTG Rule 704.5d: Token copies cease to exist when leaving the battlefield
      if (fromZone === 'battlefield' && item.isTokenCopy && toZone !== 'battlefield') {
        return {
          ...prev,
          [fromZone]: src,
          graveyard: extraGrave.length ? [...extraGrave, ...prev.graveyard] : prev.graveyard,
        };
      }
      const clean = { ...item, tapped: false, summoningSick: false, attachedTo: null, crewed: false };
      if (toZone === 'commandZone' || (item.fromCmdr && toZone === 'graveyard')) {
        return {
          ...prev,
          [fromZone]: src,
          graveyard: extraGrave.length ? [...extraGrave, ...prev.graveyard] : prev.graveyard,
          commandZone: [...prev.commandZone, clean],
        };
      }
      if (toZone === 'bottom') {
        return {
          ...prev,
          [fromZone]: src,
          graveyard: extraGrave.length ? [...extraGrave, ...prev.graveyard] : prev.graveyard,
          library: [...prev.library, clean],
        };
      }
      if (toZone === 'hand') {
        return {
          ...prev,
          [fromZone]: src,
          graveyard: extraGrave.length ? [...extraGrave, ...prev.graveyard] : prev.graveyard,
          hand: [...prev.hand, clean],
        };
      }
      if (toZone === 'battlefield') {
        return { ...prev, [fromZone]: src, battlefield: [...prev.battlefield, clean] };
      }
      if (toZone === 'graveyard') {
        return { ...prev, [fromZone]: src, graveyard: [clean, ...extraGrave, ...prev.graveyard] };
      }
      return {
        ...prev,
        [fromZone]: src,
        graveyard: extraGrave.length ? [...extraGrave, ...prev.graveyard] : prev.graveyard,
        [toZone]: [clean, ...prev[toZone]],
      };
    });
    if (toZone === 'exile') {
      triggerZoneFx(item.name, 'exile');
      castVoice('removal', { card: item.name, exile: true });
    } else if (toZone === 'graveyard') {
      triggerZoneFx(item.name, 'grave');
      castVoice('removal', { card: item.name, exile: false });
    }
    if (dyingTriggers.length > 0) {
      const { mult: diesMult, sources: diesDoublers } = getTriggerMultiplier(
        player.battlefield,
        'dies',
        getCard,
        item
      );
      const dNote = diesMult > 1 ? ` (×${diesMult} via ${diesDoublers.join(', ')})` : '';
      const dLogs = [];
      const dAlerts = [];
      for (const dt of dyingTriggers) {
        if (dt.kind === 'draw') {
          for (let i = 0; i < (dt.amount || 1) * diesMult; i++) {
            handleDraw({ fromEffect: true, source: `${dt.source} (dies)` });
          }
          dLogs.push(`💀 ${dt.source} (dies trigger): ${dt.label}${dNote}`);
          dAlerts.push({ source: dt.source, effect: `${dt.label} (dies)${dNote}`, kind: 'dies' });
        } else if (dt.kind === 'mill') {
          setPlayer((p) => {
            const count = (dt.amount || 1) * diesMult;
            const milled = p.library.slice(0, count);
            return { ...p, library: p.library.slice(count), graveyard: [...milled, ...p.graveyard] };
          });
          dLogs.push(`💀 ${dt.source} (dies trigger): ${dt.label}${dNote}`);
          dAlerts.push({ source: dt.source, effect: `${dt.label} (dies)${dNote}`, kind: 'dies' });
        }
      }
      if (dLogs.length) appendLog(dLogs);
      if (dAlerts.length) pushTriggers(dAlerts);
    }
    hideHover();
  };

  const handleTapPermanent = (item) => {
    const card = getCard(item.name);
    const isEffectiveCreature = isCreatureCard(card) || (isVehicleCard(card) && Boolean(item.crewed));
    if (phase === 'declare_attack') {
      if (!isEffectiveCreature || item.tapped) return;
      const stats = getEffectiveCreatureStats(item);
      if (stats.keywords?.includes('defender')) {
        setRuleAlert(`${item.name} has Defender and cannot attack.`);
        return;
      }
      if (item.summoningSick && !stats.keywords?.includes('haste')) {
        setRuleAlert(`${item.name} has summoning sickness (needs Haste).`);
        return;
      }
      setSelectedAttackers((prev) =>
        prev.includes(item.uid) ? prev.filter((u) => u !== item.uid) : [...prev, item.uid]
      );
      return;
    }

    if (phase === 'declare_block') {
      if (!activeBlockTarget || !isEffectiveCreature || item.tapped) return;
      const attacker = botAttackers.find((a) => a.uid === activeBlockTarget);
      if (!attacker) return;
      if (!canBlockAttacker(getEffectiveCreatureStats(item), getCreatureStats(getCard(attacker.name)))) {
        setRuleAlert(`${item.name} cannot block ${attacker.name} (needs Flying or Reach).`);
        return;
      }
      setPlayerBlockMap((prev) => {
        const next = { ...prev };
        for (const k of Object.keys(next)) next[k] = next[k].filter((u) => u !== item.uid);
        if (prev[activeBlockTarget]?.includes(item.uid)) return next;
        next[activeBlockTarget] = [...(next[activeBlockTarget] || []), item.uid];
        return next;
      });
      return;
    }

    // Smart click: open Equip / Attach / Crew / Loyalty / Lore / Defense / Fetch / {T} actions
    const manaSrc = getPermanentManaSource(card, deckColors);
    if (
      phase === 'main' &&
      !isItemLand(item) &&
      !manaSrc &&
      (hasPrimaryMechanic(card, item) || hasTapAbility(card))
    ) {
      setAttachPicker(null);
      setActiveMechanicCard({ item, card });
      return;
    }

    // Strict Rules: block arbitrary "free tapping" of permanents with no tap ability!
    if (
      phase === 'main' &&
      strictRules &&
      !isItemLand(item) &&
      !manaSrc &&
      !hasTapAbility(card)
    ) {
      setRuleAlert(`${item.name} has no tap ability (switch to Free Play to tap manually).`);
      return;
    }

    // Block untapping lands/rocks whose mana was already spent to cast a spell this turn
    if (item.tapped && strictRules && item.manaSpentThisTurn) {
      setRuleAlert(`${item.name}'s mana was already spent this turn — it untaps next turn.`);
      return;
    }

    const nextTapped = !item.tapped;
    if (nextTapped) {
      const src = getPermanentManaSource(card, deckColors);
      let floatCol = null;
      let floatAmt = 0;
      if (src) {
        const isC = isCreatureCard(card);
        const haste = (card.oracleText || '').toLowerCase().includes('haste');
        if (!(isC && item.summoningSick && !haste)) {
          floatCol = src.colors[0] || 'C';
          floatAmt = src.amount;
          setManaPool((p) => ({ ...p, [floatCol]: (p[floatCol] || 0) + floatAmt }));
        }
      }
      setPlayer((prev) => ({
        ...prev,
        battlefield: prev.battlefield.map((c) =>
          c.uid === item.uid
            ? { ...c, tapped: true, tappedForColor: floatCol, tappedForAmount: floatAmt }
            : c
        ),
      }));
    } else {
      // Untapping a land that only floated unused mana refunds that mana cleanly (no infinite mana!)
      if (item.tappedForColor && item.tappedForAmount > 0) {
        const col = item.tappedForColor;
        const amt = item.tappedForAmount;
        setManaPool((p) => ({ ...p, [col]: Math.max(0, (p[col] || 0) - amt) }));
      }
      setPlayer((prev) => ({
        ...prev,
        battlefield: prev.battlefield.map((c) =>
          c.uid === item.uid
            ? { ...c, tapped: false, tappedForColor: null, tappedForAmount: 0 }
            : c
        ),
      }));
    }
  };

  const runEndStepAltCostCleanup = () => {
    setImpulseCastPool([]);
    setUsedImpulseGroups({});
    const dashedItems = player.battlefield.filter((c) => c.dashed);
    const blitzedItems = player.battlefield.filter((c) => c.blitzed);
    if (!dashedItems.length && !blitzedItems.length) return;
    const remIds = new Set([...dashedItems, ...blitzedItems].map((c) => c.uid));
    setPlayer((prev) => {
      const { nextBattlefield, extraGraveyard } = detachFromRemovedUids(prev.battlefield, remIds);
      const bounced = dashedItems.map((c) => ({ ...c, tapped: false, dashed: false, summoningSick: false, attachedTo: null }));
      const sacd = blitzedItems
        .filter((c) => !c.fromCmdr)
        .map((c) => ({ ...c, tapped: false, blitzed: false, attachedTo: null }));
      const cmdrBack = blitzedItems
        .filter((c) => c.fromCmdr)
        .map((c) => ({ ...c, tapped: false, blitzed: false, attachedTo: null }));
      return {
        ...prev,
        battlefield: nextBattlefield,
        hand: [...prev.hand, ...bounced],
        graveyard: [...sacd, ...extraGraveyard, ...prev.graveyard],
        commandZone: [...prev.commandZone, ...cmdrBack],
      };
    });
    if (dashedItems.length) {
      appendLog(`End step: bounced dashed ${dashedItems.map((c) => c.name).join(', ')} to hand`);
    }
    if (blitzedItems.length) {
      appendLog(`End step: sacrificed blitzed ${blitzedItems.map((c) => c.name).join(', ')} — draw ${blitzedItems.length}`);
      for (const bz of blitzedItems) {
        triggerZoneFx(bz.name, 'grave');
        handleDraw({ fromEffect: true, source: `${bz.name} (blitz)` });
      }
    }
  };

  const handleEndTurn = async () => {
    if (extraTurnsQueued > 0) {
      runEndStepAltCostCleanup();
      setExtraTurnsQueued((n) => Math.max(0, n - 1));
      startPlayerNextTurn(true);
      appendLog('Extra Turn begins! (Time Warp / extra turn consumed)', turn + 1);
      setTurnStepNotice('EXTRA TURN · U → U → D');
      return;
    }
    if (mode === 'solo') {
      runEndStepAltCostCleanup();
      startPlayerNextTurn(true);
      appendLog('Passed turn — untapped & drew a card', turn + 1);
      return;
    }
    if (mode === 'pvp') {
      if (!sessionId) {
        setShowPvpModal(true);
        return;
      }
      if (pvpGame && pvpGame.activePlayerId !== localPlayerId) {
        setRuleAlert(`Not your turn — wait for ${pvpOpponent?.playerName || 'opponent'} to pass.`);
        return;
      }
      if (phase === 'declare_block') {
        setRuleAlert('Resolve incoming combat first.');
        return;
      }
      if (!pvpOpponent) {
        setRuleAlert('Waiting for your opponent to join the session before passing turn.');
        return;
      }
      runEndStepAltCostCleanup();
      const res = await sendPvpAction(sessionId, localPlayerId, 'pass_turn');
      if (res?.game) {
        prevPvpSeqRef.current = res.game.seq || prevPvpSeqRef.current;
        prevPvpActiveRef.current = res.game.activePlayerId;
        setPvpGame(res.game);
        setTurn(res.game.turn);
      }
      setManaPool({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
      setTurnStage('end');
      setLastLocalAction(`Passed turn to ${pvpOpponent.playerName}`);
      appendLog(`Passed turn to ${pvpOpponent.playerName}`);
      return;
    }
    if (phase === 'declare_block') {
      setRuleAlert('Resolve the bot’s attack first (No Blocks or Resolve Combat).');
      return;
    }
    if (botThinkingId) return;
    runEndStepAltCostCleanup();

    const waitMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const runToken = ++botRunTokenRef.current;
    const isCancelled = () => botRunTokenRef.current !== runToken;
    const primaryShort = (botDeck?.name || 'Bot').replace(/\s*\(Bot.*\)/i, '');

    setTurnOwner('bot');
    setTurnStage('main1');
    setManaPool({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
    setBotThinkingId(botDeck.id);
    setBotThinkingName(primaryShort);
    await waitMs(820);
    if (isCancelled()) return;

    const botRes = runBotMainPhase({
      botState: bot,
      playerBattlefield: player.battlefield,
      getCard,
      turn,
      botColors: botDeck?.colors || [],
      bracket: botBracket,
    });

    setBot((prev) => ({ ...botRes.nextBotState, exile: botRes.nextBotState.exile || prev.exile }));
    if (botRes.playerRemoved.length || botRes.burnDamage > 0) {
      setPlayer((prev) => {
        const remIds = new Set(botRes.playerRemoved.map((c) => c.uid));
        const { nextBattlefield, extraGraveyard } = detachFromRemovedUids(prev.battlefield, remIds);
        const gravAdd = botRes.playerRemoved
          .filter((r) => !r.fromCmdr && !r._toExile && !r.isTokenCopy)
          .map((r) => ({ ...r, attachedTo: null }));
        const exlAdd = botRes.playerRemoved
          .filter((r) => !r.fromCmdr && r._toExile && !r.isTokenCopy)
          .map((r) => ({ ...r, attachedTo: null }));
        const cmdAdd = botRes.playerRemoved
          .filter((r) => r.fromCmdr)
          .map((r) => ({ ...r, tapped: false, attachedTo: null }));
        return {
          ...prev,
          life: prev.life - (botRes.burnDamage || 0),
          battlefield: nextBattlefield,
          graveyard: [...gravAdd, ...extraGraveyard, ...prev.graveyard],
          exile: [...exlAdd, ...prev.exile],
          commandZone: [...prev.commandZone, ...cmdAdd],
        };
      });
    }
    appendLog(botRes.log, turn);

    // Run each extra bot sequentially with a brief thinking pause so their pod cards glow in order
    if (extraBots.length > 0) {
      await waitMs(280);
      if (isCancelled()) return;
      for (const ebSnapshot of extraBots) {
        const ebShort = ebSnapshot.name.replace(' (Bot)', '').replace(' (Bot Cmdr)', '');
        setBotThinkingId(ebSnapshot.id);
        setBotThinkingName(ebShort);
        await waitMs(700);
        if (isCancelled()) return;
        const r = runBotMainPhase({
          botState: ebSnapshot.state,
          playerBattlefield: player.battlefield,
          getCard,
          turn,
          botColors: ebSnapshot.colors,
          bracket: botBracket,
        });
        appendLog(
          r.log.map((l) => `[${ebShort}] ${l}`),
          turn
        );
        setExtraBots((prevExtras) =>
          prevExtras.map((eb) =>
            eb.id === ebSnapshot.id ? { ...eb, state: r.nextBotState } : eb
          )
        );
        await waitMs(260);
        if (isCancelled()) return;
      }
    }

    setBotThinkingId(null);
    setBotThinkingName('');

    if (botRes.attackers.length > 0) {
      setTurnOwner('bot');
      setBotAttackers(botRes.attackers);
      setPlayerBlockMap({});
      setActiveBlockTarget(botRes.attackers[0].uid);
      setPhase('declare_block');
      setTurnStage('combat');
      setManaPool({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
      castVoice('attack', { actor: 'The opponent', summary: botRes.attackers.map((a) => a.name).join(', ') });
    } else {
      startPlayerNextTurn(true);
    }
  };

  const handleConfirmPlayerAttack = () => {
    const allPlayerCreatures = [
      ...player.battlefield.filter((c) => {
        const cc = getCard(c.name);
        return isCreatureCard(cc) || (isVehicleCard(cc) && Boolean(c.crewed));
      }),
      ...tokenCreatures,
    ];
    const attackers = allPlayerCreatures.filter((c) => selectedAttackers.includes(c.uid));
    if (!attackers.length) {
      setPhase('main');
      return;
    }

    const attSet = new Set(attackers.map((a) => a.uid));
    setPlayer((prev) => ({
      ...prev,
      battlefield: prev.battlefield.map((c) => {
        if (!attSet.has(c.uid)) return c;
        const stats = getEffectiveCreatureStats(c, prev.battlefield);
        return stats.keywords?.includes('vigilance') ? c : { ...c, tapped: true };
      }),
    }));

    castVoice('attack', { actor: 'You', summary: attackers.map((a) => a.name).join(', ') });

    const getBaseAttStats = (item) =>
      item.isToken
        ? getCreatureStats(getCard(item.name), item.tokenStats)
        : getEffectiveCreatureStats(item, player.battlefield);
    const totalAttackerPower = attackers.reduce((s, a) => s + Math.max(0, getBaseAttStats(a).power), 0);
    const doubleStrikeUids = new Set();
    const bonusCountersByUid = {};
    const firedTriggers = [];
    const atkTriggerLogs = [];
    let pendingAtkToken = null;

    const executeAttackTrigger = (sourceItem, sourceCard, trig, triggeringAtt) => {
      const { mult: atkMult, sources: atkDoublers } = getTriggerMultiplier(
        player.battlefield,
        'attack',
        getCard,
        sourceItem
      );
      const { mult: tokMult, sources: tokDoublers } = getTriggerMultiplier(
        player.battlefield,
        'token',
        getCard,
        sourceItem
      );
      const mNote = atkMult > 1 ? `×${atkMult} via ${atkDoublers.join(', ')}` : '';
      if (trig.kind === 'token' && trig.token) {
        const count = (trig.token.count || 1) * atkMult * tokMult;
        const normStats = trig.token.stats === 'Art.' ? 'Artifact' : trig.token.stats;
        const tNote = tokMult > 1 ? `×${tokMult} via ${tokDoublers.join(', ')}` : '';
        const combined = [tNote, mNote].filter(Boolean).join(' · ');
        if (!pendingAtkToken) {
          pendingAtkToken = {
            sourceName: sourceItem.name,
            reason: 'Attack trigger',
            token: { ...trig.token, stats: normStats, count },
            isCopy: false,
            doublerNote: combined,
          };
        } else if (pendingAtkToken.token?.name === trig.token.name) {
          pendingAtkToken.token.count += count;
        }
        firedTriggers.push({ source: sourceItem.name, effect: `Create ${count}× ${trig.token.name} (${normStats})${combined ? ` (${combined})` : ''} — confirm in menu`, kind: 'token' });
        atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): Create ${count}× ${trig.token.name} (${normStats})${combined ? ` [${combined}]` : ''}`);
      } else if (trig.kind === 'tokens_power' && trig.token) {
        const powerNow = Math.max(1, getBaseAttStats(sourceItem).power + (bonusCountersByUid[sourceItem.uid] || 0));
        const total = powerNow * atkMult * tokMult;
        const normStats = trig.token.stats === 'Art.' ? 'Artifact' : trig.token.stats;
        if (!pendingAtkToken) {
          pendingAtkToken = {
            sourceName: sourceItem.name,
            reason: 'Attack trigger (power)',
            token: { ...trig.token, stats: normStats, count: total },
            isCopy: false,
            doublerNote: mNote,
          };
        } else if (pendingAtkToken.token?.name === trig.token.name) {
          pendingAtkToken.token.count += total;
        }
        const eff = `Create ${total}× ${trig.token.name} (${normStats}) tokens${mNote ? ` (${mNote})` : ''} — confirm in menu`;
        firedTriggers.push({ source: sourceItem.name, effect: eff, kind: 'token' });
        atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): ${eff}`);
      } else if (trig.kind === 'mana_add' && trig.manaMap) {
        setManaPool((mp) => ({
          W: mp.W + (trig.manaMap.W || 0),
          U: mp.U + (trig.manaMap.U || 0),
          B: mp.B + (trig.manaMap.B || 0),
          R: mp.R + (trig.manaMap.R || 0),
          G: mp.G + (trig.manaMap.G || 0),
          C: mp.C + (trig.manaMap.C || 0),
        }));
        firedTriggers.push({ source: sourceItem.name, effect: `${trig.label} added to pool`, kind: 'attack' });
        atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): ${trig.label} added to mana pool`);
      } else if (trig.kind === 'mana_total_power') {
        const gain = Math.max(0, totalAttackerPower);
        const targetColor = (deckColors && deckColors[0]) || 'G';
        if (gain > 0) {
          setManaPool((mp) => ({ ...mp, [targetColor]: (mp[targetColor] || 0) + gain }));
        }
        const eff = `Added ${gain} mana (${targetColor}) for total attacker power`;
        firedTriggers.push({ source: sourceItem.name, effect: eff, kind: 'attack' });
        atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): ${eff}`);
      } else if (trig.kind === 'exile_top_each' || trig.kind === 'exile_until_nonland_each') {
        const takeOne = (lib) => {
          const t = lib[0];
          if (!t) return { exiled: [], remaining: lib, hit: null };
          return { exiled: [t], remaining: lib.slice(1), hit: { item: t, card: getCard(t.name) } };
        };
        const takeUntilNonland = (lib) => {
          const exiled = [];
          let hit = null;
          let i = 0;
          while (i < lib.length) {
            const c = lib[i];
            const cd = getCard(c.name);
            exiled.push(c);
            i += 1;
            const tl = (cd?.typeLine || '').toLowerCase();
            if (!tl.includes('land') && cd?.superType !== 'Land') {
              hit = { item: c, card: cd };
              break;
            }
          }
          return { exiled, remaining: lib.slice(i), hit };
        };
        const fn = trig.kind === 'exile_until_nonland_each' ? takeUntilNonland : takeOne;
        const pRes = fn(player.library);
        const bRes = mode === 'bot' ? fn(bot.library) : { exiled: [], remaining: [], hit: null };
        if (pRes.exiled.length) setPlayer((p) => ({ ...p, library: pRes.remaining, exile: [...pRes.exiled, ...p.exile] }));
        if (mode === 'bot' && bRes.exiled.length) setBot((bs) => ({ ...bs, library: bRes.remaining, exile: [...bRes.exiled, ...bs.exile] }));
        const hits = [
          pRes.hit ? { uid: pRes.hit.item.uid, owner: 'player', item: pRes.hit.item, card: pRes.hit.card } : null,
          bRes.hit ? { uid: bRes.hit.item.uid, owner: 'bot', item: bRes.hit.item, card: bRes.hit.card } : null,
        ].filter(Boolean);
        const nonlandHits = hits.filter((h) => !(h.card?.typeLine || '').toLowerCase().includes('land') && h.card?.superType !== 'Land');
        if (nonlandHits.length) {
          setExileCastModal({ sourceName: sourceItem.name, freeCast: true, cards: nonlandHits, castUids: [] });
        }
        const exiledNames = hits.map((h) => h.item.name).join(', ') || 'nothing';
        const eff = `Exiled: ${exiledNames} (cast free!)`;
        firedTriggers.push({ source: sourceItem.name, effect: eff, kind: 'attack' });
        atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): ${eff}`);
      } else if (trig.kind === 'each_mill') {
        const amt = trig.amount || 1;
        const pMilled = player.library.slice(0, amt);
        const bMilled = mode === 'bot' ? bot.library.slice(0, amt) : [];
        if (pMilled.length) setPlayer((p) => ({ ...p, library: p.library.slice(amt), graveyard: [...pMilled, ...p.graveyard] }));
        if (mode === 'bot' && bMilled.length) setBot((bs) => ({ ...bs, library: bs.library.slice(amt), graveyard: [...bMilled, ...bs.graveyard] }));
        const allMilled = [
          ...pMilled.map((it) => ({ owner: 'player', item: it, card: getCard(it.name) })),
          ...bMilled.map((it) => ({ owner: 'bot', item: it, card: getCard(it.name) })),
        ];
        const landMilled = allMilled.some((x) => (x.card?.typeLine || '').toLowerCase().includes('land') || x.card?.superType === 'Land');
        if (trig.treasureIfLand && landMilled) {
          if (!pendingAtkToken) {
            pendingAtkToken = {
              sourceName: sourceItem.name,
              reason: 'Mug — land card milled!',
              token: { name: 'Treasure', stats: 'Artifact', count: tokMult, color: '#d8a962' },
              isCopy: false,
              doublerNote: tokMult > 1 ? `×${tokMult}` : '',
            };
          } else if (pendingAtkToken.token?.name === 'Treasure') {
            pendingAtkToken.token.count += tokMult;
          }
        }
        if (trig.castOneUntilEnd || trig.castAnyUntilEnd) {
          const nonlands = allMilled.filter((x) => !(x.card?.typeLine || '').toLowerCase().includes('land') && x.card?.superType !== 'Land');
          if (nonlands.length) {
            const gid = `imp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
            setImpulseCastPool((prev) => [
              ...prev,
              ...nonlands.map((x) => ({
                uid: x.item.uid,
                owner: x.owner,
                item: x.item,
                card: x.card,
                freeCast: false,
                groupId: gid,
                maxGroup: trig.castAnyUntilEnd ? 99 : 1,
                sourceName: sourceItem.name,
              })),
            ]);
          }
        }
        const namesStr = allMilled.map((x) => x.item.name).join(', ') || 'nothing';
        const eff = `Each player milled ${namesStr}${landMilled && trig.treasureIfLand ? ' · +Treasure!' : ''}${trig.castOneUntilEnd ? ' · cast 1 until EOT' : ''}`;
        firedTriggers.push({ source: sourceItem.name, effect: eff, kind: 'attack' });
        atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): ${eff}`);
      } else if (trig.kind === 'double_strike') {
        const targetUid = triggeringAtt?.uid || sourceItem.uid;
        doubleStrikeUids.add(targetUid);
        const eff = `${triggeringAtt?.name || sourceItem.name} gains Double Strike!`;
        firedTriggers.push({ source: sourceItem.name, effect: eff, kind: 'attack' });
        atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): ${eff}`);
      } else if (trig.kind === 'draw') {
        for (let i = 0; i < (trig.amount || 1); i++) {
          handleDraw({ fromEffect: true, source: `${sourceItem.name} attack` });
        }
        firedTriggers.push({ source: sourceItem.name, effect: trig.label, kind: 'attack' });
        atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): ${trig.label}`);
      } else if (trig.kind === 'scry') {
        firedTriggers.push({ source: sourceItem.name, effect: `${trig.label} (click Scry to peek)`, kind: 'attack' });
        atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): ${trig.label} (click Scry to peek)`);
      } else if (trig.kind === 'mill') {
        setPlayer((p) => {
          const milled = p.library.slice(0, trig.amount || 1);
          return { ...p, library: p.library.slice(trig.amount || 1), graveyard: [...milled, ...p.graveyard] };
        });
        firedTriggers.push({ source: sourceItem.name, effect: trig.label, kind: 'attack' });
        atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): ${trig.label}`);
      } else if (trig.kind === 'gain_life') {
        setPlayer((p) => ({ ...p, life: p.life + (trig.amount || 1) }));
        firedTriggers.push({ source: sourceItem.name, effect: trig.label, kind: 'attack' });
        atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): ${trig.label}`);
      } else if (trig.kind === 'damage_opp' && mode === 'bot') {
        setBot((bs) => ({ ...bs, life: bs.life - (trig.amount || 1) }));
        firedTriggers.push({ source: sourceItem.name, effect: trig.label, kind: 'attack' });
        atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): ${trig.label}`);
      } else if (trig.kind === 'counter_plus' && !sourceItem.isToken) {
        const amt = trig.amount || 1;
        bonusCountersByUid[sourceItem.uid] = (bonusCountersByUid[sourceItem.uid] || 0) + amt;
        setPlayer((p) => ({
          ...p,
          battlefield: p.battlefield.map((c) =>
            c.uid === sourceItem.uid ? { ...c, counters: (c.counters || 0) + amt } : c
          ),
        }));
        firedTriggers.push({ source: sourceItem.name, effect: trig.label, kind: 'attack' });
        atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): ${trig.label}`);
      } else if (trig.kind === 'target' && mode === 'bot') {
        const hasValidTarget = bot.battlefield.some((c) => {
          const cd = getCard(c.name);
          return !c.phasedOut && isCreatureCard(cd) && !isUntargetable(cd, 'bot');
        });
        if (hasValidTarget) {
          setPendingTargetSpell({
            kind: 'ability',
            sourceItem,
            sourceCard,
            targetSpec: {
              effect: trig.effect,
              targetFilter: trig.targetFilter || 'creature',
              label: trig.label,
              amount: 0,
            },
            plan: null,
          });
          firedTriggers.push({ source: sourceItem.name, effect: `${trig.label} — choose target`, kind: 'attack' });
          atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): ${trig.label} — choose target`);
        } else {
          firedTriggers.push({ source: sourceItem.name, effect: `${trig.label} (no valid target)`, kind: 'attack' });
          atkTriggerLogs.push(`⚡ ${sourceItem.name} (attack trigger): ${trig.label} (no valid target)`);
        }
      }
    };

    // 1. Self attack triggers on every declared attacker
    for (const att of attackers) {
      const attCard = getEffectiveCardForItem(att, getCard);
      const triggers = parseAttackTriggers(attCard).filter((t) => t.scope === 'self');
      for (const trig of triggers) {
        executeAttackTrigger(att, attCard, trig, att);
      }
    }

    // 2. Board-wide attack triggers across ALL non-phased player permanents
    const activeBoard = player.battlefield.filter((c) => !c.phasedOut);
    for (const perm of activeBoard) {
      const permCard = getEffectiveCardForItem(perm, getCard);
      const oracleLow = (permCard?.oracleText || '').toLowerCase();
      const boardTrigs = parseAttackTriggers(permCard).filter((t) => t.scope !== 'self');
      for (const trig of boardTrigs) {
        if (trig.scope === 'board_creature') {
          if (/whenever you attack/.test(oracleLow)) {
            executeAttackTrigger(perm, permCard, trig, attackers[0]);
          } else {
            for (const att of attackers) {
              executeAttackTrigger(perm, permCard, trig, att);
            }
          }
        } else if (trig.scope === 'board_tribe' && trig.tribe) {
          for (const att of attackers) {
            if (attackerMatchesTribe(att, trig.tribe)) {
              executeAttackTrigger(perm, permCard, trig, att);
            }
          }
        }
      }
    }

    if (atkTriggerLogs.length) appendLog(atkTriggerLogs);
    if (firedTriggers.length) pushTriggers(firedTriggers);
    if (pendingAtkToken) openTokenMenu(pendingAtkToken);

    if (mode === 'pvp') {
      const atkPayload = attackers.map((a) => ({ uid: a.uid, name: a.name }));
      sendPvpAction(sessionId, localPlayerId, 'declare_attack', {
        attackers: atkPayload,
        defenderId: targetOppId || pvpOpponent?.playerId,
      }).then((r) => {
        if (r?.game) {
          prevPvpSeqRef.current = r.game.seq || prevPvpSeqRef.current;
          setPvpGame(r.game);
        }
      });
      appendLog(`Declared attack (${attackers.map((a) => a.name).join(', ')}) — awaiting blockers`);
      setLastLocalAction(`Attacked with ${attackers.map((a) => a.name).join(', ')}`);
      setSelectedAttackers([]);
      setPhase('main');
      setTurnStage('main2');
      return;
    }

    if (mode !== 'bot') {
      const dmg = attackers.reduce((s, a) => s + getBaseAttStats(a).power * (doubleStrikeUids.has(a.uid) ? 2 : 1), 0);
      appendLog(`Goldfish swing for ${dmg} damage`);
      setLastLocalAction(`Attacked with ${attackers.map((a) => a.name).join(', ')}`);
      setSelectedAttackers([]);
      setPhase('main');
      setTurnStage('main2');
      return;
    }

    const botBlocks = chooseBotBlocks(attackers, bot.battlefield, getCard, botBracket);
    const res = resolveCombat({
      attackers,
      defenders: bot.battlefield,
      blockMap: botBlocks,
      attackerLife: player.life,
      defenderLife: bot.life,
      getStats: (item) => {
        const base = item.isToken
          ? getCreatureStats(getCard(item.name), item.tokenStats)
          : getEffectiveCreatureStats(
              item,
              player.battlefield.some((x) => x.uid === item.uid) ? player.battlefield : bot.battlefield
            );
        const bonus = bonusCountersByUid[item.uid] || 0;
        const kws = doubleStrikeUids.has(item.uid)
          ? [...new Set([...(base.keywords || []), 'double strike'])]
          : base.keywords || [];
        return { ...base, power: base.power + bonus, toughness: base.toughness + bonus, keywords: kws };
      },
      attackerLabel: 'You',
      defenderLabel: 'Bot',
    });

    setBot((bs) => {
      const deadSet = new Set(res.deadDefenderUids);
      const deadCards = bs.battlefield.filter((c) => deadSet.has(c.uid));
      const { nextBattlefield, extraGraveyard } = detachFromRemovedUids(bs.battlefield, deadSet);
      return {
        ...bs,
        life: res.nextDefenderLife,
        battlefield: nextBattlefield,
        graveyard: [...deadCards.filter((c) => !c.fromCmdr).map((c) => ({ ...c, attachedTo: null })), ...extraGraveyard, ...bs.graveyard],
        commandZone: [...bs.commandZone, ...deadCards.filter((c) => c.fromCmdr).map((c) => ({ ...c, tapped: false, attachedTo: null }))],
      };
    });

    setPlayer((ps) => {
      const deadSet = new Set(res.deadAttackerUids);
      const deadCards = ps.battlefield.filter((c) => deadSet.has(c.uid));
      const { nextBattlefield, extraGraveyard } = detachFromRemovedUids(ps.battlefield, deadSet);
      return {
        ...ps,
        life: res.nextAttackerLife,
        battlefield: nextBattlefield,
        graveyard: [...deadCards.filter((c) => !c.fromCmdr).map((c) => ({ ...c, attachedTo: null })), ...extraGraveyard, ...ps.graveyard],
        commandZone: [...ps.commandZone, ...deadCards.filter((c) => c.fromCmdr).map((c) => ({ ...c, tapped: false, attachedTo: null }))],
      };
    });

    // 3. Fire COMBAT-DAMAGE triggers (Alela, Rankle, Old Gnawbone, Ancient Copper Dragon, Coastal Piracy, Bident, Ragavan, Yuriko)
    const dmgEntries = Object.entries(res.combatDamageByUid || {}).filter(([, d]) => d > 0);
    if (dmgEntries.length > 0) {
      const dmgTriggerAlerts = [];
      const dmgTriggerLogs = [];
      const parseMv = (cardObj) => {
        if (typeof cardObj?.cmc === 'number') return cardObj.cmc;
        const mc = String(cardObj?.manaCost || '');
        const gen = mc.match(/\{(\d+)\}/);
        const pips = (mc.match(/\{[WUBRGC]\}/gi) || []).length;
        return (gen ? parseInt(gen[1], 10) : 0) + pips;
      };

      let libCursor = 0;
      let pendingDmgToken = null;
      const fireDmgTrigger = (sourceItem, sourceCard, trig, dmgAmount) => {
        const { mult: dmgMult, sources: dmgDoublers } = getTriggerMultiplier(
          player.battlefield,
          'combat_dmg',
          getCard,
          sourceItem
        );
        const { mult: tokMult, sources: tokDoublers } = getTriggerMultiplier(
          player.battlefield,
          'token',
          getCard,
          sourceItem
        );
        const dmNote = dmgMult > 1 ? `×${dmgMult} via ${dmgDoublers.join(', ')}` : '';
        const tmNote = tokMult > 1 ? `×${tokMult} via ${tokDoublers.join(', ')}` : '';
        const combinedTokNote = [tmNote, dmNote].filter(Boolean).join(' · ');
        const queueDmgTreasure = (cnt, reason) => {
          if (!pendingDmgToken) {
            pendingDmgToken = {
              sourceName: sourceItem.name,
              reason,
              token: { name: 'Treasure', stats: 'Artifact', count: cnt, color: '#d8a962' },
              isCopy: false,
              doublerNote: combinedTokNote,
            };
          } else {
            pendingDmgToken.token.count += cnt;
          }
        };
        if (trig.kind === 'modal' && trig.modal) {
          setModalSpell({
            isTrigger: true,
            sourceItem,
            sourceCard,
            spec: trig.modal,
            selected: [],
            plan: null,
          });
          dmgTriggerAlerts.push({ source: sourceItem.name, effect: 'Combat damage — choose mode(s)', kind: 'combat_dmg' });
          dmgTriggerLogs.push(`💥 ${sourceItem.name} (combat damage): Choose mode(s)`);
        } else if (trig.kind === 'target') {
          const hasValidTarget = bot.battlefield.some((c) => {
            if (res.deadDefenderUids.includes(c.uid)) return false;
            const cd = getCard(c.name);
            return !c.phasedOut && isCreatureCard(cd) && !isUntargetable(cd, 'bot');
          });
          if (hasValidTarget) {
            setPendingTargetSpell({
              kind: 'ability',
              sourceItem,
              sourceCard,
              targetSpec: {
                effect: trig.effect,
                targetFilter: trig.targetFilter || 'creature',
                label: trig.label,
                amount: 0,
              },
              plan: null,
            });
            dmgTriggerAlerts.push({ source: sourceItem.name, effect: `${trig.label} — choose target`, kind: 'combat_dmg' });
            dmgTriggerLogs.push(`💥 ${sourceItem.name} (combat damage): ${trig.label} — choose target`);
          } else {
            dmgTriggerAlerts.push({ source: sourceItem.name, effect: `${trig.label} (no valid target)`, kind: 'combat_dmg' });
            dmgTriggerLogs.push(`💥 ${sourceItem.name} (combat damage): ${trig.label} (no valid target)`);
          }
        } else if (trig.kind === 'treasure_d20') {
          let totalTreas = 0;
          const rolls = [];
          for (let r = 0; r < dmgMult; r++) {
            const roll = 1 + Math.floor(Math.random() * 20);
            rolls.push(roll);
            totalTreas += roll * tokMult;
          }
          queueDmgTreasure(totalTreas, `Combat damage (d20 rolled ${rolls.join(', ')})`);
          const eff = `Rolled d20 → ${rolls.join(', ')}! Create ${totalTreas}× Treasure${combinedTokNote ? ` (${combinedTokNote})` : ''} — confirm in menu`;
          dmgTriggerAlerts.push({ source: sourceItem.name, effect: eff, kind: 'token' });
          dmgTriggerLogs.push(`💥 ${sourceItem.name} (combat damage): ${eff}`);
        } else if (trig.kind === 'treasure_damage') {
          const totalTreas = dmgAmount * dmgMult * tokMult;
          queueDmgTreasure(totalTreas, `Combat damage (${dmgAmount})`);
          const eff = `Create ${totalTreas}× Treasure tokens${combinedTokNote ? ` (${combinedTokNote})` : ''} — confirm in menu`;
          dmgTriggerAlerts.push({ source: sourceItem.name, effect: eff, kind: 'token' });
          dmgTriggerLogs.push(`💥 ${sourceItem.name} (combat damage): ${eff}`);
        } else if (trig.kind === 'treasure_one') {
          const totalTreas = dmgMult * tokMult;
          queueDmgTreasure(totalTreas, 'Combat damage');
          dmgTriggerAlerts.push({ source: sourceItem.name, effect: `Create ${totalTreas}× Treasure token${totalTreas > 1 ? 's' : ''}${combinedTokNote ? ` (${combinedTokNote})` : ''} — confirm in menu`, kind: 'token' });
          dmgTriggerLogs.push(`💥 ${sourceItem.name} (combat damage): Create ${totalTreas}× Treasure${combinedTokNote ? ` [${combinedTokNote}]` : ''}`);
        } else if (trig.kind === 'draw') {
          for (let i = 0; i < dmgMult; i++) handleDraw({ fromEffect: true, source: `${sourceItem.name} combat damage` });
          dmgTriggerAlerts.push({ source: sourceItem.name, effect: `Drew ${dmgMult} card${dmgMult > 1 ? 's' : ''}${dmNote}`, kind: 'combat_dmg' });
          dmgTriggerLogs.push(`💥 ${sourceItem.name} (combat damage): Drew ${dmgMult} card${dmgMult > 1 ? 's' : ''}${dmNote}`);
        } else if (trig.kind === 'yuriko') {
          for (let r = 0; r < dmgMult; r++) {
            const topCard = player.library[libCursor];
            if (!topCard) break;
            libCursor += 1;
            const mv = parseMv(getCard(topCard.name));
            setPlayer((p) => ({
              ...p,
              library: p.library.filter((c) => c.uid !== topCard.uid),
              hand: [...p.hand, topCard],
            }));
            if (mv > 0) setBot((bs) => ({ ...bs, life: bs.life - mv }));
            const eff = `Revealed ${topCard.name} (MV ${mv}) → Hand & drained ${mv}`;
            dmgTriggerAlerts.push({ source: sourceItem.name, effect: eff, kind: 'combat_dmg' });
            dmgTriggerLogs.push(`💥 ${sourceItem.name} (combat damage): ${eff}`);
          }
        }
      };

      const damagingAttackers = dmgEntries
        .map(([uid, dmg]) => ({ item: attackers.find((a) => a.uid === uid), dmg }))
        .filter((x) => x.item);

      for (const { item: att, dmg } of damagingAttackers) {
        const attCard = getEffectiveCardForItem(att, getCard);
        for (const trig of parseCombatDamageTriggers(attCard).filter((t) => t.scope === 'self')) {
          fireDmgTrigger(att, attCard, trig, dmg);
        }
      }

      for (const perm of activeBoard) {
        const permCard = getEffectiveCardForItem(perm, getCard);
        const oLow = (permCard?.oracleText || '').toLowerCase();
        for (const trig of parseCombatDamageTriggers(permCard).filter((t) => t.scope !== 'self')) {
          if (trig.scope === 'board_creature') {
            if (/one or more/.test(oLow)) {
              fireDmgTrigger(perm, permCard, trig, damagingAttackers.reduce((s, x) => s + x.dmg, 0));
            } else {
              for (const { dmg } of damagingAttackers) {
                fireDmgTrigger(perm, permCard, trig, dmg);
              }
            }
          } else if (trig.scope === 'board_tribe' && trig.tribe) {
            const matching = damagingAttackers.filter((x) => attackerMatchesTribe(x.item, trig.tribe));
            if (matching.length > 0) {
              if (/one or more/.test(oLow)) {
                fireDmgTrigger(perm, permCard, trig, matching.reduce((s, x) => s + x.dmg, 0));
              } else {
                for (const m of matching) {
                  fireDmgTrigger(perm, permCard, trig, m.dmg);
                }
              }
            }
          }
        }
      }

      if (dmgTriggerLogs.length) appendLog(dmgTriggerLogs);
      if (dmgTriggerAlerts.length) pushTriggers(dmgTriggerAlerts);
      if (pendingDmgToken) openTokenMenu(pendingDmgToken);
    }

    const dmgDone = Math.max(0, bot.life - res.nextDefenderLife);
    if (res.poisonToDefender > 0) {
      setBotPoison((n) => n + res.poisonToDefender);
      appendLog(`☠ Opponent takes ${res.poisonToDefender} poison counter${res.poisonToDefender > 1 ? 's' : ''}!`);
    }
    if (dmgDone > 0) castVoice('damage', { amount: dmgDone, target: 'the bot' }, { interrupt: false });
    if (res.nextDefenderLife <= 0 || botPoison + (res.poisonToDefender || 0) >= 10) {
      castVoice('victory', { winner: 'You' });
      savePlaytestStat(deck?.id, (s) => ({ ...s, games: s.games + 1, wins: s.wins + 1 }));
    }

    const deadTokParents = attackers
      .filter((a) => a.isToken && res.deadAttackerUids.includes(a.uid))
      .map((a) => a.parentTokenUid);
    if (deadTokParents.length) {
      setTokens((prev) => {
        const copy = prev.map((t) => ({ ...t }));
        for (const pUid of deadTokParents) {
          const t = copy.find((x) => x.uid === pUid);
          if (t) t.count -= 1;
        }
        return copy.filter((t) => t.count > 0);
      });
    }

    appendLog(res.log.length ? res.log : ['Combat resolved']);
    setSelectedAttackers([]);
    setPhase('main');
    setTurnStage('main2');
  };

  const handleResolveBotAttack = (noBlocks = false) => {
    const defenders = [
      ...player.battlefield.filter((c) => {
        if (c.tapped) return false;
        const cc = getCard(c.name);
        return isCreatureCard(cc) || (isVehicleCard(cc) && Boolean(c.crewed));
      }),
      ...tokenCreatures.filter((t) => !t.tapped),
    ];
    const blockMap = noBlocks ? {} : playerBlockMap;
    if (Object.values(blockMap).some((arr) => arr.length)) castVoice('block');

    if (mode === 'pvp') {
      const res = resolveCombat({
        attackers: botAttackers,
        defenders,
        blockMap,
        attackerLife: oppState.life ?? 40,
        defenderLife: player.life,
        getStats: (item) =>
          item.tokenStats
            ? getCreatureStats(getCard(item.name), item.tokenStats)
            : getEffectiveCreatureStats(item, player.battlefield.some((x) => x.uid === item.uid) ? player.battlefield : oppState.battlefield || []),
        attackerLabel: pvpOpponent?.playerName || 'Opponent',
        defenderLabel: 'You',
      });
      setPlayer((ps) => {
        const deadSet = new Set(res.deadDefenderUids);
        const deadCards = ps.battlefield.filter((c) => deadSet.has(c.uid));
        const { nextBattlefield, extraGraveyard } = detachFromRemovedUids(ps.battlefield, deadSet);
        return {
          ...ps,
          life: protectedPlayer ? ps.life : res.nextDefenderLife,
          battlefield: nextBattlefield,
          graveyard: [...deadCards.filter((c) => !c.fromCmdr).map((c) => ({ ...c, attachedTo: null })), ...extraGraveyard, ...ps.graveyard],
          commandZone: [...ps.commandZone, ...deadCards.filter((c) => c.fromCmdr).map((c) => ({ ...c, tapped: false, attachedTo: null }))],
        };
      });
      const summary = res.log.length ? res.log.join('; ') : 'Combat resolved';
      sendPvpAction(sessionId, localPlayerId, 'resolve_combat', {
        summary,
        deadAttackerUids: res.deadAttackerUids,
        attackerLifeDelta: res.nextAttackerLife - (oppState.life ?? 40),
      }).then((r) => {
        if (r?.game) {
          prevPvpSeqRef.current = r.game.seq || prevPvpSeqRef.current;
          setPvpGame(r.game);
        }
      });
      setLastLocalAction(`Resolved combat: ${summary}`);
      appendLog(res.log.length ? res.log : ['Combat resolved']);
      setBotAttackers([]);
      setPlayerBlockMap({});
      setActiveBlockTarget(null);
      setPhase('main');
      setTurnStage('main2');
      return;
    }

    const res = resolveCombat({
      attackers: botAttackers,
      defenders,
      blockMap,
      attackerLife: bot.life,
      defenderLife: player.life,
      getStats: (item) =>
        item.tokenStats
          ? getCreatureStats(getCard(item.name), item.tokenStats)
          : player.battlefield.some((x) => x.uid === item.uid)
          ? getEffectiveCreatureStats(item, player.battlefield)
          : getEffectiveCreatureStats(item, bot.battlefield),
      attackerLabel: 'Bot',
      defenderLabel: 'You',
    });

    setBot((bs) => {
      const deadSet = new Set(res.deadAttackerUids);
      const deadCards = bs.battlefield.filter((c) => deadSet.has(c.uid));
      const { nextBattlefield, extraGraveyard } = detachFromRemovedUids(bs.battlefield, deadSet);
      return {
        ...bs,
        life: res.nextAttackerLife,
        battlefield: nextBattlefield,
        graveyard: [...deadCards.filter((c) => !c.fromCmdr).map((c) => ({ ...c, attachedTo: null })), ...extraGraveyard, ...bs.graveyard],
        commandZone: [...bs.commandZone, ...deadCards.filter((c) => c.fromCmdr).map((c) => ({ ...c, tapped: false, attachedTo: null }))],
      };
    });

    setPlayer((ps) => {
      const deadSet = new Set(res.deadDefenderUids);
      const deadCards = ps.battlefield.filter((c) => deadSet.has(c.uid));
      const { nextBattlefield, extraGraveyard } = detachFromRemovedUids(ps.battlefield, deadSet);
      return {
        ...ps,
        life: protectedPlayer ? ps.life : res.nextDefenderLife,
        battlefield: nextBattlefield,
        graveyard: [...deadCards.filter((c) => !c.fromCmdr).map((c) => ({ ...c, attachedTo: null })), ...extraGraveyard, ...ps.graveyard],
        commandZone: [...ps.commandZone, ...deadCards.filter((c) => c.fromCmdr).map((c) => ({ ...c, tapped: false, attachedTo: null }))],
      };
    });

    const dmgTaken = protectedPlayer ? 0 : Math.max(0, player.life - res.nextDefenderLife);
    if (!protectedPlayer && res.poisonToDefender > 0) {
      setPoisonTaken((n) => n + res.poisonToDefender);
      appendLog(`☠ You take ${res.poisonToDefender} poison counter${res.poisonToDefender > 1 ? 's' : ''}!`);
    }
    if (dmgTaken > 0) castVoice('damage', { amount: dmgTaken, target: 'you' }, { interrupt: false });
    if (!protectedPlayer && res.nextDefenderLife <= 0) {
      castVoice('defeat', { turn });
      savePlaytestStat(deck?.id, (s) => ({ ...s, games: s.games + 1, losses: s.losses + 1 }));
    }

    const deadTokParents = defenders
      .filter((d) => d.isToken && res.deadDefenderUids.includes(d.uid))
      .map((d) => d.parentTokenUid);
    if (deadTokParents.length) {
      setTokens((prev) => {
        const copy = prev.map((t) => ({ ...t }));
        for (const pUid of deadTokParents) {
          const t = copy.find((x) => x.uid === pUid);
          if (t) t.count -= 1;
        }
        return copy.filter((t) => t.count > 0);
      });
    }

    appendLog(res.log.length ? res.log : ['Bot attack resolved']);
    startPlayerNextTurn(true);
  };

  const handleSpawnToken = (name, stats, color = '#7c8087', qty = 1) => {
    const safeQty = Math.max(1, Math.min(20, Number(qty) || 1));
    setTokens((prev) => {
      const idx = prev.findIndex((t) => t.name === name && t.stats === stats);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], count: copy[idx].count + safeQty };
        return copy;
      }
      return [...prev, { uid: `tok-${Date.now()}-${Math.random()}`, name, stats, color, count: safeQty, tapped: false }];
    });
  };

  const handleSpawnTokenFromMenu = (name, stats, color, qty = 1, sourceName = '') => {
    const safeQty = Math.max(1, Math.min(20, Number(qty) || 1));
    handleSpawnToken(name, stats, color, safeQty);
    const label = `${safeQty}× ${name} (${stats})`;
    appendLog(`Created ${label} token${sourceName ? ` via ${sourceName}` : ''}`);
    pushTriggers([{ source: sourceName || name, effect: `Created ${label} token`, kind: 'token' }]);
    castVoice('cast', { actor: 'You', card: safeQty > 1 ? `${safeQty} ${name} tokens` : `${name} token` });
  };

  // 3-second countdown after confirming deck in PvP Pre-Battle screen
  useEffect(() => {
    if (battleCountdown === null) return;
    if (battleCountdown <= 0) {
      const targetDeckObj = decks.find((d) => d.id === preBattle?.selectedDeckId) || deck;
      setBattleCountdown(null);
      setPreBattle(null);
      if (targetDeckObj) {
        onSelectDeck(targetDeckObj.id);
        startNewGame(targetDeckObj, 0, botDeck);
      }
      try {
        window.scrollTo(0, 0);
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
      } catch {
        // ignore
      }
      onEnterCombat?.();
      return;
    }
    const timer = setTimeout(() => {
      setBattleCountdown((c) => (c === null ? null : c - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [battleCountdown, preBattle?.selectedDeckId]);

  const handleCreateSession = async () => {
    const cleanName = playerName.trim() || 'Planeswalker';
    savePlayerName(cleanName);
    setPlayerName(cleanName);
    setPvpError('');
    const id = generateSessionId();
    const lifeNum =
      startingLifeOverride === 'auto'
        ? deck?.format === 'Commander'
          ? 40
          : 20
        : Number(startingLifeOverride);
    await savePvpRules(
      id,
      {
        format: deck?.format || 'Commander',
        startingLife: lifeNum,
        maxPlayers,
        strictRules,
        casterOn,
        arenaTheme,
        creatorName: cleanName,
      },
      localPlayerId
    );
    setSessionId(id);
    setPvpOpponent(null);
    setMode('pvp');
    setShowPvpModal(false);
    appendLog(`Created PvP session ${id} — share this ID with your opponent`);
  };

  const joinSessionById = async (rawCode) => {
    const clean = normalizeSessionId(rawCode);
    if (!clean) {
      setPvpError('Enter a valid Session ID (e.g. K7M-429).');
      return;
    }
    setPvpChecking(true);
    setPvpError('');
    try {
      const check = await checkPvpRoomExists(clean);
      if (!check.exists) {
        setPvpError(
          check.error || `No active session found for "${clean}". Check the code or click Create Session.`
        );
        return;
      }
      const cleanName = playerName.trim() || 'Planeswalker';
      savePlayerName(cleanName);
      setPlayerName(cleanName);
      setSessionId(clean);
      setPvpOpponent(null);
      setPvpGame(check.game || null);
      setMode('pvp');
      setShowPvpModal(false);

      const hostPlayer =
        (check.game?.hostId && check.players?.[check.game.hostId]) ||
        Object.values(check.players || {})[0];
      const rules = check.rules || {
        format: hostPlayer?.deckFormat || 'Commander',
        startingLife: hostPlayer?.life || (hostPlayer?.deckFormat === 'Commander' ? 40 : 20),
        strictRules: true,
        casterOn: false,
        arenaTheme: 'dark',
        creatorName: hostPlayer?.playerName || 'Host',
      };

      setBattleCountdown(null);
      setPreBattle({
        sessionId: clean,
        rules,
        hostName: rules.creatorName || hostPlayer?.playerName || 'Host',
        selectedDeckId: deck?.id || decks[0]?.id || '',
      });
      appendLog(`Joined PvP session ${clean} — pick your deck to enter`);
    } finally {
      setPvpChecking(false);
    }
  };

  const handleJoinSession = (e) => {
    e?.preventDefault();
    return joinSessionById(joinInput);
  };

  // Auto-join session when opened via a shareable #pvp=SESSION_ID invite link
  useEffect(() => {
    if (autoJoinedHashRef.current) return;
    if (typeof window === 'undefined' || !decks?.length) return;
    const hashId = parseInviteHash(window.location.hash);
    if (!hashId) return;
    autoJoinedHashRef.current = true;
    setJoinInput(hashId);
    setMode('pvp');
    setShowPvpModal(true);
    joinSessionById(hashId);
  }, [decks?.length]);

  const handleConfirmPreBattle = () => {
    if (!preBattle) return;
    const r = preBattle.rules;
    if (r) {
      setStartingLifeOverride(String(r.startingLife || 40));
      setStrictRules(r.strictRules !== false);
      setArenaTheme(r.arenaTheme === 'light' ? 'light' : 'dark');
    }
    if (preBattle.selectedDeckId) {
      onSelectDeck(preBattle.selectedDeckId);
    }
    setBattleCountdown(3);
  };

  const handleCopySession = () => {
    if (!sessionId) return;
    navigator.clipboard?.writeText(sessionId);
    setPvpCopied(true);
    setTimeout(() => setPvpCopied(false), 1600);
  };

  const handleCopyInviteLink = () => {
    if (!sessionId) return;
    const url = getInviteLink(sessionId);
    navigator.clipboard?.writeText(url);
    setInviteCopied(true);
    setTimeout(() => setInviteCopied(false), 1800);
  };

  const handleSaveRelayUrl = () => {
    const clean = setRelayBaseUrl(relayUrlInput);
    setRelayUrlInput(clean);
    setRelaySaved(true);
    setTimeout(() => setRelaySaved(false), 1600);
  };

  const playerLands = player.battlefield.filter((c) => isItemLand(c));
  const playerNonlands = player.battlefield.filter((c) => !isItemLand(c));
  const oppLands = (oppState?.battlefield || []).filter((c) => isItemLand(c));
  const oppNonlands = (oppState?.battlefield || []).filter((c) => !isItemLand(c));

  // Partition nonlands into canonical battlefield zones:
  // top = Creatures, Planeswalkers, Commander, Battles, creature tokens
  // enchant = Unattached Enchantments (left side rail)
  // middle = Artifacts, Instants/Sorceries, attached Auras/Equipment, other tokens
  const classifyBattlefieldZone = (item, card) => {
    if (!card) return 'middle';
    const typeLine = (card.typeLine || '').toLowerCase();
    const isCreat = isCreatureCard(card) || (isVehicleCard(card) && Boolean(item.crewed));
    const isPW = isPlaneswalkerCard(card);
    const isEnch = typeLine.includes('enchantment') || card.superType === 'Enchantment';
    const isAttached = Boolean(item.attachedTo || item.attachedToPlayer);
    if (item.fromCmdr || isCreat || isPW || isBattleCard(card)) return 'top';
    if (isEnch && !isAttached) return 'enchant';
    return 'middle';
  };

  const playerFrontline = playerNonlands.filter(
    (c) => classifyBattlefieldZone(c, getEffectiveCardForItem(c, getCard)) === 'top'
  );
  const playerEnchantments = playerNonlands.filter(
    (c) => classifyBattlefieldZone(c, getEffectiveCardForItem(c, getCard)) === 'enchant'
  );
  const playerMiddle = playerNonlands.filter(
    (c) => classifyBattlefieldZone(c, getEffectiveCardForItem(c, getCard)) === 'middle'
  );

  const creatureTokenGroups = tokens.filter((t) => /^\d+\s*\/\s*\d+$/.test(String(t.stats || '')));
  const otherTokenGroups = tokens.filter((t) => !/^\d+\s*\/\s*\d+$/.test(String(t.stats || '')));

  const oppFrontline = oppNonlands.filter(
    (c) => classifyBattlefieldZone(c, getCard(c.name)) === 'top'
  );
  const oppEnchantments = oppNonlands.filter(
    (c) => classifyBattlefieldZone(c, getCard(c.name)) === 'enchant'
  );
  const oppMiddle = oppNonlands.filter(
    (c) => classifyBattlefieldZone(c, getCard(c.name)) === 'middle'
  );

  const readyAttackers = [
    ...playerNonlands.filter((c) => {
      const card = getCard(c.name);
      const isEffCreature = isCreatureCard(card) || (isVehicleCard(card) && Boolean(c.crewed));
      if (!isEffCreature || c.tapped) return false;
      const stats = getEffectiveCreatureStats(c);
      if (stats.keywords?.includes('defender') || stats.power <= 0) return false;
      return !c.summoningSick || stats.keywords?.includes('haste');
    }),
    ...tokenCreatures.filter((t) => !t.tapped && (t.tokenStats?.power || 0) > 0),
  ];

  const totalMana = Object.values(manaPool).reduce((a, b) => a + b, 0);
  const availableManaEstimate = useMemo(() => {
    let sum = totalMana + treasureCount;
    for (const item of player.battlefield) {
      if (item.tapped) continue;
      const card = getCard(item.name);
      const src = getPermanentManaSource(card, deckColors);
      if (src) {
        const isC = isCreatureCard(card);
        const haste = (card.oracleText || '').toLowerCase().includes('haste');
        if (!(isC && item.summoningSick && !haste)) sum += src.amount;
      }
    }
    return sum;
  }, [player.battlefield, totalMana, treasureCount, getCard, deckColors]);

  const isYourTurnForCoach =
    mode === 'pvp' && pvpGame
      ? pvpGame.activePlayerId === localPlayerId
      : mode === 'bot'
      ? turnOwner !== 'bot' && phase !== 'declare_block'
      : true;

  // Dynamic live Tactical Coach (recomputes on every turn, phase, mana, draw, land, combat & board change!)
  const coach = useMemo(
    () =>
      buildPlaytestCoach({
        deck,
        player,
        bot: mode === 'solo' ? { battlefield: [] } : oppState,
        gameLog,
        getCard,
        strictRules,
        turn,
        turnStage,
        phase,
        isYourTurn: isYourTurnForCoach,
        landPlayedThisTurn,
        availableMana: availableManaEstimate,
        readyAttackers,
        botAttackers,
        cmdrDamageTaken,
        poisonTaken,
        drawsUsedThisTurn,
        maxTurnDraws,
        getManaCheck: getPlayerManaCheck,
      }),
    [
      deck,
      player,
      oppState,
      gameLog,
      getCard,
      strictRules,
      mode,
      turn,
      turnStage,
      phase,
      isYourTurnForCoach,
      landPlayedThisTurn,
      availableManaEstimate,
      readyAttackers.length,
      botAttackers.length,
      cmdrDamageTaken,
      poisonTaken,
      drawsUsedThisTurn,
      maxTurnDraws,
    ]
  );

  const playerMatTheme = useMemo(() => getPlaymatTheme(deck?.colors || []), [deck?.colors]);
  const oppMatTheme = useMemo(
    () =>
      getPlaymatTheme(
        focusedOpp?.colors || (mode === 'pvp' ? pvpOpponent?.deckColors || [] : botDeck?.colors || [])
      ),
    [focusedOpp?.colors, mode, pvpOpponent?.deckColors, botDeck?.colors]
  );

  const gameOver =
    mode === 'bot'
      ? bot.life <= 0 || botPoison >= 10
        ? 'win'
        : player.life <= 0 || poisonTaken >= 10
        ? 'lose'
        : null
      : null;

  const peekConfig = useMemo(() => {
    if (!peekZone) return null;
    if (peekZone === 'scry') return { title: 'Top 3 Cards of Library', side: 'player', zone: 'library', items: player.library.slice(0, 3) };
    if (peekZone === 'graveyard') return { title: `Your Graveyard (${player.graveyard.length})`, side: 'player', zone: 'graveyard', items: player.graveyard };
    if (peekZone === 'exile') return { title: `Your Exile (${player.exile.length})`, side: 'player', zone: 'exile', items: player.exile };
    if (peekZone === 'bot_graveyard') return { title: `Opponent Graveyard (${(oppState.graveyard || []).length})`, side: 'bot', zone: 'graveyard', items: oppState.graveyard || [] };
    if (peekZone === 'bot_exile') return { title: `Opponent Exile (${(oppState.exile || []).length})`, side: 'bot', zone: 'exile', items: oppState.exile || [] };
    return null;
  }, [peekZone, player, oppState]);

  const themeClass = arenaTheme === 'dark' ? 'arena-theme-dark' : 'arena-theme-light';

  const handleLaunchCombat = () => {
    if (mode === 'pvp' && !sessionId) {
      const cleanName = playerName.trim() || 'Planeswalker';
      savePlayerName(cleanName);
      setPlayerName(cleanName);
      const id = generateSessionId();
      setSessionId(id);
      setPvpOpponent(null);
    }
    startNewGame(deck, 0, botDeck);
    try {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    } catch {
      // ignore
    }
    onEnterCombat?.();
  };

  // Ensure mobile Safari always resets scroll position when entering/exiting Combat Mode
  useEffect(() => {
    try {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    } catch {
      // ignore
    }
  }, [inCombatMode]);

  // Combat Mode keyboard shortcuts (Ctrl+Z Undo, Escape close modals, D Draw, U Untap, A Attack, L Log, Space End Turn)
  const handleUndoRef = useRef(handleUndo);
  handleUndoRef.current = handleUndo;
  useEffect(() => {
    if (!inCombatMode) return;
    const hasOpenModal = Boolean(
      declarationModal || modalSpell || farewellModal || overloadChoice || xDrainModal ||
      handChoice || topSelect || gyPick || xWipe || pendingTargetSpell ||
      activeMechanicCard || librarySearch || pendingCastWarning || showTokensMenu ||
      showTimerMenu || showCasterMenu || peekZone
    );
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndoRef.current?.();
        return;
      }
      if (e.key === 'Escape') {
        if (declarationModal) setDeclarationModal(null);
        else if (modalSpell) setModalSpell(null);
        else if (farewellModal) setFarewellModal(null);
        else if (overloadChoice) setOverloadChoice(null);
        else if (xDrainModal) setXDrainModal(null);
        else if (handChoice && !handChoice.drawFirst) setHandChoice(null);
        else if (topSelect && topSelect.mode !== 'pick') setTopSelect(null);
        else if (gyPick) setGyPick(null);
        else if (xWipe) setXWipe(null);
        else if (pendingTargetSpell) setPendingTargetSpell(null);
        else if (activeMechanicCard) { setAttachPicker(null); setActiveMechanicCard(null); }
        else if (librarySearch) setLibrarySearch(null);
        else if (pendingCastWarning) setPendingCastWarning(null);
        else if (showTokensMenu) closeTokenMenu();
        else if (showTimerMenu) setShowTimerMenu(false);
        else if (showCasterMenu) setShowCasterMenu(false);
        else if (peekZone) setPeekZone(null);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || hasOpenModal) return;
      const k = e.key.toLowerCase();
      if (k === 'd') { e.preventDefault(); handleDraw(); }
      else if (k === 'u') { e.preventDefault(); handleUntapAll(); }
      else if (k === 'l') { e.preventDefault(); setShowLog((v) => !v); }
      else if (k === 'a' && phase === 'main' && readyAttackers.length > 0) {
        e.preventDefault();
        setSelectedAttackers([]);
        setPhase('declare_attack');
      } else if (e.key === ' ' && phase === 'main') {
        e.preventDefault();
        handleEndTurn();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    inCombatMode,
    undoStack.length,
    declarationModal,
    modalSpell,
    farewellModal,
    overloadChoice,
    xDrainModal,
    handChoice,
    topSelect,
    gyPick,
    xWipe,
    pendingTargetSpell,
    activeMechanicCard,
    librarySearch,
    pendingCastWarning,
    showTokensMenu,
    showTimerMenu,
    showCasterMenu,
    peekZone,
    phase,
    readyAttackers.length,
    drawsUsedThisTurn,
    strictRules,
    mode,
    turn,
  ]);

  const pvpModalNode =
    showPvpModal &&
    createPortal(
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[3px]"
        onClick={() => setShowPvpModal(false)}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="animate-modal w-full max-w-md rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] p-6 space-y-4 text-[var(--ink)]"
          style={{ boxShadow: 'var(--shadow-float)' }}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[18px] font-semibold tracking-[-0.02em]">Player vs Player Session</h3>
              <p className="text-[12px] text-[var(--ink-muted)] mt-0.5">
                Share the same Session ID to sync turns and boards live on this LAN server or across browser tabs.
              </p>
            </div>
            <button onClick={() => setShowPvpModal(false)} className="p-1 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div>
            <label className="block text-[11px] text-[var(--ink-secondary)] mb-1">Your Display Name</label>
            <input
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="Planeswalker"
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[13px]"
            />
          </div>

          {sessionId && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--line-strong)]">
                <div>
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    Active Session ID
                  </div>
                  <div className="font-mono-num text-[17px] font-semibold tracking-[0.1em]">
                    {sessionId}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={handleCopySession}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[11.5px] font-medium cursor-pointer"
                  >
                    {pvpCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {pvpCopied ? 'Copied' : 'Code'}
                  </button>
                  <button
                    onClick={handleCopyInviteLink}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[11.5px] font-medium hover:bg-[var(--surface-hover)] cursor-pointer"
                    title="Copy direct #pvp= invite link"
                  >
                    {inviteCopied ? <Check className="w-3.5 h-3.5 text-[var(--positive)]" /> : <Link2 className="w-3.5 h-3.5" />}
                    {inviteCopied ? 'Link Copied' : 'Invite Link'}
                  </button>
                </div>
              </div>
            </div>
          )}

          <button
            onClick={handleCreateSession}
            className="w-full py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:opacity-90 cursor-pointer"
          >
            {sessionId ? 'Start New Session ID' : 'Create Session'}
          </button>

          <form onSubmit={handleJoinSession} className="pt-3 border-t border-[var(--line)] space-y-2">
            <label className="block text-[11px] text-[var(--ink-secondary)]">Or Join an Existing Session ID</label>
            <div className="flex gap-2">
              <input
                value={joinInput}
                onChange={(e) => {
                  setJoinInput(e.target.value.toUpperCase());
                  setPvpError('');
                }}
                placeholder="e.g. K7M-429"
                className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] font-mono-num text-[13px] tracking-[0.08em]"
              />
              <button
                type="submit"
                disabled={pvpChecking}
                className="px-4 py-2 rounded-lg border border-[var(--line-strong)] bg-[var(--surface-subtle)] text-[13px] font-medium hover:bg-[var(--surface-hover)] disabled:opacity-50 cursor-pointer"
              >
                {pvpChecking ? 'Checking…' : 'Join'}
              </button>
            </div>
            {pvpError && (
              <p className="text-[11.5px] text-[var(--danger)] flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {pvpError}
              </p>
            )}
          </form>

          {/* Non-local / Online Relay Server Configuration */}
          <div className="pt-3 border-t border-[var(--line)] space-y-2">
            <button
              type="button"
              onClick={() => setShowRelayConfig((v) => !v)}
              className="flex items-center justify-between w-full text-left text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5" />
                Relay Server {getRelayBaseUrl() ? '(Online Custom)' : '(Local Default)'}
              </span>
              <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                {showRelayConfig ? 'Hide' : 'Configure'}
              </span>
            </button>
            {showRelayConfig && (
              <div className="space-y-1.5 pt-1">
                <input
                  value={relayUrlInput}
                  onChange={(e) => setRelayUrlInput(e.target.value)}
                  placeholder="https://your-vellum-relay.onrender.com"
                  className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] font-mono-num text-[11.5px]"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSaveRelayUrl}
                    className="px-3 py-1 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] font-medium cursor-pointer"
                  >
                    {relaySaved ? 'Saved!' : 'Save Relay URL'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRelayBaseUrl('');
                      setRelayUrlInput('');
                      setRelaySaved(true);
                      setTimeout(() => setRelaySaved(false), 1400);
                    }}
                    className="px-3 py-1 rounded-full border border-[var(--line-strong)] text-[11px] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    Reset to Local
                  </button>
                </div>
              </div>
            )}
          </div>

          <p className="text-[11px] text-[var(--ink-muted)] leading-snug">
            Local mode syncs over Wi-Fi/LAN. For friends at work or online play, paste a deployed <code className="font-mono-num">relay-server.mjs</code> URL above (or use a Cloudflare Tunnel) and share the Invite Link. See <code className="font-mono-num">SHARE_WITH_FRIENDS.md</code>.
          </p>
        </div>
      </div>,
      document.body
    );

  // Keep host session rules synced when creator adjusts settings in the Lobby
  useEffect(() => {
    if (mode !== 'pvp' || !sessionId || inCombatMode || preBattle) return;
    if (pvpGame?.hostId && pvpGame.hostId !== localPlayerId) return;
    const lifeNum =
      startingLifeOverride === 'auto'
        ? deck?.format === 'Commander'
          ? 40
          : 20
        : Number(startingLifeOverride);
    savePvpRules(
      sessionId,
      {
        format: deck?.format || 'Commander',
        startingLife: lifeNum,
        maxPlayers,
        strictRules,
        casterOn,
        arenaTheme,
        creatorName: playerName || 'Host',
      },
      localPlayerId
    );
  }, [mode, sessionId, inCombatMode, preBattle, deck?.format, startingLifeOverride, maxPlayers, strictRules, casterOn, arenaTheme, playerName, localPlayerId, pvpGame?.hostId]);

  const preBattleModalNode =
    preBattle &&
    createPortal(
      <div
        className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/65 backdrop-blur-[4px]"
        role="dialog"
        aria-modal="true"
        aria-label="Choose Deck & Session Rules"
      >
        <div
          className="animate-modal w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] overflow-hidden"
          style={{ boxShadow: 'var(--shadow-float)' }}
        >
          {/* Header */}
          <div className="px-6 pt-5 pb-4 border-b border-[var(--line)] flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[19px] font-semibold tracking-[-0.02em]">Ready for Battle</h3>
                <span className="font-mono-num text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] border border-[var(--line-strong)] tracking-[0.06em]">
                  {preBattle.sessionId}
                </span>
              </div>
              <p className="text-[12.5px] text-[var(--ink-muted)] mt-0.5">
                Hosted by <strong className="text-[var(--ink)]">{preBattle.hostName}</strong> — select your deck to enter.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setBattleCountdown(null);
                setPreBattle(null);
              }}
              className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
            {/* Session Rules set by Creator (explicitly excludes Deck Bracket) */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 p-4 space-y-2.5">
              <div className="font-mono-num text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                Session Rules (Set by Host)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-[12px]">
                <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)]">
                  <div className="text-[10px] font-mono-num uppercase text-[var(--ink-muted)]">Pod Size</div>
                  <div className="font-mono-num font-semibold text-[var(--ink)] mt-0.5">
                    {preBattle.rules?.maxPlayers || 2} Players
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)]">
                  <div className="text-[10px] font-mono-num uppercase text-[var(--ink-muted)]">Format</div>
                  <div className="font-semibold text-[var(--ink)] mt-0.5">{preBattle.rules?.format || 'Commander'}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)]">
                  <div className="text-[10px] font-mono-num uppercase text-[var(--ink-muted)]">Starting Life</div>
                  <div className="font-mono-num font-semibold text-[var(--ink)] mt-0.5">
                    {preBattle.rules?.startingLife || 40} HP
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)]">
                  <div className="text-[10px] font-mono-num uppercase text-[var(--ink-muted)]">Mana Rules</div>
                  <div className="font-semibold text-[var(--ink)] mt-0.5">
                    {preBattle.rules?.strictRules !== false ? 'Strict Mana' : 'Free Play'}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)]">
                  <div className="text-[10px] font-mono-num uppercase text-[var(--ink-muted)]">Arena Style</div>
                  <div className="font-semibold text-[var(--ink)] mt-0.5">
                    {preBattle.rules?.arenaTheme === 'light' ? 'Light Mat' : 'Matte Charcoal'}
                  </div>
                </div>
              </div>
            </div>

            {/* Deck Selection Grid OR 3-Second Countdown */}
            {battleCountdown !== null ? (
              <div className="py-10 text-center space-y-3">
                <div className="w-20 h-20 rounded-full mx-auto bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center font-mono-num text-[38px] font-bold animate-pulse">
                  {battleCountdown}
                </div>
                <div className="text-[16px] font-semibold">
                  Entering Battle Stage in {battleCountdown}…
                </div>
                <p className="text-[12.5px] text-[var(--ink-muted)]">
                  Deck: <strong className="text-[var(--ink)]">{decks.find((d) => d.id === preBattle.selectedDeckId)?.name || deck?.name}</strong>
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="font-mono-num text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                  Select Your Deck ({decks.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {decks.map((d) => {
                    const selected = d.id === preBattle.selectedDeckId;
                    const cover = getCard(d.coverCard || d.commander || d.cards[0]?.name);
                    const mainCount = d.cards
                      .filter((c) => c.board !== 'sideboard')
                      .reduce((s, c) => s + (c.qty || 1), 0);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setPreBattle((prev) => ({ ...prev, selectedDeckId: d.id }))}
                        className={`group text-left rounded-xl border overflow-hidden transition-all cursor-pointer ${
                          selected
                            ? 'border-[var(--ink)] ring-2 ring-[var(--ink)]/25'
                            : 'border-[var(--line)] hover:border-[var(--line-strong)]'
                        }`}
                      >
                        <div className="relative aspect-[16/8] overflow-hidden">
                          <CardArtwork card={cover} variant="art_crop" className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]" />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                          <div className="absolute top-2 left-2 flex items-center gap-1.5">
                            <span className="font-mono-num text-[9px] uppercase tracking-[0.08em] px-1.5 py-0.5 rounded-full bg-black/60 text-white">
                              {d.format}
                            </span>
                            <span className="font-mono-num text-[9px] px-1.5 py-0.5 rounded-full bg-black/60 text-white/90">
                              {mainCount} cards
                            </span>
                          </div>
                          <div className="absolute top-2 right-2">
                            <ColorIdentityPips colors={d.colors} size="xs" />
                          </div>
                          {selected && (
                            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white text-[#15171a] font-mono-num text-[9.5px] font-semibold">
                              <Check className="w-3 h-3" />
                              Selected
                            </span>
                          )}
                          <div className="absolute bottom-2 left-2.5 right-20 text-white">
                            <div className="text-[14.5px] font-semibold truncate">{d.name}</div>
                            <div className="text-[10.5px] text-white/75 truncate">
                              {d.commander ? `Cmdr: ${d.commander}` : d.subtitle}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-6 py-3.5 border-t border-[var(--line)] bg-[var(--bg)]/45 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                if (battleCountdown !== null) {
                  setBattleCountdown(null);
                } else {
                  setPreBattle(null);
                }
              }}
              className="px-4 py-2 rounded-full text-[13px] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              {battleCountdown !== null ? 'Cancel Countdown' : 'Back'}
            </button>
            {battleCountdown === null && (
              <button
                type="button"
                onClick={handleConfirmPreBattle}
                disabled={!preBattle.selectedDeckId}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-semibold hover:opacity-90 disabled:opacity-45 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Confirm Deck & Enter
              </button>
            )}
          </div>
        </div>
      </div>,
      document.body
    );

  // === PLAYTEST LOBBY (Pre-Game Configuration) ===
  if (!inCombatMode) {
    const resolvedLifeLabel =
      startingLifeOverride === 'auto'
        ? `Auto (${deck?.format === 'Commander' ? 40 : 20} HP)`
        : `${startingLifeOverride} HP`;

    return (
      <div className="animate-view space-y-6 pb-12">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-5">
          <div>
            <h1 className="text-[32px] md:text-[36px] font-semibold tracking-[-0.03em] leading-[1.08]">
              Playtest Lobby
            </h1>
            <p className="text-[14px] text-[var(--ink-secondary)] mt-1.5">
              Choose your deck, opponent, Commander bracket, and table settings before entering Combat Mode.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPvpModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
            >
              {sessionId ? (
                <span className={`w-2 h-2 rounded-full ${pvpOpponent ? 'bg-[var(--positive)]' : 'bg-[var(--warning)] animate-pulse'}`} />
              ) : (
                <Wifi className="w-4 h-4 text-[var(--ink-secondary)]" />
              )}
              {sessionId ? `Session: ${sessionId}` : 'Connect to Session'}
            </button>
            <button
              onClick={handleLaunchCombat}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13.5px] font-medium hover:opacity-90 transition-opacity cursor-pointer nav-pill-active"
            >
              <Play className="w-4 h-4 fill-current" />
              Enter Combat Mode
            </button>
          </div>
        </div>
        {pvpModalNode}
        {preBattleModalNode}

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Your Deck Picker */}
          <div className="xl:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold tracking-[-0.01em]">1. Select Your Deck</h2>
              <span className="font-mono-num text-[11.5px] text-[var(--ink-muted)]">
                {decks.length} available
              </span>
            </div>

            {deck?.id && playtestStats[deck.id]?.games > 0 && (() => {
              const st = playtestStats[deck.id];
              const wr = Math.round((st.wins / Math.max(1, st.games)) * 100);
              return (
                <div className="flex flex-wrap items-center gap-3 px-3.5 py-2 rounded-xl border border-[var(--line)] bg-[var(--surface)]/80 text-[11.5px]">
                  <span className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    {deck.name} Stats
                  </span>
                  <span className="font-mono-num"><strong>{st.games}</strong> games</span>
                  <span className="font-mono-num text-[var(--positive)]"><strong>{st.wins}W</strong></span>
                  <span className="font-mono-num text-[var(--danger)]"><strong>{st.losses}L</strong></span>
                  <span className="font-mono-num"><strong>{wr}%</strong> win rate</span>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {decks.map((d) => {
                const selected = d.id === deck?.id;
                const cover = getCard(d.coverCard || d.commander || d.cards[0]?.name);
                const mainCount = d.cards
                  .filter((c) => c.board !== 'sideboard')
                  .reduce((s, c) => s + (c.qty || 1), 0);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onSelectDeck(d.id)}
                    className={`group text-left rounded-2xl border overflow-hidden transition-all cursor-pointer ${
                      selected
                        ? 'border-[var(--ink)] ring-2 ring-[var(--ink)]/20 bg-[var(--surface)]'
                        : 'border-[var(--line)] bg-[var(--surface)] hover:border-[var(--line-strong)]'
                    }`}
                  >
                    <div className="relative aspect-[16/8] overflow-hidden">
                      <CardArtwork card={cover} variant="art_crop" className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/82 via-black/30 to-transparent" />
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                        <span className="font-mono-num text-[9.5px] uppercase tracking-[0.08em] px-2 py-0.5 rounded-full bg-black/60 text-white backdrop-blur-sm">
                          {d.format}
                        </span>
                        <span className="font-mono-num text-[9.5px] px-2 py-0.5 rounded-full bg-black/60 text-white/90 backdrop-blur-sm">
                          {mainCount} cards
                        </span>
                      </div>
                      <div className="absolute top-2.5 right-2.5">
                        <ColorIdentityPips colors={d.colors} size="xs" />
                      </div>
                      {selected && (
                        <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white text-[#15171a] font-mono-num text-[10px] font-semibold">
                          <Check className="w-3 h-3" />
                          Selected
                        </span>
                      )}
                      <div className="absolute bottom-2.5 left-3 right-20 text-white">
                        <div className="text-[16px] font-semibold tracking-[-0.02em] truncate">
                          {d.name}
                        </div>
                        <div className="text-[11px] text-white/75 truncate">
                          {d.commander ? `Cmdr: ${d.commander}` : d.subtitle}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Opponent Mode & Bracket Selector */}
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold tracking-[-0.01em]">2. Opponent & Bracket</h2>
                <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5 text-[12px]">
                  {[
                    ['bot', Bot, 'vs Bot'],
                    ['pvp', Users, 'PvP Session'],
                    ['solo', User, 'Solo'],
                  ].map(([id, Icon, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMode(id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-medium cursor-pointer transition-colors ${
                        mode === id ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs' : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {mode === 'bot' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-[11.5px] font-medium text-[var(--ink-secondary)] mb-1.5">
                      Opponent Deck
                    </label>
                    <select
                      value={botDeckId}
                      onChange={(e) => setBotDeckId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] text-[13px] cursor-pointer"
                    >
                      <optgroup label="Bot Archetypes">
                        {BOT_PRESETS.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.format}) — {b.description}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Your Saved Decks (Mirror)">
                        {decks.map((d) => (
                          <option key={`lobby-mirror-${d.id}`} value={d.id}>
                            {d.name} ({d.format})
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[11.5px] font-medium text-[var(--ink-secondary)]">
                        Bot Commander Bracket
                      </label>
                      <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                        {activeBracketObj.code} · {activeBracketObj.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                      {BOT_BRACKETS.map((b) => {
                        const active = botBracket === b.id;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setBotBracket(b.id)}
                            className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                              active
                                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                                : 'bg-[var(--bg)]/60 border-[var(--line)] hover:border-[var(--line-strong)]'
                            }`}
                          >
                            <div className="font-mono-num text-[11px] font-semibold">{b.code}</div>
                            <div className="text-[12px] font-medium mt-0.5">{b.label}</div>
                            <div className={`text-[10px] leading-snug mt-1 ${active ? 'opacity-80' : 'text-[var(--ink-muted)]'}`}>
                              {b.maxCastsPerTurn} cast{b.maxCastsPerTurn > 1 ? 's' : ''}/turn
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[12px] text-[var(--ink-muted)] mt-2">{activeBracketObj.desc}</p>
                  </div>
                </div>
              )}

              {mode === 'pvp' && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block text-[11.5px] text-[var(--ink-secondary)] mb-1">Your Display Name</label>
                    <input
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="Planeswalker"
                      className="w-full px-3.5 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[13px]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const cleanName = playerName.trim() || 'Planeswalker';
                        savePlayerName(cleanName);
                        setPlayerName(cleanName);
                        const id = generateSessionId();
                        setSessionId(id);
                        setPvpOpponent(null);
                      }}
                      className="px-4 py-2.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface-subtle)] text-[13px] font-medium hover:bg-[var(--surface-hover)] cursor-pointer"
                    >
                      {sessionId ? `New ID (Current: ${sessionId})` : 'Generate Session ID'}
                    </button>
                    <form onSubmit={handleJoinSession} className="flex gap-2">
                      <input
                        value={joinInput}
                        onChange={(e) => {
                          setJoinInput(e.target.value.toUpperCase());
                          setPvpError('');
                        }}
                        placeholder="Join ID (e.g. K7M-429)"
                        className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] font-mono-num text-[12.5px]"
                      />
                      <button
                        type="submit"
                        disabled={pvpChecking}
                        className="px-3.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium disabled:opacity-50 cursor-pointer"
                      >
                        {pvpChecking ? '…' : 'Join'}
                      </button>
                    </form>
                  </div>
                  {pvpError && (
                    <p className="text-[11.5px] text-[var(--danger)] flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {pvpError}
                    </p>
                  )}
                  {sessionId && (
                    <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-[var(--accent-soft)] border border-[var(--line-strong)] text-[12px]">
                      <span className="font-mono-num font-semibold tracking-[0.08em]">Session: {sessionId}</span>
                      <button
                        type="button"
                        onClick={handleCopySession}
                        className="inline-flex items-center gap-1 text-[11.5px] font-medium hover:underline cursor-pointer"
                      >
                        {pvpCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {pvpCopied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {mode === 'solo' && (
                <p className="text-[13px] text-[var(--ink-secondary)]">
                  Goldfish solo hands, mana curve sequencing, scrying, tokens, and Commander tax without an opponent.
                </p>
              )}
            </div>
          </div>

          {/* Right: Game Configuration Card */}
          <div className="xl:col-span-5 space-y-4">
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-4">
              <h2 className="text-[15px] font-semibold tracking-[-0.01em]">3. Game Configuration</h2>

              {/* Starting Life */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-[var(--ink-secondary)]">Pod Size (Players)</span>
                  <span className="font-mono-num text-[var(--ink-muted)]">{maxPlayers}P</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    [2, '2 Players'],
                    [3, '3 Players'],
                    [4, '4 Players'],
                  ].map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setMaxPlayers(val)}
                      className={`py-1.5 rounded-lg border font-mono-num text-[12px] cursor-pointer transition-colors ${
                        maxPlayers === val
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                          : 'bg-[var(--bg)]/60 border-[var(--line)] hover:border-[var(--line-strong)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-[var(--ink-secondary)]">Starting Life Total</span>
                  <span className="font-mono-num text-[var(--ink-muted)]">{resolvedLifeLabel}</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    ['auto', 'Auto'],
                    ['40', '40'],
                    ['30', '30'],
                    ['20', '20'],
                  ].map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setStartingLifeOverride(val)}
                      className={`py-1.5 rounded-lg border font-mono-num text-[12px] cursor-pointer transition-colors ${
                        startingLifeOverride === val
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                          : 'bg-[var(--bg)]/60 border-[var(--line)] hover:border-[var(--line-strong)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Arena Lighting (Light / Dark only) */}
              <div className="space-y-1.5">
                <span className="block text-[12px] text-[var(--ink-secondary)]">Arena Style</span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    ['light', Sun, 'Light Mat', 'Crisp daylight drafting grid'],
                    ['dark', Moon, 'Matte Charcoal', 'Soft graphite & frosted silver'],
                  ].map(([id, Icon, label, desc]) => {
                    const active = arenaTheme === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setArenaTheme(id)}
                        className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                            : 'bg-[var(--bg)]/60 border-[var(--line)] hover:border-[var(--line-strong)]'
                        }`}
                      >
                        <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                        <div>
                          <div className="text-[12.5px] font-semibold">{label}</div>
                          <div className={`text-[10.5px] ${active ? 'opacity-80' : 'text-[var(--ink-muted)]'}`}>{desc}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Rule & Assistant Toggles */}
              <div className="space-y-2 pt-2 border-t border-[var(--line)]">
                {[
                  [
                    'Strict Mana & Rules',
                    'Enforce real mana, 1 land/turn, summoning sickness & commander tax',
                    strictRules,
                    () => setStrictRules((v) => !v),
                  ],
                  [
                    'Combat Caster Voiceover',
                    'Live announcer calls out casts, attacks, blocks & removal',
                    casterOn,
                    () => {
                      const next = !casterOn;
                      setCasterOn(next);
                      if (next) announceAction(true, 'enabled');
                    },
                  ],
                  [
                    'Tactical Coach Panel',
                    'Show deck theme explanation, focus plays & counterplay tips',
                    showCoach,
                    () => setShowCoach((v) => !v),
                  ],
                ].map(([title, sub, active, toggle]) => (
                  <button
                    key={title}
                    type="button"
                    onClick={toggle}
                    className="w-full flex items-center justify-between gap-3 p-3 rounded-xl border border-[var(--line)] bg-[var(--bg)]/45 hover:border-[var(--line-strong)] text-left cursor-pointer transition-colors"
                  >
                    <div>
                      <div className="text-[12.5px] font-medium text-[var(--ink)]">{title}</div>
                      <div className="text-[11px] text-[var(--ink-muted)]">{sub}</div>
                    </div>
                    <span
                      className={`w-10 h-5.5 rounded-full relative transition-colors shrink-0 ${
                        active ? 'bg-[var(--accent)]' : 'bg-[var(--surface-subtle)] border border-[var(--line-strong)]'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full absolute top-1/2 -translate-y-1/2 transition-all ${
                          active ? 'right-0.5 bg-[var(--accent-ink)]' : 'left-0.5 bg-[var(--ink-muted)]'
                        }`}
                      />
                    </span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleLaunchCombat}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[14px] font-semibold hover:opacity-90 transition-opacity cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Enter Combat Mode
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden bg-[var(--bg)] text-[var(--ink)] select-none ${themeClass}`}
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        width: '100vw',
        height: '100dvh',
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      {/* Slim Distraction-Free Top Arena Bar */}
      <header className="h-12 shrink-0 px-3 flex items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface)] md:backdrop-blur-md z-30 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={onExit}
            className="inline-flex items-center gap-1 px-2.5 h-7 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[11.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Exit</span>
          </button>

          {/* Mode Toggle: Bot | PvP | Solo */}
          <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5 text-[11px] shrink-0">
            <button
              onClick={() => setMode('bot')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium cursor-pointer ${
                mode === 'bot' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs' : 'text-[var(--ink-muted)]'
              }`}
            >
              <Bot className="w-3 h-3" />
              Bot
            </button>
            <button
              onClick={() => {
                if (!sessionId) setShowPvpModal(true);
                setMode('pvp');
              }}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium cursor-pointer ${
                mode === 'pvp' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs' : 'text-[var(--ink-muted)]'
              }`}
            >
              <Users className="w-3 h-3" />
              PvP
            </button>
            <button
              onClick={() => setMode('solo')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium cursor-pointer ${
                mode === 'solo' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs' : 'text-[var(--ink-muted)]'
              }`}
            >
              <User className="w-3 h-3" />
              Solo
            </button>
          </div>

          <select
            value={deck?.id || ''}
            onChange={(e) => onSelectDeck(e.target.value)}
            className="hidden md:inline-flex h-7 px-2.5 rounded-full bg-[var(--surface)] border border-[var(--line)] text-[11.5px] font-medium cursor-pointer whitespace-nowrap"
          >
            {decks.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>

          {mode === 'bot' && (
            <>
              <select
                value={botDeckId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setBotDeckId(nextId);
                  const nextBot =
                    BOT_PRESETS.find((b) => b.id === nextId) ||
                    decks.find((d) => d.id === nextId) ||
                    BOT_PRESETS[0];
                  startNewGame(deck, 0, nextBot);
                }}
                className="hidden sm:inline-flex h-7 px-2.5 rounded-full bg-[var(--surface)] border border-[var(--line)] text-[11.5px] cursor-pointer whitespace-nowrap"
              >
                <optgroup label="Bot Archetypes">
                  {BOT_PRESETS.map((b) => (
                    <option key={b.id} value={b.id}>vs {b.name}</option>
                  ))}
                </optgroup>
                <optgroup label="Your Decks">
                  {decks.map((d) => (
                    <option key={`mirror-${d.id}`} value={d.id}>vs {d.name}</option>
                  ))}
                </optgroup>
              </select>

              {/* Commander Bracket Selector */}
              <select
                value={botBracket}
                onChange={(e) => {
                  const lvl = parseInt(e.target.value, 10);
                  setBotBracket(lvl);
                  const b = BOT_BRACKETS.find((x) => x.id === lvl);
                  appendLog(`Bot power adjusted to ${b.code} · ${b.label}`);
                }}
                className="h-7 px-2 rounded-full bg-[var(--accent-soft)] border border-[var(--line-strong)] text-[11px] font-mono-num font-semibold text-[var(--ink)] cursor-pointer whitespace-nowrap"
                title={activeBracketObj.desc}
              >
                {BOT_BRACKETS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} · {b.label}
                  </option>
                ))}
              </select>
            </>
          )}

          {mode === 'pvp' && (
            <button
              onClick={() => setShowPvpModal(true)}
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[11px] font-mono-num cursor-pointer"
              title="Manage PvP Session ID"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${pvpOpponent ? 'bg-[var(--positive)]' : 'bg-[var(--warning)] animate-pulse'}`} />
              {sessionId || 'Connect'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Ambient Lighting Switcher (Light | Dark) */}
          <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5">
            {[
              ['light', Sun, 'Light arena'],
              ['dark', Moon, 'Dark arena'],
            ].map(([id, Icon, label]) => (
              <button
                key={id}
                onClick={() => setArenaTheme(id)}
                className={`p-1 rounded-full cursor-pointer transition-colors ${
                  arenaTheme === id
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
                title={label}
                aria-label={label}
              >
                <Icon className="w-3 h-3" />
              </button>
            ))}
          </div>

          {/* Combat Caster Voiceover Toggle + Voice Studio Settings */}
          <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
            <button
              onClick={() => {
                const next = !casterOn;
                setCasterOn(next);
                if (next) announceAction(true, 'enabled');
              }}
              className={`inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium cursor-pointer transition-colors ${
                casterOn
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
              title={casterOn ? 'Disable Combat Caster voiceover' : 'Enable Combat Caster voiceover'}
            >
              {casterOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="hidden xl:inline">Caster</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCasterCfg(getCasterConfig());
                setCasterTestErr('');
                setShowCasterMenu((v) => !v);
              }}
              className={`h-7 px-1.5 border-l border-[var(--line)] cursor-pointer transition-colors ${
                showCasterMenu
                  ? 'bg-[var(--accent-soft)] text-[var(--ink)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
              title="Caster Voice Presets & Sentiment Engine"
              aria-label="Caster Voice Settings"
            >
              <SlidersHorizontal className="w-3 h-3" />
            </button>
          </div>

          {/* Tactical Coach Toggle */}
          <button
            onClick={() => setShowCoach((v) => !v)}
            className={`inline-flex items-center gap-1 h-7 px-2 rounded-full border text-[11px] font-medium cursor-pointer ${
              showCoach
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink-secondary)]'
            }`}
            title="Deck Theme & Tactical Suggestions"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Coach</span>
          </button>

          <button
            onClick={() => setStrictRules((r) => !r)}
            className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-full border text-[11px] font-medium whitespace-nowrap cursor-pointer ${
              strictRules
                ? 'bg-[var(--accent-soft)] border-[var(--line-strong)] text-[var(--ink)]'
                : 'border-[var(--warning)]/60 bg-[var(--warning-soft)] text-[var(--warning)]'
            }`}
            title={strictRules ? 'Strict Rules ON — 1 land/turn, mana costs enforced (click for Free Play)' : 'Free Play ON — no land or mana restrictions (click for Strict Rules)'}
          >
            {strictRules ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            <span>{strictRules ? 'Strict' : 'Free'}</span>
          </button>

          <button
            onClick={handleMulligan}
            className="h-7 px-2 rounded-full border border-[var(--line)] bg-[var(--surface)] text-[11px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Mull
          </button>

          {/* Modern Minimalist Turn Timer Pill */}
          <button
            type="button"
            onClick={() => setShowTimerMenu((v) => !v)}
            className={`inline-flex items-center gap-1.5 h-7 px-2 rounded-full border font-mono-num text-[11px] font-medium cursor-pointer transition-colors ${
              timerLimitSec === 0
                ? 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink-muted)]'
                : timeLeftSec === 0
                ? 'border-[var(--danger)]/70 bg-[var(--danger-soft)] text-[var(--danger)] animate-pulse'
                : timeLeftSec <= 5
                ? 'border-[var(--danger)]/60 bg-[var(--danger-soft)] text-[var(--danger)]'
                : timeLeftSec <= 10
                ? 'border-[var(--warning)]/60 bg-[var(--warning-soft)] text-[var(--warning)]'
                : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)]'
            }`}
            title="Turn timer settings (Off / 30s / 1m / 2m)"
          >
            {timerLimitSec > 0 ? (
              <svg viewBox="0 0 20 20" className="w-3.5 h-3.5 -rotate-90 shrink-0" aria-hidden="true">
                <circle
                  cx="10"
                  cy="10"
                  r="7.5"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.22"
                  strokeWidth="2.2"
                />
                <circle
                  cx="10"
                  cy="10"
                  r="7.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 7.5}
                  strokeDashoffset={
                    (1 - Math.max(0, Math.min(1, timeLeftSec / timerLimitSec))) * 2 * Math.PI * 7.5
                  }
                  style={{ transition: 'stroke-dashoffset 0.8s linear' }}
                />
              </svg>
            ) : (
              <Clock className="w-3 h-3" />
            )}
            <span>
              {timerLimitSec === 0
                ? 'Timer'
                : timerPaused
                ? `${formatTimer(timeLeftSec)} ❚❚`
                : formatTimer(timeLeftSec)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => (showTokensMenu ? closeTokenMenu() : openTokenMenu(null))}
            className={`inline-flex items-center gap-1 h-7 px-2 rounded-full border text-[11px] font-medium cursor-pointer transition-colors ${
              showTokensMenu
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]'
            }`}
            title="Spawn Tokens"
            aria-label="Spawn Tokens"
          >
            <Sparkles className="w-3 h-3" />
            <span className="hidden xl:inline">Tokens</span>
          </button>

          <button
            onClick={() => {
              startNewGame(deck, 0, botDeck);
              if (mode === 'pvp' && sessionId) {
                sendPvpAction(sessionId, localPlayerId, 'reset_game').then((r) => {
                  if (r?.game) {
                    prevPvpSeqRef.current = r.game.seq || prevPvpSeqRef.current;
                    prevPvpActiveRef.current = r.game.activePlayerId;
                    setPvpGame(r.game);
                    setTurn(r.game.turn);
                  }
                });
              }
            }}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[11px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
            title="Reset Game (Turn 1, new 7-card hands)"
          >
            <Shuffle className="w-3 h-3" />
            <span className="hidden sm:inline">Reset</span>
          </button>

          <button
            onClick={() => setShowLog((v) => !v)}
            className={`inline-flex items-center gap-1 h-7 px-2 rounded-full border text-[11px] font-medium cursor-pointer ${
              showLog
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink-secondary)]'
            }`}
            title="Action Log"
          >
            <ScrollText className="w-3 h-3" />
          </button>
        </div>
      </header>

      {/* Main Arena + Docked Optional Coach / Log Columns */}
      <div className="flex-1 min-h-0 flex flex-row overflow-hidden">
        {/* Docked Tactical Coach Column (optional) */}
        {showCoach && (
          <aside className="hidden lg:flex w-[268px] shrink-0 border-r border-[var(--line)] bg-[var(--surface)]/94 backdrop-blur-md p-3.5 flex-col gap-3 overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
              <span className="text-[12.5px] font-semibold inline-flex items-center gap-1.5">
                <Lightbulb className="w-3.5 h-3.5 text-[var(--warning)]" />
                Tactical Coach
              </span>
              <button onClick={() => setShowCoach(false)} className="p-1 rounded hover:bg-[var(--surface-subtle)] cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {coach.situationLabel && (
              <div
                className={`px-2.5 py-1 rounded-lg border font-mono-num text-[9.5px] font-bold uppercase tracking-[0.07em] ${
                  coach.situationTone === 'danger'
                    ? 'border-[var(--danger)]/55 bg-[var(--danger-soft)] text-[var(--danger)]'
                    : coach.situationTone === 'warning'
                    ? 'border-[var(--warning)]/55 bg-[var(--warning-soft)] text-[var(--warning)]'
                    : coach.situationTone === 'positive'
                    ? 'border-[var(--positive)]/55 bg-[var(--positive-soft)] text-[var(--positive)]'
                    : 'border-[var(--line-strong)] bg-[var(--bg)]/70 text-[var(--ink-secondary)]'
                }`}
              >
                {coach.situationLabel}
              </div>
            )}

            <div className="space-y-1 p-2.5 rounded-xl bg-[var(--bg)]/60 border border-[var(--line)]">
              <div className="font-mono-num text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Deck Theme
              </div>
              <div className="text-[13px] font-semibold text-[var(--ink)]">{coach.themeTitle}</div>
              <p className="text-[11.5px] text-[var(--ink-secondary)] leading-relaxed">
                {coach.themeSummary}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="font-mono-num text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Focus Plays
              </div>
              {coach.focusPlays.map((tip, i) => (
                <div key={i} className="text-[11.5px] leading-snug text-[var(--ink-secondary)] pl-2 border-l-2 border-[var(--positive)]/70">
                  {tip}
                </div>
              ))}
            </div>

            {mode !== 'solo' && (
              <div className="space-y-1.5">
                <div className="font-mono-num text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  Counterplay vs Opponent
                </div>
                {coach.botCounters.map((tip, i) => (
                  <div key={i} className="text-[11.5px] leading-snug text-[var(--ink-secondary)] pl-2 border-l-2 border-[var(--warning)]/80">
                    {tip}
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}

        <div className="flex-1 min-w-0 min-h-0 flex flex-col playmat-surface">
          {/* === OPPONENT POD MINI-PLAYMAT SWITCHER (3P / 4P pods) === */}
          {mode !== 'solo' && allOpponents.length > 1 && (
            <div className="shrink-0 flex items-center gap-2 px-3 sm:px-5 py-1 border-b border-[var(--line)]/65 overflow-x-auto no-scrollbar">
              <span className="font-mono-num text-[9px] uppercase tracking-[0.12em] text-[var(--ink-muted)] shrink-0 mr-0.5">
                Pod ({allOpponents.length + 1}P)
              </span>
              {allOpponents.map((pod) => {
                const isFocused = focusedOpp?.id === pod.id;
                const isOnTurn = activeTurnOppId === pod.id;
                const isTargeted = targetOppId === pod.id;
                const podBf = pod.state?.battlefield || [];
                const podLands = podBf.filter((c) => isItemLand(c));
                const podCreatures = podBf.filter(
                  (c) => !isItemLand(c) && classifyBattlefieldZone(c, getCard(c.name)) === 'top'
                );
                const podOther = podBf.filter(
                  (c) => !isItemLand(c) && classifyBattlefieldZone(c, getCard(c.name)) !== 'top'
                );
                const cmdrCard = pod.state?.commandZone?.[0] || podCreatures.find((c) => c.fromCmdr) || null;
                const miniMat = getPlaymatTheme(pod.colors);
                return (
                  <button
                    key={pod.id}
                    type="button"
                    onClick={() => {
                      setFocusedOppId(pod.id);
                      setTargetOppId(pod.id);
                    }}
                    title={`Click to swap ${pod.shortName}'s playmat into the top opponent view`}
                    className={`relative shrink-0 w-[166px] sm:w-[190px] rounded-xl border px-2 py-1.5 text-left cursor-pointer transition-all ${
                      isOnTurn
                        ? 'pod-card-on-turn bg-[var(--surface)]'
                        : isFocused
                        ? 'border-[var(--ink)] bg-[var(--accent-soft)] ring-1 ring-[var(--ink)]/35'
                        : 'border-[var(--line-strong)] bg-[var(--surface)]/80 hover:border-[var(--ink)]/70'
                    }`}
                    style={{
                      backgroundImage: `radial-gradient(ellipse 80% 70% at 80% 75%, ${miniMat.c1}, transparent 75%)`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <span className="inline-flex items-center gap-1 min-w-0">
                        {mode === 'pvp' ? (
                          <Wifi className="w-2.5 h-2.5 text-[var(--positive)] shrink-0" />
                        ) : (
                          <Bot className="w-2.5 h-2.5 text-[var(--ink-muted)] shrink-0" />
                        )}
                        <span className="text-[11px] font-semibold text-[var(--ink)] truncate">
                          {pod.shortName}
                        </span>
                      </span>
                      <span className="font-mono-num text-[10.5px] font-bold text-[var(--ink)] shrink-0">
                        {pod.state?.life ?? 40}
                      </span>
                    </div>

                    {/* Mini playmat snapshot preview */}
                    <div className="flex items-center justify-between gap-1.5 rounded-lg border border-dashed border-[var(--line-strong)]/60 bg-[var(--bg)]/55 px-1.5 py-1 min-h-[34px]">
                      <div className="flex items-center gap-1 min-w-0 overflow-hidden">
                        {cmdrCard && (
                          <div className="w-[18px] h-[25px] rounded-[2px] overflow-hidden border border-[#d8a962]/70 shrink-0">
                            <CardArtwork card={getCard(cmdrCard.name)} variant="thumb" className="w-full h-full" />
                          </div>
                        )}
                        {podCreatures.slice(0, cmdrCard ? 2 : 3).map((c) => (
                          <div key={c.uid} className="w-[16px] h-[22px] rounded-[2px] overflow-hidden border border-[var(--line-strong)] shrink-0 opacity-90">
                            <CardArtwork card={getCard(c.name)} variant="thumb" className="w-full h-full" />
                          </div>
                        ))}
                        {!cmdrCard && podCreatures.length === 0 && (
                          <span className="font-mono-num text-[8px] text-[var(--ink-muted)]/75">
                            Empty mat
                          </span>
                        )}
                      </div>
                      <span className="font-mono-num text-[8.5px] text-[var(--ink-secondary)] shrink-0 text-right leading-tight">
                        H{pod.handCount} · L{podLands.length}
                        <br />
                        C{podCreatures.length} · P{podOther.length}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1 mt-1">
                      <span className="inline-flex items-center gap-1">
                        {isOnTurn && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#10b981] text-[#052e16] font-mono-num text-[7.5px] font-bold uppercase tracking-[0.06em]">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#052e16] animate-pulse" />
                            {botThinkingId === pod.id ? 'Thinking…' : 'On Turn'}
                          </span>
                        )}
                        {isFocused && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[var(--ink)] text-[var(--bg)] font-mono-num text-[7.5px] font-bold uppercase tracking-[0.05em]">
                            Viewing
                          </span>
                        )}
                      </span>
                      {isTargeted && !isFocused && (
                        <span className="font-mono-num text-[7.5px] font-bold uppercase text-[#cf6d66]">
                          Target
                        </span>
                      )}
                      {!isFocused && !isOnTurn && (
                        <span className="font-mono-num text-[7.5px] text-[var(--ink-muted)]">
                          Tap to swap
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* === OPPONENT HALF (BOT or LIVE PVP) === */}
          {mode !== 'solo' && (
            <section className="flex-[1.2] min-h-[214px] flex flex-col px-3 sm:px-5 pt-1 pb-1">
              {/* Simulated Opponent Hand Fan */}
              <div className="shrink-0 flex flex-wrap items-center justify-center gap-2 pb-1.5">
                {isViewingNonTurnOpp && activeTurnOppObj && (
                  <button
                    type="button"
                    onClick={() => {
                      setFocusedOppId(activeTurnOppObj.id);
                      setTargetOppId(activeTurnOppObj.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[#34d399] bg-[#10b981]/18 text-[#6ee7b7] font-mono-num text-[9.5px] font-semibold cursor-pointer"
                    title="Jump back to the opponent whose turn it is"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#34d399] animate-pulse" />
                    {activeTurnOppObj.shortName} is on turn · View
                  </button>
                )}
                <div className="flex items-center gap-1.5 mr-1">
                  {mode === 'pvp' ? (
                    <Wifi className={`w-3.5 h-3.5 ${focusedOpp || pvpOpponent ? 'text-[var(--positive)]' : 'text-[var(--warning)]'}`} />
                  ) : (
                    <Bot className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                  )}
                  <span className="text-[11.5px] font-medium text-[var(--ink-secondary)] truncate max-w-[180px]">
                    {oppLabel}
                  </span>
                  {mode === 'bot' && (
                    <span className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--ink)]">
                      {activeBracketObj.code}
                    </span>
                  )}
                  <span className="font-mono-num text-[10.5px] px-1.5 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)]">
                    Hand {oppHandCount}
                  </span>
                </div>

                <div className="flex items-center -space-x-3">
                  {Array.from({ length: oppHandCount }).map((_, idx) => {
                    const cardItem = mode === 'bot' ? (focusedOpp?.state?.hand || bot.hand)[idx] : null;
                    return mode === 'bot' && revealBotHand && cardItem ? (
                      <div
                        key={cardItem.uid}
                        onMouseEnter={(e) => showHover(e, cardItem.name)}
                        onMouseMove={moveHover}
                        onMouseLeave={hideHover}
                        className="w-[42px] h-[58px] rounded-[5px] overflow-hidden border border-[var(--line-strong)] hover:-translate-y-1 hover:scale-110 hover:z-20 hover:ring-2 hover:ring-[#e0d2b5]/85 transition-all relative cursor-pointer"
                      >
                        <CardArtwork card={getCard(cardItem.name)} variant="thumb" className="w-full h-full" />
                      </div>
                    ) : (
                      <CardBack key={`opp-h-${idx}`} className="w-[30px] h-[42px]" />
                    );
                  })}
                </div>

                {mode === 'bot' && (
                  <button
                    type="button"
                    onClick={() => setRevealBotHand((v) => !v)}
                    className="ml-1 p-1 rounded-full border border-[var(--line)] bg-[var(--surface)]/75 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                    title={revealBotHand ? 'Hide bot hand' : 'Reveal bot hand'}
                  >
                    {revealBotHand ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </button>
                )}
              </div>

              {/* Opponent Board: Stitched MTG Playmat + Enchantments Rail + Lands / Artifacts / Frontline + Zone Rail */}
              <div
                className="mtg-playmat-zone flex-1 min-h-0 flex gap-3 px-2.5 py-1.5"
                style={{
                  backgroundImage: `radial-gradient(ellipse 68% 65% at 50% 60%, ${oppMatTheme.c1}, transparent 72%), radial-gradient(ellipse 52% 48% at 15% 20%, ${oppMatTheme.c2}, transparent 68%)`,
                }}
              >
                <PlaymatWatermark color={oppMatTheme.stroke} mirrored />
                <span className="pointer-events-none select-none absolute top-1.5 right-[130px] font-mono-num text-[7.5px] uppercase tracking-[0.2em] text-[var(--ink-muted)]/45 z-[1]">
                  {oppMatTheme.name} · Opponent Mat
                </span>
                {/* Enchantments Guide Box (proportional side zone, always visible on sm+) */}
                <div
                  className={`relative z-[1] ${
                    oppEnchantments.length > 0 ? 'flex' : 'hidden sm:flex'
                  } flex-col items-center gap-1 w-[92px] sm:w-[106px] lg:w-[118px] 2xl:w-[138px] shrink-0 rounded-lg border border-dashed border-[var(--line-strong)]/40 bg-[var(--bg)]/22 px-1.5 py-1 overflow-y-auto no-scrollbar`}
                >
                  <span className="font-mono-num text-[8px] uppercase tracking-[0.12em] text-[var(--ink-muted)]/85 shrink-0 text-center leading-tight">
                    Enchantments ({oppEnchantments.length})
                  </span>
                  {oppEnchantments.length === 0 ? (
                    <span className="flex-1 flex items-center justify-center text-[8.5px] font-mono-num text-[var(--ink-muted)]/48 text-center leading-snug px-1">
                      Auras · Sagas · Global
                    </span>
                  ) : (
                    oppEnchantments.map((item) => {
                      const card = getCard(item.name);
                      return (
                        <div
                          key={item.uid}
                          onMouseEnter={(e) => showHover(e, item.name)}
                          onMouseMove={moveHover}
                          onMouseLeave={hideHover}
                          className={`group relative w-full max-w-[92px] aspect-[63/88] rounded-[6px] overflow-hidden shrink-0 cursor-pointer border border-[#7b5ea7]/45 transition-all duration-150 hover:scale-[1.08] hover:z-20 hover:ring-2 hover:ring-[#e0d2b5]/90 ${
                            item.phasedOut ? 'opacity-30 grayscale border-dashed border-[#6f8fa8]' : ''
                          }`}
                          style={{ boxShadow: 'var(--shadow-card)' }}
                        >
                          <CardArtwork card={card} className="w-full h-full" />
                          {mode === 'bot' && (
                            <div
                              className="absolute top-1 right-1 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button onClick={() => handleMoveCardZone('bot', item, 'battlefield', 'graveyard')} className="p-0.5 rounded bg-black/75 text-white cursor-pointer" title="Destroy">
                                <Skull className="w-2.5 h-2.5" />
                              </button>
                              <button onClick={() => handleMoveCardZone('bot', item, 'battlefield', 'exile')} className="p-0.5 rounded bg-black/75 text-white cursor-pointer" title="Exile">
                                <Ban className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="relative z-[1] flex-1 min-w-0 min-h-0 flex flex-col gap-1 overflow-y-auto no-scrollbar">
                  {/* Opponent Back Row: Lands (~25%) */}
                  <div className="flex-1 min-h-[76px] xl:min-h-[88px] flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-lg border border-dashed border-[var(--line-strong)]/38 bg-[var(--bg)]/18 px-2 py-1">
                    <span className="font-mono-num text-[8px] uppercase tracking-[0.12em] text-[var(--ink-muted)]/85 w-[64px] shrink-0 leading-tight">
                      Lands
                      <span className="block text-[9.5px] font-semibold text-[var(--ink-secondary)]">
                        {oppLands.length}
                      </span>
                    </span>
                    {oppLands.length === 0 ? (
                      <span className="text-[9.5px] font-mono-num text-[var(--ink-muted)]/42">
                        Mana sources
                      </span>
                    ) : (
                      oppLands.map((l) => (
                        <div
                          key={l.uid}
                          onMouseEnter={(e) => showHover(e, l.name)}
                          onMouseMove={moveHover}
                          onMouseLeave={hideHover}
                          className={`w-[50px] xl:w-[60px] aspect-[63/88] rounded-[6px] overflow-hidden border border-[var(--line-strong)] shrink-0 transition-all duration-150 hover:scale-110 hover:z-20 hover:ring-2 hover:ring-[#e0d2b5]/85 cursor-pointer ${
                            l.tapped ? 'rotate-90 mx-2.5 opacity-65 hover:opacity-100' : ''
                          }`}
                        >
                          <CardArtwork card={getCard(l.name)} variant="thumb" className="w-full h-full" />
                        </div>
                      ))
                    )}
                  </div>

                  {/* Opponent Support Row: Artifacts · Spells · Tokens (~25%) */}
                  <div
                    className={`relative flex-1 ${
                      oppMiddle.length > 0 ? 'flex min-h-[76px] xl:min-h-[88px]' : 'hidden sm:flex min-h-[48px]'
                    } items-center gap-2 overflow-x-auto no-scrollbar rounded-lg border border-dashed border-[var(--line-strong)]/38 bg-[var(--bg)]/18 px-2 py-1`}
                  >
                    <span className="font-mono-num text-[7.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]/85 w-[96px] shrink-0 leading-tight">
                      Artifacts · Spells · Tokens
                      <span className="block text-[9.5px] font-semibold text-[var(--ink-secondary)]">
                        {oppMiddle.length}
                      </span>
                    </span>
                    {oppMiddle.length === 0 ? (
                      <span className="text-[9.5px] font-mono-num text-[var(--ink-muted)]/42 truncate">
                        Rocks, equipment, resolved spells & non-creature tokens
                      </span>
                    ) : (
                      oppMiddle.map((item) => {
                        const card = getCard(item.name);
                        return (
                          <div
                            key={item.uid}
                            onMouseEnter={(e) => showHover(e, item.name)}
                            onMouseMove={moveHover}
                            onMouseLeave={hideHover}
                            className={`group relative h-[66px] lg:h-[74px] 2xl:h-[88px] aspect-[63/88] rounded-[6px] overflow-hidden shrink-0 cursor-pointer transition-all duration-150 hover:z-20 hover:ring-2 hover:ring-[#e0d2b5]/90 ${
                              item.tapped ? 'rotate-90 mx-2.5 opacity-70 hover:opacity-100' : 'hover:scale-[1.1]'
                            } ${item.phasedOut ? 'opacity-30 grayscale border border-dashed border-[#6f8fa8]' : ''}`}
                            style={{ boxShadow: 'var(--shadow-card)' }}
                          >
                            <CardArtwork card={card} className="w-full h-full" />
                            {mode === 'bot' && (
                              <div
                                className="absolute top-0.5 right-0.5 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button onClick={() => handleMoveCardZone('bot', item, 'battlefield', 'graveyard')} className="p-0.5 rounded bg-black/75 text-white cursor-pointer" title="Destroy">
                                  <Skull className="w-2.5 h-2.5" />
                                </button>
                                <button onClick={() => handleMoveCardZone('bot', item, 'battlefield', 'exile')} className="p-0.5 rounded bg-black/75 text-white cursor-pointer" title="Exile">
                                  <Ban className="w-2.5 h-2.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Opponent Frontline: Creatures · Planeswalkers · Commander (~50%) */}
                  <div className="relative z-[1] flex-[2] min-h-[112px] lg:min-h-[124px] 2xl:min-h-[144px] flex items-center gap-2.5 overflow-x-auto no-scrollbar rounded-lg border border-dashed border-[var(--line-strong)]/42 bg-[var(--bg)]/22 px-2 py-1 pt-3.5">
                    <span className="pointer-events-none select-none absolute top-0.5 left-2 font-mono-num text-[7.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]/85">
                      Creatures · Planeswalkers · Commander ({oppFrontline.length})
                    </span>
                    {oppNonlands.length === 0 ? (
                      <div className="w-full text-center text-[11px] text-[var(--ink-muted)] opacity-60">
                        {mode === 'pvp' && !pvpOpponent
                          ? `Share session ID "${sessionId || '—'}" so your opponent can join`
                          : 'Creatures & planeswalkers enter here'}
                      </div>
                    ) : oppFrontline.length === 0 ? (
                      <div className="w-full text-center text-[10px] font-mono-num uppercase tracking-[0.08em] text-[var(--ink-muted)] opacity-45">
                        No creatures or planeswalkers
                      </div>
                    ) : (
                      oppFrontline.map((item) => {
                        const card = getCard(item.name);
                        const stats = isCreatureCard(card) ? getCreatureStats(card) : null;
                        const isAtk =
                          mode === 'bot'
                            ? botAttackers.some((a) => a.uid === item.uid)
                            : (pvpOpponent?.attackers || []).some((a) => a.uid === item.uid);
                        const isTarget = activeBlockTarget === item.uid && phase === 'declare_block';
                        const blkCount = (playerBlockMap[item.uid] || []).length;
                        return (
                          <div
                            key={item.uid}
                            onClick={() => phase === 'declare_block' && isAtk && setActiveBlockTarget(item.uid)}
                            onMouseEnter={(e) => showHover(e, item.name)}
                            onMouseMove={moveHover}
                            onMouseLeave={hideHover}
                            className={`group relative h-[96px] lg:h-[108px] 2xl:h-[130px] aspect-[63/88] rounded-[7px] overflow-hidden shrink-0 cursor-pointer transition-all duration-150 hover:z-20 hover:ring-2 hover:ring-[#e0d2b5]/90 ${
                              item.tapped && !isAtk
                                ? 'rotate-90 mx-4 opacity-75 hover:opacity-100 hover:scale-[1.06]'
                                : 'hover:scale-[1.07] hover:-translate-y-1'
                            } ${item.phasedOut ? 'opacity-30 grayscale border border-dashed border-[#6f8fa8]' : ''} ${
                              item.goaded ? 'ring-2 ring-[#d8a962]' : ''
                            } ${isAtk ? 'ring-2 ring-[#b43c2c] translate-y-1' : ''} ${
                              isTarget ? 'ring-2 ring-[var(--mana-u)] scale-105' : ''
                            }`}
                            style={{ boxShadow: 'var(--shadow-card)' }}
                          >
                            <CardArtwork card={card} className="w-full h-full" />
                            {item.phasedOut && (
                              <span className="absolute inset-x-0.5 top-1/2 -translate-y-1/2 text-center font-mono-num text-[7.5px] font-bold uppercase px-1 py-0.5 rounded bg-[#28405a]/95 text-[#cde4ff]">
                                PHASED
                              </span>
                            )}
                            {item.goaded && (
                              <span className="absolute top-1 left-1 font-mono-num text-[7px] font-bold uppercase px-1 py-0.5 rounded bg-[#d8a962] text-[#120f0d] leading-none shadow-sm">
                                {item.cantBlock ? 'GOAD·NB' : 'GOAD'}
                              </span>
                            )}
                            {stats && (
                              <span className="absolute bottom-1 right-1 font-mono-num text-[9px] font-semibold px-1 py-0.5 rounded bg-black/82 text-white leading-none">
                                {stats.power}/{stats.toughness}
                              </span>
                            )}
                            {item.summoningSick && stats && !stats.keywords?.includes('haste') && (
                              <span className="absolute top-1 left-1 font-mono-num text-[8.5px] px-1 rounded bg-black/75 text-white">
                                Zz
                              </span>
                            )}
                            {blkCount > 0 && (
                              <span className="absolute top-1 right-1 font-mono-num text-[8.5px] px-1.5 py-0.5 rounded-full bg-[#2864a8] text-white">
                                {blkCount} blk
                              </span>
                            )}
                            {mode === 'bot' && (
                              <div
                                className="absolute top-1 right-1 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button onClick={() => handleMoveCardZone('bot', item, 'battlefield', 'graveyard')} className="p-0.5 rounded bg-black/75 text-white cursor-pointer" title="Destroy">
                                  <Skull className="w-2.5 h-2.5" />
                                </button>
                                <button onClick={() => handleMoveCardZone('bot', item, 'battlefield', 'exile')} className="p-0.5 rounded bg-black/75 text-white cursor-pointer" title="Exile">
                                  <Ban className="w-2.5 h-2.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <ZoneRail
                  side={mode === 'pvp' ? 'pvp' : 'bot'}
                  state={oppState}
                  isCommander={oppIsCommander}
                  strictRules={strictRules}
                  getCard={getCard}
                  onOpenZone={setPeekZone}
                  onShowHover={showHover}
                  onMoveHover={moveHover}
                  onHideHover={hideHover}
                />
              </div>
            </section>
          )}

          {/* === CENTER COMBAT & TURN DIVIDER === */}
          <div className="shrink-0 px-3 sm:px-5 py-1.5 border-y border-[var(--line-strong)]/80 bg-[var(--surface)] md:backdrop-blur-md flex flex-col gap-1.5 z-20">
            {/* Row 1: Center-Stage Turn Owner Pill + 7-Stage Canonical MTG Phase Stepper */}
            {(() => {
              const isYourTurn =
                mode === 'pvp' && pvpGame
                  ? pvpGame.activePlayerId === localPlayerId
                  : mode === 'bot'
                  ? turnOwner !== 'bot' && phase !== 'declare_block'
                  : true;
              const oppShortName =
                mode === 'pvp'
                  ? (pvpOpponent?.playerName || 'Opponent').toUpperCase()
                  : (botDeck?.name || 'Bot').replace(/\s*\(Bot.*\)/i, '').toUpperCase();
              const ownerLabel = botThinkingId
                ? `${botThinkingName.toUpperCase()} IS THINKING…`
                : isYourTurn
                ? 'YOUR TURN'
                : `${oppShortName}'S TURN`;
              const activeStage =
                phase === 'declare_attack' || phase === 'declare_block' ? 'combat' : turnStage;
              const STAGES = [
                { id: 'untap', label: 'UNTAP' },
                { id: 'upkeep', label: 'UPKEEP' },
                { id: 'draw', label: 'DRAW' },
                { id: 'main1', label: 'MAIN 1' },
                { id: 'combat', label: 'COMBAT' },
                { id: 'main2', label: 'MAIN 2' },
                { id: 'end', label: 'END' },
              ];
              const activeIdx = STAGES.findIndex((x) => x.id === activeStage);
              return (
                <div className="flex items-center justify-center gap-2 sm:gap-3 overflow-x-auto no-scrollbar py-0.5">
                  <span
                    className={`shrink-0 inline-flex items-center gap-1.5 font-mono-num text-[11px] font-bold uppercase tracking-[0.1em] px-3 py-0.5 rounded-full border ${
                      isYourTurn
                        ? 'bg-[var(--positive-soft)] border-[var(--positive)]/70 text-[var(--positive)]'
                        : 'bg-[var(--warning-soft)] border-[var(--warning)]/70 text-[var(--warning)]'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isYourTurn
                          ? 'bg-[var(--positive)] shadow-[0_0_8px_var(--positive)]'
                          : 'bg-[var(--warning)] animate-pulse shadow-[0_0_8px_var(--warning)]'
                      }`}
                    />
                    {ownerLabel}
                    <span className="opacity-70">· T{turn}</span>
                  </span>

                  <div
                    className="shrink-0 inline-flex items-center rounded-full border border-[var(--line-strong)]/85 bg-[var(--bg)] p-0.5 gap-0.5"
                    role="tablist"
                    aria-label="Turn Phase Stepper"
                  >
                    {STAGES.map((st, idx) => {
                      const isActive = activeStage === st.id;
                      const isPast = activeIdx > idx;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => {
                            if (st.id === 'end') {
                              handleEndTurn();
                              return;
                            }
                            if (st.id === 'combat') {
                              if (isYourTurn && readyAttackers.length > 0 && phase === 'main') {
                                setSelectedAttackers([]);
                                setPhase('declare_attack');
                              }
                              setTurnStage('combat');
                              return;
                            }
                            if (phase === 'declare_attack') {
                              setSelectedAttackers([]);
                              setPhase('main');
                            }
                            setTurnStage(st.id);
                          }}
                          className={`px-2 py-0.5 rounded-full font-mono-num text-[9.5px] tracking-[0.06em] whitespace-nowrap transition-all cursor-pointer ${
                            isActive
                              ? isYourTurn
                                ? st.id === 'combat'
                                  ? 'bg-[#b43c2c] text-white font-bold shadow-sm'
                                  : 'bg-[var(--accent)] text-[var(--accent-ink)] font-bold shadow-sm'
                                : 'bg-[var(--warning)] text-[#141210] font-bold shadow-sm'
                              : isPast
                              ? 'text-[var(--ink-secondary)] opacity-65 hover:opacity-100'
                              : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)]'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>

                  {turnStepNotice && (
                    <span className="hidden lg:inline-flex shrink-0 items-center px-2 py-0.5 rounded-full bg-[var(--accent-soft)] border border-[var(--line-strong)] font-mono-num text-[10px] text-[var(--ink)] animate-pulse">
                      {turnStepNotice}
                    </span>
                  )}
                </div>
              );
            })()}

            {/* Row 2: Life totals, badges, combat alerts & action buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {mode !== 'solo' && (
                <div className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--bg)] px-2.5 py-0.5 font-mono-num text-[12px]">
                  {mode === 'pvp' ? <Users className="w-3 h-3 text-[var(--ink-muted)]" /> : <Bot className="w-3 h-3 text-[var(--ink-muted)]" />}
                  {mode === 'bot' && <button onClick={() => setBot((b) => ({ ...b, life: b.life - 1 }))} className="hover:text-[var(--danger)] cursor-pointer">-</button>}
                  <strong className="px-1">{oppState.life ?? 40}</strong>
                  {mode === 'bot' && <button onClick={() => setBot((b) => ({ ...b, life: b.life + 1 }))} className="hover:text-[var(--positive)] cursor-pointer">+</button>}
                </div>
              )}
              {extraDrawInfo.extraDraws > 0 && (
                <span
                  className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-[#d8a962]/20 border border-[#d8a962]/45 font-mono-num text-[10px] text-[#e0b872]"
                  title={`Extra draws each turn from: ${extraDrawInfo.sources.map((s) => `${s.name} (+${s.count})`).join(', ')}`}
                >
                  +{extraDrawInfo.extraDraws} Draw/Turn
                </span>
              )}

              <div className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--bg)] px-2.5 py-0.5 font-mono-num text-[12px]">
                <span className="text-[10px] text-[var(--ink-muted)]">You</span>
                <button onClick={() => !protectedPlayer && setPlayer((p) => ({ ...p, life: p.life - 1 }))} className="hover:text-[var(--danger)] cursor-pointer">-</button>
                <strong className="px-1">{player.life}</strong>
                <button onClick={() => !protectedPlayer && setPlayer((p) => ({ ...p, life: p.life + 1 }))} className="hover:text-[var(--positive)] cursor-pointer">+</button>
              </div>
              {protectedPlayer && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#2864a8]/25 border border-[#6f9fd4]/55 font-mono-num text-[9.5px] font-bold text-[#9bc6f5]" title="Teferi's Protection: your life total can't change & protection from everything until your next turn">
                  <Shield className="w-2.5 h-2.5" />
                  PROT
                </span>
              )}
              {extraTurnsQueued > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#d8a962]/20 border border-[#d8a962]/50 font-mono-num text-[9.5px] font-bold text-[#e0b872]" title="Queued extra turn(s) when you pass">
                  +{extraTurnsQueued} TURN
                </span>
              )}
              {player.battlefield.some((c) => c.attachedToPlayer === 'bot') && (
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#8a3a2a]/25 border border-[#cf6d66]/50 font-mono-num text-[9.5px] font-bold text-[#e8958f]" title="Opponent is enchanted by a Curse">
                  CURSED
                </span>
              )}
              {monarchOwner && (
                <button
                  type="button"
                  onClick={() => setMonarchOwner((o) => (o === 'player' ? 'bot' : 'player'))}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#d8a962]/20 border border-[#d8a962]/55 font-mono-num text-[9.5px] font-bold text-[#e0b872] cursor-pointer"
                  title="Monarch emblem (click to transfer crown)"
                >
                  👑 {monarchOwner === 'player' ? 'YOU' : 'OPP'}
                </button>
              )}
              {initiativeOwner && (
                <button
                  type="button"
                  onClick={() => setInitiativeOwner((o) => (o === 'player' ? 'bot' : 'player'))}
                  className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#2864a8]/20 border border-[#6f9fd4]/55 font-mono-num text-[9.5px] font-bold text-[#9bc6f5] cursor-pointer"
                  title="Initiative emblem (click to transfer)"
                >
                  INIT · {initiativeOwner === 'player' ? 'YOU' : 'OPP'}
                </button>
              )}
              {dayNight && (
                <button
                  type="button"
                  onClick={() => setDayNight((d) => (d === 'day' ? 'night' : 'day'))}
                  className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] border border-[var(--line-strong)] font-mono-num text-[9.5px] font-bold text-[var(--ink)] cursor-pointer"
                  title="Click to toggle Day / Night"
                >
                  {dayNight === 'day' ? 'DAY' : 'NIGHT'}
                </button>
              )}
              {ringLevel > 0 && (
                <button
                  type="button"
                  onClick={() => setRingLevel((n) => (n >= 4 ? 1 : n + 1))}
                  className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#4f465e]/40 border border-[#9a85ad]/60 font-mono-num text-[9.5px] font-bold text-[#ded9e3] cursor-pointer"
                  title="The Ring Tempts You level (click to cycle 1–4)"
                >
                  RING {ringLevel}
                </button>
              )}

              {/* Compact Commander Damage (21 lethal), Poison (10 lethal), and Storm counters */}
              {isCommander && (
                <button
                  type="button"
                  onClick={() => setCmdrDamageTaken((n) => n + 1)}
                  onContextMenu={(e) => { e.preventDefault(); setCmdrDamageTaken((n) => Math.max(0, n - 1)); }}
                  className={`hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-mono-num text-[10px] cursor-pointer ${
                    cmdrDamageTaken >= 21
                      ? 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)] font-bold animate-pulse'
                      : cmdrDamageTaken >= 14
                      ? 'border-[var(--warning)]/60 bg-[var(--warning-soft)] text-[var(--warning)]'
                      : 'border-[var(--line)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                  title="Commander damage taken (21 is lethal). Click +1, right-click -1."
                >
                  CD {cmdrDamageTaken}/21
                </button>
              )}
              <button
                type="button"
                onClick={() => setPoisonTaken((n) => n + 1)}
                onContextMenu={(e) => { e.preventDefault(); setPoisonTaken((n) => Math.max(0, n - 1)); }}
                className={`hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-mono-num text-[10px] cursor-pointer ${
                  poisonTaken >= 10
                    ? 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)] font-bold animate-pulse'
                    : poisonTaken >= 7
                    ? 'border-[var(--warning)]/60 bg-[var(--warning-soft)] text-[var(--warning)]'
                    : 'border-[var(--line)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
                title="Your Poison counters (10 is lethal). Click +1, right-click -1."
              >
                P {poisonTaken}/10
              </button>
              {mode === 'bot' && botPoison > 0 && (
                <button
                  type="button"
                  onClick={() => setBotPoison((n) => n + 1)}
                  onContextMenu={(e) => { e.preventDefault(); setBotPoison((n) => Math.max(0, n - 1)); }}
                  className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[#74ba95]/60 bg-[#74ba95]/15 text-[#74ba95] font-mono-num text-[10px] cursor-pointer"
                  title="Opponent Poison counters (10 is lethal). Click +1, right-click -1."
                >
                  Opp P {botPoison}/10
                </button>
              )}
              {spellsCastThisTurn > 0 && (
                <span
                  className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-soft)] border border-[var(--line-strong)] font-mono-num text-[10px] text-[var(--ink)]"
                  title="Spells cast this turn (Storm count)"
                >
                  <Flame className="w-2.5 h-2.5 text-[#d8a962]" />
                  {spellsCastThisTurn}
                </span>
              )}

              <span className="hidden sm:inline font-mono-num text-[11px] text-[var(--ink-muted)]">
                Mana <strong className="text-[var(--ink)]">{availableManaEstimate}</strong>
              </span>
              <span
                className={`hidden sm:inline font-mono-num text-[10px] px-2 py-0.5 rounded-full ${
                  landPlayedThisTurn
                    ? 'bg-[var(--surface-subtle)] text-[var(--ink-muted)]'
                    : 'bg-[var(--positive-soft)] text-[var(--positive)]'
                }`}
              >
                {landPlayedThisTurn ? 'Land Used' : 'Land Ready'}
              </span>
            </div>

            {(ruleAlert || phase === 'declare_block' || bottomMode > 0) && (
              <div className="flex items-center gap-2 text-[11.5px] font-medium">
                {bottomMode > 0 ? (
                  <span className="text-[var(--warning)]">
                    Mulligan: tuck {bottomMode}
                    <button onClick={() => setBottomMode(0)} className="ml-2 underline cursor-pointer">Done</button>
                  </span>
                ) : phase === 'declare_block' ? (
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--warning)] inline-flex items-center gap-1">
                      <Shield className="w-3.5 h-3.5" />
                      Block {botAttackers.length}
                    </span>
                    <button onClick={() => handleResolveBotAttack(true)} className="px-2.5 py-0.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[11px] cursor-pointer">
                      No Blocks
                    </button>
                    <button onClick={() => handleResolveBotAttack(false)} className="px-2.5 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] cursor-pointer">
                      Resolve
                    </button>
                  </div>
                ) : (
                  <span className="text-[var(--danger)] inline-flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {ruleAlert}
                  </span>
                )}
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <div className="hidden xl:flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[var(--surface-subtle)] border border-[var(--line)]">
                {['W', 'U', 'B', 'R', 'G', 'C'].map((c) => (
                  <button
                    key={c}
                    onClick={() => setManaPool((p) => ({ ...p, [c]: p[c] + 1 }))}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setManaPool((p) => ({ ...p, [c]: Math.max(0, p[c] - 1) }));
                    }}
                    className="inline-flex items-center gap-0.5 px-0.5 py-0.5 rounded-full hover:bg-[var(--surface)] cursor-pointer"
                    title={`Add ${c} mana`}
                  >
                    <ManaPip symbol={c} size="xs" />
                    {manaPool[c] > 0 && <span className="font-mono-num text-[10px] font-semibold">{manaPool[c]}</span>}
                  </button>
                ))}
                {totalMana > 0 && (
                  <button onClick={() => setManaPool({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 })} className="font-mono-num text-[9.5px] px-1 text-[var(--ink-muted)] cursor-pointer">×</button>
                )}
              </div>

              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                className="p-1.5 rounded-full border border-[var(--line)] hover:bg-[var(--surface-subtle)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                title="Undo last action (Ctrl+Z)"
                aria-label="Undo last action"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button onClick={handleUntapAll} className="p-1.5 rounded-full border border-[var(--line)] hover:bg-[var(--surface-subtle)] cursor-pointer" title="Untap all (U)">
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => setPeekZone(peekZone === 'scry' ? null : 'scry')} className="p-1.5 rounded-full border border-[var(--line)] hover:bg-[var(--surface-subtle)] cursor-pointer" title="Scry Top 3">
                <Eye className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleDraw()}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors ${
                  isTurnDrawLocked
                    ? 'border-[var(--line)] bg-[var(--surface)]/50 text-[var(--ink-muted)] opacity-70 cursor-not-allowed'
                    : strictRules && remainingTurnDraws > 0
                    ? 'border-[#d8a962]/60 bg-[#d8a962]/15 text-[#e0b872] hover:bg-[#d8a962]/25 cursor-pointer'
                    : 'border-[var(--line-strong)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] cursor-pointer'
                }`}
                title={
                  !strictRules
                    ? 'Draw a card (Free Play)'
                    : isTurnDrawLocked
                    ? `Draw for turn already used (${drawsUsedThisTurn}/${maxTurnDraws}) — next draw at Untap → Upkeep → Draw`
                    : `Draw remaining turn draw (${drawsUsedThisTurn}/${maxTurnDraws})`
                }
              >
                <Layers className="w-3 h-3" />
                {!strictRules
                  ? 'Draw'
                  : remainingTurnDraws > 0
                  ? `Draw +${remainingTurnDraws}`
                  : `Drawn ${drawsUsedThisTurn}/${maxTurnDraws}`}
              </button>

              {phase === 'main' && readyAttackers.length > 0 && (mode !== 'pvp' || !pvpGame || pvpGame.activePlayerId === localPlayerId) && (
                <button
                  onClick={() => {
                    setSelectedAttackers([]);
                    setPhase('declare_attack');
                    setTurnStage('combat');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--danger-soft)] text-[var(--danger)] border border-[var(--danger)]/30 text-[11px] font-medium cursor-pointer"
                  title="Choose which creatures attack and which stay back to block"
                >
                  <Swords className="w-3 h-3" />
                  Attack ({readyAttackers.length})
                </button>
              )}

              {phase === 'declare_attack' && (
                <div className="inline-flex items-center gap-1 flex-wrap">
                  <span className="hidden sm:inline font-mono-num text-[10px] text-[var(--warning)] mr-0.5">
                    Pick attackers:
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedAttackers(readyAttackers.map((c) => c.uid))}
                    className="px-2 py-0.5 rounded-full border border-[var(--line-strong)] text-[10.5px] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedAttackers([])}
                    className="px-2 py-0.5 rounded-full border border-[var(--line)] text-[10.5px] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={selectedAttackers.length === 0}
                    onClick={handleConfirmPlayerAttack}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#b43c2c] text-white text-[11px] font-medium disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Swords className="w-3 h-3" />
                    Swing ({selectedAttackers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAttackers([]);
                      setPhase('main');
                    }}
                    className="px-2 py-1 rounded-full border border-[var(--line)] text-[11px] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}

              <button
                onClick={handleEndTurn}
                disabled={Boolean(botThinkingId) || phase === 'declare_block' || (mode === 'pvp' && pvpGame && pvpGame.activePlayerId !== localPlayerId)}
                className="inline-flex items-center gap-1 px-3.5 py-1 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[11.5px] font-medium hover:opacity-90 disabled:opacity-45 cursor-pointer"
                title={botThinkingId ? `${botThinkingName} is taking its turn…` : mode === 'pvp' && pvpGame && pvpGame.activePlayerId !== localPlayerId ? `Waiting for ${pvpOpponent?.playerName || 'opponent'}'s turn` : 'Pass turn'}
              >
                {botThinkingId
                  ? 'Thinking…'
                  : mode === 'pvp' && pvpGame && pvpGame.activePlayerId !== localPlayerId
                  ? 'Waiting…'
                  : mode === 'bot' || mode === 'pvp'
                  ? 'End Turn'
                  : 'Next Turn'}
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            </div>
          </div>

          {/* === PLAYER HALF: Stitched MTG Playmat === */}
          <section className="flex-1 min-h-0 flex px-3 sm:px-5 pt-2 pb-1.5">
            <div
              className="mtg-playmat-zone flex-1 min-w-0 min-h-0 flex gap-3 px-2.5 py-1.5"
              style={{
                backgroundImage: `radial-gradient(ellipse 70% 65% at 50% 42%, ${playerMatTheme.c1}, transparent 72%), radial-gradient(ellipse 52% 48% at 85% 85%, ${playerMatTheme.c2}, transparent 68%)`,
              }}
            >
              <PlaymatWatermark color={playerMatTheme.stroke} />
              <span className="pointer-events-none select-none absolute bottom-1.5 right-[130px] font-mono-num text-[7.5px] uppercase tracking-[0.2em] text-[var(--ink-muted)]/45 z-[1]">
                {playerMatTheme.name} · {deck?.name || 'Player Mat'}
              </span>
            {(() => {
              const renderPlayerCard = (item, sizeClass = 'h-full max-h-[144px] xl:max-h-[168px]') => {
                const card = getEffectiveCardForItem(item, getCard);
                const isPW = isPlaneswalkerCard(card);
                const isSaga = isSagaCard(card);
                const isCls = isClassCard(card);
                const isBat = isBattleCard(card);
                const isVeh = isVehicleCard(card);
                const isEquip = isEquipmentCard(card);
                const isAura = isAuraCard(card);
                const showCreatureStats = isCreatureCard(card) || (isVeh && Boolean(item.crewed));
                const stats = showCreatureStats ? getEffectiveCreatureStats(item) : null;
                const attachBonus = getAttachmentBonuses(item.uid, player.battlefield, getCard);
                const attachedTarget = item.attachedTo
                  ? player.battlefield.find((x) => x.uid === item.attachedTo) ||
                    (oppState?.battlefield || []).find((x) => x.uid === item.attachedTo) ||
                    tokenCreatures.find((x) => x.uid === item.attachedTo)
                  : null;
                const isAtk = selectedAttackers.includes(item.uid);
                const isBlk = Object.values(playerBlockMap).some((arr) => arr.includes(item.uid));
                const hasMech = hasPrimaryMechanic(card, item);
                const isBuffed = attachBonus.powerMod !== 0 || attachBonus.toughnessMod !== 0;
                const isLinkedHighlight = (() => {
                  if (!hoveredCardUid || hoveredCardUid === item.uid) return false;
                  const hItem = player.battlefield.find((x) => x.uid === hoveredCardUid);
                  if (!hItem) return false;
                  return (
                    hItem.attachedTo === item.uid ||
                    item.attachedTo === hItem.uid ||
                    Boolean(hItem.exiledCards?.some((e) => e.uid === item.uid))
                  );
                })();
                return (
                  <div
                    key={item.uid}
                    onClick={() => handleTapPermanent(item)}
                    onMouseEnter={(e) => showHover(e, item.name, { uid: item.uid })}
                    onMouseMove={moveHover}
                    onMouseLeave={hideHover}
                    className={`group relative ${sizeClass} aspect-[63/88] rounded-[8px] overflow-hidden shrink-0 cursor-pointer transition-all duration-150 hover:z-20 hover:ring-2 hover:ring-[#e0d2b5]/90 ${
                      item.tapped
                        ? 'rotate-90 mx-4 opacity-75 hover:opacity-100 hover:scale-[1.06]'
                        : 'hover:-translate-y-1.5 hover:scale-[1.07]'
                    } ${item.phasedOut ? 'opacity-30 grayscale border border-dashed border-[#6f8fa8]' : ''} ${
                      isLinkedHighlight ? 'ring-2 ring-[#e0d2b5] shadow-[0_0_20px_rgba(224,210,181,0.65)] scale-[1.06] z-20' : ''
                    } ${
                      item.goaded ? 'ring-2 ring-[#d8a962]' : ''
                    } ${isAtk ? 'ring-2 ring-[#b43c2c]' : ''} ${isBlk ? 'ring-2 ring-[#2864a8]' : ''} ${
                      item.attachedTo && !isLinkedHighlight ? 'ring-1 ring-[#d8a962]/70' : ''
                    }`}
                    style={{ boxShadow: 'var(--shadow-card)' }}
                  >
                    <CardArtwork card={card} className="w-full h-full" />
                    {item.phasedOut && (
                      <span className="absolute inset-x-0.5 top-1/2 -translate-y-1/2 text-center font-mono-num text-[7.5px] font-bold uppercase px-1 py-0.5 rounded bg-[#28405a]/95 text-[#cde4ff]">
                        PHASED
                      </span>
                    )}
                    {stats?.baseOverride && (
                      <span className="absolute top-1 right-6 font-mono-num text-[7px] font-bold uppercase px-1 py-0.5 rounded bg-[#4f465e] text-white leading-none">
                        {stats.baseOverride.label}
                      </span>
                    )}
                    {item.goaded && (
                      <span className="absolute top-5 left-1 font-mono-num text-[7px] font-bold uppercase px-1 py-0.5 rounded bg-[#d8a962] text-[#120f0d] leading-none">
                        GOAD
                      </span>
                    )}
                    {item.chosenValue && (
                      <span
                        className="absolute bottom-5 left-1 right-1 truncate font-mono-num text-[7px] font-bold uppercase px-1 py-0.5 rounded bg-[#e0d2b5]/95 text-[#120f0d] leading-none shadow-sm"
                        title={`Declared choice: ${item.chosenValue}`}
                      >
                        {item.chosenValue}
                      </span>
                    )}
                    {item.keywordCounters?.length > 0 && (
                      <span
                        className="absolute top-5 right-1 font-mono-num text-[7px] font-bold uppercase px-1 py-0.5 rounded bg-[#4f465e]/95 text-white leading-none"
                        title={`Keyword counters: ${item.keywordCounters.join(', ')}`}
                      >
                        {item.keywordCounters.length} KW
                      </span>
                    )}
                    {stats && (
                      <span
                        className={`absolute bottom-1 right-1 font-mono-num text-[9px] font-semibold px-1 py-0.5 rounded leading-none ${
                          isBuffed
                            ? 'bg-[#d8a962] text-[#120f0d]'
                            : 'bg-black/82 text-white'
                        }`}
                      >
                        {stats.power}/{stats.toughness}
                      </span>
                    )}
                    {isPW && (
                      <span className="absolute bottom-1 right-1 font-mono-num text-[9px] font-semibold px-1 py-0.5 rounded bg-[#4f465e] text-white leading-none">
                        Loy {item.counters ?? (parseInt(card?.loyalty, 10) || 3)}
                      </span>
                    )}
                    {isSaga && (
                      <span className="absolute bottom-1 right-1 font-mono-num text-[8.5px] font-semibold px-1 py-0.5 rounded bg-[#7b5ea7] text-white leading-none">
                        Lore {item.counters || 1}
                      </span>
                    )}
                    {isCls && (
                      <span className="absolute bottom-1 right-1 font-mono-num text-[8.5px] font-semibold px-1 py-0.5 rounded bg-[#2864a8] text-white leading-none">
                        Lv.{item.counters || 1}
                      </span>
                    )}
                    {isBat && (
                      <span className="absolute bottom-1 right-1 font-mono-num text-[8.5px] font-semibold px-1 py-0.5 rounded bg-[#8a3a2a] text-white leading-none">
                        Def {item.counters ?? (parseInt(card?.defense, 10) || 5)}
                      </span>
                    )}
                    {isAtk && phase === 'declare_attack' && (
                      <span className="absolute top-1 right-1 font-mono-num text-[7.5px] font-bold uppercase px-1 py-0.5 rounded bg-[#b43c2c] text-white leading-none shadow-sm">
                        ATK
                      </span>
                    )}
                    {isVeh && item.crewed && (
                      <span className="absolute bottom-1 left-1 font-mono-num text-[7.5px] font-semibold px-1 py-0.5 rounded bg-[#d8a962] text-[#120f0d] leading-none">
                        CREW
                      </span>
                    )}
                    {item.isTokenCopy && (
                      <span
                        className="absolute top-1 right-1 font-mono-num text-[7px] font-bold uppercase px-1 py-0.5 rounded bg-[#e0d2b5] text-[#120f0d] leading-none shadow-sm group-hover:opacity-0 transition-opacity"
                        title={`Token copy (MTG Rule 707): copies printed abilities${item.copyOverrides?.notLegendary ? ' · Nonlegendary' : ''}${item.copyOverrides?.addKeywords?.length ? ` · +${item.copyOverrides.addKeywords.join('/')}` : ''}. Does not copy attachments, counters, crewed state, commander status, or cast triggers.`}
                      >
                        COPY
                      </span>
                    )}
                    {(isEquip || isAura) && attachedTarget && (
                      <span
                        className="absolute bottom-1 left-1 right-1 truncate font-mono-num text-[7.5px] font-semibold px-1 py-0.5 rounded bg-[#d8a962]/95 text-[#120f0d] leading-none inline-flex items-center gap-0.5"
                        title={`Attached to ${attachedTarget.name}`}
                      >
                        <Paperclip className="w-2 h-2 shrink-0" />
                        <span className="truncate">{attachedTarget.name.split(' ')[0]}</span>
                      </span>
                    )}
                    {attachBonus.attached.length > 0 && (
                      <span
                        className="absolute top-1 left-6 font-mono-num text-[7.5px] font-semibold px-1 py-0.5 rounded bg-[#d8a962] text-[#120f0d] leading-none inline-flex items-center gap-0.5"
                        title={`Equipped/Enchanted by: ${attachBonus.attached.map((a) => a.name).join(', ')}`}
                      >
                        Eq {attachBonus.attached.length}
                      </span>
                    )}
                    {!isPW && !isSaga && !isCls && !isBat && (item.counters || 0) > 0 && (
                      <span className="absolute bottom-1 left-1 font-mono-num text-[8.5px] font-semibold px-1 py-0.5 rounded bg-[#c7a24b] text-[#15171a] leading-none">
                        +{item.counters}
                      </span>
                    )}
                    {item.summoningSick && stats && !stats.keywords?.includes('haste') && (
                      <span
                        className={`absolute ${
                          (item.counters || 0) > 0 ? 'bottom-5 left-1' : 'bottom-1 left-1'
                        } font-mono-num text-[8px] px-1 rounded bg-black/75 text-white leading-tight`}
                      >
                        Zz
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAttachPicker(null);
                        setActiveMechanicCard({ item, card });
                      }}
                      className={`absolute top-1 left-1 p-1 rounded-full cursor-pointer transition-opacity ${
                        hasMech
                          ? 'bg-[#d8a962] text-[#120f0d] opacity-100 shadow-md animate-pulse'
                          : 'bg-black/75 text-white opacity-0 group-hover:opacity-100'
                      }`}
                      title={isEquip ? 'Equip / Attach to creature' : isAura ? 'Attach Aura' : 'Card actions & mechanics'}
                    >
                      {isEquip || isAura ? <Paperclip className="w-2.5 h-2.5" /> : <Zap className="w-2.5 h-2.5" />}
                    </button>
                    <div
                      className="absolute top-1 right-1 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button onClick={() => handleMoveCardZone('player', item, 'battlefield', 'graveyard')} className="p-0.5 rounded bg-black/75 text-white cursor-pointer" title={item.fromCmdr ? 'Command Zone' : 'Graveyard'}>
                        <Skull className="w-2.5 h-2.5" />
                      </button>
                      <button onClick={() => handleMoveCardZone('player', item, 'battlefield', 'exile')} className="p-0.5 rounded bg-black/75 text-white cursor-pointer" title="Exile">
                        <Ban className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>
                );
              };

              const renderTokenChip = (tok) => {
                const tokIds = Array.from({ length: tok.count }, (_, i) => `${tok.uid}-i${i}`);
                const isCreatureTok = /^\d+\s*\/\s*\d+$/.test(String(tok.stats || ''));
                const selectedCount = tokIds.filter((id) => selectedAttackers.includes(id)).length;
                const isTokAtk = selectedCount > 0;
                return (
                  <div
                    key={tok.uid}
                    onClick={() => {
                      if (phase === 'declare_attack' && isCreatureTok && !tok.tapped) {
                        setSelectedAttackers((prev) => {
                          const hasAny = tokIds.some((id) => prev.includes(id));
                          return hasAny
                            ? prev.filter((id) => !tokIds.includes(id))
                            : [...prev, ...tokIds];
                        });
                        return;
                      }
                      setTokens((prev) => prev.map((t) => (t.uid === tok.uid ? { ...t, tapped: !t.tapped } : t)));
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border bg-[var(--surface)] text-[11px] shrink-0 cursor-pointer transition-all ${
                      isTokAtk && phase === 'declare_attack'
                        ? 'border-[#cf6d66] ring-1 ring-[#cf6d66]/60 bg-[#b43c2c]/15'
                        : 'border-[var(--line-strong)]'
                    } ${tok.tapped ? 'opacity-60 rotate-2' : ''}`}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: tok.color }} />
                    <span className="font-mono-num font-semibold">{tok.count}×</span>
                    <span className="font-medium">{tok.name}</span>
                    <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">{tok.stats}</span>
                    {isTokAtk && phase === 'declare_attack' && (
                      <span className="px-1 py-0.5 rounded bg-[#b43c2c] text-white font-mono-num text-[8px] font-bold">
                        ATK {selectedCount}
                      </span>
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setTokens((prev) => prev.map((t) => (t.uid === tok.uid ? { ...t, count: t.count - 1 } : t)).filter((t) => t.count > 0));
                      }}
                      className="ml-0.5 text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                );
              };

              return (
                <>
                  {/* Left Side Rail: Unattached Enchantments (proportional side zone, always visible on sm+) */}
                  <div
                    className={`relative z-[1] ${
                      playerEnchantments.length > 0 ? 'flex' : 'hidden sm:flex'
                    } flex-col items-center gap-1 w-[92px] sm:w-[106px] lg:w-[118px] 2xl:w-[138px] shrink-0 rounded-lg border border-dashed border-[var(--line-strong)]/40 bg-[var(--bg)]/22 px-1.5 py-1 overflow-y-auto no-scrollbar`}
                  >
                    <span className="font-mono-num text-[8px] uppercase tracking-[0.12em] text-[var(--ink-muted)]/85 shrink-0 text-center leading-tight">
                      Enchantments ({playerEnchantments.length})
                    </span>
                    {playerEnchantments.length === 0 ? (
                      <span className="flex-1 flex items-center justify-center text-[8.5px] font-mono-num text-[var(--ink-muted)]/48 text-center leading-snug px-1">
                        Auras · Sagas · Global
                      </span>
                    ) : (
                      playerEnchantments.map((item) => renderPlayerCard(item, 'w-full max-w-[92px]'))
                    )}
                  </div>

                  <div className="relative z-[1] flex-1 min-w-0 min-h-0 flex flex-col gap-1 overflow-y-auto no-scrollbar">
                    {/* Frontline Row (~50%): Creatures · Planeswalkers · Commander · Creature Tokens */}
                    <div className="relative flex-[2] min-h-[88px] 2xl:min-h-[126px] flex items-center gap-2.5 overflow-x-auto no-scrollbar rounded-lg border border-dashed border-[var(--line-strong)]/42 bg-[var(--bg)]/22 px-2 py-1 pt-3.5">
                      <span className="pointer-events-none select-none absolute top-0.5 left-2 font-mono-num text-[7.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]/85">
                        Creatures · Planeswalkers · Commander ({playerFrontline.length + creatureTokenGroups.reduce((s, t) => s + t.count, 0)})
                      </span>
                      {playerNonlands.length === 0 && tokens.length === 0 ? (
                        <div className="w-full text-center text-[11px] text-[var(--ink-muted)] opacity-60">
                          Cast permanents from your hand or Command Zone
                        </div>
                      ) : playerFrontline.length === 0 && creatureTokenGroups.length === 0 ? (
                        <div className="w-full text-center text-[10px] font-mono-num uppercase tracking-[0.08em] text-[var(--ink-muted)] opacity-45">
                          Empty frontline
                        </div>
                      ) : (
                        <>
                          {playerFrontline.map((item) =>
                            renderPlayerCard(item, 'h-[96px] lg:h-[108px] 2xl:h-[130px]')
                          )}
                          {creatureTokenGroups.map(renderTokenChip)}
                        </>
                      )}
                    </div>

                    {/* Support Row (~25%): Artifacts · Sorceries · Instants · Tokens */}
                    <div
                      className={`relative flex-1 ${
                        playerMiddle.length > 0 || otherTokenGroups.length > 0
                          ? 'flex min-h-[76px] xl:min-h-[88px]'
                          : 'hidden sm:flex min-h-[48px]'
                      } items-center gap-2 overflow-x-auto no-scrollbar rounded-lg border border-dashed border-[var(--line-strong)]/38 bg-[var(--bg)]/18 px-2 py-1`}
                    >
                      <span className="font-mono-num text-[7.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]/85 w-[96px] shrink-0 leading-tight">
                        Artifacts · Spells · Tokens
                        <span className="block text-[9.5px] font-semibold text-[var(--ink-secondary)]">
                          {playerMiddle.length + otherTokenGroups.reduce((s, t) => s + t.count, 0)}
                        </span>
                      </span>
                      {playerMiddle.length === 0 && otherTokenGroups.length === 0 ? (
                        <span className="text-[9.5px] font-mono-num text-[var(--ink-muted)]/42 truncate">
                          Rocks, equipment, resolved spells & other tokens
                        </span>
                      ) : (
                        <>
                          {playerMiddle.map((item) => renderPlayerCard(item, 'h-[66px] lg:h-[74px] 2xl:h-[88px]'))}
                          {otherTokenGroups.map(renderTokenChip)}
                        </>
                      )}
                    </div>

                    {/* Back Row (~25%): Lands */}
                    <div className="flex-1 min-h-[48px] flex items-center gap-2 overflow-x-auto no-scrollbar rounded-lg border border-dashed border-[var(--line-strong)]/38 bg-[var(--bg)]/18 px-2 py-0.5">
                {/* Left Land Mana Counter with Scratched/Used Pips */}
                <div className="flex flex-col items-start justify-center gap-1 min-w-[78px] max-w-[98px] pr-2 border-r border-[var(--line)]/70 shrink-0">
                  <div className="flex items-center justify-between w-full gap-1">
                    <span className="font-mono-num text-[8.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      Lands
                    </span>
                    <span
                      className={`font-mono-num text-[10px] font-semibold ${
                        playerLands.some((l) => !l.tapped)
                          ? 'text-[var(--positive)]'
                          : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {playerLands.filter((l) => !l.tapped).length}/{playerLands.length}
                    </span>
                  </div>
                  {playerLands.length > 0 && (
                    <div className="flex flex-wrap gap-0.5 max-w-[92px]">
                      {playerLands.map((l) => {
                        const lCard = getCard(l.name);
                        const src = getPermanentManaSource(lCard, deckColors);
                        const sym = src?.isAnyColor ? 'C' : src?.colors?.[0] || 'C';
                        return (
                          <span
                            key={`pip-${l.uid}`}
                            className={`relative inline-flex items-center justify-center transition-opacity ${
                              l.tapped ? 'opacity-35' : 'opacity-100'
                            }`}
                            title={`${l.name} — ${l.tapped ? 'Used this turn' : 'Available'}`}
                          >
                            <ManaPip
                              symbol={sym}
                              size="xs"
                              className="!w-[13px] !h-[13px] !text-[7.5px]"
                            />
                            {l.tapped && (
                              <span
                                className="absolute inset-0 flex items-center justify-center pointer-events-none"
                                aria-hidden="true"
                              >
                                <span className="block w-[15px] h-[1.5px] bg-[var(--danger)] -rotate-45 rounded-full" />
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
                {playerLands.length === 0 ? (
                  <span className="text-[11px] text-[var(--ink-muted)] opacity-60">Play a land from hand</span>
                ) : (
                  playerLands.map((item) => {
                    const card = getCard(item.name);
                    const hasFetch = hasPrimaryMechanic(card);
                    return (
                      <div
                        key={item.uid}
                        onClick={() => handleTapPermanent(item)}
                        onMouseEnter={(e) => showHover(e, item.name)}
                        onMouseMove={moveHover}
                        onMouseLeave={hideHover}
                        className={`group relative w-[50px] xl:w-[60px] aspect-[63/88] rounded-[6px] overflow-hidden border shrink-0 cursor-pointer transition-all duration-150 hover:z-20 hover:ring-2 hover:ring-[#e0d2b5]/90 ${
                          hasFetch ? 'border-[#d8a962] ring-1 ring-[#d8a962]/70' : 'border-[var(--line-strong)]'
                        } ${item.tapped ? 'rotate-90 mx-2.5 opacity-65 hover:opacity-100 hover:scale-105' : 'hover:-translate-y-1 hover:scale-110'}`}
                      >
                        <CardArtwork card={card} variant="thumb" className="w-full h-full" />
                        {item.chosenValue && (
                          <span className="absolute bottom-0.5 left-0.5 right-0.5 truncate text-center font-mono-num text-[6px] font-bold uppercase px-0.5 rounded bg-[#e0d2b5]/95 text-[#120f0d] leading-tight" title={`Chosen: ${item.chosenValue}`}>
                            {item.chosenValue}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMechanicCard({ item, card });
                          }}
                          className={`absolute top-0.5 right-0.5 p-0.5 rounded-full cursor-pointer ${
                            hasFetch || Boolean(parseDeclarationChoice(card))
                              ? 'bg-[#d8a962] text-[#120f0d] opacity-100'
                              : 'bg-black/75 text-white opacity-0 group-hover:opacity-100'
                          }`}
                          title={hasFetch ? 'Crack fetchland / Search library' : parseDeclarationChoice(card) ? 'Change declared choice' : 'Land actions'}
                        >
                          <Zap className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
                </>
              );
            })()}

            <ZoneRail
              side="player"
              state={player}
              isCommander={isCommander}
              strictRules={strictRules}
              getCard={getCard}
              getManaCheck={getPlayerManaCheck}
              onCastCommander={handleCastCommander}
              onCastAlternate={handleCastAlternate}
              onDraw={() => handleDraw()}
              drawLocked={isTurnDrawLocked}
              drawTitle={
                !strictRules
                  ? 'Click to draw a card (Free Play)'
                  : isTurnDrawLocked
                  ? `Already drew for turn (${drawsUsedThisTurn}/${maxTurnDraws}) — next draw at U → U → D`
                  : `Click to draw remaining card (${drawsUsedThisTurn}/${maxTurnDraws})`
              }
              onOpenZone={setPeekZone}
              onShowHover={showHover}
              onMoveHover={moveHover}
              onHideHover={hideHover}
            />
            </div>
          </section>

          {/* === CASTABLE FROM EXILE / MILLED (UNTIL END OF TURN) === */}
          {impulseCastPool.length > 0 && (
            <div className="shrink-0 px-3 sm:px-5 py-1.5 border-t border-[#d8a962]/35 bg-[#d8a962]/10 flex items-center gap-2 overflow-x-auto no-scrollbar">
              <span className="font-mono-num text-[9.5px] uppercase tracking-[0.08em] text-[#d8a962] font-semibold shrink-0">
                Until EOT:
              </span>
              {impulseCastPool.map((entry) => {
                const usedCnt = usedImpulseGroups[entry.groupId] || 0;
                const lockedOut = usedCnt >= (entry.maxGroup || 1);
                const costCheck = entry.freeCast
                  ? { playable: true }
                  : evaluateManaPayment({
                      manaCost: entry.card?.manaCost || '',
                      manaPool,
                      battlefield: player.battlefield,
                      treasureCount,
                      getCard,
                      deckColors,
                      life: player.life,
                    });
                const canCast = !lockedOut && (!strictRules || costCheck.playable);
                return (
                  <button
                    key={entry.uid}
                    type="button"
                    disabled={!canCast}
                    onClick={() => {
                      if (!entry.freeCast && strictRules && !costCheck.playable) {
                        setRuleAlert(costCheck.shortfallLabel || 'Not enough mana');
                        return;
                      }
                      if (!entry.freeCast && costCheck.plan) applyPaymentPlan(costCheck.plan);
                      const isPerm = !['Instant', 'Sorcery'].includes(entry.card?.superType);
                      const removeFromZone = (s) => ({
                        ...s,
                        graveyard: s.graveyard.filter((c) => c.uid !== entry.uid),
                        exile: s.exile.filter((c) => c.uid !== entry.uid),
                      });
                      if (entry.owner === 'player') setPlayer(removeFromZone);
                      else setBot(removeFromZone);
                      if (isPerm) {
                        const placed = { ...entry.item, uid: `stolen-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, tapped: false, summoningSick: true, owner: entry.owner };
                        setPlayer((p) => ({ ...p, battlefield: [...p.battlefield, placed] }));
                        executePermanentEtbTriggers(placed, entry.card);
                      } else {
                        const dest = entry.owner === 'player' ? setPlayer : setBot;
                        dest((s) => ({ ...s, graveyard: [entry.item, ...s.graveyard] }));
                      }
                      setSpellsCastThisTurn((n) => n + 1);
                      setUsedImpulseGroups((g) => ({ ...g, [entry.groupId]: (g[entry.groupId] || 0) + 1 }));
                      setImpulseCastPool((prev) => prev.filter((x) => x.uid !== entry.uid && (x.groupId !== entry.groupId || usedCnt + 1 < (x.maxGroup || 1))));
                      appendLog(`Cast ${entry.item.name} from ${entry.owner === 'bot' ? "opponent's" : 'your'} milled cards (${entry.sourceName})`);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--surface)] border border-[#d8a962]/55 text-[11px] font-medium text-[var(--ink)] hover:border-[#d8a962] disabled:opacity-40 cursor-pointer shrink-0"
                    title={`From ${entry.sourceName} (${entry.owner})`}
                  >
                    <span>{entry.item.name}</span>
                    <span className="font-mono-num text-[9.5px] text-[#d8a962]">{entry.freeCast ? 'FREE' : entry.card?.manaCost || '0'}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setImpulseCastPool([])}
                className="ml-auto text-[10px] text-[var(--ink-muted)] hover:text-[var(--ink)] shrink-0 cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}

          {/* === PLAYER HAND DOCK === */}
          <footer className="shrink-0 px-3 sm:px-5 pt-2 pb-2 border-t border-[var(--line)] bg-[var(--surface)] md:backdrop-blur-md flex items-center gap-2 sm:gap-2.5">
            <div className="hidden sm:flex flex-col items-end pr-2.5 border-r border-[var(--line)] shrink-0">
              <span className="font-mono-num text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">Hand</span>
              <span className="font-mono-num text-[15px] font-semibold text-[var(--ink)] leading-none">{player.hand.length}</span>
            </div>
            <div className="flex-1 min-w-0 overflow-x-auto no-scrollbar pt-5 -mt-3 pb-2 px-2">
              <div
                className={`flex items-center w-max mx-auto ${
                  showCoach && player.hand.length >= 8 ? 'gap-1.5' : 'gap-2 sm:gap-2.5'
                }`}
              >

              {player.hand.length === 0 ? (
                <span className="text-[12px] text-[var(--ink-muted)] py-5">Hand is empty — click Draw or Library</span>
              ) : (
                player.hand.map((item) => {
                  const card = getCard(item.name);
                  const check = getPlayerManaCheck(item, 0);
                  const playable = bottomMode > 0 || !strictRules || check.playable;
                  const isInstantSpeed =
                    card.superType === 'Instant' ||
                    (card.oracleText || '').toLowerCase().includes('flash');
                  const isPriorityGlow =
                    isInstantSpeed &&
                    playable &&
                    (phase === 'declare_block' || !isYourTurnForCoach);
                  const handAlts = parseAlternateCosts(card).filter((a) => a.fromZone === 'hand');
                  return (
                    <div
                      key={item.uid}
                      onMouseEnter={(e) => showHover(e, item.name)}
                      onMouseMove={moveHover}
                      onMouseLeave={hideHover}
                      onClick={() => handlePlayFromHand(item)}
                      className={`group relative aspect-[63/88] rounded-[9px] overflow-hidden shrink-0 cursor-pointer transition-all duration-150 hover:-translate-y-3.5 hover:scale-[1.08] hover:z-30 hover:ring-2 hover:ring-[#e0d2b5] hover:shadow-2xl ${
                        showCoach && player.hand.length >= 8
                          ? 'w-[74px] sm:w-[82px] lg:w-[88px] 2xl:w-[106px]'
                          : 'w-[78px] sm:w-[86px] lg:w-[96px] 2xl:w-[124px]'
                      } ${
                        bottomMode > 0
                          ? 'ring-2 ring-[var(--warning)]'
                          : isPriorityGlow
                          ? 'ring-2 ring-[#6f9fd4] shadow-[0_0_16px_rgba(111,159,212,0.55)] animate-pulse'
                          : playable
                          ? 'ring-2 ring-[var(--positive)]/90'
                          : 'opacity-72 hover:opacity-100'
                      }`}
                      style={{ boxShadow: 'var(--shadow-card)' }}
                    >
                      <CardArtwork card={card} className="w-full h-full" />
                      {handAlts.length > 0 && (
                        <div className="absolute top-1 left-1 flex flex-col gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity z-10">
                          {handAlts.map((alt) => (
                            <button
                              key={alt.kind}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCastAlternate(item, alt);
                              }}
                              className="px-1.5 py-0.5 rounded bg-[#d8a962] text-[#120f0d] font-mono-num text-[7.5px] font-bold cursor-pointer shadow-sm whitespace-nowrap"
                              title={`${alt.label} for ${alt.cost} (${alt.note})`}
                            >
                              {alt.label} {alt.cost}
                            </button>
                          ))}
                        </div>
                      )}
                      <div
                        className="absolute top-1 right-1 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button onClick={() => onInspectCard(item.name)} className="p-0.5 rounded-full bg-black/75 text-white cursor-pointer" title="Inspect">
                          <Eye className="w-2.5 h-2.5" />
                        </button>
                        <button onClick={() => handleMoveCardZone('player', item, 'hand', 'exile')} className="p-0.5 rounded-full bg-black/75 text-white cursor-pointer" title="Exile">
                          <Ban className="w-2.5 h-2.5" />
                        </button>
                        <button onClick={() => handleMoveCardZone('player', item, 'hand', 'graveyard')} className="p-0.5 rounded-full bg-black/75 text-white cursor-pointer" title="Discard">
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </div>
                      <div
                        className={`absolute inset-x-0.5 bottom-0.5 px-1 py-0.5 rounded flex items-center justify-center gap-1 backdrop-blur-[2px] ${
                          check.isLand
                            ? playable && bottomMode === 0
                              ? 'bg-[#2b6b4d]/92'
                              : 'bg-black/80'
                            : playable
                            ? 'bg-black/82 ring-1 ring-[#74ba95]/60'
                            : 'bg-black/86 ring-1 ring-[#cf6d66]/55'
                        }`}
                      >
                        {!playable && !check.isLand && check.shortfallLabel !== 'Opp turn' && (
                          <span className="font-mono-num text-[7.5px] uppercase text-[#e8958f]">
                            Need
                          </span>
                        )}
                        <ManaRequirementPips check={check} manaCost={card.manaCost} playable={playable} />
                      </div>
                    </div>
                  );
                })
              )}
              </div>
            </div>
          </footer>
        </div>

        {/* Docked Action Log Column (desktop) + slide-over drawer (mobile < 1024px) */}
        {showLog && (
          <>
            <aside className="hidden lg:flex w-[252px] shrink-0 border-l border-[var(--line)] bg-[var(--surface)]/94 backdrop-blur-md p-3.5 flex-col gap-2">
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
                <span className="text-[12.5px] font-semibold inline-flex items-center gap-1.5">
                  <ScrollText className="w-3.5 h-3.5" />
                  Action Log
                </span>
                <div className="flex items-center gap-2">
                  <button onClick={() => setGameLog([])} className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer">Clear</button>
                  <button onClick={() => setShowLog(false)} className="p-1 rounded hover:bg-[var(--surface-subtle)] cursor-pointer" aria-label="Close action log">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                {gameLog.map((entry) => (
                  <div key={entry.id} className="text-[11.5px] leading-snug text-[var(--ink-secondary)]">
                    <span className="font-mono-num text-[10px] text-[var(--ink-muted)] mr-1.5">T{entry.turn}</span>
                    {entry.msg}
                  </div>
                ))}
              </div>
            </aside>
            <div className="lg:hidden fixed inset-0 z-[95] bg-black/50 backdrop-blur-[2px] flex justify-end" onClick={() => setShowLog(false)}>
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-[min(86vw,320px)] h-full bg-[var(--bg)] border-l border-[var(--line-strong)] p-4 flex flex-col gap-2.5"
                style={{ boxShadow: 'var(--shadow-float)' }}
              >
                <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
                  <span className="text-[13px] font-semibold inline-flex items-center gap-1.5">
                    <ScrollText className="w-4 h-4" />
                    Action Log
                  </span>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setGameLog([])} className="text-[11.5px] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer">Clear</button>
                    <button onClick={() => setShowLog(false)} className="p-1 rounded hover:bg-[var(--surface-subtle)] cursor-pointer" aria-label="Close action log">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                  {gameLog.length === 0 ? (
                    <div className="text-[12px] text-[var(--ink-muted)] py-6 text-center">No actions yet</div>
                  ) : (
                    gameLog.map((entry) => (
                      <div key={entry.id} className="text-[12px] leading-snug text-[var(--ink-secondary)]">
                        <span className="font-mono-num text-[10.5px] text-[var(--ink-muted)] mr-1.5">T{entry.turn}</span>
                        {entry.msg}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* PvP Session ID Modal */}
      {pvpModalNode}
      {preBattleModalNode}

      {/* Centered Zone Viewer Modal */}
      {peekConfig &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
            onClick={() => setPeekZone(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-modal w-full max-w-2xl max-h-[80vh] rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] p-5 flex flex-col gap-3"
              style={{ boxShadow: 'var(--shadow-float)' }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <h3 className="text-[16px] font-semibold">{peekConfig.title}</h3>
                  {peekZone === 'scry' && (
                    <button
                      onClick={() => setPlayer((p) => ({ ...p, library: shuffle(p.library) }))}
                      className="text-[11.5px] font-mono-num text-[var(--ink-muted)] hover:text-[var(--ink)] underline cursor-pointer"
                    >
                      Shuffle Library
                    </button>
                  )}
                </div>
                <button onClick={() => setPeekZone(null)} className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">
                {peekConfig.items.length === 0 ? (
                  <div className="py-12 text-center text-[13px] text-[var(--ink-muted)]">Zone is empty.</div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                    {peekConfig.items.map((item) => (
                      <div
                        key={item.uid}
                        className="space-y-1.5"
                        onMouseEnter={(e) => showHover(e, item.name)}
                        onMouseMove={moveHover}
                        onMouseLeave={hideHover}
                      >
                        <div onClick={() => onInspectCard(item.name)} className="aspect-[63/88] rounded-lg overflow-hidden border border-[var(--line)] cursor-pointer">
                          <CardArtwork card={getCard(item.name)} className="w-full h-full" />
                        </div>
                        {(peekConfig.side === 'player' || mode === 'bot') && (
                          <div className="flex flex-wrap items-center justify-center gap-1">
                            {peekZone === 'scry' ? (
                              <>
                                <button onClick={() => handleMoveCardZone('player', item, 'library', 'hand')} className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] cursor-pointer">Hand</button>
                                <button onClick={() => handleMoveCardZone('player', item, 'library', 'bottom')} className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] cursor-pointer">Bottom</button>
                              </>
                            ) : (
                              <>
                                <button onClick={() => handleMoveCardZone(peekConfig.side, item, peekConfig.zone, 'hand')} className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] cursor-pointer">Hand</button>
                                <button onClick={() => handleMoveCardZone(peekConfig.side, item, peekConfig.zone, 'battlefield')} className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] cursor-pointer">Field</button>
                                {peekZone === 'graveyard' &&
                                  peekConfig.side === 'player' &&
                                  parseAlternateCosts(getCard(item.name))
                                    .filter((a) => a.fromZone === 'graveyard')
                                    .map((alt) => (
                                      <button
                                        key={alt.kind}
                                        type="button"
                                        onClick={() => handleCastAlternate(item, alt)}
                                        className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-[#d8a962] text-[#120f0d] font-semibold hover:opacity-90 cursor-pointer"
                                        title={`${alt.label} ${alt.cost} — ${alt.note}`}
                                      >
                                        {alt.label}
                                      </button>
                                    ))}
                                {peekConfig.zone !== 'exile' && (
                                  <button onClick={() => handleMoveCardZone(peekConfig.side, item, peekConfig.zone, 'exile')} className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] hover:bg-[var(--danger)] hover:text-white cursor-pointer">Exile</button>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Game Over Overlay */}
      {gameOver &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[3px]">
            <div
              className="animate-modal w-full max-w-sm rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] p-6 text-center space-y-4"
              style={{ boxShadow: 'var(--shadow-float)' }}
            >
              <div className={`w-12 h-12 rounded-full mx-auto flex items-center justify-center ${gameOver === 'win' ? 'bg-[var(--positive-soft)] text-[var(--positive)]' : 'bg-[var(--danger-soft)] text-[var(--danger)]'}`}>
                {gameOver === 'win' ? <Trophy className="w-6 h-6" /> : <Skull className="w-6 h-6" />}
              </div>
              <div>
                <h2 className="text-[22px] font-semibold tracking-[-0.02em]">
                  {gameOver === 'win' ? 'Victory!' : 'Defeat'}
                </h2>
                <p className="text-[13px] text-[var(--ink-secondary)] mt-1">
                  Turn {turn} · {player.life} vs {bot.life} HP
                </p>
              </div>
              <div className="flex items-center justify-center gap-2">
                <button onClick={onExit} className="px-4 py-2 rounded-full border border-[var(--line-strong)] text-[13px] cursor-pointer">
                  Exit
                </button>
                <button onClick={() => startNewGame(deck, 0, botDeck)} className="px-5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium cursor-pointer">
                  Rematch
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Mobile Tactical Coach Bottom Sheet */}
      {showCoach &&
        createPortal(
          <div
            className="lg:hidden fixed inset-0 z-[110] flex items-end bg-black/50 backdrop-blur-[2px]"
            onClick={() => setShowCoach(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-modal w-full max-h-[68vh] rounded-t-2xl border-t border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] p-4 flex flex-col gap-3 overflow-y-auto"
              style={{ boxShadow: 'var(--shadow-float)' }}
            >
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
                <span className="text-[14px] font-semibold inline-flex items-center gap-1.5">
                  <Lightbulb className="w-4 h-4 text-[var(--warning)]" />
                  Tactical Coach
                </span>
                <button
                  onClick={() => setShowCoach(false)}
                  className="p-1.5 rounded-full bg-[var(--surface-subtle)] cursor-pointer"
                  aria-label="Close coach"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {coach.situationLabel && (
                <div
                  className={`px-2.5 py-1.5 rounded-lg border font-mono-num text-[10px] font-bold uppercase tracking-[0.07em] ${
                    coach.situationTone === 'danger'
                      ? 'border-[var(--danger)]/55 bg-[var(--danger-soft)] text-[var(--danger)]'
                      : coach.situationTone === 'warning'
                      ? 'border-[var(--warning)]/55 bg-[var(--warning-soft)] text-[var(--warning)]'
                      : coach.situationTone === 'positive'
                      ? 'border-[var(--positive)]/55 bg-[var(--positive-soft)] text-[var(--positive)]'
                      : 'border-[var(--line-strong)] bg-[var(--bg)]/70 text-[var(--ink-secondary)]'
                  }`}
                >
                  {coach.situationLabel}
                </div>
              )}
              <div className="space-y-1 p-3 rounded-xl bg-[var(--bg)]/60 border border-[var(--line)]">
                <div className="font-mono-num text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  Deck Theme
                </div>
                <div className="text-[13.5px] font-semibold">{coach.themeTitle}</div>
                <p className="text-[12px] text-[var(--ink-secondary)] leading-relaxed">{coach.themeSummary}</p>
              </div>
              <div className="space-y-1.5">
                <div className="font-mono-num text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  Focus Plays
                </div>
                {coach.focusPlays.map((tip, i) => (
                  <div key={i} className="text-[12px] leading-snug text-[var(--ink-secondary)] pl-2.5 border-l-2 border-[var(--positive)]/70">
                    {tip}
                  </div>
                ))}
              </div>
              {mode !== 'solo' && (
                <div className="space-y-1.5 pb-2">
                  <div className="font-mono-num text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    Counterplay vs Opponent
                  </div>
                  {coach.botCounters.map((tip, i) => (
                    <div key={i} className="text-[12px] leading-snug text-[var(--ink-secondary)] pl-2.5 border-l-2 border-[var(--warning)]/80">
                      {tip}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Card Mechanics / Actions Modal (Equipment Attach, Auras, Vehicles, Planeswalkers, Sagas, Classes, Battles, Fetchlands, etc.) */}
      {activeMechanicCard &&
        createPortal(
          <div
            className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[3px]"
            onClick={() => {
              setAttachPicker(null);
              setActiveMechanicCard(null);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-modal w-full max-w-md rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] p-5 space-y-4"
              style={{ boxShadow: 'var(--shadow-float)' }}
            >
              <div className="flex items-start gap-3">
                <div className="w-16 aspect-[63/88] rounded-lg overflow-hidden border border-[var(--line-strong)] shrink-0">
                  <CardArtwork card={activeMechanicCard.card} className="w-full h-full" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[16px] font-semibold leading-tight">{activeMechanicCard.item.name}</h3>
                    <button
                      onClick={() => {
                        setAttachPicker(null);
                        setActiveMechanicCard(null);
                      }}
                      className="p-1 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-[11px] font-mono-num text-[var(--ink-muted)] mt-0.5">
                    {activeMechanicCard.card?.typeLine}
                  </p>
                  {activeMechanicCard.card?.oracleText && (
                    <p className="text-[11.5px] text-[var(--ink-secondary)] mt-2 leading-snug max-h-[84px] overflow-y-auto">
                      {activeMechanicCard.card.oracleText}
                    </p>
                  )}
                </div>
              </div>

              {/* Inline Equip / Aura Target Creature Picker */}
              {attachPicker ? (
                <div className="space-y-2 pt-2 border-t border-[var(--line)]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[#d8a962] flex items-center gap-1">
                      <Paperclip className="w-3 h-3" />
                      Choose Target to {attachPicker.attachKind === 'aura' ? 'Enchant' : 'Equip'}
                      {attachPicker.equipCost && attachPicker.equipCost !== '{0}' ? ` (${attachPicker.equipCost})` : ''}
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachPicker(null)}
                      className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                    >
                      Back
                    </button>
                  </div>
                  {(() => {
                    const ownCreatures = [
                      ...player.battlefield
                        .filter((c) => {
                          if (c.uid === attachPicker.sourceItem.uid) return false;
                          const cc = getCard(c.name);
                          return isCreatureCard(cc) || (isVehicleCard(cc) && Boolean(c.crewed));
                        })
                        .map((c) => ({ item: c, card: getCard(c.name), owner: 'You' })),
                      ...tokenCreatures.map((t) => ({
                        item: t,
                        card: { name: t.name, typeLine: `Token Creature ${t.tokenStats?.power}/${t.tokenStats?.toughness}` },
                        owner: 'Token',
                      })),
                    ];
                    const oppCreatures =
                      attachPicker.attachKind === 'aura'
                        ? (oppState?.battlefield || [])
                            .filter((c) => isCreatureCard(getCard(c.name)))
                            .map((c) => ({ item: c, card: getCard(c.name), owner: mode === 'pvp' ? pvpOpponent?.playerName || 'Opp' : 'Bot' }))
                        : [];
                    const targets = [...ownCreatures, ...oppCreatures];
                    if (targets.length === 0) {
                      return (
                        <p className="text-[12px] text-[var(--ink-muted)] py-3 text-center rounded-xl border border-dashed border-[var(--line-strong)]">
                          No valid creature on the battlefield yet — cast a creature or create a token first.
                        </p>
                      );
                    }
                    return (
                      <div className="max-h-[210px] overflow-y-auto space-y-1.5 pr-1">
                        {targets.map(({ item: tItem, card: tCard, owner }) => {
                          const isCurrent = attachPicker.sourceItem.attachedTo === tItem.uid;
                          const tStats = tItem.isToken
                            ? tItem.tokenStats
                            : getEffectiveCreatureStats(tItem, owner === 'You' ? player.battlefield : oppState?.battlefield || []);
                          return (
                            <button
                              key={tItem.uid}
                              type="button"
                              onClick={() => {
                                const eqCost = attachPicker.equipCost || '{0}';
                                if (strictRules && attachPicker.attachKind === 'equipment' && eqCost !== '{0}') {
                                  const payCheck = evaluateManaPayment({
                                    manaCost: eqCost,
                                    manaPool,
                                    battlefield: player.battlefield,
                                    treasureCount,
                                    getCard,
                                    deckColors,
                                  });
                                  if (!payCheck.playable) {
                                    setRuleAlert(`Cannot equip ${attachPicker.sourceItem.name} — ${payCheck.shortfallLabel} (${eqCost}).`);
                                    return;
                                  }
                                  if (payCheck.plan) applyPaymentPlan(payCheck.plan);
                                }
                                setPlayer((p) => ({
                                  ...p,
                                  battlefield: p.battlefield.map((c) =>
                                    c.uid === attachPicker.sourceItem.uid ? { ...c, attachedTo: tItem.uid } : c
                                  ),
                                }));
                                const verb = attachPicker.attachKind === 'aura' ? 'Enchanted' : 'Equipped';
                                appendLog(`${verb} ${tItem.name} with ${attachPicker.sourceItem.name}`);
                                setLastLocalAction(`${verb} ${tItem.name} with ${attachPicker.sourceItem.name}`);
                                castVoice('cast', { actor: 'You', card: `${attachPicker.sourceItem.name} onto ${tItem.name}` });
                                setAttachPicker(null);
                                setActiveMechanicCard(null);
                              }}
                              className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left cursor-pointer transition-colors ${
                                isCurrent
                                  ? 'border-[#d8a962] bg-[#d8a962]/15'
                                  : 'border-[var(--line)] bg-[var(--bg)] hover:border-[var(--line-strong)] hover:bg-[var(--surface-subtle)]'
                              }`}
                            >
                              {tItem.isToken ? (
                                <div className="w-8 h-11 rounded bg-[var(--surface-subtle)] border border-[var(--line-strong)] flex items-center justify-center font-mono-num text-[9px] shrink-0">
                                  TK
                                </div>
                              ) : (
                                <div className="w-8 h-11 rounded overflow-hidden border border-[var(--line-strong)] shrink-0">
                                  <CardArtwork card={tCard} variant="thumb" className="w-full h-full" />
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <div className="text-[12.5px] font-medium truncate">{tItem.name}</div>
                                <div className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                                  {owner} {tStats ? `· ${tStats.power}/${tStats.toughness}` : ''}
                                  {isCurrent ? ' · Attached' : ''}
                                </div>
                              </div>
                              <Paperclip className="w-3.5 h-3.5 text-[#d8a962] shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              ) : (
                /* Parsed Oracle Mechanics */
                <div className="space-y-1.5">
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    Card Mechanics
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {getCardMechanics(activeMechanicCard.card, activeMechanicCard.item).map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => {
                          const it = activeMechanicCard.item;
                          const cd = activeMechanicCard.card;
                          if (act.kind === 'attach') {
                            setAttachPicker({
                              sourceItem: it,
                              sourceCard: cd,
                              attachKind: act.attachKind || 'equipment',
                              equipCost: act.equipCost || '{0}',
                            });
                            return;
                          }
                          if (act.kind === 'detach') {
                            setPlayer((p) => ({
                              ...p,
                              battlefield: p.battlefield.map((c) =>
                                c.uid === it.uid ? { ...c, attachedTo: null } : c
                              ),
                            }));
                            appendLog(`Detached ${it.name}`);
                            setLastLocalAction(`Detached ${it.name}`);
                            setActiveMechanicCard(null);
                            return;
                          }
                          if (act.kind === 'crew') {
                            setPlayer((p) => ({
                              ...p,
                              battlefield: p.battlefield.map((c) =>
                                c.uid === it.uid ? { ...c, crewed: !c.crewed } : c
                              ),
                            }));
                            appendLog(`${it.name}: ${it.crewed ? 'no longer crewed' : 'crewed as a creature!'}`);
                            setLastLocalAction(`Crewed ${it.name}`);
                            setActiveMechanicCard(null);
                            return;
                          }
                          if (act.kind === 'loyalty') {
                            const startLoy = it.counters ?? (parseInt(cd?.loyalty, 10) || 3);
                            const nextLoy = startLoy + (act.delta || 0);
                            if (nextLoy <= 0) {
                              handleMoveCardZone('player', it, 'battlefield', 'graveyard');
                              appendLog(`${it.name} loyalty hit 0 — moved to graveyard`);
                            } else {
                              setPlayer((p) => ({
                                ...p,
                                battlefield: p.battlefield.map((c) =>
                                  c.uid === it.uid ? { ...c, counters: nextLoy } : c
                                ),
                              }));
                              appendLog(`${it.name}: ${act.label} (Loyalty ${nextLoy})`);
                            }
                            setLastLocalAction(`Activated ${it.name} loyalty`);
                            setActiveMechanicCard(null);
                            return;
                          }
                          if (act.kind === 'sac_draw') {
                            handleMoveCardZone('player', it, 'battlefield', 'graveyard');
                            handleDraw({ fromEffect: true, source: it.name });
                            appendLog(`Sacrificed ${it.name}: drew a card`);
                            setLastLocalAction(`Sacrificed ${it.name}`);
                            setActiveMechanicCard(null);
                            return;
                          }
                          if (act.kind === 'transform') {
                            if (strictRules && act.sorceryOnly && turnStage !== 'main1' && turnStage !== 'main2') {
                              setRuleAlert(`${it.name}: Transform can only be activated at sorcery speed (Main Phase).`);
                              return;
                            }
                            const check = evaluateManaPayment({
                              manaCost: act.cost,
                              manaPool,
                              battlefield: player.battlefield,
                              treasureCount,
                              getCard,
                              deckColors,
                              life: player.life,
                            });
                            if (strictRules && !check.playable) {
                              setRuleAlert(`${it.name}: ${check.shortfallLabel || `Need ${act.cost} to transform`}`);
                              return;
                            }
                            if (check.plan) applyPaymentPlan(check.plan);
                            const nextFlipped = !it.flipped;
                            const baseC = getCard(it.name);
                            const newFaceName = nextFlipped ? baseC?.backFace?.name || it.name.split(' // ')[1] || it.name : it.name.split(' // ')[0] || it.name;
                            setPlayer((p) => ({
                              ...p,
                              battlefield: p.battlefield.map((c) =>
                                c.uid === it.uid ? { ...c, flipped: nextFlipped } : c
                              ),
                            }));
                            const lifeNote = check.lifeCost > 0 ? ` (paid ${check.lifeCost} life for Phyrexian mana)` : '';
                            appendLog(`Transformed ${it.name} → ${newFaceName}${lifeNote}`);
                            setLastLocalAction(`Transformed into ${newFaceName}`);
                            pushTriggers([{ source: newFaceName, effect: `Transformed!${lifeNote}`, kind: 'etb' }]);
                            setActiveMechanicCard(null);
                            return;
                          }
                          if (act.kind === 'flip') {
                            setPlayer((p) => ({
                              ...p,
                              battlefield: p.battlefield.map((c) =>
                                c.uid === it.uid ? { ...c, flipped: !c.flipped } : c
                              ),
                            }));
                            appendLog(`Flipped ${it.name}`);
                            setLastLocalAction(`Flipped ${it.name}`);
                            setActiveMechanicCard(null);
                            return;
                          }
                          if (act.kind === 'search') {
                            setSearchText('');
                            setLibrarySearch({
                              filter: act.filter,
                              sourceItem: it,
                              lifeCost: act.lifeCost || 0,
                              sacrifices: Boolean(act.sacrifices),
                            });
                            setActiveMechanicCard(null);
                            return;
                          }
                          if (act.kind === 'draw') {
                            for (let i = 0; i < (act.amount || 1); i++) handleDraw({ fromEffect: true, source: it.name });
                            appendLog(`${it.name}: drew ${act.amount}`);
                          } else if (act.kind === 'scry' || act.kind === 'surveil') {
                            setPeekZone('scry');
                            setActiveMechanicCard(null);
                            return;
                          } else if (act.kind === 'mill') {
                            setPlayer((p) => {
                              const milled = p.library.slice(0, act.amount || 1);
                              return { ...p, library: p.library.slice(act.amount || 1), graveyard: [...milled, ...p.graveyard] };
                            });
                            appendLog(`${it.name}: milled ${act.amount}`);
                          } else if (act.kind === 'gain_life') {
                            setPlayer((p) => ({ ...p, life: p.life + (act.amount || 1) }));
                            appendLog(`${it.name}: gained ${act.amount} life`);
                          } else if (act.kind === 'lose_life') {
                            setPlayer((p) => ({
                              ...p,
                              life: p.life - (act.amount || 1),
                              battlefield: act.untap
                                ? p.battlefield.map((c) => (c.uid === it.uid ? { ...c, tapped: false } : c))
                                : p.battlefield,
                            }));
                            appendLog(`${it.name}: paid ${act.amount} life`);
                          } else if (act.kind === 'token' && act.token) {
                            for (let i = 0; i < (act.token.count || 1); i++) {
                              handleSpawnToken(act.token.name, act.token.stats, act.token.color);
                            }
                            appendLog(`${it.name}: created ${act.token.count}× ${act.token.name}`);
                          } else if (act.kind === 'counter') {
                            setPlayer((p) => ({
                              ...p,
                              battlefield: p.battlefield.map((c) =>
                                c.uid === it.uid
                                  ? { ...c, counters: Math.max(0, (c.counters || 0) + (act.delta || 1)) }
                                  : c
                              ),
                            }));
                          } else if (act.kind === 'declare_choice') {
                            setDeclarationModal({
                              sourceItem: it,
                              sourceCard: activeMechanicCard.card,
                              decl: act.declaration,
                              customInput: it.chosenValue || '',
                              isSpell: false,
                            });
                            setActiveMechanicCard(null);
                            return;
                          } else if (act.kind === 'phase_toggle') {
                            setPlayer((p) => ({
                              ...p,
                              battlefield: p.battlefield.map((c) =>
                                c.uid === it.uid ? { ...c, phasedOut: !c.phasedOut } : c
                              ),
                            }));
                            appendLog(`${it.name}: ${it.phasedOut ? 'phased in' : 'phased out'}`);
                            setActiveMechanicCard(null);
                            return;
                          } else if (act.kind === 'goad_toggle') {
                            setPlayer((p) => ({
                              ...p,
                              battlefield: p.battlefield.map((c) =>
                                c.uid === it.uid ? { ...c, goaded: !c.goaded } : c
                              ),
                            }));
                            appendLog(`${it.name}: ${it.goaded ? 'goad cleared' : 'goaded'}`);
                            setActiveMechanicCard(null);
                            return;
                          } else if (act.kind === 'strip_counters') {
                            setPendingTargetSpell({
                              kind: 'ability',
                              sourceItem: it,
                              sourceCard: activeMechanicCard.card,
                              targetSpec: { effect: 'strip_counters', targetFilter: 'any_permanent', label: 'Remove All Counters', amount: 0 },
                              plan: null,
                            });
                            setActiveMechanicCard(null);
                            return;
                          } else if (act.kind === 'bounce') {
                            setPendingTargetSpell({
                              kind: 'ability',
                              sourceItem: it,
                              sourceCard: activeMechanicCard.card,
                              targetSpec: { effect: 'bounce', targetFilter: 'creature', label: 'Return to Hand', amount: 0 },
                              plan: null,
                            });
                            setActiveMechanicCard(null);
                            return;
                          } else if (act.kind === 'blink') {
                            setPlayer((p) => ({
                              ...p,
                              battlefield: p.battlefield.map((c) =>
                                c.uid === it.uid ? { ...c, tapped: false, summoningSick: false } : c
                              ),
                            }));
                            appendLog(`${it.name}: blinked`);
                          }
                          setLastLocalAction(`Activated ${it.name}`);
                          setActiveMechanicCard(null);
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
                          act.primary
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                            : 'border border-[var(--line-strong)] bg-[var(--bg)] hover:bg-[var(--surface-subtle)]'
                        }`}
                      >
                        {act.kind === 'attach' ? <Paperclip className="w-3 h-3" /> : <Zap className="w-3 h-3" />}
                        {act.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Manual Move & Token Copy Controls */}
              <div className="space-y-2 pt-3 border-t border-[var(--line)]">
                {/* Keyword Counters quick toggle (Flying, Deathtouch, Indestructible, Lifelink, Hexproof, etc.) */}
                <div className="space-y-1">
                  <div className="font-mono-num text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    Keyword Counters
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {KEYWORD_COUNTER_TYPES.slice(0, 8).map((kw) => {
                      const hasKw = (activeMechanicCard.item.keywordCounters || []).includes(kw);
                      return (
                        <button
                          key={kw}
                          type="button"
                          onClick={() => {
                            const uid = activeMechanicCard.item.uid;
                            setPlayer((p) => ({
                              ...p,
                              battlefield: p.battlefield.map((c) => {
                                if (c.uid !== uid) return c;
                                const list = c.keywordCounters || [];
                                return {
                                  ...c,
                                  keywordCounters: list.includes(kw)
                                    ? list.filter((x) => x !== kw)
                                    : [...list, kw],
                                };
                              }),
                            }));
                            setActiveMechanicCard((prev) => {
                              if (!prev) return null;
                              const list = prev.item.keywordCounters || [];
                              return {
                                ...prev,
                                item: {
                                  ...prev.item,
                                  keywordCounters: list.includes(kw)
                                    ? list.filter((x) => x !== kw)
                                    : [...list, kw],
                                },
                              };
                            });
                          }}
                          className={`px-2 py-0.5 rounded-full text-[10px] capitalize cursor-pointer border transition-colors ${
                            hasKw
                              ? 'bg-[#e0d2b5] text-[#120f0d] border-[#e0d2b5] font-semibold'
                              : 'border-[var(--line)] bg-[var(--bg)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                          }`}
                        >
                          {kw}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      handleCreateTokenCopy(activeMechanicCard.item, {
                        notLegendary: copyNotLegendary,
                        addKeywords: copyGrantHaste ? ['haste'] : [],
                      });
                      setAttachPicker(null);
                      setActiveMechanicCard(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#e0d2b5]/20 border border-[#e0d2b5]/50 text-[#e0d2b5] text-[11px] font-medium hover:bg-[#e0d2b5]/30 cursor-pointer"
                    title="Rule 707: copies printed abilities only (no attachments, counters, commander status, or cast triggers)"
                  >
                    <Copy className="w-3 h-3" />
                    Token Copy
                  </button>
                  <label className="inline-flex items-center gap-1 text-[10px] text-[var(--ink-muted)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={copyNotLegendary}
                      onChange={(e) => setCopyNotLegendary(e.target.checked)}
                      className="rounded accent-[#d8a962]"
                    />
                    Nonlegendary
                  </label>
                  <label className="inline-flex items-center gap-1 text-[10px] text-[var(--ink-muted)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={copyGrantHaste}
                      onChange={(e) => setCopyGrantHaste(e.target.checked)}
                      className="rounded accent-[#d8a962]"
                    />
                    Haste
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(!strictRules ||
                    isItemLand(activeMechanicCard.item) ||
                    Boolean(getPermanentManaSource(activeMechanicCard.card, deckColors)) ||
                    hasTapAbility(activeMechanicCard.card)) && (
                    <button
                      onClick={() => {
                        handleTapPermanent(activeMechanicCard.item);
                        setAttachPicker(null);
                        setActiveMechanicCard(null);
                      }}
                      className="px-2.5 py-1 rounded-full border border-[var(--line-strong)] text-[11.5px] cursor-pointer"
                    >
                      {activeMechanicCard.item.tapped ? 'Untap' : 'Tap'}
                    </button>
                  )}
                <button
                  onClick={() => {
                    handleMoveCardZone('player', activeMechanicCard.item, 'battlefield', 'hand');
                    setAttachPicker(null);
                    setActiveMechanicCard(null);
                  }}
                  className="px-2.5 py-1 rounded-full border border-[var(--line-strong)] text-[11.5px] cursor-pointer"
                >
                  To Hand
                </button>
                <button
                  onClick={() => {
                    handleMoveCardZone('player', activeMechanicCard.item, 'battlefield', 'graveyard');
                    setAttachPicker(null);
                    setActiveMechanicCard(null);
                  }}
                  className="px-2.5 py-1 rounded-full border border-[var(--line-strong)] text-[11.5px] cursor-pointer"
                >
                  {activeMechanicCard.item.fromCmdr ? 'To Cmdr Zone' : 'Sacrifice / GY'}
                </button>
                <button
                  onClick={() => {
                    handleMoveCardZone('player', activeMechanicCard.item, 'battlefield', 'exile');
                    setAttachPicker(null);
                    setActiveMechanicCard(null);
                  }}
                  className="px-2.5 py-1 rounded-full border border-[var(--danger)]/40 text-[var(--danger)] text-[11.5px] cursor-pointer"
                >
                  Exile
                </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Filtered Library Search Modal (Fetchlands like Polluted Delta, Tutors, Ramp) */}
      {librarySearch &&
        createPortal(
          <div
            className="fixed inset-0 z-[135] flex items-center justify-center p-4 bg-black/65 backdrop-blur-[3px]"
            onClick={() => setLibrarySearch(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-modal w-full max-w-2xl max-h-[84vh] flex flex-col rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] overflow-hidden"
              style={{ boxShadow: 'var(--shadow-float)' }}
            >
              <div className="px-5 pt-4 pb-3 border-b border-[var(--line)] space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[17px] font-semibold">
                      Search Library · {librarySearch.filter.label}
                    </h3>
                    <p className="text-[12px] text-[var(--ink-muted)] mt-0.5">
                      From <strong>{librarySearch.sourceItem?.name}</strong>
                      {librarySearch.lifeCost ? ` · Pay ${librarySearch.lifeCost} life` : ''}
                      {librarySearch.sacrifices ? ' · Sacrifice source' : ''}
                      {' · '}Destination: <strong className="capitalize">{librarySearch.filter.destination}</strong>
                      {librarySearch.filter.tapped ? ' (tapped)' : ''} · Auto-shuffles library
                    </p>
                  </div>
                  <button onClick={() => setLibrarySearch(null)} className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Filter matching cards…"
                    className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px]"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4">
                {(() => {
                  const q = searchText.trim().toLowerCase();
                  const seen = new Set();
                  const matches = player.library.filter((libItem) => {
                    const c = getCard(libItem.name);
                    if (!matchesSearchFilter(c, librarySearch.filter)) return false;
                    if (q && !libItem.name.toLowerCase().includes(q) && !(c.typeLine || '').toLowerCase().includes(q)) return false;
                    if (seen.has(libItem.name)) return false;
                    seen.add(libItem.name);
                    return true;
                  });

                  if (!matches.length) {
                    return (
                      <div className="py-12 text-center text-[13px] text-[var(--ink-muted)]">
                        No matching {librarySearch.filter.label} cards remaining in your library.
                      </div>
                    );
                  }

                  return (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                      {matches.map((cand) => (
                        <button
                          key={cand.uid}
                          type="button"
                          onClick={() => {
                            const dest = librarySearch.filter.destination;
                            const tapped = Boolean(librarySearch.filter.tapped);
                            setPlayer((prev) => {
                              let lib = prev.library.filter((c) => c.uid !== cand.uid);
                              lib = shuffle(lib);
                              let bf = [...prev.battlefield];
                              let gy = [...prev.graveyard];
                              let hand = [...prev.hand];
                              let life = prev.life - (librarySearch.lifeCost || 0);

                              if (librarySearch.sacrifices && librarySearch.sourceItem) {
                                const detached = detachFromRemovedUids(bf, new Set([librarySearch.sourceItem.uid]));
                                bf = detached.nextBattlefield;
                                gy = [librarySearch.sourceItem, ...detached.extraGraveyard, ...gy];
                              }
                              const candCard = getCard(cand.name);
                              const fetched = {
                                ...cand,
                                tapped,
                                summoningSick: dest === 'battlefield' ? isCreatureCard(candCard) : false,
                              };
                              if (dest === 'battlefield') bf.push(fetched);
                              else if (dest === 'graveyard') gy = [fetched, ...gy];
                              else if (dest === 'top') lib = [fetched, ...lib];
                              else hand.push(fetched);

                              return { ...prev, life, library: lib, battlefield: bf, graveyard: gy, hand };
                            });
                            appendLog(
                              `Fetched ${cand.name} (${dest}${tapped ? ' tapped' : ''}) via ${librarySearch.sourceItem?.name} & shuffled`
                            );
                            if (librarySearch.sacrifices && librarySearch.sourceItem) {
                              triggerZoneFx(librarySearch.sourceItem.name, 'grave');
                            }
                            castVoice('land', { actor: 'You', card: cand.name });
                            setLastLocalAction(`Fetched ${cand.name}`);
                            setLibrarySearch(null);
                          }}
                          className="group text-left space-y-1 cursor-pointer"
                        >
                          <div className="aspect-[63/88] rounded-lg overflow-hidden border border-[var(--line)] group-hover:ring-2 group-hover:ring-[var(--accent)] transition-all">
                            <CardArtwork card={getCard(cand.name)} className="w-full h-full" />
                          </div>
                          <div className="text-[11px] font-medium truncate text-center text-[var(--ink)]">
                            {cand.name}
                          </div>
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Portaled Target Creature / Permanent Picker Modal */}
      {pendingTargetSpell &&
        createPortal(
          <div
            className={`${themeClass} fixed inset-0 z-[140] flex items-center justify-center p-4 bg-black/65 backdrop-blur-[3px]`}
            onClick={() => setPendingTargetSpell(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-modal w-full max-w-md rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] p-5 space-y-3.5"
              style={{ boxShadow: 'var(--shadow-float)' }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[#e0b872]">
                    Choose Target · {pendingTargetSpell.targetSpec.label}
                  </div>
                  <h3 className="text-[16px] font-semibold mt-0.5">{pendingTargetSpell.sourceItem.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingTargetSpell(null)}
                  className="p-1 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"
                  aria-label="Cancel targeting"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {(() => {
                const { targetSpec } = pendingTargetSpell;
                const oppTargets = (mode === 'pvp' ? pvpOpponent?.battlefield || [] : bot.battlefield)
                  .map((it) => ({ item: it, card: getCard(it.name), owner: 'bot' }))
                  .filter(({ card }) => matchesTargetFilter(card, targetSpec.targetFilter));
                const ownTargets = player.battlefield
                  .map((it) => ({ item: it, card: getEffectiveCardForItem(it, getCard), owner: 'player' }))
                  .filter(({ card }) => matchesTargetFilter(card, targetSpec.targetFilter));
                const all = [...oppTargets, ...ownTargets];

                const resolveOn = (owner, targetItem, targetCard) => {
                  const { kind, sourceItem, sourceCard, plan } = pendingTargetSpell;
                  if (kind === 'spell') {
                    if (plan) applyPaymentPlan(plan);
                    setSpellsCastThisTurn((n) => n + 1);
                    setPlayer((p) => ({
                      ...p,
                      hand: p.hand.filter((c) => c.uid !== sourceItem.uid),
                      graveyard: [sourceItem, ...p.graveyard],
                    }));
                    triggerZoneFx(sourceCard, 'grave');
                  }
                  const setter = owner === 'bot' ? setBot : setPlayer;
                  const eff = targetSpec.effect;
                  if (eff === 'phase_out') {
                    setter((st) => ({
                      ...st,
                      battlefield: st.battlefield.map((c) =>
                        c.uid === targetItem.uid
                          ? { ...c, phasedOut: true, counters: (c.counters || 0) + (targetSpec.amount || 0) }
                          : c
                      ),
                    }));
                    appendLog(`${sourceItem.name}: phased out ${targetItem.name}${targetSpec.amount ? ` (+${targetSpec.amount}/+${targetSpec.amount} counter)` : ''}`);
                  } else if (eff === 'strip_counters') {
                    setter((st) => ({
                      ...st,
                      battlefield: st.battlefield.map((c) =>
                        c.uid === targetItem.uid ? { ...c, counters: 0 } : c
                      ),
                    }));
                    appendLog(`${sourceItem.name}: removed all counters from ${targetItem.name}`);
                  } else if (eff === 'exile_until_leaves') {
                    setter((st) => {
                      const res = detachFromRemovedUids(st.battlefield, new Set([targetItem.uid]));
                      return {
                        ...st,
                        battlefield: res.nextBattlefield,
                        graveyard: [...res.extraGraveyard, ...st.graveyard],
                        exile: targetItem.isTokenCopy ? st.exile : [{ ...targetItem, attachedTo: null }, ...st.exile],
                      };
                    });
                    setPlayer((p) => ({
                      ...p,
                      battlefield: p.battlefield.map((c) =>
                        c.uid === sourceItem.uid ? { ...c, exiledCards: [...(c.exiledCards || []), targetItem] } : c
                      ),
                    }));
                    triggerZoneFx(targetItem.name, 'exile');
                    appendLog(`${sourceItem.name}: exiled ${targetItem.name} until ${sourceItem.name} leaves play`);
                    castVoice('removal', { card: targetItem.name, exile: true });
                  } else if (eff === 'destroy' || eff === 'exile') {
                    const isExile = eff === 'exile';
                    const tStats = isCreatureCard(targetCard) ? getCreatureStats(targetCard, targetItem.tokenStats) : null;
                    setter((st) => {
                      const res = detachFromRemovedUids(st.battlefield, new Set([targetItem.uid]));
                      const bonusLife = isExile && targetSpec.grantsControllerLifePower && tStats ? Math.max(0, tStats.power) : 0;
                      const nextLife = (st.life ?? 40) + bonusLife;
                      if (targetItem.isTokenCopy) {
                        return { ...st, life: nextLife, battlefield: res.nextBattlefield, graveyard: [...res.extraGraveyard, ...st.graveyard] };
                      }
                      return {
                        ...st,
                        life: nextLife,
                        battlefield: res.nextBattlefield,
                        graveyard: !isExile && !targetItem.fromCmdr
                          ? [{ ...targetItem, attachedTo: null }, ...res.extraGraveyard, ...st.graveyard]
                          : [...res.extraGraveyard, ...st.graveyard],
                        exile: isExile && !targetItem.fromCmdr ? [{ ...targetItem, attachedTo: null }, ...st.exile] : st.exile,
                        commandZone: targetItem.fromCmdr
                          ? [...st.commandZone, { ...targetItem, tapped: false, attachedTo: null }]
                          : st.commandZone,
                      };
                    });
                    // Replacement token (Beast Within, Generous Gift, Pongify, Rapid Hybridization)
                    if (targetSpec.replacementToken) {
                      const rt = targetSpec.replacementToken;
                      if (owner === 'player') {
                        handleSpawnToken(rt.name, rt.stats, rt.color);
                      } else if (owner === 'bot') {
                        setBot((bs) => ({
                          ...bs,
                          battlefield: [...bs.battlefield, { uid: `tok-${Date.now()}`, name: `${rt.name} Token`, isToken: true, tapped: false, tokenStats: { power: 3, toughness: 3, keywords: [] } }],
                        }));
                      }
                    }
                    // Path to Exile: offer basic land fetch if targeting your own creature
                    if (targetSpec.grantsControllerBasicLand && owner === 'player') {
                      setLibrarySearch({
                        filter: { kind: 'land', subtypes: [], basicOnly: true, destination: 'battlefield', tapped: true, label: 'Basic Land' },
                        sourceItem,
                        lifeCost: 0,
                        sacrifices: false,
                      });
                    }
                    triggerZoneFx(targetItem.name, isExile ? 'exile' : 'grave');
                    appendLog(
                      `${sourceItem.name}: ${isExile ? 'exiled' : 'destroyed'} ${targetItem.name}${
                        targetSpec.grantsControllerLifePower && tStats ? ` (+${tStats.power} life)` : ''
                      }${targetSpec.replacementToken ? ` (controller got 3/3 ${targetSpec.replacementToken.name})` : ''}`
                    );
                    castVoice('removal', { card: targetItem.name, exile: isExile });
                  } else if (eff === 'bounce') {
                    setter((st) => {
                      const res = detachFromRemovedUids(st.battlefield, new Set([targetItem.uid]));
                      return {
                        ...st,
                        battlefield: res.nextBattlefield,
                        graveyard: [...res.extraGraveyard, ...st.graveyard],
                        hand: targetItem.isTokenCopy ? st.hand : [...st.hand, { ...targetItem, tapped: false, attachedTo: null }],
                      };
                    });
                    appendLog(`${sourceItem.name}: bounced ${targetItem.name} to hand`);
                  } else if (eff === 'tap') {
                    setter((st) => ({
                      ...st,
                      battlefield: st.battlefield.map((c) =>
                        c.uid === targetItem.uid ? { ...c, tapped: true } : c
                      ),
                    }));
                    appendLog(`${sourceItem.name}: tapped ${targetItem.name}`);
                  } else if (eff === 'goad') {
                    setter((st) => ({
                      ...st,
                      battlefield: st.battlefield.map((c) =>
                        c.uid === targetItem.uid ? { ...c, goaded: true } : c
                      ),
                    }));
                    appendLog(`${sourceItem.name}: goaded ${targetItem.name}`);
                  } else if (eff === 'counter_plus') {
                    setter((st) => ({
                      ...st,
                      battlefield: st.battlefield.map((c) =>
                        c.uid === targetItem.uid ? { ...c, counters: (c.counters || 0) + (targetSpec.amount || 1) } : c
                      ),
                    }));
                    appendLog(`${sourceItem.name}: put +1/+1 counter on ${targetItem.name}`);
                  } else if (eff === 'damage') {
                    const bfForTarget = owner === 'bot' ? bot.battlefield : player.battlefield;
                    const stats = getEffectiveCreatureStats(targetItem, bfForTarget);
                    const dmg = targetSpec.amount || 1;
                    const isIndestructible = Boolean(stats.keywords?.includes('indestructible'));
                    if (dmg >= stats.toughness && !isIndestructible) {
                      setter((st) => {
                        const res = detachFromRemovedUids(st.battlefield, new Set([targetItem.uid]));
                        return {
                          ...st,
                          battlefield: res.nextBattlefield,
                          graveyard: targetItem.isTokenCopy || targetItem.fromCmdr
                            ? [...res.extraGraveyard, ...st.graveyard]
                            : [{ ...targetItem, attachedTo: null }, ...res.extraGraveyard, ...st.graveyard],
                          commandZone: targetItem.fromCmdr
                            ? [...st.commandZone, { ...targetItem, tapped: false, attachedTo: null }]
                            : st.commandZone,
                        };
                      });
                      triggerZoneFx(targetItem.name, 'grave');
                      appendLog(`${sourceItem.name}: dealt ${dmg} damage to ${targetItem.name} (lethal!)`);
                      castVoice('removal', { card: targetItem.name, exile: false });
                    } else {
                      appendLog(`${sourceItem.name}: dealt ${dmg} damage to ${targetItem.name} (${stats.toughness - dmg} toughness remaining)`);
                      castVoice('damage', { amount: dmg, target: targetItem.name });
                    }
                  }
                  setLastLocalAction(`${sourceItem.name} → ${targetItem.name}`);
                  setPendingTargetSpell(null);
                };

                if (all.length === 0) {
                  return (
                    <p className="text-[12px] text-[var(--ink-muted)] py-4 text-center">
                      No valid targets remaining on the battlefield.
                    </p>
                  );
                }
                return (
                  <div className="max-h-[260px] overflow-y-auto space-y-1.5 pr-1">
                    {all.map(({ item: tItem, card: tCard, owner }) => {
                      const blocked = strictRules ? isUntargetable(tCard, owner) : null;
                      const stats = isCreatureCard(tCard) ? getCreatureStats(tCard, tItem.tokenStats) : null;
                      return (
                        <button
                          key={`${owner}-${tItem.uid}`}
                          type="button"
                          disabled={Boolean(blocked) || (owner === 'bot' && mode === 'pvp')}
                          onClick={() => resolveOn(owner, tItem, tCard)}
                          className="w-full flex items-center gap-2.5 p-2 rounded-xl border border-[var(--line)] bg-[var(--bg)] hover:border-[#d8a962] disabled:opacity-45 disabled:cursor-not-allowed text-left cursor-pointer transition-colors"
                        >
                          <div className="w-8 h-11 rounded overflow-hidden border border-[var(--line-strong)] shrink-0">
                            <CardArtwork card={tCard} variant="thumb" className="w-full h-full" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-[12.5px] font-medium truncate">{tItem.name}</div>
                            <div className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                              {owner === 'bot' ? 'Opponent' : 'You'}
                              {stats ? ` · ${stats.power + (tItem.counters || 0)}/${stats.toughness + (tItem.counters || 0)}` : ''}
                              {blocked ? ` · Untargetable (${blocked})` : ''}
                            </div>
                          </div>
                          {!blocked && <Zap className="w-3.5 h-3.5 text-[#d8a962] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
              <button
                type="button"
                onClick={() => setPendingTargetSpell(null)}
                className="w-full py-2 rounded-full border border-[var(--line-strong)] text-[12px] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Cancel (Keep in hand)
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Portaled Hand Choice Modal (Brainstorm / Jace [0] / Faithless Looting / Frantic Search / Thrill) */}
      {handChoice &&
        createPortal(
          <div
            className={`${themeClass} fixed inset-0 z-[142] flex items-center justify-center p-4 bg-black/70 backdrop-blur-[4px]`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="animate-modal w-full max-w-3xl max-h-[86vh] rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] p-5 flex flex-col gap-4" style={{ boxShadow: 'var(--shadow-float)' }}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[#e0b872]">
                    {handChoice.mode === 'top' ? 'Put Back on Library' : 'Discard From Hand'} · {handChoice.selectedUids.length}/{Math.min(handChoice.pickCount, player.hand.length)} selected
                  </div>
                  <h3 className="text-[18px] font-semibold mt-0.5">{handChoice.sourceName}</h3>
                  <p className="text-[12.5px] text-[var(--ink-secondary)] mt-0.5">{handChoice.prompt}</p>
                </div>
                {!handChoice.drawFirst && (
                  <button
                    type="button"
                    onClick={() => setHandChoice(null)}
                    className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3 pr-1">
                {player.hand.map((hItem) => {
                  const hCard = getCard(hItem.name);
                  const selIdx = handChoice.selectedUids.indexOf(hItem.uid);
                  const isSel = selIdx >= 0;
                  const need = Math.min(handChoice.pickCount, player.hand.length);
                  return (
                    <button
                      key={hItem.uid}
                      type="button"
                      onClick={() => {
                        setHandChoice((prev) => {
                          if (!prev) return null;
                          if (prev.selectedUids.includes(hItem.uid)) {
                            return { ...prev, selectedUids: prev.selectedUids.filter((u) => u !== hItem.uid) };
                          }
                          if (prev.selectedUids.length >= need) return prev;
                          return { ...prev, selectedUids: [...prev.selectedUids, hItem.uid] };
                        });
                      }}
                      onMouseEnter={(e) => showHover(e, hItem.name)}
                      onMouseMove={moveHover}
                      onMouseLeave={hideHover}
                      className={`group relative text-left rounded-xl overflow-hidden border transition-all cursor-pointer ${
                        isSel
                          ? handChoice.mode === 'top'
                            ? 'border-[#e0b872] ring-2 ring-[#e0b872] -translate-y-1'
                            : 'border-[#cf6d66] ring-2 ring-[#cf6d66] -translate-y-1'
                          : 'border-[var(--line)] hover:border-[var(--line-strong)]'
                      }`}
                    >
                      <div className="aspect-[63/88] w-full">
                        <CardArtwork card={hCard} className="w-full h-full" />
                      </div>
                      {isSel && (
                        <span
                          className={`absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full font-mono-num text-[10px] font-bold shadow ${
                            handChoice.mode === 'top'
                              ? 'bg-[#e0b872] text-[#120f0d]'
                              : 'bg-[#cf6d66] text-white'
                          }`}
                        >
                          {handChoice.mode === 'top' ? (selIdx === 0 ? '#1 TOP' : `#${selIdx + 1}`) : 'DISC'}
                        </span>
                      )}
                      <div className="px-1.5 py-1 bg-black/75 text-[10.5px] font-medium text-white truncate">
                        {hItem.name}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--line)]">
                <span className="text-[11.5px] text-[var(--ink-muted)]">
                  {handChoice.mode === 'top'
                    ? 'Click order matters: #1 goes on top of your library, #2 right underneath.'
                    : handChoice.untapLands > 0
                    ? `Also untaps up to ${handChoice.untapLands} lands on resolve.`
                    : handChoice.drawAfter > 0
                    ? `Then automatically draws ${handChoice.drawAfter} card(s).`
                    : 'Selected cards move to your graveyard.'}
                </span>
                <button
                  type="button"
                  disabled={handChoice.selectedUids.length < Math.min(handChoice.pickCount, player.hand.length)}
                  onClick={() => {
                    const { sourceName, mode: hcMode, selectedUids, drawAfter, untapLands } = handChoice;
                    const selSet = new Set(selectedUids);
                    const pickedOrdered = selectedUids
                      .map((u) => player.hand.find((c) => c.uid === u))
                      .filter(Boolean);
                    setPlayer((prev) => {
                      const remainingHand = prev.hand.filter((c) => !selSet.has(c.uid));
                      let nextLib = [...prev.library];
                      let nextGy = [...prev.graveyard];
                      let nextHand = remainingHand;
                      let nextBf = prev.battlefield;

                      if (hcMode === 'top') {
                        // #1 goes on very top (index 0), #2 right below it (index 1)
                        nextLib = [...pickedOrdered, ...nextLib];
                      } else {
                        nextGy = [...pickedOrdered.map((c) => ({ ...c, tapped: false })), ...nextGy];
                      }
                      if (drawAfter > 0) {
                        const take = Math.min(drawAfter, nextLib.length);
                        nextHand = [...nextHand, ...nextLib.slice(0, take)];
                        nextLib = nextLib.slice(take);
                      }
                      if (untapLands > 0) {
                        let left = untapLands;
                        nextBf = nextBf.map((c) => {
                          if (left > 0 && isItemLand(c) && c.tapped) {
                            left -= 1;
                            return { ...c, tapped: false, manaSpentThisTurn: false, tappedForColor: null, tappedForAmount: 0 };
                          }
                          return c;
                        });
                      }
                      return { ...prev, hand: nextHand, library: nextLib, graveyard: nextGy, battlefield: nextBf };
                    });
                    if (hcMode === 'discard' && pickedOrdered[0]) {
                      triggerZoneFx(pickedOrdered[0].name, 'grave');
                    }
                    appendLog(
                      hcMode === 'top'
                        ? `${sourceName}: put ${pickedOrdered.map((c) => c.name).join(', ')} on top of library (#1 = top)`
                        : `${sourceName}: discarded ${pickedOrdered.map((c) => c.name).join(', ')}${drawAfter ? ` & drew ${drawAfter}` : ''}${untapLands ? ` & untapped up to ${untapLands} lands` : ''}`
                    );
                    setLastLocalAction(`Resolved ${sourceName}`);
                    setHandChoice(null);
                  }}
                  className="px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
                >
                  Confirm ({handChoice.selectedUids.length}/{Math.min(handChoice.pickCount, player.hand.length)})
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Portaled Library Top Manipulation Modal (Ponder / Preordain / Opt / Serum Visions / Consider / Impulse / Dig / Stock Up / Expressive) */}
      {topSelect &&
        createPortal(
          <div
            className={`${themeClass} fixed inset-0 z-[142] flex items-center justify-center p-4 bg-black/70 backdrop-blur-[4px]`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="animate-modal w-full max-w-3xl max-h-[86vh] rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] p-5 flex flex-col gap-4" style={{ boxShadow: 'var(--shadow-float)' }}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[#e0b872]">
                    Top {topSelect.cards.length} Cards · {topSelect.mode.toUpperCase()}
                  </div>
                  <h3 className="text-[18px] font-semibold mt-0.5">{topSelect.sourceName}</h3>
                </div>
                {topSelect.mode !== 'pick' && (
                  <button type="button" onClick={() => setTopSelect(null)} className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer" aria-label="Close">
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {topSelect.cards.length === 0 ? (
                <p className="text-[13px] text-[var(--ink-muted)] py-6 text-center">Your library is empty.</p>
              ) : (
                <div className="flex-1 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 pr-1">
                  {topSelect.cards.map((cItem, idx) => {
                    const dest = topSelect.assignments[cItem.uid] || 'top';
                    const destOptions =
                      topSelect.mode === 'expressive'
                        ? [['hand', 'Hand'], ['bottom', 'Bottom'], ['exile', 'Exile']]
                        : topSelect.mode === 'pick'
                        ? [['hand', 'Hand'], [topSelect.restDest, topSelect.restDest === 'graveyard' ? 'GY' : 'Bottom']]
                        : topSelect.mode === 'surveil'
                        ? [['top', 'Top'], ['graveyard', 'GY']]
                        : topSelect.mode === 'ponder'
                        ? [['top', 'Top']]
                        : [['top', 'Top'], ['bottom', 'Bottom']];
                    return (
                      <div key={cItem.uid} className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-2 flex flex-col gap-2">
                        <div className="aspect-[63/88] rounded-lg overflow-hidden relative" onMouseEnter={(e) => showHover(e, cItem.name)} onMouseMove={moveHover} onMouseLeave={hideHover}>
                          <CardArtwork card={getCard(cItem.name)} className="w-full h-full" />
                          {dest === 'top' && (
                            <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#e0b872] text-[#120f0d] font-mono-num text-[9px] font-bold">
                              #{idx + 1}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-medium truncate">{cItem.name}</div>
                        <div className="flex flex-wrap gap-1">
                          {destOptions.map(([val, label]) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() =>
                                setTopSelect((prev) => ({
                                  ...prev,
                                  assignments: { ...prev.assignments, [cItem.uid]: val },
                                }))
                              }
                              className={`flex-1 px-1.5 py-1 rounded-md font-mono-num text-[9.5px] font-semibold cursor-pointer transition-colors ${
                                dest === val
                                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                                  : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                        {topSelect.mode === 'ponder' && topSelect.cards.length > 1 && (
                          <div className="flex gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() =>
                                setTopSelect((prev) => {
                                  const arr = [...prev.cards];
                                  [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                                  return { ...prev, cards: arr };
                                })
                              }
                              className="flex-1 py-0.5 rounded border border-[var(--line)] text-[10px] disabled:opacity-30 cursor-pointer"
                            >
                              ← Closer Top
                            </button>
                            <button
                              type="button"
                              disabled={idx === topSelect.cards.length - 1}
                              onClick={() =>
                                setTopSelect((prev) => {
                                  const arr = [...prev.cards];
                                  [arr[idx], arr[idx + 1]] = [arr[idx + 1], arr[idx]];
                                  return { ...prev, cards: arr };
                                })
                              }
                              className="flex-1 py-0.5 rounded border border-[var(--line)] text-[10px] disabled:opacity-30 cursor-pointer"
                            >
                              →
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {(() => {
                const handPicked = topSelect.cards.filter((c) => topSelect.assignments[c.uid] === 'hand').length;
                const exilePicked = topSelect.cards.filter((c) => topSelect.assignments[c.uid] === 'exile').length;
                const invalidPick =
                  (topSelect.mode === 'pick' && handPicked !== Math.min(topSelect.handCount, topSelect.cards.length)) ||
                  (topSelect.mode === 'expressive' && (handPicked !== 1 || exilePicked !== 1));

                const commit = (shouldShuffle = false) => {
                  const seenSet = new Set(topSelect.cards.map((c) => c.uid));
                  const toTop = [];
                  const toBottom = [];
                  const toHand = [];
                  const toGy = [];
                  const toExile = [];
                  for (const c of topSelect.cards) {
                    const d = topSelect.assignments[c.uid] || 'top';
                    if (d === 'hand') toHand.push(c);
                    else if (d === 'bottom') toBottom.push(c);
                    else if (d === 'graveyard') toGy.push(c);
                    else if (d === 'exile') toExile.push(c);
                    else toTop.push(c);
                  }
                  setPlayer((prev) => {
                    let restLib = prev.library.filter((c) => !seenSet.has(c.uid));
                    let nextLib = shouldShuffle
                      ? shuffle([...toTop, ...restLib, ...toBottom])
                      : [...toTop, ...restLib, ...toBottom];
                    let nextHand = [...prev.hand, ...toHand];
                    if (topSelect.drawAfter > 0) {
                      const take = Math.min(topSelect.drawAfter, nextLib.length);
                      nextHand = [...nextHand, ...nextLib.slice(0, take)];
                      nextLib = nextLib.slice(take);
                    }
                    return {
                      ...prev,
                      library: nextLib,
                      hand: nextHand,
                      graveyard: toGy.length ? [...toGy, ...prev.graveyard] : prev.graveyard,
                      exile: toExile.length ? [...toExile, ...prev.exile] : prev.exile,
                    };
                  });
                  appendLog(
                    `${topSelect.sourceName}: ${shouldShuffle ? 'shuffled library' : `${toTop.length} top / ${toBottom.length} bottom`}${toHand.length ? ` / ${toHand.length} hand` : ''}${toGy.length ? ` / ${toGy.length} GY` : ''}${toExile.length ? ` / ${toExile.length} exile` : ''}${topSelect.drawAfter ? ` & drew ${topSelect.drawAfter}` : ''}`
                  );
                  setLastLocalAction(`Resolved ${topSelect.sourceName}`);
                  setTopSelect(null);
                };

                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--line)]">
                    <span className="text-[11.5px] text-[var(--ink-muted)]">
                      {topSelect.mode === 'expressive'
                        ? `Pick exactly 1 Hand (${handPicked}/1), 1 Exile (${exilePicked}/1), 1 Bottom.`
                        : topSelect.mode === 'pick'
                        ? `Pick exactly ${topSelect.handCount} to Hand (${handPicked}/${topSelect.handCount}).`
                        : 'Arrange cards, then confirm.'}
                    </span>
                    <div className="flex items-center gap-2">
                      {topSelect.allowShuffle && (
                        <button
                          type="button"
                          onClick={() => commit(true)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface-subtle)] text-[12px] font-medium hover:bg-[var(--surface-hover)] cursor-pointer"
                        >
                          <Shuffle className="w-3.5 h-3.5" />
                          Shuffle{topSelect.drawAfter ? ` & Draw ${topSelect.drawAfter}` : ''}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={invalidPick}
                        onClick={() => commit(false)}
                        className="px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        Confirm{topSelect.drawAfter ? ` & Draw ${topSelect.drawAfter}` : ''}
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>,
          document.body
        )}

      {/* Portaled Graveyard Reanimation / Regrowth Picker Modal */}
      {gyPick &&
        createPortal(
          <div
            className={`${themeClass} fixed inset-0 z-[142] flex items-center justify-center p-4 bg-black/70 backdrop-blur-[4px]`}
            onClick={() => setGyPick(null)}
          >
            <div onClick={(e) => e.stopPropagation()} className="animate-modal w-full max-w-2xl max-h-[82vh] rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] p-5 flex flex-col gap-3.5" style={{ boxShadow: 'var(--shadow-float)' }}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[#e0b872]">
                    Graveyard → {gyPick.dest === 'battlefield' ? 'Battlefield' : 'Hand'}
                  </div>
                  <h3 className="text-[17px] font-semibold">{gyPick.sourceName}</h3>
                </div>
                <button type="button" onClick={() => setGyPick(null)} className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              {(() => {
                const own = player.graveyard.map((item) => ({ item, owner: 'player', card: getCard(item.name) }));
                const opp = gyPick.dest === 'battlefield' && mode !== 'pvp'
                  ? bot.graveyard.map((item) => ({ item, owner: 'bot', card: getCard(item.name) }))
                  : [];
                const cands = [...own, ...opp].filter(({ card }) => {
                  const tl = (card?.typeLine || '').toLowerCase();
                  if (gyPick.filter === 'creature') return isCreatureCard(card);
                  if (gyPick.filter === 'instant_sorcery') return tl.includes('instant') || tl.includes('sorcery');
                  if (gyPick.filter === 'artifact') return tl.includes('artifact');
                  if (gyPick.filter === 'enchantment') return tl.includes('enchantment');
                  return true;
                });
                if (!cands.length) {
                  return <p className="text-[12.5px] text-[var(--ink-muted)] py-6 text-center">No matching cards in graveyard yet.</p>;
                }
                return (
                  <div className="flex-1 overflow-y-auto grid grid-cols-3 sm:grid-cols-4 gap-3">
                    {cands.map(({ item, owner, card }) => (
                      <button
                        key={`${owner}-${item.uid}`}
                        type="button"
                        onClick={() => {
                          const lifeLoss = gyPick.payLifeCmc ? card.cmc || 0 : 0;
                          if (owner === 'bot') {
                            setBot((bs) => ({ ...bs, graveyard: bs.graveyard.filter((c) => c.uid !== item.uid) }));
                          }
                          setPlayer((prev) => ({
                            ...prev,
                            life: prev.life - lifeLoss,
                            graveyard: owner === 'player' ? prev.graveyard.filter((c) => c.uid !== item.uid) : prev.graveyard,
                            battlefield: gyPick.dest === 'battlefield'
                              ? [...prev.battlefield, { ...item, tapped: false, summoningSick: isCreatureCard(card), counters: getInitialPermanentCounters(card), attachedTo: null }]
                              : prev.battlefield,
                            hand: gyPick.dest === 'hand' ? [...prev.hand, { ...item, tapped: false }] : prev.hand,
                          }));
                          appendLog(`${gyPick.sourceName}: returned ${item.name} to ${gyPick.dest}${lifeLoss ? ` (-${lifeLoss} life)` : ''}`);
                          setGyPick(null);
                        }}
                        className="text-left space-y-1 cursor-pointer group"
                      >
                        <div className="aspect-[63/88] rounded-lg overflow-hidden border border-[var(--line)] group-hover:ring-2 group-hover:ring-[#e0b872] relative">
                          <CardArtwork card={card} className="w-full h-full" />
                          {gyPick.payLifeCmc && (
                            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-[#cf6d66] text-white font-mono-num text-[9px] font-bold">
                              -{card.cmc || 0} HP
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-medium truncate">{item.name}</div>
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>,
          document.body
        )}

      {/* Portaled Toxic Deluge / X-Life Wipe Modal */}
      {xWipe &&
        createPortal(
          <div
            className={`${themeClass} fixed inset-0 z-[142] flex items-center justify-center p-4 bg-black/70 backdrop-blur-[4px]`}
            onClick={() => setXWipe(null)}
          >
            <div onClick={(e) => e.stopPropagation()} className="animate-modal w-full max-w-md rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] p-5 space-y-4" style={{ boxShadow: 'var(--shadow-float)' }}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[#cf6d66]">
                    Pay X Life · All Creatures Get -X/-X
                  </div>
                  <h3 className="text-[17px] font-semibold">{xWipe.sourceName}</h3>
                </div>
                <button type="button" onClick={() => setXWipe(null)} className="p-1 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between font-mono-num text-[13px]">
                  <span>Pay Life (X)</span>
                  <strong className="text-[18px] text-[#cf6d66]">{xWipe.x}</strong>
                </div>
                <input
                  type="range"
                  min={1}
                  max={Math.max(1, player.life)}
                  value={xWipe.x}
                  onChange={(e) => setXWipe((p) => ({ ...p, x: parseInt(e.target.value, 10) || 1 }))}
                  className="w-full accent-[#cf6d66]"
                />
              </div>
              {(() => {
                const ownDead = player.battlefield.filter((c) => {
                  if (c.phasedOut) return false;
                  const cd = getEffectiveCardForItem(c, getCard);
                  return isCreatureCard(cd) && getEffectiveCreatureStats(c).toughness <= xWipe.x;
                });
                const oppDead = bot.battlefield.filter((c) => {
                  if (c.phasedOut) return false;
                  const cd = getCard(c.name);
                  return isCreatureCard(cd) && getCreatureStats(cd).toughness <= xWipe.x;
                });
                return (
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-[11.5px] space-y-1">
                    <div className="font-mono-num text-[10px] uppercase text-[var(--ink-muted)]">Preview Casualties</div>
                    <div>Your creatures dying: <strong>{ownDead.length}</strong> {ownDead.length ? `(${ownDead.map((c) => c.name).join(', ')})` : ''}</div>
                    {mode === 'bot' && <div>Bot creatures dying: <strong>{oppDead.length}</strong> {oppDead.length ? `(${oppDead.map((c) => c.name).join(', ')})` : ''}</div>}
                  </div>
                );
              })()}
              <button
                type="button"
                onClick={() => {
                  const X = xWipe.x;
                  setPlayer((ps) => {
                    const dead = new Set(
                      ps.battlefield
                        .filter((c) => !c.phasedOut && isCreatureCard(getEffectiveCardForItem(c, getCard)) && getEffectiveCreatureStats(c, ps.battlefield).toughness <= X)
                        .map((c) => c.uid)
                    );
                    const deadCards = ps.battlefield.filter((c) => dead.has(c.uid));
                    const { nextBattlefield, extraGraveyard } = detachFromRemovedUids(ps.battlefield, dead);
                    return {
                      ...ps,
                      life: ps.life - X,
                      battlefield: nextBattlefield,
                      graveyard: [...deadCards.filter((c) => !c.fromCmdr && !c.isTokenCopy), ...extraGraveyard, ...ps.graveyard],
                      commandZone: [...ps.commandZone, ...deadCards.filter((c) => c.fromCmdr).map((c) => ({ ...c, tapped: false, attachedTo: null }))],
                    };
                  });
                  if (mode === 'bot') {
                    setBot((bs) => {
                      const dead = new Set(
                        bs.battlefield
                          .filter((c) => !c.phasedOut && isCreatureCard(getCard(c.name)) && getCreatureStats(getCard(c.name)).toughness <= X)
                          .map((c) => c.uid)
                      );
                      const deadCards = bs.battlefield.filter((c) => dead.has(c.uid));
                      return {
                        ...bs,
                        battlefield: bs.battlefield.filter((c) => !dead.has(c.uid)),
                        graveyard: [...deadCards.filter((c) => !c.fromCmdr), ...bs.graveyard],
                        commandZone: [...bs.commandZone, ...deadCards.filter((c) => c.fromCmdr).map((c) => ({ ...c, tapped: false }))],
                      };
                    });
                  }
                  appendLog(`${xWipe.sourceName}: paid ${X} life — all creatures get -${X}/-${X}`);
                  castVoice('removal', { card: `board wipe (-${X}/-${X})`, exile: false });
                  setXWipe(null);
                }}
                className="w-full py-2.5 rounded-full bg-[#b43c2c] text-white text-[12.5px] font-semibold cursor-pointer"
              >
                Pay {xWipe.x} Life & Wipe Board
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Portaled Farewell Modal Exile Wipe */}
      {farewellModal &&
        createPortal(
          <div className={`${themeClass} fixed inset-0 z-[142] flex items-center justify-center p-4 bg-black/70 backdrop-blur-[4px]`} onClick={() => setFarewellModal(null)}>
            <div onClick={(e) => e.stopPropagation()} className="animate-modal w-full max-w-md rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] p-5 space-y-4" style={{ boxShadow: 'var(--shadow-float)' }}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[#e0b872]">Choose One or More · Exile All</div>
                  <h3 className="text-[17px] font-semibold">{farewellModal.sourceName}</h3>
                </div>
                <button type="button" onClick={() => setFarewellModal(null)} className="p-1 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  ['artifacts', 'Artifacts'],
                  ['creatures', 'Creatures'],
                  ['enchantments', 'Enchantments'],
                  ['graveyards', 'Graveyards'],
                ].map(([key, label]) => (
                  <label key={key} className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer text-[12.5px] ${farewellModal[key] ? 'border-[#e0b872] bg-[#e0b872]/15 font-medium' : 'border-[var(--line)] bg-[var(--bg)]'}`}>
                    <input type="checkbox" checked={Boolean(farewellModal[key])} onChange={(e) => setFarewellModal((p) => ({ ...p, [key]: e.target.checked }))} className="rounded accent-[#d8a962]" />
                    {label}
                  </label>
                ))}
              </div>
              <button
                type="button"
                disabled={!farewellModal.artifacts && !farewellModal.creatures && !farewellModal.enchantments && !farewellModal.graveyards}
                onClick={() => {
                  const fm = farewellModal;
                  const matchType = (item, own) => {
                    if (item.phasedOut) return false;
                    const t = ((own ? getEffectiveCardForItem(item, getCard) : getCard(item.name))?.typeLine || '').toLowerCase();
                    if (fm.artifacts && t.includes('artifact')) return true;
                    if (fm.creatures && t.includes('creature')) return true;
                    if (fm.enchantments && t.includes('enchantment')) return true;
                    return false;
                  };
                  setPlayer((ps) => {
                    const exSet = new Set(ps.battlefield.filter((c) => matchType(c, true)).map((c) => c.uid));
                    const gone = ps.battlefield.filter((c) => exSet.has(c.uid));
                    const { nextBattlefield } = detachFromRemovedUids(ps.battlefield, exSet);
                    return {
                      ...ps,
                      battlefield: nextBattlefield,
                      graveyard: fm.graveyards ? [] : ps.graveyard,
                      exile: [...gone.filter((c) => !c.fromCmdr && !c.isTokenCopy), ...(fm.graveyards ? ps.graveyard : []), ...ps.exile],
                      commandZone: [...ps.commandZone, ...gone.filter((c) => c.fromCmdr).map((c) => ({ ...c, tapped: false, attachedTo: null }))],
                    };
                  });
                  if (mode === 'bot') {
                    setBot((bs) => {
                      const exSet = new Set(bs.battlefield.filter((c) => matchType(c, false)).map((c) => c.uid));
                      const gone = bs.battlefield.filter((c) => exSet.has(c.uid));
                      return {
                        ...bs,
                        battlefield: bs.battlefield.filter((c) => !exSet.has(c.uid)),
                        graveyard: fm.graveyards ? [] : bs.graveyard,
                        exile: [...gone.filter((c) => !c.fromCmdr), ...(fm.graveyards ? bs.graveyard : []), ...bs.exile],
                        commandZone: [...bs.commandZone, ...gone.filter((c) => c.fromCmdr).map((c) => ({ ...c, tapped: false }))],
                      };
                    });
                  }
                  const chosen = ['artifacts', 'creatures', 'enchantments', 'graveyards'].filter((k) => fm[k]).join(', ');
                  appendLog(`${fm.sourceName}: exiled all ${chosen}!`);
                  castVoice('removal', { card: chosen, exile: true });
                  setFarewellModal(null);
                }}
                className="w-full py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-semibold disabled:opacity-40 cursor-pointer"
              >
                Exile Selected Categories
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Portaled Overload Choice Modal (Cyclonic Rift / Vandalblast) */}
      {overloadChoice &&
        createPortal(
          <div className={`${themeClass} fixed inset-0 z-[142] flex items-center justify-center p-4 bg-black/70 backdrop-blur-[4px]`} onClick={() => setOverloadChoice(null)}>
            <div onClick={(e) => e.stopPropagation()} className="animate-modal w-full max-w-md rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] p-5 space-y-3.5" style={{ boxShadow: 'var(--shadow-float)' }}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[#e0b872]">Choose Casting Mode</div>
                  <h3 className="text-[17px] font-semibold">{overloadChoice.sourceItem.name}</h3>
                </div>
                <button type="button" onClick={() => setOverloadChoice(null)} className="p-1 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const { sourceItem, sourceCard, wf, regularPlan } = overloadChoice;
                  setOverloadChoice(null);
                  setPendingTargetSpell({
                    kind: 'spell',
                    sourceItem,
                    sourceCard,
                    targetSpec: wf.regularTarget,
                    plan: regularPlan,
                  });
                }}
                className="w-full p-3 rounded-xl border border-[var(--line-strong)] bg-[var(--bg)] hover:border-[#e0b872] text-left cursor-pointer"
              >
                <div className="text-[13px] font-semibold">Regular ({overloadChoice.sourceCard.manaCost})</div>
                <div className="text-[11.5px] text-[var(--ink-muted)] mt-0.5">Choose a single target</div>
              </button>
              {(() => {
                const ovCheck = evaluateManaPayment({
                  manaCost: overloadChoice.wf.overloadCost,
                  manaPool,
                  battlefield: player.battlefield,
                  treasureCount,
                  getCard,
                  deckColors,
                });
                const canOv = !strictRules || ovCheck.playable;
                return (
                  <button
                    type="button"
                    disabled={!canOv}
                    onClick={() => {
                      const { sourceItem, sourceCard, wf } = overloadChoice;
                      if (ovCheck.plan) applyPaymentPlan(ovCheck.plan);
                      setSpellsCastThisTurn((n) => n + 1);
                      setPlayer((p) => ({
                        ...p,
                        hand: p.hand.filter((c) => c.uid !== sourceItem.uid),
                        graveyard: [sourceItem, ...p.graveyard],
                      }));
                      triggerZoneFx(sourceCard, 'grave');
                      if (wf.overloadAction === 'bounce_opp_nonlands') {
                        setBot((bs) => {
                          const bounced = bs.battlefield.filter((c) => !c.isLand && !c.phasedOut);
                          const kept = bs.battlefield.filter((c) => c.isLand || c.phasedOut);
                          return { ...bs, battlefield: kept, hand: [...bs.hand, ...bounced.map((c) => ({ ...c, tapped: false }))] };
                        });
                      } else {
                        setBot((bs) => {
                          const blown = bs.battlefield.filter((c) => !c.phasedOut && (getCard(c.name)?.typeLine || '').toLowerCase().includes('artifact'));
                          const kept = bs.battlefield.filter((c) => c.phasedOut || !(getCard(c.name)?.typeLine || '').toLowerCase().includes('artifact'));
                          return { ...bs, battlefield: kept, graveyard: [...blown, ...bs.graveyard] };
                        });
                      }
                      appendLog(`${sourceItem.name} (OVERLOAD): ${wf.overloadLabel}!`);
                      castVoice('hype', { text: `${sourceItem.name} overloaded!` });
                      setOverloadChoice(null);
                    }}
                    className="w-full p-3 rounded-xl border border-[#d8a962]/60 bg-[#d8a962]/15 hover:bg-[#d8a962]/25 text-left disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <div className="text-[13px] font-semibold text-[#e0b872]">
                      Overload ({overloadChoice.wf.overloadCost}) {!canOv ? `— ${ovCheck.shortfallLabel}` : ''}
                    </div>
                    <div className="text-[11.5px] text-[var(--ink-secondary)] mt-0.5">{overloadChoice.wf.overloadLabel}</div>
                  </button>
                );
              })()}
            </div>
          </div>,
          document.body
        )}

      {/* Portaled Exsanguinate / Torment of Hailfire Modal */}
      {xDrainModal &&
        createPortal(
          <div className={`${themeClass} fixed inset-0 z-[142] flex items-center justify-center p-4 bg-black/70 backdrop-blur-[4px]`} onClick={() => setXDrainModal(null)}>
            <div onClick={(e) => e.stopPropagation()} className="animate-modal w-full max-w-md rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] p-5 space-y-4" style={{ boxShadow: 'var(--shadow-float)' }}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[#cf6d66]">
                    {xDrainModal.kind === 'x_torment' ? 'Torment X Times' : 'Drain X Life'}
                  </div>
                  <h3 className="text-[17px] font-semibold">{xDrainModal.sourceName}</h3>
                </div>
                <button type="button" onClick={() => setXDrainModal(null)} className="p-1 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between font-mono-num text-[13px]">
                  <span>Value of X</span>
                  <strong className="text-[18px] text-[#e0b872]">{xDrainModal.x}</strong>
                </div>
                <input type="range" min={1} max={30} value={xDrainModal.x} onChange={(e) => setXDrainModal((p) => ({ ...p, x: parseInt(e.target.value, 10) || 1 }))} className="w-full accent-[#d8a962]" />
              </div>
              <p className="text-[12px] text-[var(--ink-secondary)]">
                {xDrainModal.kind === 'x_torment'
                  ? `Opponent faces ${xDrainModal.x} repeats (up to ${xDrainModal.x * 3} life loss if they don't sacrifice/discard).`
                  : `Opponent loses ${xDrainModal.x} life${xDrainModal.gainLife ? ` and you gain ${xDrainModal.x} life` : ''}.`}
              </p>
              <button
                type="button"
                onClick={() => {
                  const loss = xDrainModal.kind === 'x_torment' ? xDrainModal.x * 3 : xDrainModal.x;
                  if (mode === 'bot') setBot((bs) => ({ ...bs, life: bs.life - loss }));
                  if (xDrainModal.kind === 'x_drain' && xDrainModal.gainLife) {
                    setPlayer((ps) => ({ ...ps, life: ps.life + loss }));
                  }
                  appendLog(`${xDrainModal.sourceName} (X=${xDrainModal.x}): opponent loses ${loss} life${xDrainModal.gainLife ? `, you gain ${loss}` : ''}!`);
                  castVoice('damage', { amount: loss, target: 'the opponent' });
                  setXDrainModal(null);
                }}
                className="w-full py-2.5 rounded-full bg-[#b43c2c] text-white text-[12.5px] font-semibold cursor-pointer"
              >
                Resolve X={xDrainModal.x}
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Universal Choice Declaration Modal (Creature Type / Card Type / Color / Card Name / Basic Land / Odd-Even / Number / Khans-Dragons / Player) */}
      {declarationModal &&
        createPortal(
          <div className={`${themeClass} fixed inset-0 z-[145] flex items-center justify-center p-4 bg-black/72 backdrop-blur-[4px]`} onClick={() => setDeclarationModal(null)}>
            <div onClick={(e) => e.stopPropagation()} className="animate-modal w-full max-w-md rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] p-5 space-y-4" style={{ boxShadow: 'var(--shadow-float)' }}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[#e0b872]">
                    {declarationModal.decl.label}
                  </div>
                  <h3 className="text-[17px] font-semibold mt-0.5">{declarationModal.sourceItem.name}</h3>
                </div>
                <button type="button" onClick={() => setDeclarationModal(null)} className="p-1 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              {(() => {
                const { decl, sourceItem, isSpell } = declarationModal;
                const commitChoice = (val) => {
                  const chosen = String(val || '').trim();
                  if (!chosen) return;
                  if (!isSpell) {
                    setPlayer((p) => ({
                      ...p,
                      battlefield: p.battlefield.map((c) =>
                        c.uid === sourceItem.uid ? { ...c, chosenValue: chosen } : c
                      ),
                    }));
                  }
                  // Extinction Event: actually exile all creatures with chosen Odd / Even mana value!
                  if (decl.isExileWipe && (chosen === 'Odd' || chosen === 'Even')) {
                    const isMatch = (item, own) => {
                      if (item.phasedOut) return false;
                      const cd = own ? getEffectiveCardForItem(item, getCard) : getCard(item.name);
                      if (!isCreatureCard(cd)) return false;
                      const mv = Math.floor(cd?.cmc || 0);
                      return chosen === 'Odd' ? mv % 2 === 1 : mv % 2 === 0;
                    };
                    setPlayer((ps) => {
                      const exSet = new Set(ps.battlefield.filter((c) => isMatch(c, true)).map((c) => c.uid));
                      const gone = ps.battlefield.filter((c) => exSet.has(c.uid));
                      const { nextBattlefield } = detachFromRemovedUids(ps.battlefield, exSet);
                      return {
                        ...ps,
                        battlefield: nextBattlefield,
                        exile: [...gone.filter((c) => !c.fromCmdr && !c.isTokenCopy), ...ps.exile],
                        commandZone: [...ps.commandZone, ...gone.filter((c) => c.fromCmdr).map((c) => ({ ...c, tapped: false, attachedTo: null }))],
                      };
                    });
                    if (mode === 'bot') {
                      setBot((bs) => {
                        const exSet = new Set(bs.battlefield.filter((c) => isMatch(c, false)).map((c) => c.uid));
                        const gone = bs.battlefield.filter((c) => exSet.has(c.uid));
                        return {
                          ...bs,
                          battlefield: bs.battlefield.filter((c) => !exSet.has(c.uid)),
                          exile: [...gone.filter((c) => !c.fromCmdr), ...bs.exile],
                          commandZone: [...bs.commandZone, ...gone.filter((c) => c.fromCmdr).map((c) => ({ ...c, tapped: false }))],
                        };
                      });
                    }
                    appendLog(`${sourceItem.name}: chose ${chosen} — exiled all ${chosen.toLowerCase()} mana-value creatures!`);
                    castVoice('removal', { card: `${chosen} creatures`, exile: true });
                  } else {
                    appendLog(`${sourceItem.name}: declared "${chosen}" (${decl.label})`);
                    castVoice('cast', { actor: 'Choice locked:', card: chosen });
                  }
                  setLastLocalAction(`${sourceItem.name}: ${chosen}`);
                  setDeclarationModal(null);
                };

                // Suggest creature types from deck OR opponent cards for card_name
                const dynamicOptions =
                  decl.kind === 'creature_type'
                    ? [...new Set([
                        ...deck.cards
                          .flatMap((e) => {
                            const tl = getCard(e.name)?.typeLine || '';
                            const low = tl.toLowerCase();
                            if (!low.includes('creature') && !low.includes('kindred')) return [];
                            return tl.includes('—') ? tl.split('—')[1].trim().split(/\s+/) : [];
                          })
                          .filter((w) => w.length > 2),
                        ...decl.options,
                      ])].slice(0, 28)
                    : decl.kind === 'card_name'
                    ? [...new Set([
                        ...(oppState?.battlefield || []).map((c) => c.name),
                        ...player.battlefield.map((c) => c.name),
                      ])].slice(0, 8)
                    : decl.options;

                return (
                  <div className="space-y-3">
                    {decl.kind === 'color' ? (
                      <div className="grid grid-cols-5 gap-2">
                        {[
                          ['White', 'W'],
                          ['Blue', 'U'],
                          ['Black', 'B'],
                          ['Red', 'R'],
                          ['Green', 'G'],
                        ].map(([name, sym]) => (
                          <button
                            key={sym}
                            type="button"
                            onClick={() => commitChoice(name)}
                            className="flex flex-col items-center gap-1.5 py-3 rounded-xl border border-[var(--line-strong)] bg-[var(--bg)] hover:border-[#e0b872] cursor-pointer"
                          >
                            <ManaPip symbol={sym} size="md" />
                            <span className="text-[10.5px] font-medium">{name}</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 max-h-[190px] overflow-y-auto">
                        {dynamicOptions.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => commitChoice(opt)}
                            className="px-3 py-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--bg)] text-[12px] font-medium hover:border-[#e0b872] hover:bg-[#e0b872]/15 cursor-pointer"
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    )}
                    {(decl.kind === 'creature_type' || decl.kind === 'card_name' || decl.kind === 'number') && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          commitChoice(declarationModal.customInput);
                        }}
                        className="flex gap-2 pt-2 border-t border-[var(--line)]"
                      >
                        <input
                          value={declarationModal.customInput}
                          onChange={(e) => setDeclarationModal((p) => ({ ...p, customInput: e.target.value }))}
                          placeholder={decl.kind === 'card_name' ? 'Type exact card name…' : decl.kind === 'number' ? 'Enter number…' : 'Type any creature type…'}
                          className="flex-1 px-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px]"
                        />
                        <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-semibold cursor-pointer">
                          Confirm
                        </button>
                      </form>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>,
          document.body
        )}

      {/* Universal Modal Spell Picker (Choose One / Two / Three / One or More / Both — 627+ Scryfall cards!) */}
      {modalSpell &&
        createPortal(
          <div className={`${themeClass} fixed inset-0 z-[145] flex items-center justify-center p-4 bg-black/72 backdrop-blur-[4px]`} onClick={() => setModalSpell(null)}>
            <div onClick={(e) => e.stopPropagation()} className="animate-modal w-full max-w-lg rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] p-5 space-y-4" style={{ boxShadow: 'var(--shadow-float)' }}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[#e0b872]">
                    {modalSpell.spec.header} · {modalSpell.selected.length}/{modalSpell.spec.max === modalSpell.spec.modes.length && modalSpell.spec.min === 1 && modalSpell.spec.header === 'Choose One or More' ? '1+' : modalSpell.spec.max}
                  </div>
                  <h3 className="text-[17px] font-semibold mt-0.5">{modalSpell.sourceItem.name}</h3>
                </div>
                <button type="button" onClick={() => setModalSpell(null)} className="p-1 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              <div className="space-y-2 max-h-[280px] overflow-y-auto">
                {modalSpell.spec.modes.map((modeText, idx) => {
                  const isSel = modalSpell.selected.includes(idx);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setModalSpell((prev) => {
                          if (!prev) return null;
                          if (prev.selected.includes(idx)) {
                            return { ...prev, selected: prev.selected.filter((i) => i !== idx) };
                          }
                          if (prev.spec.max === 1) return { ...prev, selected: [idx] };
                          if (prev.selected.length >= prev.spec.max) return prev;
                          return { ...prev, selected: [...prev.selected, idx] };
                        });
                      }}
                      className={`w-full p-3 rounded-xl border text-left text-[12.5px] leading-snug cursor-pointer transition-colors ${
                        isSel
                          ? 'border-[#e0b872] bg-[#e0b872]/15 text-[var(--ink)] font-medium'
                          : 'border-[var(--line)] bg-[var(--bg)] text-[var(--ink-secondary)] hover:border-[var(--line-strong)]'
                      }`}
                    >
                      <span className="font-mono-num text-[10px] mr-2 opacity-70">•</span>
                      {modeText}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={modalSpell.selected.length < modalSpell.spec.min}
                onClick={() => {
                  const { sourceItem, sourceCard, spec, selected, plan, isTrigger } = modalSpell;
                  if (!isTrigger) {
                    if (plan) applyPaymentPlan(plan);
                    setSpellsCastThisTurn((n) => n + 1);
                    setPlayer((p) => ({
                      ...p,
                      hand: p.hand.filter((c) => c.uid !== sourceItem.uid),
                      graveyard: [sourceItem, ...p.graveyard],
                    }));
                    triggerZoneFx(sourceCard, 'grave');
                  }
                  const chosenModes = selected.map((i) => spec.modes[i]);
                  const modeLogs = [];
                  for (const mTxt of chosenModes) {
                    const low = mTxt.toLowerCase();
                    if (/each player loses 1 life and draws a card/.test(low)) {
                      setPlayer((ps) => ({ ...ps, life: ps.life - 1 }));
                      if (mode === 'bot') setBot((bs) => ({ ...bs, life: bs.life - 1 }));
                      handleDraw({ fromEffect: true, source: sourceItem.name });
                      modeLogs.push('Each player loses 1 life & draws 1');
                    } else if (/each player discards a card/.test(low)) {
                      setPlayer((ps) => {
                        if (!ps.hand.length) return ps;
                        const [disc, ...rest] = ps.hand;
                        return { ...ps, hand: rest, graveyard: [disc, ...ps.graveyard] };
                      });
                      if (mode === 'bot') {
                        setBot((bs) => {
                          if (!bs.hand.length) return bs;
                          const [disc, ...rest] = bs.hand;
                          return { ...bs, hand: rest, graveyard: [disc, ...bs.graveyard] };
                        });
                      }
                      modeLogs.push('Each player discards 1 card');
                    } else if (/each player sacrifices a creature/.test(low)) {
                      setPlayer((ps) => {
                        const idx = ps.battlefield.findIndex((c) => isCreatureCard(getCard(c.name)));
                        if (idx < 0) return ps;
                        const [sac] = ps.battlefield.slice(idx, idx + 1);
                        const rem = ps.battlefield.filter((_, i) => i !== idx);
                        return {
                          ...ps,
                          battlefield: rem,
                          graveyard: sac.fromCmdr ? ps.graveyard : [sac, ...ps.graveyard],
                          commandZone: sac.fromCmdr ? [...ps.commandZone, { ...sac, tapped: false }] : ps.commandZone,
                        };
                      });
                      if (mode === 'bot') {
                        setBot((bs) => {
                          const idx = bs.battlefield.findIndex((c) => isCreatureCard(getCard(c.name)));
                          if (idx < 0) return bs;
                          const [sac] = bs.battlefield.slice(idx, idx + 1);
                          const rem = bs.battlefield.filter((_, i) => i !== idx);
                          return { ...bs, battlefield: rem, graveyard: [sac, ...bs.graveyard] };
                        });
                      }
                      modeLogs.push('Each player sacrifices a creature');
                    } else if (/draw a card/.test(low)) {
                      handleDraw({ fromEffect: true, source: sourceItem.name });
                    }
                    const dmgM = low.match(/deals? (\d+) damage to (?:target player|each opponent|target opponent)/);
                    if (dmgM && mode === 'bot') setBot((bs) => ({ ...bs, life: bs.life - parseInt(dmgM[1], 10) }));
                    const gainM = low.match(/gain (\d+) life/);
                    if (gainM) setPlayer((ps) => ({ ...ps, life: ps.life + parseInt(gainM[1], 10) }));
                    if (/destroy all artifacts/.test(low) || /destroy all enchantments/.test(low)) {
                      const wantType = /destroy all artifacts/.test(low) ? 'artifact' : 'enchantment';
                      const sweepSide = (s) => {
                        const deadIds = new Set(
                          s.battlefield
                            .filter((c) => !c.phasedOut && (getCard(c.name)?.typeLine || '').toLowerCase().includes(wantType))
                            .map((c) => c.uid)
                        );
                        if (!deadIds.size) return s;
                        const deadCards = s.battlefield.filter((c) => deadIds.has(c.uid));
                        const { nextBattlefield, extraGraveyard } = detachFromRemovedUids(s.battlefield, deadIds);
                        return {
                          ...s,
                          battlefield: nextBattlefield,
                          graveyard: [
                            ...deadCards.filter((c) => !c.fromCmdr && !c.isTokenCopy).map((c) => ({ ...c, attachedTo: null })),
                            ...extraGraveyard,
                            ...s.graveyard,
                          ],
                          commandZone: [
                            ...s.commandZone,
                            ...deadCards.filter((c) => c.fromCmdr).map((c) => ({ ...c, tapped: false, attachedTo: null })),
                          ],
                        };
                      };
                      setPlayer(sweepSide);
                      if (mode === 'bot') setBot(sweepSide);
                    }
                  }
                  const summary = modeLogs.length ? modeLogs.join(' · ') : chosenModes.join(' | ');
                  appendLog(`${sourceItem.name}${isTrigger ? ' (trigger)' : ''}: chose [${summary}]`);
                  if (isTrigger) {
                    pushTriggers([{ source: sourceItem.name, effect: summary, kind: 'combat_dmg' }]);
                  } else {
                    castVoice('cast', { actor: 'You', card: sourceItem.name });
                    setLastLocalAction(`Cast ${sourceItem.name}`);
                  }
                  setModalSpell(null);
                }}
                className="w-full py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-semibold disabled:opacity-40 cursor-pointer"
              >
                {modalSpell.isTrigger ? 'Resolve Trigger Mode' : 'Cast Chosen Mode'}{modalSpell.selected.length > 1 ? 's' : ''} ({modalSpell.selected.length})
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Unified Create Token Menu (Manual + Contextual Auto-Open) */}
      <TokensMenuModal
        open={showTokensMenu}
        themeClass={themeClass}
        tokenPrompt={tokenPrompt}
        customTokenName={customTokenName}
        setCustomTokenName={setCustomTokenName}
        customTokenStats={customTokenStats}
        setCustomTokenStats={setCustomTokenStats}
        playerNonlands={playerNonlands}
        onSpawnToken={handleSpawnTokenFromMenu}
        onCreateTokenCopy={handleCreateTokenCopy}
        onClose={closeTokenMenu}
      />

      {/* Portaled Turn Timer Config Popover */}
      {showTimerMenu &&
        createPortal(
          <div
            className={`${themeClass} fixed inset-0 z-[135] flex items-start justify-end pt-14 pr-3 sm:pr-5 bg-black/35`}
            onClick={() => setShowTimerMenu(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-modal w-60 p-3.5 rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] space-y-3"
              style={{ boxShadow: 'var(--shadow-float)' }}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] inline-flex items-center gap-1.5">
                  <Clock className="w-3 h-3" />
                  Turn Timer
                </span>
                <button
                  type="button"
                  onClick={() => setShowTimerMenu(false)}
                  className="p-0.5 rounded hover:bg-[var(--surface-subtle)] cursor-pointer"
                  aria-label="Close timer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
                {[
                  [0, 'Off'],
                  [30, '30s'],
                  [60, '1m'],
                  [120, '2m'],
                ].map(([sec, label]) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      setTimerLimitSec(sec);
                      setTimeLeftSec(sec);
                      setTimerPaused(false);
                    }}
                    className={`py-1.5 rounded-lg font-mono-num text-[11px] font-semibold cursor-pointer transition-colors ${
                      timerLimitSec === sec
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {timerLimitSec > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTimerPaused((p) => !p)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface-subtle)] text-[11.5px] font-medium hover:bg-[var(--surface-hover)] cursor-pointer"
                  >
                    {timerPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                    {timerPaused ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimeLeftSec(timerLimitSec);
                      setTimerPaused(false);
                    }}
                    className="px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[11.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              )}
              <p className="text-[10.5px] text-[var(--ink-muted)] leading-snug">
                Auto-resets every turn. Alert fires at <span className="font-mono-num">0:00</span> without forcing you to pass.
              </p>
            </div>
          </div>,
          document.body
        )}

      {/* Portaled Caster Voice Studio Popover */}
      {showCasterMenu &&
        createPortal(
          <div
            className={`${themeClass} fixed inset-0 z-[135] flex items-start justify-end pt-14 pr-3 sm:pr-5 bg-black/35`}
            onClick={() => setShowCasterMenu(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-modal w-80 max-w-[92vw] p-4 rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] space-y-3"
              style={{ boxShadow: 'var(--shadow-float)' }}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] inline-flex items-center gap-1.5">
                  <Volume2 className="w-3 h-3" />
                  Caster Voice Studio
                </span>
                <button
                  type="button"
                  onClick={() => setShowCasterMenu(false)}
                  className="p-0.5 rounded hover:bg-[var(--surface-subtle)] cursor-pointer"
                  aria-label="Close voice studio"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-1">
                <div className="text-[10.5px] text-[var(--ink-secondary)]">Voice Engine</div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
                  {CASTER_ENGINES.map((eng) => (
                    <button
                      key={eng.id}
                      type="button"
                      onClick={() => {
                        const next = saveCasterConfig({ engine: eng.id });
                        setCasterCfg(next);
                        setCasterTestErr('');
                      }}
                      className={`py-1.5 px-1 rounded-lg text-[10px] font-semibold cursor-pointer transition-colors ${
                        casterCfg.engine === eng.id
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                          : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      {eng.id === 'local' ? 'Free Neural' : eng.id === 'openai' ? 'OpenAI' : 'ElevenLabs'}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-[var(--ink-muted)] leading-snug">
                  {CASTER_ENGINES.find((e) => e.id === casterCfg.engine)?.desc}
                </p>
              </div>

              <div className="space-y-1">
                <label className="block text-[10.5px] text-[var(--ink-secondary)]">Preset Voice</label>
                <select
                  value={
                    casterCfg.engine === 'openai'
                      ? casterCfg.openaiVoice
                      : casterCfg.engine === 'elevenlabs'
                      ? casterCfg.elevenVoice
                      : casterCfg.localVoice
                  }
                  onChange={(e) => {
                    const key =
                      casterCfg.engine === 'openai'
                        ? 'openaiVoice'
                        : casterCfg.engine === 'elevenlabs'
                        ? 'elevenVoice'
                        : 'localVoice';
                    setCasterCfg(saveCasterConfig({ [key]: e.target.value }));
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12px] cursor-pointer"
                >
                  {(casterCfg.engine === 'openai'
                    ? OPENAI_VOICE_PRESETS
                    : casterCfg.engine === 'elevenlabs'
                    ? ELEVENLABS_VOICE_PRESETS
                    : LOCAL_VOICE_PRESETS
                  ).map((v) => (
                    <option key={v.id} value={v.id}>{v.label}</option>
                  ))}
                </select>
              </div>

              {casterCfg.engine === 'openai' && (
                <div className="space-y-1">
                  <label className="block text-[10.5px] text-[var(--ink-secondary)]">
                    OpenAI API Key (saved locally only)
                  </label>
                  <input
                    type="password"
                    value={casterCfg.openaiKey || ''}
                    onChange={(e) => setCasterCfg(saveCasterConfig({ openaiKey: e.target.value }))}
                    placeholder="sk-..."
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] font-mono-num text-[11.5px]"
                  />
                </div>
              )}

              {casterCfg.engine === 'elevenlabs' && (
                <div className="space-y-1.5">
                  <label className="block text-[10.5px] text-[var(--ink-secondary)]">
                    ElevenLabs API Key (saved locally only)
                  </label>
                  <input
                    type="password"
                    value={casterCfg.elevenKey || ''}
                    onChange={(e) => setCasterCfg(saveCasterConfig({ elevenKey: e.target.value }))}
                    placeholder="xi-..."
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] font-mono-num text-[11.5px]"
                  />
                  <input
                    value={casterCfg.elevenVoice || ''}
                    onChange={(e) => setCasterCfg(saveCasterConfig({ elevenVoice: e.target.value }))}
                    placeholder="Or paste custom Voice ID"
                    className="w-full px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--line)] font-mono-num text-[11px]"
                  />
                </div>
              )}

              <label className="inline-flex items-center gap-2 text-[11.5px] text-[var(--ink-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={casterCfg.sfxEnabled !== false}
                  onChange={(e) => setCasterCfg(saveCasterConfig({ sfxEnabled: e.target.checked }))}
                  className="rounded accent-[#d8a962]"
                />
                Arena bells, horns & mat slam SFX
              </label>

              <div className="pt-2 border-t border-[var(--line)] space-y-1.5">
                <div className="font-mono-num text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  Test Sentiment Delivery
                </div>
                <div className="flex flex-wrap gap-1">
                  {[
                    ['entrance', 'Entrance'],
                    ['hype', 'Hype'],
                    ['dramatic', 'Dramatic'],
                    ['victory', 'Victory'],
                    ['defeat', 'Defeat'],
                  ].map(([s, label]) => (
                    <button
                      key={s}
                      type="button"
                      disabled={casterTesting}
                      onClick={async () => {
                        setCasterTestErr('');
                        setCasterTesting(true);
                        try {
                          await previewCasterVoice(s);
                        } catch (err) {
                          setCasterTestErr(String(err?.message || 'Could not synthesize voice').slice(0, 120));
                        } finally {
                          setCasterTesting(false);
                        }
                      }}
                      className="px-2.5 py-1 rounded-full border border-[var(--line-strong)] bg-[var(--bg)] text-[10.5px] font-medium hover:bg-[var(--surface-subtle)] disabled:opacity-50 cursor-pointer"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {casterTestErr && (
                  <p className="text-[10.5px] text-[var(--danger)] leading-snug">
                    {casterTestErr.includes('ConnectionClosed') || casterTestErr.includes('busy')
                      ? 'Free neural voice service throttled temporarily — try again or switch to OpenAI/ElevenLabs.'
                      : casterTestErr}
                  </p>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Live Combat Caster Subtitle Ticker */}
      {casterLine &&
        createPortal(
          <div className="fixed bottom-[132px] inset-x-0 z-[80] pointer-events-none flex justify-center px-3">
            <div
              className="animate-modal max-w-full inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium shadow-lg"
            >
              <Volume2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate min-w-0">{casterLine}</span>
            </div>
          </div>,
          document.body
        )}

      {/* Pre-Cast Warning Modal (No Valid Target / No Effect) */}
      {pendingCastWarning &&
        createPortal(
          <div
            className="fixed inset-0 z-[145] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[3px]"
            onClick={() => setPendingCastWarning(null)}
            role="dialog"
            aria-modal="true"
            aria-label="Spell has no valid target"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-modal w-full max-w-sm rounded-2xl border border-[var(--warning)]/50 bg-[var(--surface)] text-[var(--ink)] p-5 space-y-4"
              style={{ boxShadow: 'var(--shadow-float)' }}
            >
              <div className="flex items-start gap-3">
                <div className="w-14 aspect-[63/88] rounded-lg overflow-hidden border border-[var(--line-strong)] shrink-0">
                  <CardArtwork card={pendingCastWarning.card} className="w-full h-full" />
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="inline-flex items-center gap-1 font-mono-num text-[10px] uppercase tracking-[0.06em] px-2 py-0.5 rounded-full bg-[var(--warning-soft)] text-[var(--warning)]">
                    <AlertCircle className="w-3 h-3" />
                    No Effect / Target
                  </div>
                  <h3 className="text-[16px] font-semibold leading-tight">
                    Cast {pendingCastWarning.item.name}?
                  </h3>
                  <p className="text-[12px] text-[var(--ink-secondary)] leading-snug">
                    {pendingCastWarning.reason}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingCastWarning(null)}
                  className="px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium hover:opacity-90 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetItem = pendingCastWarning.item;
                    setPendingCastWarning(null);
                    handlePlayFromHand(targetItem, true);
                  }}
                  className="px-4 py-2 rounded-full border border-[var(--line-strong)] text-[12.5px] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  Cast Anyway
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Portaled Etali / Free-Cast Exiled Spells Picker Modal */}
      {exileCastModal &&
        createPortal(
          <div
            className={`${themeClass} fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[3px]`}
            onClick={() => setExileCastModal(null)}
            role="dialog"
            aria-modal="true"
            aria-label={`Cast exiled spells from ${exileCastModal.sourceName}`}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-modal w-full max-w-lg rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] p-5 space-y-4 text-[var(--ink)]"
              style={{ boxShadow: 'var(--shadow-float)' }}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-[17px] font-semibold tracking-[-0.02em]">{exileCastModal.sourceName}</h3>
                  <p className="text-[12.5px] text-[var(--ink-secondary)] mt-0.5">
                    Choose which exiled nonland spells to cast{exileCastModal.freeCast ? ' without paying their mana costs' : ''}. Uncast cards remain in exile.
                  </p>
                </div>
                <button type="button" onClick={() => setExileCastModal(null)} className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {exileCastModal.cards.map((entry) => {
                  const alreadyCast = (exileCastModal.castUids || []).includes(entry.uid);
                  const isPerm = !['Instant', 'Sorcery'].includes(entry.card?.superType);
                  return (
                    <div key={entry.uid} className={`rounded-xl border p-3 flex flex-col gap-2.5 ${alreadyCast ? 'border-[var(--positive)]/40 bg-[var(--positive-soft)]/25 opacity-65' : 'border-[var(--line-strong)] bg-[var(--bg)]/60'}`}>
                      <div className="flex items-center gap-2.5">
                        <div className="w-12 h-16 rounded-md overflow-hidden border border-[var(--line)] shrink-0">
                          <CardArtwork card={entry.card} variant="thumb" className="w-full h-full" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold truncate">{entry.item.name}</div>
                          <div className="text-[10.5px] font-mono-num text-[var(--ink-muted)] capitalize">
                            {entry.owner === 'bot' ? "Opponent's deck" : 'Your deck'} · {entry.card?.superType || 'Spell'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={alreadyCast}
                        onClick={() => {
                          const remExile = (s) => ({ ...s, exile: s.exile.filter((c) => c.uid !== entry.uid) });
                          if (entry.owner === 'player') setPlayer(remExile);
                          else setBot(remExile);
                          if (isPerm) {
                            const placed = { ...entry.item, uid: `etali-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, tapped: false, summoningSick: true, owner: entry.owner };
                            setPlayer((p) => ({ ...p, battlefield: [...p.battlefield, placed] }));
                            executePermanentEtbTriggers(placed, entry.card);
                          } else {
                            const dest = entry.owner === 'player' ? setPlayer : setBot;
                            dest((s) => ({ ...s, graveyard: [entry.item, ...s.graveyard] }));
                          }
                          setSpellsCastThisTurn((n) => n + 1);
                          appendLog(`Cast ${entry.item.name} FREE from exile (${exileCastModal.sourceName})!`);
                          setExileCastModal((prev) => prev ? { ...prev, castUids: [...(prev.castUids || []), entry.uid] } : null);
                        }}
                        className="w-full py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {alreadyCast ? 'Cast!' : exileCastModal.freeCast ? 'Cast Free' : 'Cast Spell'}
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="flex justify-end">
                <button type="button" onClick={() => setExileCastModal(null)} className="px-4 py-1.5 rounded-full border border-[var(--line-strong)] text-[12.5px] cursor-pointer">
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Portaled Triggered Abilities Stack Banner */}
      <TriggerBanner
        triggerBanner={triggerBanner}
        themeClass={themeClass}
        onDismiss={() => setTriggerBanner([])}
      />

      {/* Animated Graveyard / Exile Card Transition FX */}
      {zoneFx.length > 0 &&
        createPortal(
          <div className="fixed inset-0 z-[150] pointer-events-none overflow-hidden">
            {zoneFx.map((fx) => (
              <div
                key={fx.id}
                className={`fixed left-1/2 top-1/2 w-[108px] aspect-[63/88] rounded-[9px] overflow-hidden border-2 shadow-2xl ${
                  fx.kind === 'exile'
                    ? 'animate-to-exile border-[#fff6dc]'
                    : 'animate-to-grave border-[#8c7d9e]'
                }`}
              >
                <CardArtwork card={fx.card} className="w-full h-full" />
                <div
                  className={`absolute inset-x-0 bottom-0 py-0.5 text-center font-mono-num text-[9px] font-bold uppercase tracking-[0.08em] ${
                    fx.kind === 'exile'
                      ? 'bg-white/90 text-[#15171a]'
                      : 'bg-black/85 text-[#d8cfe3]'
                  }`}
                >
                  {fx.kind === 'exile' ? 'Exiled' : 'Graveyard'}
                </div>
              </div>
            ))}
          </div>,
          document.body
        )}

      <CardHoverPreview preview={hoverPreview} onDismiss={hideHover} />
    </div>,
    document.body
  );
}
