import { evaluateManaPayment, getPermanentManaSource } from './manaEngine.js';

export const BOT_BRACKETS = [
  {
    id: 1,
    code: 'B1',
    label: 'Exhibition',
    desc: 'Relaxed casual pacing (1 spell/turn, light aggression)',
    maxCastsPerTurn: 1,
    removalMinTurn: 5,
    attackMinTurn: 4,
    blockStyle: 'passive',
  },
  {
    id: 2,
    code: 'B2',
    label: 'Core',
    desc: 'Balanced precon-style pacing (2 spells/turn)',
    maxCastsPerTurn: 2,
    removalMinTurn: 3,
    attackMinTurn: 2,
    blockStyle: 'standard',
  },
  {
    id: 3,
    code: 'B3',
    label: 'Upgraded',
    desc: 'Focused synergy & proactive removal (3 spells/turn)',
    maxCastsPerTurn: 3,
    removalMinTurn: 2,
    attackMinTurn: 2,
    blockStyle: 'smart',
  },
  {
    id: 4,
    code: 'B4',
    label: 'Optimized',
    desc: 'High-power tempo, fast ramp, ruthless blocks (4 spells/turn)',
    maxCastsPerTurn: 4,
    removalMinTurn: 1,
    attackMinTurn: 1,
    blockStyle: 'optimal',
  },
  {
    id: 5,
    code: 'B5',
    label: 'cEDH',
    desc: 'Maximum competitive pressure — casts everything playable',
    maxCastsPerTurn: 7,
    removalMinTurn: 1,
    attackMinTurn: 1,
    blockStyle: 'optimal',
  },
];

export const BOT_PRESETS = [
  {
    id: 'bot-gruul-aggro',
    name: 'Gruul Aggro (Bot)',
    format: 'Modern',
    colors: ['R', 'G'],
    description: 'Fast creatures, ramp elves, and burn tempo.',
    cards: [
      { name: 'Mountain', qty: 10, board: 'main' },
      { name: 'Forest', qty: 10, board: 'main' },
      { name: 'Stomping Ground', qty: 4, board: 'main' },
      { name: 'Llanowar Elves', qty: 4, board: 'main' },
      { name: 'Monastery Swiftspear', qty: 4, board: 'main' },
      { name: 'Ragavan, Nimble Pilferer', qty: 3, board: 'main' },
      { name: 'Lightning Bolt', qty: 4, board: 'main' },
      { name: 'Dragon\'s Rage Channeler', qty: 4, board: 'main' },
      { name: 'Scavenging Ooze', qty: 3, board: 'main' },
      { name: 'Bonecrusher Giant', qty: 4, board: 'main' },
      { name: 'Questing Beast', qty: 3, board: 'main' },
      { name: 'Bloodbraid Elf', qty: 4, board: 'main' },
      { name: 'Goldspan Dragon', qty: 3, board: 'main' },
    ],
  },
  {
    id: 'bot-azorius-tempo',
    name: 'Azorius Flyers (Bot)',
    format: 'Standard',
    colors: ['W', 'U'],
    description: 'Evasive airborne threats and steady card tempo.',
    cards: [
      { name: 'Plains', qty: 11, board: 'main' },
      { name: 'Island', qty: 11, board: 'main' },
      { name: 'Hallowed Fountain', qty: 4, board: 'main' },
      { name: 'Faerie Mastermind', qty: 4, board: 'main' },
      { name: 'Brazen Borrower', qty: 4, board: 'main' },
      { name: 'Ledger Shredder', qty: 4, board: 'main' },
      { name: 'Esper Sentinel', qty: 4, board: 'main' },
      { name: 'Spell Queller', qty: 4, board: 'main' },
      { name: 'Skyclave Apparition', qty: 4, board: 'main' },
      { name: 'Baneslayer Angel', qty: 3, board: 'main' },
      { name: 'Swords to Plowshares', qty: 4, board: 'main' },
      { name: 'Solitude', qty: 3, board: 'main' },
    ],
  },
  {
    id: 'bot-dimir-midrange',
    name: 'Dimir Midrange (Bot)',
    format: 'Modern',
    colors: ['U', 'B'],
    description: 'Grindy creatures, removal, and hand disruption.',
    cards: [
      { name: 'Island', qty: 10, board: 'main' },
      { name: 'Swamp', qty: 10, board: 'main' },
      { name: 'Watery Grave', qty: 4, board: 'main' },
      { name: 'Orcish Bowmasters', qty: 4, board: 'main' },
      { name: 'Baleful Strix', qty: 4, board: 'main' },
      { name: 'Sheoldred, the Apocalypse', qty: 3, board: 'main' },
      { name: 'Murktide Regent', qty: 3, board: 'main' },
      { name: 'Fatal Push', qty: 4, board: 'main' },
      { name: 'Thoughtseize', qty: 4, board: 'main' },
      { name: 'Consider', qty: 4, board: 'main' },
      { name: 'Vampire Nighthawk', qty: 4, board: 'main' },
      { name: 'Grave Titan', qty: 2, board: 'main' },
      { name: 'Counterspell', qty: 4, board: 'main' },
    ],
  },
  {
    id: 'bot-dragon-commander',
    name: 'Draconic Fury (Bot Cmdr)',
    format: 'Commander',
    colors: ['R', 'G'],
    description: 'Big flying dragons & ramp for 40-life Commander testing.',
    cards: [
      { name: 'Atarka, World Render', qty: 1, board: 'commander' },
      { name: 'Mountain', qty: 18, board: 'main' },
      { name: 'Forest', qty: 16, board: 'main' },
      { name: 'Command Tower', qty: 1, board: 'main' },
      { name: 'Stomping Ground', qty: 1, board: 'main' },
      { name: 'Sol Ring', qty: 1, board: 'main' },
      { name: 'Arcane Signet', qty: 1, board: 'main' },
      { name: 'Llanowar Elves', qty: 1, board: 'main' },
      { name: 'Birds of Paradise', qty: 1, board: 'main' },
      { name: 'Goldspan Dragon', qty: 1, board: 'main' },
      { name: 'Terror of the Peaks', qty: 1, board: 'main' },
      { name: 'Utvara Hellkite', qty: 1, board: 'main' },
      { name: 'Old Gnawbone', qty: 1, board: 'main' },
      { name: 'Dragonlord Atarka', qty: 1, board: 'main' },
      { name: 'Lathliss, Dragon Queen', qty: 1, board: 'main' },
      { name: 'Thundermaw Hellkite', qty: 1, board: 'main' },
      { name: 'Stormbreath Dragon', qty: 1, board: 'main' },
      { name: 'Klauth, Unrivaled Ancient', qty: 1, board: 'main' },
      { name: 'Ancient Copper Dragon', qty: 1, board: 'main' },
      { name: 'Savage Ventmaw', qty: 1, board: 'main' },
      { name: 'Glorybringer', qty: 1, board: 'main' },
      { name: 'Scourge of the Throne', qty: 1, board: 'main' },
      { name: 'Bonecrusher Giant', qty: 1, board: 'main' },
      { name: 'Questing Beast', qty: 1, board: 'main' },
      { name: 'Lightning Bolt', qty: 1, board: 'main' },
      { name: 'Beast Within', qty: 1, board: 'main' },
      { name: 'Chaos Warp', qty: 1, board: 'main' },
      { name: 'Cultivate', qty: 1, board: 'main' },
      { name: 'Kodama\'s Reach', qty: 1, board: 'main' },
      { name: 'Farseek', qty: 1, board: 'main' },
      { name: 'Harmonize', qty: 1, board: 'main' },
      { name: 'Blasphemous Act', qty: 1, board: 'main' },
      { name: 'Rhythm of the Wild', qty: 1, board: 'main' },
      { name: 'Dragon Tempest', qty: 1, board: 'main' },
      { name: 'Garruk\'s Uprising', qty: 1, board: 'main' },
      { name: 'Dragon\'s Rage Channeler', qty: 1, board: 'main' },
      { name: 'Ragavan, Nimble Pilferer', qty: 1, board: 'main' },
      { name: 'Scavenging Ooze', qty: 1, board: 'main' },
      { name: 'Bloodbraid Elf', qty: 1, board: 'main' },
      { name: 'Etali, Primal Conqueror', qty: 1, board: 'main' },
      { name: 'Cinder Glade', qty: 1, board: 'main' },
      { name: 'Rootbound Crag', qty: 1, board: 'main' },
      { name: 'Nature\'s Lore', qty: 1, board: 'main' },
      { name: 'Three Visits', qty: 1, board: 'main' },
      { name: 'Rampant Growth', qty: 1, board: 'main' },
      { name: 'Gruul Signet', qty: 1, board: 'main' },
      { name: 'Talisman of Impulse', qty: 1, board: 'main' },
      { name: 'Fellwar Stone', qty: 1, board: 'main' },
      { name: 'Mind Stone', qty: 1, board: 'main' },
      { name: 'Swiftfoot Boots', qty: 1, board: 'main' },
      { name: 'Lightning Greaves', qty: 1, board: 'main' },
      { name: 'Heroic Intervention', qty: 1, board: 'main' },
      { name: 'Return of the Wildspeaker', qty: 1, board: 'main' },
      { name: 'Rishkar\'s Expertise', qty: 1, board: 'main' },
      { name: 'Jeska\'s Will', qty: 1, board: 'main' },
      { name: 'Abrade', qty: 1, board: 'main' },
      { name: 'Vandalblast', qty: 1, board: 'main' },
      { name: 'Balefire Dragon', qty: 1, board: 'main' },
      { name: 'Hellkite Charger', qty: 1, board: 'main' },
      { name: 'Hellkite Tyrant', qty: 1, board: 'main' },
      { name: 'Ganax, Astral Hunter', qty: 1, board: 'main' },
      { name: 'Drakuseth, Maw of Flames', qty: 1, board: 'main' },
      { name: 'Steel Hellkite', qty: 1, board: 'main' },
      { name: 'Dragonmaster Outcast', qty: 1, board: 'main' },
      { name: 'Goblin Anarchomancer', qty: 1, board: 'main' },
      { name: 'Elvish Mystic', qty: 1, board: 'main' },
      { name: 'Fyndhorn Elves', qty: 1, board: 'main' },
      { name: 'Crucible of Fire', qty: 1, board: 'main' },
    ],
  },
];

// Fallback P/T and keywords for common bot cards in case Scryfall is offline
const FALLBACK_STATS = {
  'llanowar elves': { power: 1, toughness: 1, keywords: [] },
  'birds of paradise': { power: 0, toughness: 1, keywords: ['flying'] },
  'monastery swiftspear': { power: 1, toughness: 2, keywords: ['haste'] },
  'ragavan, nimble pilferer': { power: 2, toughness: 1, keywords: [] },
  "dragon's rage channeler": { power: 1, toughness: 1, keywords: [] },
  'scavenging ooze': { power: 2, toughness: 2, keywords: [] },
  'bonecrusher giant': { power: 4, toughness: 3, keywords: [] },
  'questing beast': { power: 4, toughness: 4, keywords: ['vigilance', 'deathtouch', 'haste'] },
  'bloodbraid elf': { power: 3, toughness: 2, keywords: ['haste'] },
  'goldspan dragon': { power: 4, toughness: 4, keywords: ['flying', 'haste'] },
  'faerie mastermind': { power: 2, toughness: 1, keywords: ['flying'] },
  'brazen borrower': { power: 3, toughness: 1, keywords: ['flying'] },
  'ledger shredder': { power: 1, toughness: 3, keywords: ['flying'] },
  'esper sentinel': { power: 1, toughness: 1, keywords: [] },
  'spell queller': { power: 2, toughness: 3, keywords: ['flying'] },
  'skyclave apparition': { power: 2, toughness: 2, keywords: [] },
  'baneslayer angel': { power: 5, toughness: 5, keywords: ['flying', 'first strike', 'lifelink'] },
  'solitude': { power: 3, toughness: 2, keywords: ['lifelink'] },
  'orcish bowmasters': { power: 1, toughness: 1, keywords: [] },
  'baleful strix': { power: 1, toughness: 1, keywords: ['flying', 'deathtouch'] },
  'sheoldred, the apocalypse': { power: 4, toughness: 5, keywords: ['deathtouch'] },
  'murktide regent': { power: 5, toughness: 5, keywords: ['flying'] },
  'vampire nighthawk': { power: 2, toughness: 3, keywords: ['flying', 'deathtouch', 'lifelink'] },
  'grave titan': { power: 6, toughness: 6, keywords: ['deathtouch'] },
  'atarka, world render': { power: 6, toughness: 4, keywords: ['flying', 'trample'] },
  'terror of the peaks': { power: 5, toughness: 4, keywords: ['flying'] },
  'utvara hellkite': { power: 6, toughness: 6, keywords: ['flying'] },
  'old gnawbone': { power: 7, toughness: 7, keywords: ['flying'] },
  'dragonlord atarka': { power: 8, toughness: 8, keywords: ['flying', 'trample'] },
  'lathliss, dragon queen': { power: 6, toughness: 6, keywords: ['flying'] },
  'thundermaw hellkite': { power: 5, toughness: 5, keywords: ['flying', 'haste'] },
  'stormbreath dragon': { power: 4, toughness: 4, keywords: ['flying', 'haste'] },
  'klauth, unrivaled ancient': { power: 4, toughness: 4, keywords: ['flying', 'haste'] },
  'ancient copper dragon': { power: 6, toughness: 5, keywords: ['flying'] },
  'savage ventmaw': { power: 4, toughness: 4, keywords: ['flying'] },
  'glorybringer': { power: 4, toughness: 4, keywords: ['flying', 'haste'] },
  'scourge of the throne': { power: 5, toughness: 5, keywords: ['flying'] },
  'etali, primal conqueror': { power: 7, toughness: 7, keywords: ['trample'] },
  'etali, primal sickness': { power: 11, toughness: 11, keywords: ['trample', 'indestructible'], poisonOnDamage: true },
  'locke, treasure hunter': { power: 2, toughness: 3, keywords: [], cantBeBlockedByGreaterPower: true },
};

export function extractKeywords(oracleText = '') {
  const t = oracleText.toLowerCase();
  const kws = [];
  for (const kw of [
    'flying',
    'reach',
    'vigilance',
    'lifelink',
    'deathtouch',
    'trample',
    'haste',
    'first strike',
    'double strike',
    'defender',
    'menace',
    'infect',
    'indestructible',
    'skulk',
  ]) {
    if (new RegExp(`\\b${kw}\\b`).test(t)) kws.push(kw);
  }
  return kws;
}

export function getCreatureStats(card, overrideStats = null) {
  if (overrideStats && typeof overrideStats === 'object') {
    return overrideStats;
  }
  if (!card) return { power: 2, toughness: 2, keywords: [] };
  const fb = FALLBACK_STATS[(card.name || '').toLowerCase()];
  const pRaw = card.power;
  const tRaw = card.toughness;
  const power =
    pRaw !== null && pRaw !== undefined && /^\d+$/.test(String(pRaw))
      ? parseInt(pRaw, 10)
      : fb?.power ?? (String(pRaw).includes('*') ? 0 : 2);
  const toughness =
    tRaw !== null && tRaw !== undefined && /^\d+$/.test(String(tRaw))
      ? parseInt(tRaw, 10)
      : fb?.toughness ?? (String(tRaw).includes('*') ? 1 : 2);
  const oracleLow = (card.oracleText || '').toLowerCase();
  const textKws = extractKeywords(oracleLow);
  const keywords = [...new Set([...(fb?.keywords || []), ...textKws])];
  const toxicM = oracleLow.match(/\btoxic\s+(\d+)\b/);
  const toxic = toxicM ? parseInt(toxicM[1], 10) : fb?.toxic || 0;
  const poisonOnDamage =
    Boolean(fb?.poisonOnDamage) ||
    /deals combat damage to a player,?\s*(?:that player|they)\s+gets?\s+that many poison counters/.test(oracleLow);
  const cantBeBlockedByGreaterPower =
    Boolean(fb?.cantBeBlockedByGreaterPower) ||
    keywords.includes('skulk') ||
    /can['’]t be blocked by creatures with greater power/.test(oracleLow);
  return { power, toughness, keywords, toxic, poisonOnDamage, cantBeBlockedByGreaterPower };
}

export function isCreatureCard(card) {
  if (!card) return false;
  return (card.typeLine || '').toLowerCase().includes('creature') || card.superType === 'Creature';
}

export function canBlockAttacker(blockerStats, attackerStats) {
  if (!blockerStats || !attackerStats) return false;
  if (attackerStats.keywords?.includes('flying')) {
    if (
      !blockerStats.keywords?.includes('flying') &&
      !blockerStats.keywords?.includes('reach')
    ) {
      return false;
    }
  }
  if (attackerStats.cantBeBlockedByGreaterPower && blockerStats.power > attackerStats.power) {
    return false;
  }
  return true;
}

/**
 * Resolves full MTG combat between attackers and assigned blockers.
 * `blockMap`: { [attackerUid]: [blockerUid, ...] }
 */
export function resolveCombat({
  attackers,
  defenders,
  blockMap,
  attackerLife,
  defenderLife,
  getStats,
  attackerLabel = 'You',
  defenderLabel = 'Bot',
}) {
  let nextAttackerLife = attackerLife;
  let nextDefenderLife = defenderLife;
  let poisonToDefender = 0;
  let poisonToAttacker = 0;
  const deadAttackerUids = new Set();
  const deadDefenderUids = new Set();
  const combatDamageByUid = {};
  const log = [];

  for (const att of attackers) {
    const aStats = getStats(att);
    const assignedIds = blockMap[att.uid] || [];
    const blockers = assignedIds
      .map((id) => defenders.find((d) => d.uid === id))
      .filter(Boolean);
    const aDoubleStrike = Boolean(aStats.keywords?.includes('double strike'));
    const aInfect = Boolean(aStats.keywords?.includes('infect'));
    const aIndestructible = Boolean(aStats.keywords?.includes('indestructible'));
    const applyPlayerHit = (dmg, extraLabel = '') => {
      if (dmg <= 0) return;
      if (aInfect) {
        poisonToDefender += dmg;
        log.push(`${att.name} deals ${dmg} poison counter${dmg > 1 ? 's' : ''} (infect)${extraLabel} to ${defenderLabel}`);
      } else {
        nextDefenderLife -= dmg;
        log.push(`${att.name} (${aStats.power}/${aStats.toughness}${aDoubleStrike ? ', double strike' : ''}) hits ${defenderLabel} for ${dmg}${extraLabel}`);
        if (aStats.poisonOnDamage) {
          poisonToDefender += dmg;
          log.push(`${defenderLabel} gets ${dmg} poison counter${dmg > 1 ? 's' : ''} (${att.name})`);
        }
      }
      if (aStats.toxic > 0) {
        const toxicHits = aDoubleStrike && extraLabel === '' ? aStats.toxic * 2 : aStats.toxic;
        poisonToDefender += toxicHits;
        log.push(`${defenderLabel} gets ${toxicHits} poison counter${toxicHits > 1 ? 's' : ''} (toxic ${aStats.toxic})`);
      }
      combatDamageByUid[att.uid] = (combatDamageByUid[att.uid] || 0) + dmg;
      if (aStats.keywords?.includes('lifelink')) {
        nextAttackerLife += dmg;
        log.push(`${attackerLabel} gains ${dmg} life (lifelink)`);
      }
    };

    if (blockers.length === 0) {
      const dmg = Math.max(0, aStats.power) * (aDoubleStrike ? 2 : 1);
      applyPlayerHit(dmg);
      continue;
    }

    // Blocked combat
    let remainingAttackDmg = Math.max(0, aStats.power) * (aDoubleStrike ? 2 : 1);
    const aDeathtouch = aStats.keywords?.includes('deathtouch');
    const aTrample = aStats.keywords?.includes('trample');
    const aLifelink = aStats.keywords?.includes('lifelink');
    const aFirstStrike = aStats.keywords?.includes('first strike') || aDoubleStrike;

    let totalDealtToBlockers = 0;
    let attackerDead = false;
    let damageToAttacker = 0;
    let attackerDiesToFirstStrike = false;

    // Check first-strike damage dealt BY blockers first (kills non-first-strike attacker before regular damage!)
    for (const blk of blockers) {
      const bStats = getStats(blk);
      const bDouble = Boolean(bStats.keywords?.includes('double strike'));
      const bFirst = Boolean(bStats.keywords?.includes('first strike') || bDouble);
      const bInfect = Boolean(bStats.keywords?.includes('infect'));
      if (bFirst && !aFirstStrike && bStats.power > 0) {
        damageToAttacker += bStats.power * (bDouble ? 2 : 1);
        if (bStats.keywords?.includes('deathtouch') && !aIndestructible) attackerDead = true;
        if (bInfect && damageToAttacker >= aStats.toughness) attackerDead = true;
      }
    }
    if (attackerDead || damageToAttacker >= aStats.toughness) {
      attackerDiesToFirstStrike = !aIndestructible || blockers.some((blk) => getStats(blk).keywords?.includes('infect'));
    }

    for (const blk of blockers) {
      const bStats = getStats(blk);
      const bDouble = Boolean(bStats.keywords?.includes('double strike'));
      const bFirst = Boolean(bStats.keywords?.includes('first strike') || bDouble);
      const bInfect = Boolean(bStats.keywords?.includes('infect'));

      // Attacker only deals damage to blockers if it survived blocker first strike
      const canAttackerHit = !attackerDiesToFirstStrike || aFirstStrike;
      const lethal = aDeathtouch ? 1 : Math.max(1, bStats.toughness);
      const dealt = canAttackerHit
        ? Math.min(remainingAttackDmg, aTrample || blockers.length > 1 ? lethal : remainingAttackDmg)
        : 0;
      remainingAttackDmg -= dealt;
      totalDealtToBlockers += dealt;

      const killsBlocker =
        dealt > 0 &&
        ((aInfect && dealt >= bStats.toughness) ||
          (!bStats.keywords?.includes('indestructible') && (aDeathtouch || dealt >= bStats.toughness)));
      if (killsBlocker) {
        deadDefenderUids.add(blk.uid);
      }

      // Regular-step blocker damage (skip if already counted in first-strike pre-pass or killed before regular step)
      const blockerKilledBeforeRegular = aFirstStrike && !bFirst && killsBlocker;
      if (!blockerKilledBeforeRegular) {
        if (!bFirst || bDouble) {
          damageToAttacker += Math.max(0, bStats.power);
        }
        if (bStats.power > 0 && bStats.keywords?.includes('deathtouch')) {
          attackerDead = true;
        }
        if (bStats.power > 0 && bStats.keywords?.includes('lifelink')) {
          nextDefenderLife += bStats.power * (bDouble ? 2 : 1);
        }
        if (bInfect && damageToAttacker >= aStats.toughness) {
          attackerDead = true;
        }
      }

      log.push(
        `${blk.name} (${bStats.power}/${bStats.toughness}) blocks ${att.name} (${aStats.power}/${aStats.toughness})`
      );
    }

    // Blocker-side lifelink gain for damage dealt to blockers (separate from trample player hit!)
    if (aLifelink && totalDealtToBlockers > 0) {
      nextAttackerLife += totalDealtToBlockers;
    }

    if (aTrample && remainingAttackDmg > 0 && (!attackerDiesToFirstStrike || aFirstStrike)) {
      applyPlayerHit(remainingAttackDmg, ' (trample)');
    }

    const killedByInfect = blockers.some((blk) => getStats(blk).keywords?.includes('infect')) && damageToAttacker >= aStats.toughness;
    if (killedByInfect || (!aIndestructible && (attackerDead || damageToAttacker >= aStats.toughness))) {
      deadAttackerUids.add(att.uid);
    }
  }

  return {
    nextAttackerLife,
    nextDefenderLife,
    poisonToDefender,
    poisonToAttacker,
    deadAttackerUids: [...deadAttackerUids],
    deadDefenderUids: [...deadDefenderUids],
    combatDamageByUid,
    log,
  };
}

/**
 * Picks reasonable blockers for the AI bot when the player attacks.
 */
export function chooseBotBlocks(attackers, botBattlefield, getCard, bracket = 2) {
  const blockMap = {};
  const bConf = BOT_BRACKETS.find((b) => b.id === bracket) || BOT_BRACKETS[1];
  if (bConf.blockStyle === 'passive') return blockMap;
  const available = botBattlefield.filter(
    (c) => !c.tapped && !c.phasedOut && !c.cantBlock && isCreatureCard(getCard(c.name))
  );
  const used = new Set();

  // Sort attackers strongest first so bot prioritizes big threats
  const sortedAtt = [...attackers].sort(
    (a, b) => getCreatureStats(getCard(b.name), b.tokenStats).power - getCreatureStats(getCard(a.name), a.tokenStats).power
  );

  for (const att of sortedAtt) {
    const aStats = getCreatureStats(getCard(att.name), att.tokenStats);
    const eligible = available.filter(
      (b) => !used.has(b.uid) && canBlockAttacker(getCreatureStats(getCard(b.name), b.tokenStats), aStats)
    );
    if (!eligible.length) continue;
    // Menace requires at least 2 blockers!
    if (aStats.keywords?.includes('menace')) {
      if (eligible.length >= 2) {
        const pair = eligible.sort(
          (a, b) => getCreatureStats(getCard(a.name), a.tokenStats).power - getCreatureStats(getCard(b.name), b.tokenStats).power
        ).slice(0, 2);
        blockMap[att.uid] = pair.map((x) => x.uid);
        pair.forEach((x) => used.add(x.uid));
      }
      continue;
    }

    // Prefer a blocker that survives or trades favorably (or chump if attacker power >= 4)
    const winOrTrade = eligible.find((b) => {
      const bStats = getCreatureStats(getCard(b.name));
      return bStats.toughness > aStats.power || bStats.power >= aStats.toughness || bStats.keywords?.includes('deathtouch');
    });
    if (winOrTrade) {
      blockMap[att.uid] = [winOrTrade.uid];
      used.add(winOrTrade.uid);
    } else if (aStats.power >= 5) {
      // Emergency chump block big threats
      const weakest = eligible.sort(
        (a, b) => getCreatureStats(getCard(a.name)).power - getCreatureStats(getCard(b.name)).power
      )[0];
      blockMap[att.uid] = [weakest.uid];
      used.add(weakest.uid);
    }
  }

  return blockMap;
}

/**
 * Runs a full AI Bot turn (untap, draw, land drop, cast spells using real mana, pick attackers).
 */
export function runBotMainPhase({
  botState,
  playerBattlefield,
  getCard,
  turn,
  botColors = [],
  bracket = 2,
}) {
  const bConf = BOT_BRACKETS.find((b) => b.id === bracket) || BOT_BRACKETS[1];
  const log = [];
  let library = [...botState.library];
  let hand = [...botState.hand];
  let battlefield = botState.battlefield.map((c) => ({ ...c, tapped: false, summoningSick: false }));
  let graveyard = [...(botState.graveyard || [])];
  let exile = [...(botState.exile || [])];
  let commandZone = [...(botState.commandZone || [])];
  let cmdrTax = botState.cmdrTax || 0;
  let playerBfNext = [...playerBattlefield];
  let playerRemoved = [];
  let burnDamage = 0;

  // Draw step (always draw on bot's turn >= 1)
  if (library.length > 0) {
    const [top, ...rest] = library;
    library = rest;
    hand.push(top);
    log.push(`Bot draws a card (${hand.length} in hand)`);
  }

  // Land drop (1 per turn)
  const landIdx = hand.findIndex((c) => c.isLand);
  if (landIdx >= 0) {
    const [land] = hand.splice(landIdx, 1);
    battlefield.push({ ...land, tapped: false, summoningSick: false });
    log.push(`Bot plays ${land.name}`);
  }

  let manaPool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };

  const payAndTap = (plan) => {
    manaPool = { ...plan.poolLeft };
    const tapSet = new Set(plan.tapUids);
    battlefield = battlefield.map((c) => (tapSet.has(c.uid) ? { ...c, tapped: true } : c));
  };

  // Try casting Commander first if affordable
  if (commandZone.length > 0) {
    const cmdr = commandZone[0];
    const card = getCard(cmdr.name);
    const res = evaluateManaPayment({
      manaCost: card.manaCost,
      extraGeneric: cmdrTax,
      manaPool,
      battlefield,
      getCard,
      deckColors: botColors,
    });
    if (res.playable && res.plan) {
      payAndTap(res.plan);
      commandZone = commandZone.slice(1);
      battlefield.push({ ...cmdr, fromCmdr: true, tapped: false, summoningSick: true });
      cmdrTax += 2;
      log.push(`Bot casts Commander ${cmdr.name} (tax now +${cmdrTax})`);
    }
  }

  // Cast highest-impact affordable spells from hand (scaled by Commander Bracket)
  for (let casts = 0; casts < bConf.maxCastsPerTurn; casts++) {
    const affordable = hand
      .filter((c) => !c.isLand)
      .map((item) => {
        const card = getCard(item.name);
        const res = evaluateManaPayment({
          manaCost: card.manaCost,
          manaPool,
          battlefield,
          getCard,
          deckColors: botColors,
        });
        const isManaSource = Boolean(getPermanentManaSource(card, botColors));
        const isInstantOrSorcery =
          card.superType === 'Instant' || card.superType === 'Sorcery';
        const txtLow = (card.oracleText || '').toLowerCase();
        const isPureCounter =
          /counter target .*spell/.test(txtLow) && !/choose one|choose two|choose three/.test(txtLow);
        const isRemoval = /destroy target|exile target/.test(txtLow);
        const skipEarlyRemoval = isRemoval && turn < bConf.removalMinTurn;
        const isRampSpell = /search your library for.*land/.test(txtLow);
        const score =
          (isManaSource ? 12 : 0) +
          (isRampSpell && turn <= 5 ? 11 : 0) +
          (card.cmc || 0) * (bracket >= 4 ? 3 : 2) +
          (isInstantOrSorcery ? (bracket >= 3 ? 2 : 1) : 3);
        return { item, card, res, isInstantOrSorcery, isPureCounter, skipEarlyRemoval, score };
      })
      .filter((x) => x.res.playable && x.res.plan && !x.skipEarlyRemoval && !x.isPureCounter)
      .sort((a, b) => b.score - a.score);

    if (!affordable.length) break;
    const pick = affordable[0];
    payAndTap(pick.res.plan);
    hand = hand.filter((c) => c.uid !== pick.item.uid);

    if (pick.isInstantOrSorcery) {
      const txt = (pick.card.oracleText || '').toLowerCase();
      // Simple removal / burn emulation — respects Hexproof & Shroud!
      if (/destroy target|exile target/.test(txt) && playerBfNext.some((c) => !c.isLand)) {
        const targetable = playerBfNext.filter((c) => {
          if (c.isLand) return false;
          const tCard = getCard(c.name);
          const tLow = (tCard.oracleText || '').toLowerCase();
          return !/\bhexproof\b|\bshroud\b/.test(tLow);
        });
        const target =
          targetable.find((c) => isCreatureCard(getCard(c.name))) || targetable[0];
        if (target) {
          const isExile = /exile target/.test(txt);
          playerBfNext = playerBfNext.filter((c) => c.uid !== target.uid);
          playerRemoved.push({ ...target, _toExile: isExile });
          log.push(`Bot casts ${pick.item.name}, ${isExile ? 'exiling' : 'removing'} ${target.name}!`);
        } else {
          log.push(`Bot casts ${pick.item.name} (no valid target — Hexproof/Shroud)`);
        }
      } else if (/deals? \d+ damage/.test(txt)) {
        const m = txt.match(/deals? (\d+) damage/);
        const dmg = m ? parseInt(m[1], 10) : 2;
        log.push(`Bot casts ${pick.item.name} (${dmg} burn damage)`);
        burnDamage += dmg;
      } else if (/draw/.test(txt) && library.length > 0) {
        const [top, ...rest] = library;
        library = rest;
        hand.push(top);
        log.push(`Bot casts ${pick.item.name} and draws a card`);
      } else {
        log.push(`Bot casts ${pick.item.name}`);
      }
      graveyard.unshift(pick.item);
    } else {
      battlefield.push({
        ...pick.item,
        tapped: false,
        summoningSick: isCreatureCard(pick.card),
      });
      log.push(`Bot casts ${pick.item.name}`);
    }
  }

  // Decide attackers (scaled by Commander Bracket; goaded creatures MUST attack if able!)
  const attackers = battlefield.filter((c) => {
    if (c.tapped || c.phasedOut) return false;
    const card = getCard(c.name);
    if (!isCreatureCard(card)) return false;
    const stats = getCreatureStats(card);
    if (stats.keywords?.includes('defender')) return false;
    if (c.summoningSick && !stats.keywords?.includes('haste')) return false;
    if (c.goaded) return true;
    if (turn < bConf.attackMinTurn) return false;
    if (stats.power <= 0) return false;
    // Higher brackets protect early mana dorks; B1 holds back tiny creatures
    if (bracket <= 1 && stats.power <= 2) return false;
    if (turn <= 3 && getPermanentManaSource(card, botColors) && stats.power <= 1) return false;
    return true;
  });

  // Tap attackers (unless vigilance)
  const attUidSet = new Set(attackers.map((a) => a.uid));
  battlefield = battlefield.map((c) => {
    if (!attUidSet.has(c.uid)) return c;
    const stats = getCreatureStats(getCard(c.name));
    return stats.keywords?.includes('vigilance') ? c : { ...c, tapped: true };
  });

  if (attackers.length > 0) {
    log.push(`Bot attacks with ${attackers.map((a) => a.name).join(', ')}`);
  } else {
    log.push('Bot passes combat');
  }

  return {
    nextBotState: {
      library,
      hand,
      battlefield,
      graveyard,
      exile,
      commandZone,
      cmdrTax,
      life: botState.life,
    },
    burnDamage,
    attackers,
    playerRemoved,
    log,
  };
}
