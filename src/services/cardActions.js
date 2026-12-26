// Comprehensive MTG card type & mechanics engine.
// Covers: Equipment (attach/equip + stat/keyword grants), Auras (attach/enchant),
// Vehicles (crew), Sagas (lore chapters), Classes (level up), Planeswalkers (loyalty abilities),
// Battles (defense), Fetchlands/Tutors (filtered library search), Sacrificed tokens
// (Treasure/Clue/Food/Blood), Draw/Scry/Surveil/Mill, Counters, Blink/Bounce, DFC Flip,
// and pre-cast no-effect / counterspell validation.

const LAND_SUBTYPES = ['plains', 'island', 'swamp', 'mountain', 'forest'];

const BASIC_NAME_SET = new Set([
  'plains',
  'island',
  'swamp',
  'mountain',
  'forest',
  'wastes',
  'snow-covered plains',
  'snow-covered island',
  'snow-covered swamp',
  'snow-covered mountain',
  'snow-covered forest',
]);

const KEYWORD_LIST = [
  'flying',
  'reach',
  'vigilance',
  'lifelink',
  'deathtouch',
  'trample',
  'haste',
  'first strike',
  'double strike',
  'hexproof',
  'shroud',
  'indestructible',
  'menace',
  'defender',
];

export function isEquipmentCard(card) {
  const t = (card?.typeLine || '').toLowerCase();
  const o = (card?.oracleText || '').toLowerCase();
  return t.includes('equipment') || (t.includes('artifact') && /\bequip\b/.test(o));
}

export function isCurseCard(card) {
  const t = (card?.typeLine || '').toLowerCase();
  const o = (card?.oracleText || '').toLowerCase();
  return t.includes('curse') || (t.includes('aura') && /\benchant player\b/.test(o));
}

export function isAuraCard(card) {
  const t = (card?.typeLine || '').toLowerCase();
  const o = (card?.oracleText || '').toLowerCase();
  return (
    t.includes('aura') ||
    (t.includes('enchantment') && /\benchant (?:creature|permanent|artifact|land|planeswalker|player)/.test(o))
  );
}

export function isVehicleCard(card) {
  const t = (card?.typeLine || '').toLowerCase();
  const o = (card?.oracleText || '').toLowerCase();
  return t.includes('vehicle') || /\bcrew \d+/.test(o);
}

export function isSagaCard(card) {
  return (card?.typeLine || '').toLowerCase().includes('saga');
}

export function isClassCard(card) {
  return (card?.typeLine || '').toLowerCase().includes('class');
}

export function isPlaneswalkerCard(card) {
  return (card?.typeLine || '').toLowerCase().includes('planeswalker');
}

export function isBattleCard(card) {
  return (card?.typeLine || '').toLowerCase().includes('battle');
}

export function isDoubleFacedCard(card) {
  return Boolean(card?.name?.includes(' // '));
}

/**
 * Extracts Equip mana cost string (e.g. "{0}", "{1}", "{2}") from Equipment oracle text.
 */
export function parseEquipCost(oracleText = '') {
  const m = oracleText.match(/equip(?:\s+legendary creature|\s+creature)?\s+((?:\{[^}]+\})+)/i);
  return m ? m[1] : null;
}

/**
 * Extracts stat modifiers (+1/-1, +2/+2, etc.) granted by an Equipment or Aura.
 */
export function parseAttachmentBuff(oracleText = '') {
  const txt = oracleText.toLowerCase();
  const m = txt.match(/(?:equipped|enchanted) creature gets ([+-]\d+)\/([+-]\d+)/);
  const powerMod = m ? parseInt(m[1], 10) : 0;
  const toughnessMod = m ? parseInt(m[2], 10) : 0;
  const grantedKeywords = [];
  const hasMatches = txt.matchAll(/(?:equipped|enchanted) creature (?:has|gains) ([^.]+)/g);
  for (const hm of hasMatches) {
    const clause = hm[1];
    for (const kw of KEYWORD_LIST) {
      if (new RegExp(`\\b${kw}\\b`).test(clause) && !grantedKeywords.includes(kw)) {
        grantedKeywords.push(kw);
      }
    }
  }
  return { powerMod, toughnessMod, grantedKeywords };
}

/**
 * Computes combined stat & keyword bonuses from all Equipment/Auras attached to a creature.
 */
export function getAttachmentBonuses(targetUid, battlefield = [], getCard) {
  let powerMod = 0;
  let toughnessMod = 0;
  let baseOverride = null; // { power, toughness, label } from Darksteel Mutation / Kenrith's Transformation
  let becomesColorlessLand = false;
  let cantAttackOrBlock = false;
  const keywords = new Set();
  const attached = [];

  for (const item of battlefield) {
    if (item.attachedTo !== targetUid || item.phasedOut) continue;
    const card = getCard ? getCard(item.name) : null;
    if (!card) continue;
    const txt = (card.oracleText || '').toLowerCase();
    attached.push({ uid: item.uid, name: item.name, card });
    const buff = parseAttachmentBuff(card.oracleText || '');
    powerMod += buff.powerMod;
    toughnessMod += buff.toughnessMod;
    buff.grantedKeywords.forEach((k) => keywords.add(k));

    // Transforming Auras (Darksteel Mutation, Kenrith's Transformation, Imprisoned in the Moon, Pacifism)
    const ptSet = txt.match(/base power and toughness (\d+)\/(\d+)/);
    if (ptSet) {
      baseOverride = {
        power: parseInt(ptSet[1], 10),
        toughness: parseInt(ptSet[2], 10),
        label: txt.includes('insect') ? 'BUG' : txt.includes('elk') ? 'ELK' : `${ptSet[1]}/${ptSet[2]}`,
      };
    }
    if (/is a colorless land/.test(txt)) becomesColorlessLand = true;
    if (/can't attack or block/.test(txt)) cantAttackOrBlock = true;
    if (/\bhas indestructible\b/.test(txt)) keywords.add('indestructible');
  }

  return {
    powerMod,
    toughnessMod,
    baseOverride,
    becomesColorlessLand,
    cantAttackOrBlock,
    keywords: [...keywords],
    attached,
  };
}

/**
 * Parses Planeswalker loyalty abilities (+1: ..., -2: ..., 0: ...).
 */
export function parseLoyaltyAbilities(oracleText = '') {
  const lines = String(oracleText || '').split(/\r?\n/);
  const abilities = [];
  for (const raw of lines) {
    const m = raw.trim().match(/^([+−-]?\d+):\s*(.+)$/);
    if (!m) continue;
    const numStr = m[1].replace('−', '-');
    const delta = parseInt(numStr, 10);
    if (!Number.isFinite(delta)) continue;
    abilities.push({
      delta,
      badge: delta > 0 ? `+${delta}` : String(delta),
      text: m[2].trim(),
    });
  }
  return abilities;
}

/**
 * Matches a candidate card against a parsed search filter (used by Library Search Modal).
 */
export function matchesSearchFilter(card, filter) {
  if (!filter || filter.kind === 'any') return true;
  const typeLow = (card?.typeLine || '').toLowerCase();
  const nameLow = (card?.name || '').toLowerCase();
  if (typeof filter.maxCmc === 'number' && (card?.cmc ?? 0) > filter.maxCmc) {
    return false;
  }

  if (filter.kind === 'land') {
    if (!typeLow.includes('land') && card?.superType !== 'Land') return false;
    if (filter.basicOnly) {
      return typeLow.includes('basic') || BASIC_NAME_SET.has(nameLow);
    }
    if (filter.subtypes?.length) {
      return filter.subtypes.some(
        (st) => new RegExp(`\\b${st}\\b`).test(typeLow) || nameLow === st
      );
    }
    return true;
  }

  if (filter.kind === 'type' && filter.types?.length) {
    return filter.types.some((t) => typeLow.includes(t));
  }

  return true;
}

/**
 * Parses a "search your library for ..." clause into a clean structured filter object.
 */
export function parseLibrarySearchClause(oracleText = '') {
  const txt = oracleText.toLowerCase();
  if (!txt.includes('search your library')) return null;

  const clauseMatch = txt.match(/search your library for ([^.;]+)/);
  const clause = clauseMatch ? clauseMatch[1] : txt;

  const entersTapped = /onto the battlefield tapped/.test(txt);
  const toBattlefield = /put (?:it|them|that card|those cards) onto the battlefield/.test(txt);
  const toTop = /on top of (?:it|your library)|put (?:it|that card) on top/.test(txt);
  const toGrave = /into your graveyard/.test(txt);
  const destination = toBattlefield
    ? 'battlefield'
    : toGrave
    ? 'graveyard'
    : toTop
    ? 'top'
    : 'hand';

  const foundSubtypes = LAND_SUBTYPES.filter((st) => new RegExp(`\\b${st}\\b`).test(clause));
  const basicOnly = /\bbasic\b/.test(clause);

  if (foundSubtypes.length > 0 && !/nonland/.test(clause)) {
    const label = foundSubtypes.map((s) => s[0].toUpperCase() + s.slice(1)).join(' / ');
    return {
      kind: 'land',
      subtypes: foundSubtypes,
      basicOnly,
      destination,
      tapped: entersTapped,
      label: `${basicOnly ? 'Basic ' : ''}${label}`,
    };
  }

  if (/\bland\b/.test(clause) && !/\bnonland/.test(clause)) {
    return {
      kind: 'land',
      subtypes: [],
      basicOnly,
      destination,
      tapped: entersTapped,
      label: basicOnly ? 'Basic Land' : 'Land',
    };
  }

  const cardTypes = ['creature', 'artifact', 'enchantment', 'instant', 'sorcery', 'planeswalker'].filter(
    (t) => new RegExp(`\\b${t}\\b`).test(clause)
  );
  if (cardTypes.length > 0) {
    return {
      kind: 'type',
      types: cardTypes,
      destination,
      tapped: entersTapped,
      label: cardTypes.map((s) => s[0].toUpperCase() + s.slice(1)).join(' / '),
    };
  }

  return {
    kind: 'any',
    destination,
    tapped: entersTapped,
    label: 'Any Card',
  };
}

/**
 * Extracts token specs from oracle text like "create a 1/1 blue Faerie creature token" or "create a Treasure token".
 */
export function parseTokenCreation(oracleText = '') {
  const txt = oracleText.toLowerCase();
  // Support Amass mechanic (e.g. "amass Orcs 1" -> 1/1 Orc Army token, "amass 2" -> 2/2 Zombie Army)
  const amassM = txt.match(/\bamass\s+(?:([a-z]+)\s+)?(\d+)/);
  if (amassM) {
    const rawSub = amassM[1] || 'zombie';
    const singular = rawSub.endsWith('s') && rawSub.length > 3 ? rawSub.slice(0, -1) : rawSub;
    const n = Math.min(20, parseInt(amassM[2], 10) || 1);
    const label = `${singular[0].toUpperCase() + singular.slice(1)} Army`;
    return { name: label, stats: `${n}/${n}`, count: 1, color: '#4f465e' };
  }

  if (!txt.includes('create')) return null;

  const numMatch = txt.match(/create (?:a|an|one|two|three|four|(\d+))/);
  let count = 1;
  if (numMatch) {
    const raw = numMatch[0];
    if (raw.includes('two')) count = 2;
    else if (raw.includes('three')) count = 3;
    else if (raw.includes('four')) count = 4;
    else if (numMatch[1]) count = Math.min(8, parseInt(numMatch[1], 10) || 1);
  }

  const ptMatch = txt.match(/(\d+\/\d+)\s+([a-z,\s]+?)\s+token/);
  if (ptMatch) {
    const stats = ptMatch[1];
    const words = ptMatch[2].trim().split(/\s+/);
    const nameWord = words.find(
      (w) =>
        ![
          'white',
          'blue',
          'black',
          'red',
          'green',
          'colorless',
          'and',
          'with',
          'flying',
          'deathtouch',
          'lifelink',
          'trample',
          'haste',
          'vigilance',
          'menace',
          'reach',
          'hexproof',
          'indestructible',
          'first',
          'double',
          'strike',
          'tapped',
          'attacking',
          'artifact',
          'creature',
          'legendary',
        ].includes(w)
    );
    const name = nameWord ? nameWord[0].toUpperCase() + nameWord.slice(1) : 'Token';
    const colorMap = {
      white: '#d8d0b8',
      blue: '#2864a8',
      black: '#4f465e',
      red: '#c44a32',
      green: '#2b6b4d',
    };
    const colKey = words.find((w) => colorMap[w]);
    return { name, stats, count, color: colorMap[colKey] || '#7c8087' };
  }

  for (const [kw, col] of [
    ['treasure', '#c7a24b'],
    ['clue', '#6f8fa8'],
    ['food', '#9e6b4f'],
    ['blood', '#9e3232'],
  ]) {
    if (new RegExp(`\\b${kw} token`).test(txt)) {
      return {
        name: kw[0].toUpperCase() + kw.slice(1),
        stats: 'Art.',
        count,
        color: col,
      };
    }
  }

  return null;
}

/**
 * Parses ALL actionable activated/triggered mechanics for a permanent on the battlefield
 * covering every MTG card type (Equipment, Aura, Vehicle, Saga, Class, Planeswalker,
 * Battle, Fetchland, Tutor, Creature, Artifact, Enchantment, Land, DFC).
 */
export function getCardMechanics(card, item = {}) {
  const txt = (card?.oracleText || '').toLowerCase();
  const typeLow = (card?.typeLine || '').toLowerCase();
  const nameLow = (card?.name || '').toLowerCase();
  const actions = [];

  // 1. EQUIPMENT (Attach / Equip / Unequip)
  if (isEquipmentCard(card)) {
    const equipCost = parseEquipCost(card?.oracleText || '') || 'cost';
    const buff = parseAttachmentBuff(card?.oracleText || '');
    const buffTag =
      buff.powerMod || buff.toughnessMod
        ? ` (${buff.powerMod >= 0 ? '+' : ''}${buff.powerMod}/${buff.toughnessMod >= 0 ? '+' : ''}${buff.toughnessMod})`
        : '';
    actions.push({
      id: 'attach_equip',
      kind: 'attach',
      attachKind: 'equipment',
      equipCost: parseEquipCost(card?.oracleText || '') || '{0}',
      label: item.attachedTo ? `Re-Equip ${equipCost}${buffTag}` : `Equip ${equipCost} → Attach`,
      primary: true,
    });
    if (item.attachedTo) {
      actions.push({
        id: 'detach_equip',
        kind: 'detach',
        label: 'Unequip / Detach',
      });
    }
  }

  // 2. AURA (Attach / Enchant)
  if (isAuraCard(card)) {
    const enchantTarget = /enchant (land|artifact|permanent|creature)/.exec(txt)?.[1] || 'creature';
    actions.push({
      id: 'attach_aura',
      kind: 'attach',
      attachKind: 'aura',
      enchantTarget,
      label: item.attachedTo ? `Move Aura` : `Attach to ${enchantTarget[0].toUpperCase() + enchantTarget.slice(1)}`,
      primary: true,
    });
    if (item.attachedTo) {
      actions.push({
        id: 'detach_aura',
        kind: 'detach',
        label: 'Detach Aura',
      });
    }
  }

  // 3. VEHICLE (Crew)
  if (isVehicleCard(card)) {
    const crewM = txt.match(/crew (\d+)/);
    const crewN = crewM ? parseInt(crewM[1], 10) : 1;
    actions.push({
      id: 'crew_vehicle',
      kind: 'crew',
      crewPower: crewN,
      label: item.crewed ? 'Crewed (Creature)' : `Crew ${crewN} (Animate)`,
      primary: !item.crewed,
    });
  }

  // 4. SAGA (Lore Chapters)
  if (isSagaCard(card)) {
    const nextChapter = (item.counters || 1) + 1;
    actions.push({
      id: 'saga_chapter',
      kind: 'counter',
      delta: 1,
      counterType: 'lore',
      label: `Next Chapter (Lore ${nextChapter})`,
      primary: true,
    });
  }

  // 5. CLASS (Level Up)
  if (isClassCard(card)) {
    const nextLv = (item.counters || 1) + 1;
    if (nextLv <= 3) {
      actions.push({
        id: 'class_level',
        kind: 'counter',
        delta: 1,
        counterType: 'level',
        label: `Level Up → Lv. ${nextLv}`,
        primary: true,
      });
    }
  }

  // 6. PLANESWALKER (Parsed Loyalty Abilities)
  if (isPlaneswalkerCard(card)) {
    const lAbils = parseLoyaltyAbilities(card?.oracleText || '');
    lAbils.forEach((ab, idx) => {
      actions.push({
        id: `pw_${idx}`,
        kind: 'loyalty',
        delta: ab.delta,
        label: `[${ab.badge}] ${ab.text.slice(0, 42)}${ab.text.length > 42 ? '…' : ''}`,
        primary: idx === 0,
      });
    });
  }

  // 7. BATTLE (Defense Counters)
  if (isBattleCard(card)) {
    actions.push({
      id: 'battle_dmg',
      kind: 'counter',
      delta: -1,
      counterType: 'defense',
      label: '-1 Defense Counter',
      primary: true,
    });
    actions.push({
      id: 'battle_add',
      kind: 'counter',
      delta: 1,
      counterType: 'defense',
      label: '+1 Defense Counter',
    });
  }

  // 8. Fetchland / Library Search
  const search = parseLibrarySearchClause(card?.oracleText || '');
  if (search) {
    const payLifeMatch = txt.match(/pay (\d+) life/);
    const lifeCost = payLifeMatch ? parseInt(payLifeMatch[1], 10) : 0;
    const sacrifices =
      txt.includes(`sacrifice ${nameLow}`) ||
      txt.includes('sacrifice this') ||
      txt.includes('sacrifice it') ||
      /sacrifice [a-z ,'-]+:/.test(txt);

    actions.push({
      id: 'search_library',
      kind: 'search',
      label: sacrifices
        ? `Fetch ${search.label}${lifeCost ? ` (-${lifeCost} HP)` : ''}`
        : `Search ${search.label}`,
      shortLabel: `Fetch ${search.label}`,
      primary: true,
      lifeCost,
      sacrifices,
      taps: txt.includes('{t}') && sacrifices,
      filter: search,
    });
  }

  // 9. Card Draw / Loot
  const drawMatch = txt.match(/draw (?:a|an|one|two|three|(\d+)) cards?/);
  if (drawMatch) {
    let n = 1;
    if (drawMatch[0].includes('two')) n = 2;
    else if (drawMatch[0].includes('three')) n = 3;
    else if (drawMatch[1]) n = Math.min(7, parseInt(drawMatch[1], 10) || 1);
    actions.push({
      id: 'draw',
      kind: 'draw',
      label: `Draw ${n} card${n > 1 ? 's' : ''}`,
      amount: n,
      primary: actions.length === 0,
    });
  }

  // 10. Scry / Surveil / Mill
  const scryMatch = txt.match(/scry (\d+)/);
  if (scryMatch) {
    actions.push({
      id: 'scry',
      kind: 'scry',
      label: `Scry ${scryMatch[1]}`,
      amount: parseInt(scryMatch[1], 10) || 1,
    });
  }
  const surveilMatch = txt.match(/surveil (\d+)/);
  if (surveilMatch) {
    actions.push({
      id: 'surveil',
      kind: 'surveil',
      label: `Surveil ${surveilMatch[1]}`,
      amount: parseInt(surveilMatch[1], 10) || 1,
    });
  }
  const millMatch = txt.match(/mills? (\d+|a|two|three)/);
  if (millMatch) {
    const raw = millMatch[1];
    const n = raw === 'a' ? 1 : raw === 'two' ? 2 : raw === 'three' ? 3 : parseInt(raw, 10) || 1;
    actions.push({
      id: 'mill',
      kind: 'mill',
      label: `Mill ${n}`,
      amount: n,
    });
  }

  // 11. Sensei's Divining Top / Top-deck manipulation
  if (txt.includes('top three cards of your library')) {
    actions.push({ id: 'peek_top3', kind: 'scry', label: 'Look at Top 3', amount: 3, primary: true });
  }

  // 12. Gain Life / Pay 2 Life (Shocklands)
  const gainMatch = txt.match(/gain (\d+) life/);
  if (gainMatch) {
    actions.push({
      id: 'gain_life',
      kind: 'gain_life',
      label: `Gain ${gainMatch[1]} life`,
      amount: parseInt(gainMatch[1], 10) || 1,
    });
  }
  if (/pay 2 life.*enters untapped|as .* enters.*pay 2 life/.test(txt)) {
    actions.push({
      id: 'shock_pay',
      kind: 'lose_life',
      label: 'Pay 2 life (untap)',
      amount: 2,
      untap: true,
    });
  }

  // 13. Sacrifice Utility Artifacts (Clue, Food, Treasure, Blood, Mind Stone)
  if (/sacrifice .+: draw a card/.test(txt)) {
    actions.push({
      id: 'sac_draw',
      kind: 'sac_draw',
      label: 'Sacrifice: Draw 1 card',
    });
  }

  // 14. Token Creation
  const tok = parseTokenCreation(card?.oracleText || '');
  if (tok) {
    actions.push({
      id: 'token',
      kind: 'token',
      label: `Create ${tok.count}× ${tok.name} (${tok.stats})`,
      token: tok,
    });
  }

  // 15. Creature-land Animation
  if (typeLow.includes('land') && /becomes a \d+\/\d+/.test(txt)) {
    actions.push({
      id: 'animate_land',
      kind: 'crew',
      crewPower: 0,
      label: item.crewed ? 'Animated (Creature)' : 'Animate Land',
    });
  }

  // 16. Bounce / Blink / Flip DFC
  if (txt.includes('return target')) {
    actions.push({ id: 'bounce', kind: 'bounce', label: 'Bounce threat to hand' });
  }
  if (/exile .* then return/.test(txt)) {
    actions.push({ id: 'blink', kind: 'blink', label: 'Blink (reset sickness)' });
  }
  if (/remove all counters from target permanent/.test(txt)) {
    actions.push({ id: 'strip_counters', kind: 'strip_counters', label: 'Remove All Counters (Target)' });
  }
  actions.push({
    id: 'phase_toggle',
    kind: 'phase_toggle',
    label: item.phasedOut ? 'Phase In' : 'Phase Out',
  });
  if (isDoubleFacedCard(card)) {
    const transformM = String(card?.oracleText || '').match(/((?:\{[^}]+\}\s*)+):\s*transform\b([^.]*)/i);
    if (transformM) {
      const cost = transformM[1].replace(/\s+/g, '');
      const sorceryOnly = /only as a sorcery/i.test(card?.oracleText || '');
      const backLabel = item?.flipped ? card?.name?.split(' // ')?.[0] || 'Front Face' : card?.backFace?.name || card?.name?.split(' // ')?.[1] || 'Back Face';
      actions.push({
        id: 'transform_dfc',
        kind: 'transform',
        cost,
        sorceryOnly,
        label: item?.flipped ? `Flip back to ${backLabel}` : `Transform (${cost}) → ${backLabel}`,
        primary: !item?.flipped,
      });
    } else {
      actions.push({ id: 'flip_dfc', kind: 'flip', label: 'Flip Card Face' });
    }
  }

  // 17. Manual Counters & Goad (Creatures, Artifacts, Planeswalkers)
  const decl = parseDeclarationChoice(card);
  if (decl) {
    actions.push({
      id: 'change_declaration',
      kind: 'declare_choice',
      declaration: decl,
      label: item.chosenValue ? `Choice: ${item.chosenValue} (Change)` : decl.label,
      primary: !item.chosenValue,
    });
  }
  const isCreature = typeLow.includes('creature') || card?.superType === 'Creature';
  if (isCreature) {
    actions.push({
      id: 'goad_toggle',
      kind: 'goad_toggle',
      label: item.goaded ? 'Clear Goad' : 'Goad',
    });
  }
  if (isCreature || /\+1\/\+1 counter|charge counter/.test(txt)) {
    actions.push({
      id: 'counter_plus',
      kind: 'counter',
      label: '+1/+1 Counter',
      delta: 1,
      counterType: '+1/+1',
    });
    if ((item.counters || 0) > 0) {
      actions.push({
        id: 'counter_minus',
        kind: 'counter',
        label: 'Remove +1/+1 Counter',
        delta: -1,
        counterType: '+1/+1',
      });
    }
  }

  return actions;
}

/**
 * Returns true if a permanent on the battlefield has a standout primary mechanic
 * (fetchlands, unattached Equipment/Auras, Vehicles, Sagas, Planeswalkers, Battles).
 */
export function hasPrimaryMechanic(card, item = {}) {
  if (!card) return false;
  if (isEquipmentCard(card) && !item.attachedTo) return true;
  if (isAuraCard(card) && !item.attachedTo) return true;
  if (isVehicleCard(card) && !item.crewed) return true;
  if (isSagaCard(card) || isPlaneswalkerCard(card) || isBattleCard(card)) return true;
  return getCardMechanics(card, item).some((a) => a.kind === 'search');
}

/**
 * Checks whether casting an instant or sorcery currently has a valid target or proactive effect.
 */
export function checkSpellPlayEffect(card, { oppBattlefield = [], playerBattlefield = [], getCard, mode = 'bot' } = {}) {
  const typeLow = (card?.typeLine || '').toLowerCase();
  const isInstantOrSorcery =
    typeLow.includes('instant') ||
    typeLow.includes('sorcery') ||
    card?.superType === 'Instant' ||
    card?.superType === 'Sorcery';
  if (!isInstantOrSorcery) return { hasEffect: true, reason: null };

  const txt = (card?.oracleText || '').toLowerCase();

  // Check counterspells FIRST — even spells like Swan Song, Arcane Denial,
  // An Offer You Can't Refuse, and Strix Serenade mention "create token" or "draw"!
  if (/counter target .*spell/.test(txt) && !/choose one|choose two|choose three/.test(txt)) {
    return {
      hasEffect: false,
      reason: `No spell is on the stack right now — ${card.name} has nothing to counter and will have no effect.`,
    };
  }

  // Always allow spells with proactive non-targeted effects
  if (
    /search your library|draw a card|draw two|draw three|draw \d+|scry \d+|surveil \d+|create .*(?:token|treasure|clue|food)|deals? \d+ damage to any target|deals? \d+ damage to target player|deals? \d+ damage to each|add \{[wubrgc]\}|gain \d+ life|each player|your life total|phases? out|take an extra turn/.test(
      txt
    )
  ) {
    return { hasEffect: true, reason: null };
  }

  const allTargets = (mode === 'solo' ? playerBattlefield : oppBattlefield)
    .filter((item) => !item.phasedOut)
    .map((item) => ({
      item,
      card: getCard ? getCard(item.name) : { typeLine: '' },
    }));

  const isCreature = (c) => (c?.typeLine || '').toLowerCase().includes('creature') || c?.superType === 'Creature';
  const isLand = (c) => (c?.typeLine || '').toLowerCase().includes('land') || c?.superType === 'Land';
  const isArtifact = (c) => (c?.typeLine || '').toLowerCase().includes('artifact');
  const isEnchantment = (c) => (c?.typeLine || '').toLowerCase().includes('enchantment');

  if (/destroy target (?:non[a-z]+ )?creature|exile target (?:non[a-z]+ )?creature|return target creature|target creature gets -/.test(txt)) {
    const creatures = allTargets.filter((t) => isCreature(t.card));
    if (creatures.length === 0) {
      return {
        hasEffect: false,
        reason: `No valid creature target on the battlefield for ${card.name}.`,
      };
    }
    return { hasEffect: true, reason: null };
  }

  if (/destroy target artifact or enchantment|exile target artifact or enchantment/.test(txt)) {
    const hits = allTargets.filter((t) => isArtifact(t.card) || isEnchantment(t.card));
    if (hits.length === 0) {
      return {
        hasEffect: false,
        reason: `No artifact or enchantment target on the battlefield for ${card.name}.`,
      };
    }
    return { hasEffect: true, reason: null };
  }

  if (/destroy target nonland permanent|exile target nonland permanent|return target nonland permanent/.test(txt)) {
    const nonlands = allTargets.filter((t) => !isLand(t.card));
    if (nonlands.length === 0) {
      return {
        hasEffect: false,
        reason: `No nonland permanent on the battlefield for ${card.name}.`,
      };
    }
    return { hasEffect: true, reason: null };
  }

  return { hasEffect: true, reason: null };
}

function parseWordCount(raw = '') {
  const s = String(raw).trim().toLowerCase();
  if (!s || s === 'a' || s === 'an' || s === 'one') return 1;
  if (s === 'two') return 2;
  if (s === 'three') return 3;
  if (s === 'four') return 4;
  if (s === 'five') return 5;
  if (s === 'six') return 6;
  if (s === 'seven') return 7;
  if (s === 'eight') return 8;
  if (s === 'nine') return 9;
  if (s === 'ten') return 10;
  const n = parseInt(s, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(10, n) : 1;
}

/**
 * Scans a player's battlefield for permanents that grant extra draws during
 * their Untap -> Upkeep -> Draw sequence (e.g. Phyrexian Arena, Howling Mine,
 * Dictate of Kruphix, Rites of Flourishing, Font of Mythos, Sylvan Library).
 */
export function getExtraDrawModifiers(battlefield = [], getCard) {
  let extraDraws = 0;
  const sources = [];

  for (const item of battlefield) {
    if (item.phasedOut) continue;
    const card = getCard ? getCard(item.name) : null;
    if (!card?.oracleText) continue;
    const txt = card.oracleText.toLowerCase();

    // Respect cards like Howling Mine that only work while untapped
    if (txt.includes('if ') && txt.includes('is untapped') && item.tapped) continue;
    if (txt.includes('as long as') && txt.includes('is untapped') && item.tapped) continue;

    let countForCard = 0;
    let reason = '';

    // 1. "...draws an additional card" / "...draw two additional cards"
    const addMatch = txt.match(/draws?\s+(an?|one|two|three|four|\d+)?\s*(?:additional|extra)\s+cards?/);
    if (addMatch) {
      countForCard = Math.max(countForCard, parseWordCount(addMatch[1]));
      reason = 'draw step modifier';
    }

    // 2. "At the beginning of your draw step, ... draw N cards?"
    const stepMatch = txt.match(/beginning of (?:your|each player's) draw step,[^.]*draws?\s+(an?|one|two|three|four|\d+)\s+cards?/);
    if (stepMatch) {
      countForCard = Math.max(countForCard, parseWordCount(stepMatch[1]));
      reason = 'draw step trigger';
    }

    // 3. "At the beginning of your upkeep, ... draw N cards?" (e.g. Phyrexian Arena)
    const upkeepMatch = txt.match(/beginning of your upkeep,[^.]*draws?\s+(an?|one|two|three|four|\d+)\s+cards?/);
    if (upkeepMatch) {
      countForCard = Math.max(countForCard, parseWordCount(upkeepMatch[1]));
      reason = 'upkeep trigger';
    }

    if (countForCard > 0) {
      extraDraws += countForCard;
      sources.push({ name: item.name, count: countForCard, reason });
    }
  }

  return { extraDraws, sources };
}

/**
 * Detects whether a spell or permanent creates a token copy of another card
 * and parses MTG Rule 707 copy exceptions (nonlegendary, P/T override, added
 * keywords/types, extra +1/+1 counters).
 */
export function detectCopyEffect(card) {
  const txt = (card?.oracleText || '').toLowerCase();
  const isCopySpell =
    /create (?:a|an|one|two|three|\d+) token(?:s)? (?:that's|that are) (?:a )?cop(?:y|ies) of|\benter(?:s)?(?: the battlefield)? as a copy of|put a token (?:that's )?a copy of/.test(
      txt
    );
  if (!isCopySpell) return null;

  const notLegendary = /isn't legendary|is not legendary/.test(txt);
  const ptOverrideMatch = txt.match(/except it's a (\d+)\/(\d+)/);
  const overridePT = ptOverrideMatch
    ? { power: parseInt(ptOverrideMatch[1], 10), toughness: parseInt(ptOverrideMatch[2], 10) }
    : null;
  const addTypes = [];
  if (/artifact in addition to its other types/.test(txt)) addTypes.push('Artifact');
  if (/zombie in addition to its other types|it's a (?:black )?zombie/.test(txt)) addTypes.push('Zombie');
  if (/illusion in addition to its other types/.test(txt)) addTypes.push('Illusion');
  if (/frog in addition to its other types/.test(txt)) addTypes.push('Frog');

  const addKeywords = [];
  if (/(?:has|gains) haste|except it has haste/.test(txt)) addKeywords.push('haste');
  if (/(?:has|gains) flying|except it has flying/.test(txt)) addKeywords.push('flying');
  if (/(?:has|gains) vigilance/.test(txt)) addKeywords.push('vigilance');
  if (/(?:has|gains) lifelink/.test(txt)) addKeywords.push('lifelink');

  const extraCounterMatch = txt.match(/with (?:an additional|\d+) \+1\/\+1 counter/);
  const extraPlusOneCounters = extraCounterMatch ? 1 : 0;

  return {
    notLegendary,
    overridePT,
    addTypes,
    addKeywords,
    extraPlusOneCounters,
    exileAtEnd: /exile it at the beginning of the next end step/.test(txt),
  };
}

/**
 * Applies MTG Rule 707 (Copiable Values) when creating a token copy of a permanent.
 * Copies printed characteristics & abilities (+ explicit copy exceptions), while
 * excluding non-copiable state (Equipment/Aura attachments, existing counters,
 * tapped state, crewed status, commander status, and cast-only triggers).
 */
export function buildTokenCopySpec(targetItem, targetCard, options = {}) {
  const {
    notLegendary = false,
    overridePT = null,
    addTypes = [],
    addKeywords = [],
    extraPlusOneCounters = 0,
    uid = `copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  } = options;

  const baseType = targetCard?.typeLine || 'Permanent';
  let typeLine = baseType;
  if (notLegendary) typeLine = typeLine.replace(/\bLegendary\s+/i, '').trim();
  for (const t of addTypes) {
    if (!new RegExp(`\\b${t}\\b`, 'i').test(typeLine)) {
      typeLine = `${typeLine} — ${t}`;
    }
  }
  const isCreature = typeLine.toLowerCase().includes('creature') || targetCard?.superType === 'Creature' || Boolean(overridePT);
  const oracleLow = (targetCard?.oracleText || '').toLowerCase();

  const copiedTraits = ['Printed abilities & oracle text'];
  if (targetCard?.manaCost) copiedTraits.push(`Mana cost ${targetCard.manaCost}`);
  if (overridePT) copiedTraits.push(`Base P/T set to ${overridePT.power}/${overridePT.toughness}`);
  else if (isCreature && targetCard?.power != null && targetCard?.toughness != null) {
    copiedTraits.push(`Base P/T ${targetCard.power}/${targetCard.toughness}`);
  }
  if (notLegendary) copiedTraits.push('Exception: Nonlegendary');
  if (addKeywords.length) copiedTraits.push(`Exception: Gains ${addKeywords.join(', ')}`);
  if (addTypes.length) copiedTraits.push(`Exception: Added type ${addTypes.join(', ')}`);

  // Clearly identify what MUST NOT be copied per MTG Rule 707.2
  const excludedTraits = [];
  if (targetItem?.attachedTo) excludedTraits.push('Aura/Equipment link');
  if ((targetItem?.counters || 0) > 0 && !isPlaneswalkerCard(targetCard) && !isSagaCard(targetCard)) {
    excludedTraits.push(`Existing +${targetItem.counters} counters (not copied)`);
  }
  if (targetItem?.tapped) excludedTraits.push('Tapped state (enters untapped)');
  if (targetItem?.crewed) excludedTraits.push('Crewed animation (enters uncrewed)');
  if (targetItem?.fromCmdr) excludedTraits.push('Commander status (not your commander)');
  if (/when(?:ever)? you cast|if you cast/.test(oracleLow)) {
    excludedTraits.push('Cast trigger (token was not cast)');
  }
  if (/if it's not a token|isn't a token|nontoken/.test(oracleLow)) {
    excludedTraits.push('Nontoken-only condition (this is a token)');
  }

  // Starting counters: printed loyalty/defense/lore=1 + explicit copy bonus only
  let startCounters = extraPlusOneCounters;
  if (isPlaneswalkerCard(targetCard)) startCounters = parseInt(targetCard?.loyalty, 10) || 3;
  else if (isBattleCard(targetCard)) startCounters = parseInt(targetCard?.defense, 10) || 5;
  else if (isSagaCard(targetCard) || isClassCard(targetCard)) startCounters = 1;

  const hasHaste = /\bhaste\b/.test(oracleLow) || addKeywords.includes('haste');
  const isLand = typeLine.toLowerCase().includes('land') || targetCard?.superType === 'Land';

  const copyItem = {
    uid,
    name: targetItem?.name || targetCard?.name || 'Token Copy',
    isLand,
    isToken: true,
    isTokenCopy: true,
    fromCmdr: false, // Rule 903.3: a copy of a commander is NEVER a commander
    tapped: false, // enters untapped
    summoningSick: isCreature && !hasHaste,
    crewed: false, // crew status is not copiable
    attachedTo: null, // attachments are not copiable
    counters: startCounters,
    manaSpentThisTurn: false,
    copyOverrides: {
      notLegendary,
      overridePT,
      addTypes,
      addKeywords,
      isTokenCopy: true,
    },
  };

  return {
    item: copyItem,
    copiedTraits,
    excludedTraits,
    legendRuleWarning: !notLegendary && /\blegendary\b/i.test(baseType),
  };
}

/**
 * Returns the effective card object for a battlefield permanent, applying
 * token-copy overrides (Rule 707 exceptions like nonlegendary, P/T override,
 * added keywords/types) without mutating the underlying Scryfall card.
 */
export function getEffectiveCardForItem(item, getCard) {
  const base = getCard ? getCard(item?.name) : null;
  if (!base) return base;
  // Support real double-faced cards (e.g. Etali, Primal Conqueror // Etali, Primal Sickness)
  let effective = base;
  if (item?.flipped && base.backFace) {
    effective = {
      ...base,
      ...base.backFace,
      frontName: base.name,
      backFace: base.backFace,
    };
  }
  if (!item?.copyOverrides) return effective;
  const ov = item.copyOverrides;
  let typeLine = effective.typeLine || 'Permanent';
  if (ov.notLegendary) typeLine = typeLine.replace(/\bLegendary\s+/i, '').trim();
  for (const t of ov.addTypes || []) {
    if (!new RegExp(`\\b${t}\\b`, 'i').test(typeLine)) {
      typeLine = `${typeLine} ${t}`;
    }
  }
  const extraKwLine = ov.addKeywords?.length ? `\n${ov.addKeywords.join(', ')}` : '';
  return {
    ...effective,
    typeLine,
    power: ov.overridePT ? String(ov.overridePT.power) : effective.power,
    toughness: ov.overridePT ? String(ov.overridePT.toughness) : effective.toughness,
    oracleText: `${effective.oracleText || ''}${extraKwLine}`.trim(),
  };
}

/**
 * Returns true if a permanent has an explicit tap-activated ability ({T}: ...
 * or "tap this/another/an untapped creature..."). Used to prevent illegal
 * free-tapping of permanents with no tap action in Strict Rules mode.
 */
export function hasTapAbility(card) {
  const txt = (card?.oracleText || '').toLowerCase();
  if (!txt) return false;
  if (/\{t\}/.test(txt)) return true;
  if (/\bcrew \d+/.test(txt)) return true;
  if (/tap (?:an untapped|two untapped|three untapped|\d+ untapped|another untapped)/.test(txt)) return true;
  return false;
}

/**
 * Checks MTG targeting restrictions (Hexproof / Shroud).
 */
export function isUntargetable(card, ownerSide = 'bot') {
  const txt = (card?.oracleText || '').toLowerCase();
  if (/\bshroud\b/.test(txt)) return 'Shroud';
  if (ownerSide !== 'player' && /\bhexproof\b/.test(txt)) return 'Hexproof';
  return null;
}

/**
 * Parses a targeted spell or ability clause so the UI lets the player choose
 * the exact creature/permanent to target instead of auto-picking the first one.
 */
export function parseTargetEffect(card) {
  const txt = (card?.oracleText || '').toLowerCase();
  if (!txt.includes('target')) return null;

  // Exclude pure counterspells (no battlefield target)
  if (/counter target .*spell/.test(txt) && !/choose one|choose two|choose three/.test(txt)) {
    return null;
  }

  let targetFilter = 'creature';
  if (/target planeswalker/.test(txt)) targetFilter = 'planeswalker';
  else if (/target artifact or enchantment/.test(txt)) targetFilter = 'artifact_enchantment';
  else if (/target artifact\b/.test(txt)) targetFilter = 'artifact';
  else if (/target nonland permanent/.test(txt)) targetFilter = 'nonland';
  else if (/target permanent/.test(txt)) targetFilter = 'any_permanent';
  else if (/target (?:non[a-z]+ )?creature/.test(txt)) targetFilter = 'creature';
  else if (/any target/.test(txt)) targetFilter = 'any_target';
  else return null;

  // Detect bonus replacement effects on removal (Swords to Plowshares, Path to Exile, Beast Within, Generous Gift, Pongify, Rapid Hybridization)
  const grantsControllerLifePower = /controller gains life equal to its power/.test(txt);
  const grantsControllerBasicLand = /controller may search their library for a basic land/.test(txt);
  const replacementToken = parseTokenCreation(txt.includes('controller creates') ? txt.slice(txt.indexOf('controller creates')) : '');

  // Phase out target (Slip Out the Back, March of Swirling Mist, Guardian of Faith, Clever Concealment)
  if (/phases? out/.test(txt)) {
    return {
      effect: 'phase_out',
      targetFilter,
      label: 'Phase Out',
      amount: /\+1\/\+1 counter/.test(txt) ? 1 : 0,
    };
  }

  // Exile until source leaves battlefield (Banishing Light, Oblivion Ring, Grasp of Fate)
  if (/exile (?:another )?target [\s\S]*(?:until this|leaves the battlefield)/.test(txt)) {
    return {
      effect: 'exile_until_leaves',
      targetFilter,
      label: 'Exile (until leaves)',
      amount: 0,
    };
  }

  if (/exile target/.test(txt)) {
    return {
      effect: 'exile',
      targetFilter,
      label: grantsControllerLifePower
        ? 'Exile (+Life)'
        : grantsControllerBasicLand
        ? 'Exile (+Basic)'
        : 'Exile',
      amount: 0,
      grantsControllerLifePower,
      grantsControllerBasicLand,
    };
  }
  if (/destroy target/.test(txt) || /destroy any number of target planeswalkers/.test(txt)) {
    return {
      effect: 'destroy',
      targetFilter,
      label: replacementToken ? `Destroy (+${replacementToken.name})` : 'Destroy',
      amount: 0,
      replacementToken,
    };
  }
  if (/return target .* to (?:its|their) owner's hand/.test(txt) || /return target/.test(txt)) {
    return { effect: 'bounce', targetFilter, label: 'Return to Hand', amount: 0 };
  }
  if (/goad target/.test(txt)) {
    return { effect: 'goad', targetFilter, label: 'Goad', amount: 0 };
  }
  if (/tap target/.test(txt)) {
    return { effect: 'tap', targetFilter, label: 'Tap', amount: 0 };
  }
  const dmgMatch = txt.match(/deals? (\d+) damage to (?:any target|target (?:non[a-z]+ )?creature)/);
  if (dmgMatch) {
    const amount = parseInt(dmgMatch[1], 10) || 1;
    return { effect: 'damage', targetFilter, label: `Deal ${amount} Damage`, amount };
  }
  if (/put (?:a|\d+) \+1\/\+1 counter on target/.test(txt)) {
    return { effect: 'counter_plus', targetFilter, label: '+1/+1 Counter', amount: 1 };
  }
  return null;
}

/**
 * Matches a battlefield permanent against a parseTargetEffect targetFilter.
 */
export function matchesTargetFilter(card, filter = 'creature') {
  const t = (card?.typeLine || '').toLowerCase();
  const isLand = t.includes('land') || card?.superType === 'Land';
  const isCreature = t.includes('creature') || card?.superType === 'Creature';
  const isArtifact = t.includes('artifact');
  const isEnchantment = t.includes('enchantment');

  if (filter === 'any_permanent') return true;
  if (filter === 'any_target') return isCreature || t.includes('planeswalker');
  if (filter === 'planeswalker') return t.includes('planeswalker');
  if (filter === 'artifact') return t.includes('artifact');
  if (filter === 'nonland') return !isLand;
  if (filter === 'artifact_enchantment') return isArtifact || isEnchantment;
  return isCreature;
}

function singularizeTribe(raw = '') {
  const w = String(raw || '').toLowerCase().trim();
  if (!w) return null;
  if (w === 'elves') return 'elf';
  if (w === 'dwarves') return 'dwarf';
  if (w === 'wolves') return 'wolf';
  if (w === 'allies') return 'ally';
  if (w === 'faeries') return 'faerie';
  if (w === 'zombies') return 'zombie';
  if (w === 'harpies') return 'harpy';
  if (w === 'valkyries') return 'valkyrie';
  if (w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

/**
 * Parses "whenever ~ attacks..." and board-wide "whenever a creature you control attacks..."
 * trigger effects so attacking creatures execute their real MTG attack triggers!
 */
export function parseAttackTriggers(card) {
  const txt = (card?.oracleText || '').toLowerCase();
  if (!/whenever [^\n]*(?:attacks?|you attack)/.test(txt)) return [];

  const triggers = [];
  const paragraphs = txt.split(/\n+/);

  for (const s of paragraphs) {
    if (!/whenever [^\n]*(?:attacks?|you attack)/.test(s)) continue;

    // Determine scope: board-wide tribe / creature vs self
    let scope = 'self';
    let tribe = null;
    const tribeM = s.match(/whenever (?:a|an|one or more) ([a-z]+)s? (?:you control )?attacks?/);
    if (tribeM && !['this', 'creature', 'creatures', 'other', 'it', 'you'].includes(tribeM[1])) {
      scope = 'board_tribe';
      tribe = singularizeTribe(tribeM[1]);
    } else if (/whenever (?:a|one or more) creatures? you control attacks?|whenever you attack/.test(s)) {
      scope = 'board_creature';
    }

    // Dynamic Krenko token creation ("equal to ~'s power")
    if (/token.*equal to .*power/.test(s)) {
      const tok = parseTokenCreation(s) || { name: 'Goblin', stats: '1/1', count: 1, color: '#c44a32' };
      triggers.push({
        kind: 'tokens_power',
        scope,
        tribe,
        token: tok,
        label: `Create X ${tok.name} (${tok.stats}) tokens (X = power)`,
      });
    } else {
      const tok = parseTokenCreation(s);
      if (tok) {
        triggers.push({
          kind: 'token',
          scope,
          tribe,
          token: tok,
          tappedAndAttacking: /tapped and attacking/.test(s),
          label: `Create ${tok.count}× ${tok.name} (${tok.stats})${
            /tapped and attacking/.test(s) ? ' tapped & attacking' : ''
          }`,
        });
      }
    }

    // Klauth: "add X mana in any combination of colors, where X is the total power of attacking creatures"
    if (/add x mana[\s\S]*total power of attacking creatures/.test(s)) {
      triggers.push({
        kind: 'mana_total_power',
        scope,
        tribe,
        label: 'Add X mana (X = total power of attackers)',
      });
    }

    // Attack mana generation (Savage Ventmaw: "add {R}{R}{R}{G}{G}{G}")
    const addM = s.match(/add\s+((?:\{[wubrgc]\})+)/i);
    if (addM) {
      const manaMap = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
      const pips = addM[1].match(/\{([wubrgc])\}/gi) || [];
      for (const p of pips) {
        const k = p.replace(/[{}]/g, '').toUpperCase();
        if (manaMap[k] !== undefined) manaMap[k] += 1;
      }
      triggers.push({
        kind: 'mana_add',
        scope,
        tribe,
        manaMap,
        label: `Add ${addM[1].toUpperCase()}`,
      });
    }

    // Etali, Primal Storm: exile top card of each player's library
    if (/exile the top card of each player's library/.test(s)) {
      triggers.push({
        kind: 'exile_top_each',
        scope,
        tribe,
        freeCast: /without paying/.test(s),
        label: "Exile top card of each player's library (free cast)",
      });
    }

    // Etali, Primal Conqueror (or similar attack version): exile until nonland
    if (/each player exiles cards from the top of their library until they exile a nonland card/.test(s)) {
      triggers.push({
        kind: 'exile_until_nonland_each',
        scope,
        tribe,
        freeCast: /without paying/.test(s),
        label: 'Each player exiles until nonland (cast free)',
      });
    }

    // Locke, Treasure Hunter (Mug) & each-player mill triggers
    const eachMillM = s.match(/each player mills? (a|an|one|two|three|four|five|\d+) cards?/);
    if (eachMillM) {
      const amount = parseWordCount(eachMillM[1]);
      triggers.push({
        kind: 'each_mill',
        scope,
        tribe,
        amount,
        treasureIfLand: /if a land card was milled this way,?\s*create a treasure/.test(s),
        castOneUntilEnd: /until end of turn,?\s*you may cast a spell from among those cards/.test(s),
        castAnyUntilEnd: /until end of turn,?\s*you may cast any number of spells? from among those cards/.test(s),
        label: `Each player mills ${amount}${/if a land card was milled/.test(s) ? ' · Treasure if land' : ''}${/may cast/.test(s) ? ' · Cast from milled' : ''}`,
      });
    }

    if (/gains? double strike/.test(s)) {
      triggers.push({
        kind: 'double_strike',
        scope,
        tribe,
        label: 'Gains double strike until end of turn',
      });
    }

    const drawM = s.match(/draw (a|an|one|two|three|\d+) cards?/);
    if (drawM) {
      const amount = parseWordCount(drawM[1]);
      triggers.push({ kind: 'draw', scope, tribe, amount, label: `Draw ${amount} card${amount > 1 ? 's' : ''}` });
    }
    const scryM = s.match(/scry (\d+)/);
    if (scryM) {
      triggers.push({ kind: 'scry', scope, tribe, amount: parseInt(scryM[1], 10) || 1, label: `Scry ${scryM[1]}` });
    }
    const millM = s.match(/mills? (a|two|three|\d+)/);
    if (millM) {
      const amount = parseWordCount(millM[1]);
      triggers.push({ kind: 'mill', scope, tribe, amount, label: `Mill ${amount}` });
    }
    const gainM = s.match(/gain (\d+) life/);
    if (gainM) {
      triggers.push({ kind: 'gain_life', scope, tribe, amount: parseInt(gainM[1], 10) || 1, label: `Gain ${gainM[1]} life` });
    }
    const dmgM = s.match(
      /deals? (\d+) damage to (?:each opponent|defending player|target opponent|the player or planeswalker it's attacking|the defending player)/
    );
    if (dmgM) {
      const amount = parseInt(dmgM[1], 10) || 1;
      triggers.push({ kind: 'damage_opp', scope, tribe, amount, label: `Deal ${amount} damage to opponent` });
    }
    if (/put (?:a|\d+) \+1\/\+1 counter on/.test(s)) {
      triggers.push({ kind: 'counter_plus', scope, tribe, amount: 1, label: '+1/+1 counter on attacker' });
    }
    if (/goad target creature/.test(s)) {
      triggers.push({ kind: 'target', scope, tribe, effect: 'goad', targetFilter: 'creature', label: 'Goad target creature' });
    } else if (/tap target creature/.test(s)) {
      triggers.push({ kind: 'target', scope, tribe, effect: 'tap', targetFilter: 'creature', label: 'Tap target creature' });
    } else if (/destroy target/.test(s)) {
      triggers.push({ kind: 'target', scope, tribe, effect: 'destroy', targetFilter: 'creature', label: 'Destroy target creature' });
    } else if (/exile target/.test(s)) {
      triggers.push({ kind: 'target', scope, tribe, effect: 'exile', targetFilter: 'creature', label: 'Exile target creature' });
    }
  }

  return triggers;
}

/**
 * Parses "whenever ... deals combat damage to a player / opponent" triggers
 * (Alela goad, Rankle modal, Old Gnawbone treasures, Ancient Copper Dragon d20,
 * Coastal Piracy / Bident of Thassa / Reconnaissance Mission draw, Ragavan, Yuriko).
 */
export function parseCombatDamageTriggers(card) {
  const txt = (card?.oracleText || '').toLowerCase();
  if (!/whenever [^\n]*deals? combat damage to (?:a player|an opponent|each opponent)/.test(txt)) {
    return [];
  }

  const triggers = [];
  const raw = card?.oracleText || '';
  const paragraphs = txt.split(/\n+/);

  // Detect Rankle-style bulleted combat damage modal
  if (/deals? combat damage to a player, choose any number/.test(txt) && raw.includes('•')) {
    const modal = parseModalSpell(raw.replace(/choose any number\s*[—\-:]/i, 'choose one or more —'));
    if (modal) {
      triggers.push({
        kind: 'modal',
        scope: 'self',
        modal,
        label: 'Choose combat damage mode(s)',
      });
    }
  }

  for (const s of paragraphs) {
    if (!/deals? combat damage to (?:a player|an opponent|each opponent)/.test(s)) continue;
    let scope = 'self';
    let tribe = null;
    const tribeM = s.match(/whenever (?:a|an|one or more) ([a-z]+) (?:you control )?deals? combat damage/);
    if (tribeM && !['creature', 'creatures', 'this', 'permanent'].includes(tribeM[1])) {
      scope = 'board_tribe';
      tribe = singularizeTribe(tribeM[1]);
    } else if (/whenever (?:a|one or more) creatures? you control deals? combat damage/.test(s)) {
      scope = 'board_creature';
    }

    if (/goad target creature/.test(s)) {
      triggers.push({ kind: 'target', scope, tribe, effect: 'goad', targetFilter: 'creature', label: 'Goad target creature' });
    }
    if (/roll a d20[\s\S]*treasure/.test(s)) {
      triggers.push({ kind: 'treasure_d20', scope, tribe, label: 'Roll d20 → create Treasure tokens' });
    } else if (/create that many treasure tokens/.test(s)) {
      triggers.push({ kind: 'treasure_damage', scope, tribe, label: 'Create Treasures equal to damage' });
    } else if (/create a treasure token/.test(s)) {
      triggers.push({ kind: 'treasure_one', scope, tribe, label: 'Create 1× Treasure token' });
    }
    if (/reveal the top card[\s\S]*each opponent loses life equal to/.test(s)) {
      triggers.push({ kind: 'yuriko', scope, tribe, label: 'Reveal top → Hand & drain MV' });
    } else if (/\bdraw a card\b|\bmay draw a card\b/.test(s) && !triggers.some((t) => t.kind === 'modal')) {
      triggers.push({ kind: 'draw', scope, tribe, amount: 1, label: 'Draw a card' });
    }
  }

  return triggers;
}

/**
 * Parses multi-step interactive MTG spell & ability workflows directly from
 * Scryfall oracle text (Brainstorm, Ponder, Preordain, Opt, Serum Visions,
 * Consider, Faithless Looting, Frantic Search, Careful Study, Chart a Course,
 * Thrill of Possibility, Impulse, Dig Through Time, Stock Up, Expressive
 * Iteration, Windfall, Wheel of Fortune, Reanimate, Regrowth, Toxic Deluge,
 * Nymris, Sensei's Divining Top, Jace [0]).
 */
export function parseSpellWorkflow(cardOrText) {
  const raw = (
    typeof cardOrText === 'string' ? cardOrText : cardOrText?.oracleText || ''
  ).toLowerCase();
  if (!raw) return null;
  // Strip parenthetical reminder text (which contains periods!) so Opt/Consider/Preordain match cleanly
  const txt = raw.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();

  // 1. Toxic Deluge / Pay X life -X/-X board wipe
  if (/pay x life/.test(txt) && /all creatures get -x\/-x/.test(txt)) {
    return {
      kind: 'x_wipe',
      label: 'Pay X Life · All creatures get -X/-X',
    };
  }

  // 2. Wheel effects (Wheel of Fortune, Windfall, Timetwister)
  if (/each player discards their hand, then draws/.test(txt)) {
    const fixedSeven = /draws seven/.test(txt);
    return {
      kind: 'wheel',
      drawCount: fixedSeven ? 7 : null, // null = Windfall (greatest discarded)
      label: fixedSeven ? 'Wheel · Discard hand, draw 7' : 'Windfall · Discard hand, draw greatest',
    };
  }

  // 3. Draw N, then put M cards from your hand on TOP of library (Brainstorm, Jace [0])
  const bsMatch = txt.match(
    /draw (a|an|one|two|three|four|\d+) cards?,? then put (a|an|one|two|three|four|\d+) cards? from your hand on top of your library/
  );
  if (bsMatch) {
    const drawCount = parseWordCount(bsMatch[1]);
    const putCount = parseWordCount(bsMatch[2]);
    return {
      kind: 'hand_choice',
      mode: 'top',
      drawFirst: drawCount,
      pickCount: putCount,
      drawAfter: 0,
      label: `Draw ${drawCount}, put ${putCount} on top`,
      prompt: `Choose ${putCount} card${putCount > 1 ? 's' : ''} from your hand to put on top of your library (1 = top card).`,
    };
  }

  // 4. Draw N, then discard M cards (Faithless Looting, Careful Study, Frantic Search, Chart a Course)
  const lootMatch = txt.match(
    /draw (a|an|one|two|three|four|\d+) cards?(?:,|\.)?\s+then discard (a|an|one|two|three|four|\d+|a card)/
  );
  if (lootMatch) {
    const drawCount = parseWordCount(lootMatch[1]);
    const discRaw = lootMatch[2] === 'a card' ? 'a' : lootMatch[2];
    const discardCount = parseWordCount(discRaw);
    const untapMatch = txt.match(/untap up to (one|two|three|four|\d+) lands?/);
    return {
      kind: 'hand_choice',
      mode: 'discard',
      drawFirst: drawCount,
      pickCount: discardCount,
      drawAfter: 0,
      untapLands: untapMatch ? parseWordCount(untapMatch[1]) : 0,
      label: `Draw ${drawCount}, discard ${discardCount}`,
      prompt: `Choose ${discardCount} card${discardCount > 1 ? 's' : ''} from your hand to discard to your graveyard.`,
    };
  }

  // 5. Additional cost discard, then draw N (Thrill of Possibility, Cathartic Reunion)
  const rummageMatch = txt.match(
    /as an additional cost[^.]*discard (a|an|one|two|three|\d+|a card)[^.]*\.\s*draw (a|an|one|two|three|four|\d+) cards?/
  );
  if (rummageMatch) {
    const discRaw = rummageMatch[1] === 'a card' ? 'a' : rummageMatch[1];
    const discardCount = parseWordCount(discRaw);
    const drawAfter = parseWordCount(rummageMatch[2]);
    return {
      kind: 'hand_choice',
      mode: 'discard',
      drawFirst: 0,
      pickCount: discardCount,
      drawAfter,
      label: `Discard ${discardCount}, draw ${drawAfter}`,
      prompt: `Choose ${discardCount} card${discardCount > 1 ? 's' : ''} to discard, then draw ${drawAfter}.`,
    };
  }

  // 6. Expressive Iteration (top 3: 1 hand, 1 bottom, 1 exile)
  if (
    /look at the top three cards/.test(txt) &&
    /into your hand/.test(txt) &&
    /on the bottom/.test(txt) &&
    /exile one/.test(txt)
  ) {
    return {
      kind: 'top_select',
      mode: 'expressive',
      lookCount: 3,
      handCount: 1,
      exileCount: 1,
      restDest: 'bottom',
      allowShuffle: false,
      drawAfter: 0,
      label: 'Top 3 · 1 Hand, 1 Bottom, 1 Exile',
    };
  }

  // 7. Look at top N, put K into hand, rest to bottom/graveyard (Impulse, Dig Through Time, Stock Up, Nymris)
  const lookPickMatch = txt.match(
    /look at the top (two|three|four|five|six|seven|\d+) cards of your library\.\s*put (one|two|three|\d+)(?: of them| of those cards)? into your hand and the (?:rest|other) (?:on the bottom|into your graveyard)/
  );
  if (lookPickMatch) {
    const lookCount = parseWordCount(lookPickMatch[1]);
    const handCount = parseWordCount(lookPickMatch[2]);
    const restDest = /into your graveyard/.test(txt) ? 'graveyard' : 'bottom';
    return {
      kind: 'top_select',
      mode: 'pick',
      lookCount,
      handCount,
      exileCount: 0,
      restDest,
      allowShuffle: false,
      drawAfter: 0,
      label: `Top ${lookCount} · Pick ${handCount} to Hand`,
    };
  }

  // 8. Ponder (look at top 3, reorder, may shuffle, draw 1)
  if (/look at the top (two|three|four|\d+) cards of your library, then put them back in any order/.test(txt)) {
    const m = txt.match(/look at the top (two|three|four|\d+) cards/);
    const lookCount = m ? parseWordCount(m[1]) : 3;
    return {
      kind: 'top_select',
      mode: 'ponder',
      lookCount,
      handCount: 0,
      exileCount: 0,
      restDest: 'top',
      allowShuffle: /you may shuffle/.test(txt),
      drawAfter: /draw a card/.test(txt) ? 1 : 0,
      label: `Top ${lookCount} · Reorder${/you may shuffle/.test(txt) ? ' / Shuffle' : ''}${/draw a card/.test(txt) ? ' & Draw' : ''}`,
    };
  }

  // 9. Serum Visions (draw 1, then scry N)
  const drawThenScry = txt.match(/draw (a|an|one|two|\d+) cards?\.\s*scry (\d+)/);
  if (drawThenScry) {
    return {
      kind: 'top_select',
      mode: 'scry',
      lookCount: parseInt(drawThenScry[2], 10) || 1,
      drawFirst: parseWordCount(drawThenScry[1]),
      handCount: 0,
      exileCount: 0,
      restDest: 'bottom',
      allowShuffle: false,
      drawAfter: 0,
      label: `Draw ${parseWordCount(drawThenScry[1])}, Scry ${drawThenScry[2]}`,
    };
  }

  // 10. Preordain / Opt (scry N, then draw 1)
  const scryThenDraw = txt.match(/scry (\d+)[^.]*(?:, then|\.)[^.]*draw (a|an|one|two|\d+) card/);
  if (scryThenDraw) {
    return {
      kind: 'top_select',
      mode: 'scry',
      lookCount: parseInt(scryThenDraw[1], 10) || 1,
      drawFirst: 0,
      handCount: 0,
      exileCount: 0,
      restDest: 'bottom',
      allowShuffle: false,
      drawAfter: parseWordCount(scryThenDraw[2]),
      label: `Scry ${scryThenDraw[1]}, then Draw ${parseWordCount(scryThenDraw[2])}`,
    };
  }

  // 11. Consider (surveil N, then draw 1)
  const surveilThenDraw = txt.match(/surveil (\d+)[^.]*(?:, then|\.)[^.]*draw (a|an|one|two|\d+) card/);
  if (surveilThenDraw) {
    return {
      kind: 'top_select',
      mode: 'surveil',
      lookCount: parseInt(surveilThenDraw[1], 10) || 1,
      drawFirst: 0,
      handCount: 0,
      exileCount: 0,
      restDest: 'graveyard',
      allowShuffle: false,
      drawAfter: parseWordCount(surveilThenDraw[2]),
      label: `Surveil ${surveilThenDraw[1]}, then Draw ${parseWordCount(surveilThenDraw[2])}`,
    };
  }

  // 12. Reanimate / Animate Dead (creature from graveyard to battlefield)
  if (/put target creature card from (?:a|your) graveyard onto the battlefield/.test(txt)) {
    return {
      kind: 'gy_pick',
      dest: 'battlefield',
      filter: 'creature',
      payLifeCmc: /lose life equal to that card's mana value/.test(txt),
      label: 'Reanimate from Graveyard',
    };
  }

  // 13. Regrowth / Eternal Witness (card from graveyard to hand)
  if (/return target (?:creature )?card from your graveyard to your hand/.test(txt)) {
    return {
      kind: 'gy_pick',
      dest: 'hand',
      filter: /target creature card/.test(txt) ? 'creature' : 'any',
      payLifeCmc: false,
      label: 'Return from Graveyard to Hand',
    };
  }

  // 14. Mass Goad (Disrupt Decorum, Taunt from the Rampart, Kardur, Doomscourge)
  if (/goad all creatures|creatures your opponents control attack each combat if able/.test(txt)) {
    const cantBlock = /can't block/.test(txt);
    return {
      kind: 'mass_goad',
      cantBlock,
      label: cantBlock ? 'Goad All Opponents (Can\'t Block)' : 'Goad All Opponent Creatures',
    };
  }

  // 15. Teferi's Protection (all permanents phase out, life can't change, protection from everything, exile self)
  if (/your life total can't change/.test(txt) && /phase out/.test(txt)) {
    return {
      kind: 'teferis_protection',
      label: 'Phase Out All + Protect Life (Exile Self)',
    };
  }

  // 16. Farewell (modal multi-select exile wipe)
  if (/exile all artifacts/.test(txt) && /exile all creatures/.test(txt) && /exile all enchantments/.test(txt)) {
    return {
      kind: 'farewell',
      label: 'Modal Exile Wipe (Choose 1+)',
    };
  }

  // 17. Overload spells (Cyclonic Rift, Vandalblast)
  const overloadM = txt.match(/\boverload\s+((?:\{[^}]+\})+)/);
  if (overloadM) {
    const isBounceNonlands = /return target nonland permanent/.test(txt);
    const isDestroyArtifacts = /destroy target artifact/.test(txt);
    if (isBounceNonlands || isDestroyArtifacts) {
      return {
        kind: 'overload_choice',
        overloadCost: overloadM[1].toUpperCase(),
        overloadAction: isBounceNonlands ? 'bounce_opp_nonlands' : 'destroy_opp_artifacts',
        overloadLabel: isBounceNonlands
          ? 'Bounce ALL opponent nonland permanents'
          : 'Destroy ALL opponent artifacts',
        regularTarget: parseTargetEffect(typeof cardOrText === 'string' ? { oracleText: cardOrText } : cardOrText),
        label: `Single Target or Overload ${overloadM[1].toUpperCase()}`,
      };
    }
  }

  // 18. Wrath of God / Destroy all creatures / Blasphemous Act (13 damage to each creature)
  if (/destroy all creatures/.test(txt)) {
    return {
      kind: 'board_wipe',
      wipeMode: 'destroy_creatures',
      label: 'Destroy All Creatures',
    };
  }
  const massDmgM = txt.match(/deals? (\d+) damage to each creature/);
  if (massDmgM) {
    const dmg = parseInt(massDmgM[1], 10) || 13;
    return {
      kind: 'board_wipe',
      wipeMode: 'damage_creatures',
      amount: dmg,
      label: `Deal ${dmg} Damage to Each Creature`,
    };
  }

  // 19. Exsanguinate / Torment of Hailfire (X-cost player drain / punishment)
  if (/each opponent loses x life/.test(txt)) {
    return {
      kind: 'x_drain',
      gainLife: /you gain life equal to the life lost/.test(txt),
      label: 'Each Opponent Loses X Life (+Gain)',
    };
  }
  if (/repeat the following process x times/.test(txt) && /loses 3 life unless/.test(txt)) {
    return {
      kind: 'x_torment',
      label: 'Torment X Times (3 Life / Sac / Discard)',
    };
  }

  // 20. Time Warp / Take an Extra Turn
  if (/takes? an extra turn after this one/.test(txt)) {
    return {
      kind: 'extra_turn',
      label: 'Take an Extra Turn',
    };
  }

  return null;
}

/**
 * Parses ALL "enters [the battlefield]" triggers across creatures, artifacts,
 * enchantments, planeswalkers, commanders, AND lands (supports both legacy
 * "enters the battlefield" and modern Bloomburrow+ "enters" oracle wording!).
 */
export function parsePermanentEtbTriggers(card) {
  const raw = card?.oracleText || '';
  if (!raw) return [];
  const lower = raw.toLowerCase();
  const paragraphs = lower.split(/\n+/);
  const triggers = [];

  // Pre-existing interactive ETB workflows
  if (/creatures your opponents control attack each combat if able/.test(lower)) {
    triggers.push({ kind: 'mass_goad', cantBlock: false, label: 'Goad All Opponents' });
  }
  if (/exile (?:another )?target [\s\S]*(?:until this|leaves the battlefield)/.test(lower)) {
    const targetSpec = parseTargetEffect(card);
    if (targetSpec) triggers.push({ kind: 'banish_target', targetSpec, label: targetSpec.label });
  }
  if (isCurseCard(card)) {
    triggers.push({ kind: 'curse_player', label: 'Attach Curse to Opponent' });
  }
  const decl = parseDeclarationChoice(card);
  if (decl) {
    triggers.push({ kind: 'declare_choice', declaration: decl, label: decl.label });
  }

  // Shockland check (e.g., Watery Grave: "As this land enters, you may pay 2 life. If you don't, it enters tapped.")
  if (/as this land enters, you may pay 2 life/.test(lower)) {
    triggers.push({ kind: 'shock_land', label: 'May pay 2 life to enter untapped' });
  } else if (
    /(?:this land|this permanent|this artifact|this creature) enters tapped(?:\.|,|\s*$)|enters the battlefield tapped(?:\.|,|\s*$)/.test(lower)
  ) {
    triggers.push({ kind: 'enters_tapped', label: 'Enters tapped' });
  }

  const isEtbClause = (p) => {
    const clean = p.replace(/\([^)]*\)/g, ' ');
    if (/\bwhenever (?:another|a|an) (?:creature|permanent|artifact|enchantment|land|token)\b/.test(clean)) {
      return false;
    }
    return /\b(?:when|whenever)\b[^.]*\benters(?:\s+the\s+battlefield)?(?:\s+or\s+(?:attacks|dies|leaves))?[, ]/.test(clean);
  };

  for (const para of paragraphs) {
    const clean = para.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (!isEtbClause(clean)) continue;

    // 1. Draw cards (Baleful Strix, Mulldrifter, Cloudblazer, Elvish Visionary)
    // Guard against trigger conditions like "whenever an opponent draws a card" (Orcish Bowmasters)
    const drawM = clean.match(
      /(?:^|[,.;:]|\band|\bthen|\bmay|\byou)\s*(?:you\s+)?(?:may\s+)?draw\s+(a|an|one|two|three|four|five|\d+)\s+cards?\b/
    );
    if (drawM) {
      const amount = parseWordCount(drawM[1]);
      triggers.push({ kind: 'draw', amount, label: `Draw ${amount} card${amount > 1 ? 's' : ''}` });
    }

    // 2. Investigate -> Clue token (Thraben Inspector) or Amass -> Army token (Orcish Bowmasters)
    const amassM = clean.match(/\bamass\s+(?:([a-z]+)\s+)?(\d+)/);
    if (/\binvestigate\b/.test(clean)) {
      triggers.push({
        kind: 'token',
        token: { name: 'Clue', stats: 'Artifact', count: 1, color: '#6f8fa8' },
        label: 'Investigate (1× Clue token)',
      });
    } else if (amassM) {
      const rawSub = amassM[1] || 'zombie';
      const singular = rawSub.endsWith('s') && rawSub.length > 3 ? rawSub.slice(0, -1) : rawSub;
      const n = Math.min(20, parseInt(amassM[2], 10) || 1);
      const armyName = `${singular[0].toUpperCase() + singular.slice(1)} Army`;
      triggers.push({
        kind: 'token',
        token: { name: armyName, stats: `${n}/${n}`, count: 1, color: '#4f465e' },
        label: `Amass ${rawSub[0].toUpperCase() + rawSub.slice(1)} ${n} (${n}/${n} ${armyName})`,
      });
    } else {
      // 3. Token creation (Grave Titan, Voldaren Epicure -> Blood, etc.)
      const tok = parseTokenCreation(clean);
      if (tok) {
        triggers.push({
          kind: 'token',
          token: tok,
          label: `Create ${tok.count}× ${tok.name} (${tok.stats})`,
        });
      }
    }

    // 4. Gain life (Cloudblazer, Siege Rhino, gainlands)
    const gainM = clean.match(/\bgains? (\d+) life\b/);
    if (gainM) {
      const amount = parseInt(gainM[1], 10) || 1;
      triggers.push({ kind: 'gain_life', amount, label: `Gain ${amount} life` });
    }

    // 5. Damage / life loss to opponent (Siege Rhino, Voldaren Epicure)
    const dmgM = clean.match(
      /(?:deals? (\d+) damage to (?:each opponent|target opponent|defending player)|each opponent loses (\d+) life)/
    );
    if (dmgM) {
      const amount = parseInt(dmgM[1] || dmgM[2], 10) || 1;
      triggers.push({ kind: 'damage_opp', amount, label: `Opponent loses ${amount} life` });
    }

    // 6. Etali, Primal Conqueror ETB: each player exiles until nonland & cast free
    if (/each player exiles cards from the top of their library until they exile a nonland card/.test(clean)) {
      triggers.push({
        kind: 'exile_until_nonland_each',
        freeCast: /without paying/.test(clean),
        label: 'Each player exiles until nonland (cast any free!)',
      });
    }

    // 6b. Each player mills (e.g. ETB Mug / symmetrical mill)
    const eachMillEtb = clean.match(/each player mills? (a|an|one|two|three|four|five|\d+) cards?/);
    if (eachMillEtb) {
      const amount = parseWordCount(eachMillEtb[1]);
      triggers.push({
        kind: 'each_mill',
        amount,
        treasureIfLand: /if a land card was milled this way,?\s*create a treasure/.test(clean),
        castOneUntilEnd: /until end of turn,?\s*you may cast a spell from among those cards/.test(clean),
        label: `Each player mills ${amount}`,
      });
    } else {
      // 6c. Mill self (Stitcher's Supplier)
      const millM = clean.match(/\bmills? (a|an|one|two|three|four|five|\d+) cards?\b/);
      if (millM) {
        const amount = parseWordCount(millM[1]);
        triggers.push({ kind: 'mill', amount, label: `Mill ${amount} card${amount > 1 ? 's' : ''}` });
      }
    }

    // 7. Scry / Surveil (Temple of Deceit, Undercity Sewers)
    const scryM = clean.match(/\b(scry|surveil) (\d+)\b/);
    if (scryM) {
      const kindWord = scryM[1];
      const amount = parseInt(scryM[2], 10) || 1;
      triggers.push({
        kind: kindWord,
        amount,
        label: `${kindWord[0].toUpperCase() + kindWord.slice(1)} ${amount}`,
      });
    }

    // 8. Library search / Tutor / Ramp (Solemn Simulacrum, Wood Elves, Spellseeker, Trinket Mage)
    if (/search your library for/.test(clean)) {
      const dest = /onto the battlefield/.test(clean) ? 'battlefield' : 'hand';
      const tapped = /onto the battlefield tapped/.test(clean);
      let filter = { kind: 'any', label: 'Any Card', destination: dest, tapped };
      if (/basic land card/.test(clean)) {
        filter = { kind: 'land', basicOnly: true, label: 'Basic Land', destination: dest, tapped };
      } else if (/\b(plains|island|swamp|mountain|forest) card\b/.test(clean)) {
        const subM = clean.match(/\b(plains|island|swamp|mountain|forest) card\b/);
        const st = subM ? subM[1] : 'forest';
        filter = {
          kind: 'land',
          subtypes: [st],
          label: st[0].toUpperCase() + st.slice(1),
          destination: dest,
          tapped,
        };
      } else if (/instant or sorcery/.test(clean)) {
        const mvM = clean.match(/mana value (\d+) or less/);
        const maxCmc = mvM ? parseInt(mvM[1], 10) : undefined;
        filter = {
          kind: 'type',
          types: ['instant', 'sorcery'],
          maxCmc,
          label: maxCmc !== undefined ? `Instant/Sorcery (MV ≤ ${maxCmc})` : 'Instant or Sorcery',
          destination: dest,
          tapped,
        };
      } else if (/artifact card/.test(clean)) {
        const mvM = clean.match(/mana value (\d+) or less/);
        const maxCmc = mvM ? parseInt(mvM[1], 10) : undefined;
        filter = {
          kind: 'type',
          types: ['artifact'],
          maxCmc,
          label: maxCmc !== undefined ? `Artifact (MV ≤ ${maxCmc})` : 'Artifact',
          destination: dest,
          tapped,
        };
      } else if (/land card/.test(clean)) {
        filter = { kind: 'land', label: 'Land', destination: dest, tapped };
      }
      triggers.push({
        kind: 'search_library',
        filter,
        dest,
        tapped,
        label: `Search library: ${filter.label}`,
      });
    }

    // 9. Graveyard return (Eternal Witness, Archaeomancer)
    if (/return target (?:(instant or sorcery|creature|artifact|enchantment) )?card from your graveyard to your hand/.test(clean)) {
      const fM = clean.match(/return target (instant or sorcery|creature|artifact|enchantment) card from your graveyard/);
      const filter = fM?.[1] === 'instant or sorcery' ? 'instant_sorcery' : fM?.[1] || 'any';
      triggers.push({
        kind: 'gy_return',
        filter,
        dest: 'hand',
        label: `Return ${fM?.[1] || 'card'} from graveyard to hand`,
      });
    }

    // 10. Status emblems (Monarch, Initiative, Ring)
    if (/you become the monarch/.test(clean)) {
      triggers.push({ kind: 'monarch', label: 'You become the Monarch' });
    }
    if (/you take the initiative/.test(clean)) {
      triggers.push({ kind: 'initiative', label: 'You take the Initiative' });
    }
    if (/the ring tempts you/.test(clean)) {
      triggers.push({ kind: 'ring', label: 'The Ring tempts you' });
    }

    // 11. Target removal / bounce (Ravenous Chupacabra, Reclamation Sage, Reflector Mage, Venser)
    if (!triggers.some((t) => t.kind === 'banish_target')) {
      if (/destroy target artifact or enchantment/.test(clean)) {
        triggers.push({
          kind: 'target',
          targetSpec: { effect: 'destroy', targetFilter: 'artifact_enchantment', label: 'Destroy artifact or enchantment', amount: 0 },
          label: 'Destroy target artifact/enchantment',
        });
      } else if (/destroy target creature/.test(clean)) {
        triggers.push({
          kind: 'target',
          targetSpec: { effect: 'destroy', targetFilter: 'creature', label: 'Destroy target creature', amount: 0 },
          label: 'Destroy target creature',
        });
      } else if (/return target (?:creature|spell or permanent|nonland permanent)/.test(clean)) {
        triggers.push({
          kind: 'target',
          targetSpec: { effect: 'bounce', targetFilter: 'creature', label: 'Bounce target permanent', amount: 0 },
          label: 'Bounce target permanent',
        });
      }
    }
  }

  return triggers;
}

/**
 * Parses "when this creature dies" and equipment "whenever equipped creature dies"
 * triggers (Solemn Simulacrum, Stitcher's Supplier, Skullclamp).
 */
export function parseDiesTriggers(card) {
  const raw = card?.oracleText || '';
  if (!raw) return [];
  const lower = raw.toLowerCase();
  const triggers = [];
  for (const para of lower.split(/\n+/)) {
    const clean = para.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (!/\b(?:when|whenever)\b[^.]*\bdies\b/.test(clean)) continue;
    const isEquipDies = /equipped creature dies/.test(clean);
    const drawM = clean.match(/\bdraws? (a|an|one|two|three|\d+) cards?\b/);
    if (drawM) {
      const amount = parseWordCount(drawM[1]);
      triggers.push({ kind: 'draw', amount, isEquipDies, label: `Draw ${amount} card${amount > 1 ? 's' : ''}` });
    }
    const millM = clean.match(/\bmills? (a|an|one|two|three|\d+) cards?\b/);
    if (millM) {
      const amount = parseWordCount(millM[1]);
      triggers.push({ kind: 'mill', amount, isEquipDies, label: `Mill ${amount} card${amount > 1 ? 's' : ''}` });
    }
  }
  return triggers;
}

/**
 * Backwards-compatible wrapper returning the first primary ETB workflow
 * (Kardur mass goad, Banishing Light, Curse of Opulence, declaration choices).
 */
export function parsePermanentEtbWorkflow(card) {
  const list = parsePermanentEtbTriggers(card);
  return (
    list.find((t) =>
      ['mass_goad', 'banish_target', 'curse_player', 'declare_choice'].includes(t.kind)
    ) || null
  );
}

export const KEYWORD_COUNTER_TYPES = [
  'flying',
  'first strike',
  'double strike',
  'deathtouch',
  'hexproof',
  'indestructible',
  'lifelink',
  'menace',
  'reach',
  'trample',
  'vigilance',
  'haste',
];

export const COMMON_CREATURE_TYPES = [
  'Faerie', 'Dragon', 'Elf', 'Wizard', 'Zombie', 'Goblin', 'Vampire', 'Human',
  'Angel', 'Demon', 'Spirit', 'Merfolk', 'Sliver', 'Eldrazi', 'Knight', 'Rogue',
  'Soldier', 'Cat', 'Beast', 'Elemental', 'Dinosaur', 'Pirate', 'Cleric', 'Shaman',
];

export const CARD_TYPE_OPTIONS = [
  'Creature', 'Artifact', 'Enchantment', 'Instant', 'Sorcery', 'Planeswalker', 'Battle', 'Land',
];

/**
 * Parses ALL "choose a ..." declaration mechanics verified across 300+ live
 * Scryfall cards:
 *   - creature_type (91 cards: Cavern of Souls, Roaming Throne, Herald's Horn, Three Tree City, Kindred Dominance)
 *   - color (108 cards: Nykthos, Utopia Sprawl, Heraldic Banner, Caged Sun)
 *   - card_type (10 cards: Serra's Emissary, Stenn, Umori)
 *   - card_name (35 cards: Pithing Needle, Disruptor Flute, Demonic Consultation, Meddling Mage)
 *   - basic_land_type (8 cards: Thran Portal, Realmwright, Multiversal Passage)
 *   - odd_even (9 cards: Extinction Event, Mutinous Massacre, Twins of Discord)
 *   - number (17 cards: Talion, the Kindly Lord, Expel the Interlopers, Chalice of the Void)
 *   - khans_dragons (5 cards: Outpost Siege, Frontier Siege, Citadel Siege, Palace Siege)
 *   - player (17 cards: The Black Gate, Stuffy Doll, Gluntch, Sewer Nemesis)
 */
export function parseDeclarationChoice(card) {
  const txt = (
    typeof card === 'string' ? card : card?.oracleText || ''
  ).toLowerCase().replace(/\([^)]*\)/g, ' ');
  if (!txt) return null;

  if (/choose odd or even/.test(txt)) {
    return {
      kind: 'odd_even',
      label: 'Choose Odd or Even',
      isExileWipe: /exile each creature with mana value of the chosen/.test(txt),
      options: ['Odd', 'Even'],
    };
  }
  if (/choose khans or dragons/.test(txt)) {
    return {
      kind: 'khans_dragons',
      label: 'Choose Khans or Dragons',
      options: ['Khans', 'Dragons'],
    };
  }
  if (/choose a creature type/.test(txt)) {
    return {
      kind: 'creature_type',
      label: 'Choose a Creature Type',
      options: COMMON_CREATURE_TYPES,
    };
  }
  if (/choose a card type/.test(txt)) {
    return {
      kind: 'card_type',
      label: 'Choose a Card Type',
      options: CARD_TYPE_OPTIONS,
    };
  }
  if (/choose a basic land type/.test(txt)) {
    return {
      kind: 'basic_land_type',
      label: 'Choose a Basic Land Type',
      options: ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'],
    };
  }
  if (/choose a color/.test(txt)) {
    return {
      kind: 'color',
      label: 'Choose a Color',
      options: ['White', 'Blue', 'Black', 'Red', 'Green'],
    };
  }
  if (/choose a card name/.test(txt)) {
    return {
      kind: 'card_name',
      label: 'Choose a Card Name',
      options: [],
    };
  }
  if (/choose a number/.test(txt)) {
    return {
      kind: 'number',
      label: 'Choose a Number',
      options: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'],
    };
  }
  if (/choose a player/.test(txt)) {
    return {
      kind: 'player',
      label: 'Choose a Player',
      options: ['Opponent', 'You'],
    };
  }
  return null;
}

/**
 * Parses ALL bulleted modal spells verified across 627+ live Scryfall cards:
 *   - "choose one —" (539 cards: Abrade, Boros Charm, Return of the Wildspeaker)
 *   - "choose two —" (41 cards: Austere Command, Cryptic Command, Prismari Command)
 *   - "choose three —" (1 card: Mishra, Lost to Phyrexia)
 *   - "choose one or more —" (19 cards: Black Market Connections, Sublime Epiphany)
 *   - "choose both" (27 cards: Jeska's Will, Akroma's Will — 1 or 2 modes!)
 */
export function parseModalSpell(card) {
  const raw = typeof card === 'string' ? card : card?.oracleText || '';
  if (!raw) return null;
  const low = raw.toLowerCase();

  let min = 1;
  let max = 1;
  let header = 'Choose One';

  if (/choose one or more\s*[—\-:]/.test(low)) {
    min = 1;
    max = 99;
    header = 'Choose One or More';
  } else if (/choose three\s*[—\-:]/.test(low)) {
    min = 3;
    max = 3;
    header = 'Choose Three';
  } else if (/choose two\s*[—\-:]/.test(low)) {
    min = 2;
    max = 2;
    header = 'Choose Two';
  } else if (/choose one\.\s*you may choose both|choose one or both|if you control a commander[^.]*choose both/.test(low)) {
    min = 1;
    max = 2;
    header = 'Choose One (or Both w/ Cmdr)';
  } else if (/choose one\s*[—\-:]/.test(low)) {
    min = 1;
    max = 1;
    header = 'Choose One';
  } else {
    return null;
  }

  // Extract bullet modes starting with "•"
  const modes = [];
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (t.startsWith('•')) {
      const clean = t.replace(/^•\s*/, '').trim();
      if (clean) modes.push(clean);
    }
  }
  // Fallback: inline "• mode • mode" on a single line
  if (modes.length === 0 && raw.includes('•')) {
    const parts = raw.split('•').slice(1);
    for (const p of parts) {
      const clean = p.trim();
      if (clean) modes.push(clean);
    }
  }
  if (modes.length < 2) return null;

  return {
    min,
    max: Math.min(max, modes.length),
    header,
    modes,
  };
}

/**
 * Detects tabletop status emblems & counters (Monarch, Initiative, Day/Night,
 * The Ring Tempts You) verified across 146+ live Scryfall cards.
 */
export function parseStatusMechanics(card) {
  const txt = (typeof card === 'string' ? card : card?.oracleText || '').toLowerCase();
  const statuses = [];
  if (/become the monarch/.test(txt)) statuses.push('monarch');
  if (/take the initiative/.test(txt)) statuses.push('initiative');
  if (/becomes day|becomes night|daybound|nightbound/.test(txt)) statuses.push('day_night');
  if (/the ring tempts you/.test(txt)) statuses.push('ring');
  return statuses;
}

/**
 * Computes active trigger & token multipliers from non-phased permanents on
 * the battlefield (Panharmonicon, Yarok, Elesh Norn MoM, Roaming Throne,
 * Isshin, Wulfgar, Teysa Karlov, Drivnod, Anointed Procession, Parallel Lives,
 * Mondrak, Doubling Season, Ojer Taq, Felix Five-Boots).
 */
export function getTriggerMultiplier(battlefield = [], kind = 'etb', getCard, sourceItem = null) {
  let mult = 1;
  const sources = [];
  const srcCard = sourceItem ? getCard?.(sourceItem.name) : null;
  const srcTypeLow = (srcCard?.typeLine || '').toLowerCase();
  const isArtOrCreat = srcTypeLow.includes('artifact') || srcTypeLow.includes('creature');

  for (const perm of battlefield) {
    if (!perm || perm.phasedOut) continue;
    const nameLow = (perm.name || '').toLowerCase();
    const oracleLow = (getCard?.(perm.name)?.oracleText || '').toLowerCase();

    if (kind === 'etb') {
      if (
        (nameLow === 'panharmonicon' && isArtOrCreat) ||
        nameLow.startsWith('yarok,') ||
        nameLow.startsWith('elesh norn, mother of machines') ||
        nameLow === 'virtue of knowledge' ||
        /if a permanent entering .* causes a triggered ability.*triggers? an additional time/.test(oracleLow)
      ) {
        mult += 1;
        sources.push(perm.name);
      }
    } else if (kind === 'attack') {
      if (
        nameLow.startsWith('isshin,') ||
        nameLow.startsWith('wulfgar of icewind dale') ||
        /if a creature attacking causes a triggered ability.*triggers? an additional time/.test(oracleLow)
      ) {
        mult += 1;
        sources.push(perm.name);
      }
    } else if (kind === 'dies') {
      if (
        nameLow === 'teysa karlov' ||
        nameLow.startsWith('drivnod,') ||
        /if a creature dying causes a triggered ability.*triggers? an additional time/.test(oracleLow)
      ) {
        mult += 1;
        sources.push(perm.name);
      }
    } else if (kind === 'combat_dmg') {
      if (nameLow.startsWith('felix five-boots')) {
        mult += 1;
        sources.push(perm.name);
      }
    } else if (kind === 'token') {
      if (nameLow.startsWith('ojer taq,')) {
        mult *= 3;
        sources.push(perm.name);
      } else if (
        nameLow === 'anointed procession' ||
        nameLow === 'parallel lives' ||
        nameLow === 'doubling season' ||
        nameLow.startsWith('mondrak,') ||
        /twice that many of those tokens are created/.test(oracleLow)
      ) {
        mult *= 2;
        sources.push(perm.name);
      }
    }

    // Roaming Throne applies to ETB / Attack / Dies / Combat-Damage for chosen creature type!
    if (
      kind !== 'token' &&
      nameLow === 'roaming throne' &&
      perm.chosenValue &&
      srcTypeLow.includes(String(perm.chosenValue).toLowerCase())
    ) {
      mult += 1;
      sources.push(`Roaming Throne (${perm.chosenValue})`);
    }
  }

  return { mult: Math.min(kind === 'token' ? 8 : 5, mult), sources };
}

/**
 * Parses alternate casting costs (Evoke, Flashback, Escape, Dash, Blitz,
 * Commander Ninjutsu / Ninjutsu) directly from Scryfall oracle text.
 */
export function parseAlternateCosts(card) {
  const raw = card?.oracleText || '';
  if (!raw) return [];
  const clean = raw.replace(/\([^)]*\)/g, '');
  const alts = [];
  const patterns = [
    ['evoke', /\bevoke\s+((?:\{[^}]+\})+)/i, 'Evoke', 'Sacrifice on ETB after triggers'],
    ['flashback', /\bflashback\s+((?:\{[^}]+\})+)/i, 'Flashback', 'Cast from GY, exile after'],
    ['escape', /\bescape[—\-\s]+((?:\{[^}]+\})+)/i, 'Escape', 'Cast from GY'],
    ['dash', /\bdash\s+((?:\{[^}]+\})+)/i, 'Dash', 'Haste · bounce at end step'],
    ['blitz', /\bblitz\s+((?:\{[^}]+\})+)/i, 'Blitz', 'Haste · sac & draw at end step'],
    ['commander_ninjutsu', /\bcommander ninjutsu\s+((?:\{[^}]+\})+)/i, 'Cmdr Ninjutsu', 'Put onto battlefield attacking'],
    ['ninjutsu', /(?<!commander )\bninjutsu\s+((?:\{[^}]+\})+)/i, 'Ninjutsu', 'Put onto battlefield attacking'],
  ];
  for (const [kind, rx, label, note] of patterns) {
    const m = clean.match(rx);
    if (m) {
      alts.push({
        kind,
        cost: m[1].toUpperCase(),
        label,
        note,
        fromZone: kind === 'flashback' || kind === 'escape' ? 'graveyard' : kind === 'commander_ninjutsu' ? 'commandZone' : 'hand',
      });
    }
  }
  return alts;
}
