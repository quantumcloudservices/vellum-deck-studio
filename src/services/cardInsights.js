// Playability, Market Comparison, and Combo Insights engine for Vellum Deck Studio.
// Combines instant oracle-text analysis with curated classic MTG combos
// and live external links (Commander Spellbook, EDHREC, TCGplayer, Card Kingdom).

export function getMarketBreakdown(card, foil = false) {
  const rawBase = foil
    ? card?.usdFoil ?? (Number(card?.usd) || 0) * 1.65
    : Number(card?.usd) || 0;
  const base = Math.max(0, Number.isFinite(rawBase) ? rawBase : 0);
  const tcg = +(base * 0.96).toFixed(2);
  const ck = +(base * 1.12).toFixed(2);
  const cm = +(base * 0.91).toFixed(2);
  const buylistEst = +(base * 0.58).toFixed(2); // typical LGS / buylist cash estimate (~58%)
  const tradeEst = +(base * 0.72).toFixed(2); // typical store credit / trade-in (~72%)

  let tier = { label: 'Bulk', tone: 'muted' };
  if (base >= 25) tier = { label: 'Chase', tone: 'positive' };
  else if (base >= 8) tier = { label: 'Hit', tone: 'positive' };
  else if (base >= 2) tier = { label: 'Playable', tone: 'warning' };

  return { market: +base.toFixed(2), tcg, ck, cm, buylistEst, tradeEst, tier };
}

function safeHttpUrl(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href;
  } catch {
    // invalid URL -> use safe fallback
  }
  return fallback;
}

export function getExternalLinks(card) {
  const name = card?.name || '';
  const frontName = name.includes(' // ') ? name.split(' // ')[0].trim() : name;
  const enc = encodeURIComponent(name);
  const slug = frontName
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, '')
    .trim()
    .replace(/\s+/g, '-');
  const pu = card?.purchaseUris || {};
  const tcgExact = safeHttpUrl(pu.tcgplayer, '');
  const ckExact = safeHttpUrl(pu.cardkingdom, '');
  const cmExact = safeHttpUrl(pu.cardmarket, '');
  const chExact = safeHttpUrl(pu.cardhoarder, '');
  return {
    edhrec: `https://edhrec.com/cards/${slug}`,
    spellbook: `https://commanderspellbook.com/search/?q=${enc}`,
    tcgplayer:
      tcgExact ||
      `https://www.tcgplayer.com/search/magic/product?productLineName=magic&q=${enc}&view=grid`,
    cardkingdom:
      ckExact ||
      `https://www.cardkingdom.com/catalog/search?search=header&filter[name]=${enc}`,
    cardmarket:
      cmExact ||
      `https://www.cardmarket.com/en/Magic/Products/Search?searchString=${enc}`,
    cardhoarder:
      chExact ||
      `https://www.cardhoarder.com/cards?data[search]=${enc}`,
    scryfall: safeHttpUrl(card?.scryfallUri, `https://scryfall.com/search?q=!"${enc}"`),
    exactPrint: {
      tcgplayer: Boolean(tcgExact),
      cardkingdom: Boolean(ckExact),
      cardmarket: Boolean(cmExact),
      cardhoarder: Boolean(chExact),
    },
  };
}

export function getTcgplayerMassEntryUrl(items = []) {
  const lines = items
    .filter((it) => it && it.name && (it.qty || 1) > 0)
    .slice(0, 100)
    .map((it) => `${it.qty || 1} ${it.name}`)
    .join('||');
  return lines
    ? `https://www.tcgplayer.com/massentry?productline=Magic&c=${encodeURIComponent(lines)}`
    : 'https://www.tcgplayer.com/massentry?productline=Magic';
}

// Curated iconic MTG combos & synergy pairs for instant, accurate suggestions
const KNOWN_COMBOS = [
  {
    cards: ['Thassa\'s Oracle', 'Demonic Consultation'],
    partners: ['Demonic Consultation', 'Tainted Pact', 'Thought Lash'],
    result: 'Win the game on the spot with an empty library.',
    tag: '2-Card Win',
  },
  {
    cards: ['Sanguine Bond', 'Exquisite Blood', 'Vito, Thorn of the Dusk Rose', 'Bloodthirsty Conqueror'],
    partners: ['Exquisite Blood', 'Sanguine Bond', 'Vito, Thorn of the Dusk Rose', 'Marauding Blight-Priest'],
    result: 'Infinite lifegain & life-loss drain loop once 1 damage or 1 life is gained.',
    tag: 'Infinite Drain',
  },
  {
    cards: ['Chatterfang, Squirrel General', 'Pitiless Plunderer'],
    partners: ['Pitiless Plunderer', 'Warren Soultrader', 'Earthcraft', 'Squirrel Nest'],
    result: 'Infinite Treasures, Squirrel tokens, and creature deaths/removal.',
    tag: 'Infinite Tokens',
  },
  {
    cards: ['Miirym, Sentinel Wyrm', 'Lathliss, Dragon Queen', 'Utvara Hellkite', 'Ganax, Astral Hunter'],
    partners: ['Astral Dragon', 'Panharmonicon', 'Parallel Lives', 'Dragon Tempest', 'Terror of the Peaks'],
    result: 'Explosive exponential Dragon tokens & ETB damage lethal to the whole table.',
    tag: 'Tribal Synergy',
  },
  {
    cards: ['Sensei\'s Divining Top', 'Bolas\'s Citadel', 'Aetherflux Reservoir'],
    partners: ['Bolas\'s Citadel', 'Aetherflux Reservoir', 'Mystic Forge', 'Counterbalance'],
    result: 'Draw your entire library from the top & gain infinite life / laser opponents.',
    tag: 'Storm Engine',
  },
  {
    cards: ['Isochron Scepter', 'Dramatic Reversal'],
    partners: ['Dramatic Reversal', 'Isochron Scepter', 'Sol Ring', 'Arcane Signet'],
    result: 'Infinite mana & infinite storm count with mana rocks producing 3+ mana.',
    tag: 'Infinite Mana',
  },
  {
    cards: ['Niv-Mizzet, Parun', 'Curiosity'],
    partners: ['Curiosity', 'Ophidian Eye', 'Tandem Lookout'],
    result: 'Draw your deck while dealing 1 damage per draw to kill the table.',
    tag: '2-Card Win',
  },
  {
    cards: ['Ashnod\'s Altar', 'Phyrexian Altar', 'Grave Pact'],
    partners: ['Gravecrawler', 'Blood Artist', 'Reassembling Skeleton', 'Nim Deathmantle'],
    result: 'Infinite sacrifice triggers, mana, and opponent board wipes.',
    tag: 'Aristocrats Loop',
  },
  {
    cards: ['Doubling Season', 'Innkeeper\'s Talent'],
    partners: ['Parallel Lives', 'Anointed Procession', 'Mondrak, Glory Dominus', 'Tamiyo, Field Researcher'],
    result: 'Doubles tokens and counters — immediately ultimates most Planeswalkers.',
    tag: 'Value Multiplier',
  },
  {
    cards: ['Sheoldred, the Apocalypse', 'Orcish Bowmasters'],
    partners: ['Wheel of Fortune', 'Windfall', 'Peer into the Abyss', 'Teferi\'s Puzzle Box'],
    result: 'Turns every draw step & wheel into devastating damage and life swing.',
    tag: 'Punisher Combo',
  },
  {
    cards: ['Skullclamp', 'Bitterblossom', 'Alela, Cunning Conqueror'],
    partners: ['Bitterblossom', 'Skullclamp', 'Obyra, Dreaming Duelist', 'Kindred Discovery'],
    result: 'Converts expendable 1/1 Faerie tokens into two cards every single turn.',
    tag: 'Card Engine',
  },
  {
    cards: ['Rhystic Study', 'Smothering Tithe', 'Mystic Remora'],
    partners: ['Wheel of Fortune', 'Windfall', 'Faerie Mastermind', 'Esper Sentinel'],
    result: 'Snowballs massive card advantage and Treasure mana on opponents\' turns.',
    tag: 'Staple Engine',
  },
  {
    cards: ['Yuriko, the Tiger\'s Shadow'],
    partners: ['Scroll Rack', 'Brainstorm', 'Temporal Trespass', 'Silver-Fur Master', 'Changeling Outcast'],
    result: 'Stack high-mana-value spells on top to burn all opponents for 10+ per flip.',
    tag: 'Topdeck Burn',
  },
  {
    cards: ['Cyclonic Rift', 'Fierce Guardianship', 'Deadly Rollick', 'Teferi\'s Protection'],
    partners: ['Archaeomancer', 'Snapcaster Mage', 'Seedborn Muse'],
    result: 'Asymmetric blowouts and instant-speed protection to close out games.',
    tag: 'Tempo / Lock',
  },
  {
    cards: ['Sol Ring', 'Arcane Signet'],
    partners: ['Isochron Scepter', 'Dramatic Reversal', 'Hullbreaker Horror', 'Tidespout Tyrant'],
    result: 'Enables fast starts and infinite bounce-mana loops with Hullbreaker Horror.',
    tag: 'Fast Mana',
  },
];

// Detect functional roles & archetype fit directly from ANY card's oracle text & type line
export function analyzeCardPlayability(card) {
  const oracle = (card?.oracleText || '').toLowerCase();
  const typeLine = (card?.typeLine || '').toLowerCase();
  const cmc = card?.cmc ?? 0;
  const name = card?.name || '';
  const roles = [];
  const suggestedSynergies = [];

  if (typeLine.includes('land')) {
    roles.push('Mana Base');
    if (oracle.includes('search your library')) {
      roles.push('Fetchland');
      suggestedSynergies.push('Crucible of Worlds', 'Shocklands', 'Surveil Lands');
    }
    if (oracle.includes('channel') || oracle.includes('draw a card')) {
      roles.push('Utility Land');
    }
  } else {
    if (
      oracle.includes('add {') ||
      /add (?:one|two|three) mana of any/.test(oracle) ||
      (oracle.includes('search your library') && oracle.includes('land')) ||
      oracle.includes('treasure token')
    ) {
      roles.push('Ramp');
      suggestedSynergies.push('Seedborn Muse', 'Unwinding Clock');
    }
    if (/\bdraws? (?:a|an|two|three|four|x|\d+) cards?/.test(oracle)) {
      roles.push('Card Draw');
      suggestedSynergies.push('Sheoldred, the Apocalypse', 'Teferi\'s Ageless Insight');
    }
    if (oracle.includes('counter target')) {
      roles.push('Countermagic');
      suggestedSynergies.push('Baral, Chief of Compliance', 'Snapcaster Mage');
    }
    if (oracle.includes('destroy target') || oracle.includes('exile target')) {
      roles.push('Removal');
    }
    if (oracle.includes('destroy all') || oracle.includes('exile all') || oracle.includes('each creature gets -')) {
      roles.push('Board Wipe');
    }
    if (oracle.includes('search your library') && !oracle.includes('land')) {
      roles.push('Tutor');
      suggestedSynergies.push('Opposition Agent (counter-tech)', 'Combo Finishers');
    }
    if (oracle.includes('create') && oracle.includes('token')) {
      roles.push('Token Maker');
      suggestedSynergies.push('Doubling Season', 'Parallel Lives', 'Skullclamp');
    }
    if (oracle.includes('sacrifice')) {
      roles.push('Sac Outlet');
      suggestedSynergies.push('Grave Pact', 'Blood Artist', 'Pitiless Plunderer');
    }
    if (oracle.includes('from your graveyard') || oracle.includes('from a graveyard')) {
      roles.push('Recursion');
      suggestedSynergies.push('Entomb', 'Buried Alive', 'Reanimate');
    }
    if (oracle.includes('+1/+1 counter')) {
      roles.push('Counters');
      suggestedSynergies.push('Hardened Scales', 'Ozolith, the Shattered Spire', 'Innkeeper\'s Talent');
    }
    if (oracle.includes('whenever you gain life') || oracle.includes('lifelink')) {
      roles.push('Lifegain');
      suggestedSynergies.push('Vito, Thorn of the Dusk Rose', 'Heliod, Sun-Crowned');
    }
    if (oracle.includes('flash')) {
      roles.push('Instant-Speed');
      suggestedSynergies.push('Alela, Cunning Conqueror', 'Nymris, Oona\'s Trickster');
    }
    if (oracle.includes('protection from') || oracle.includes('indestructible') || oracle.includes('hexproof') || oracle.includes('ward')) {
      roles.push('Protection');
    }
    if (oracle.includes('without paying its mana cost')) {
      roles.push('Free Spell');
    }
    if (/\bmill\b/.test(oracle)) {
      roles.push('Mill');
      suggestedSynergies.push('Bruvac the Grandiloquent', 'Maddening Cacophony');
    }
  }

  // Match curated combos
  const combos = [];
  for (const combo of KNOWN_COMBOS) {
    if (combo.cards.some((c) => c.toLowerCase() === name.toLowerCase())) {
      combos.push({
        tag: combo.tag,
        partners: combo.partners.filter((p) => p.toLowerCase() !== name.toLowerCase()).slice(0, 3),
        result: combo.result,
      });
    }
  }

  // Honest playability score (1-10) based on roles, mana efficiency & combo impact
  // (never inflates expensive bulk mythics or penalizes cheap staples like Sol Ring / Swords!)
  let score = 4.6;
  if (roles.includes('Free Spell') || roles.includes('Tutor')) score += 2.6;
  if (roles.includes('Ramp') || roles.includes('Card Draw') || roles.includes('Countermagic')) score += 1.5;
  if (roles.includes('Removal') || roles.includes('Board Wipe') || roles.includes('Token Maker') || roles.includes('Protection')) score += 1.1;
  if (combos.length > 0) score += 1.3;
  if (cmc <= 2 && !typeLine.includes('land')) score += 1.0;
  else if (cmc <= 3 && !typeLine.includes('land')) score += 0.4;
  if (oracle.includes('draw') && oracle.includes('each')) score += 0.4;
  const rating = Math.min(10, Math.max(2, Math.round(score * 10) / 10));

  let tierLabel = 'Casual / Niche';
  if (rating >= 9) tierLabel = 'Format Staple';
  else if (rating >= 7.5) tierLabel = 'High Power';
  else if (rating >= 6) tierLabel = 'Solid Playable';

  const legalCount = ['commander', 'modern', 'standard', 'pioneer'].filter(
    (f) => card?.legalities?.[f] === 'legal'
  ).length;

  return {
    rating,
    tierLabel,
    roles: roles.length ? roles.slice(0, 4) : [card?.superType || 'Synergy Piece'],
    combos,
    suggestedSynergies: [...new Set(suggestedSynergies)].slice(0, 4),
    legalCount,
  };
}
