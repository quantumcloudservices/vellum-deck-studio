import { getCreatureStats, isCreatureCard } from './playtestBot.js';
import { getPermanentManaSource } from './manaEngine.js';
import { parseAttackTriggers, parseCombatDamageTriggers } from './cardActions.js';

/**
 * Generates deck theme explanation, live turn-by-turn play suggestions,
 * and dynamic counterplay advice reacting to the actual board, hand, phase,
 * mana availability, life totals, and recent actions.
 */
export function buildPlaytestCoach({
  deck,
  player,
  bot,
  gameLog = [],
  getCard,
  strictRules = true,
  turn = 1,
  turnStage = 'main1',
  phase = 'main',
  isYourTurn = true,
  landPlayedThisTurn = false,
  availableMana = 0,
  readyAttackers = [],
  botAttackers = [],
  cmdrDamageTaken = 0,
  poisonTaken = 0,
  drawsUsedThisTurn = 1,
  maxTurnDraws = 1,
  getManaCheck = null,
}) {
  const stageLabels = {
    untap: 'UNTAP',
    upkeep: 'UPKEEP',
    draw: 'DRAW',
    main1: 'MAIN 1',
    combat: 'COMBAT',
    main2: 'MAIN 2',
    end: 'END',
  };
  const stageLabel =
    phase === 'declare_block'
      ? 'BLOCK'
      : phase === 'declare_attack'
      ? 'ATTACK'
      : stageLabels[turnStage] || 'MAIN 1';

  if (!deck) {
    return {
      themeTitle: 'Custom Deck',
      themeSummary: 'Play lands on curve, develop threats, and protect your key synergies.',
      situationLabel: `T${turn} · ${stageLabel}`,
      situationTone: 'neutral',
      focusPlays: [],
      botCounters: [],
    };
  }

  const allCards = (deck.cards || [])
    .filter((c) => c.board !== 'sideboard')
    .map((c) => ({ ...c, card: getCard(c.name) }));

  const cmdrEntry = allCards.find((c) => c.board === 'commander');
  const isLandItem = (item) => {
    if (!item) return false;
    if (item.isLand) return true;
    const c = getCard(item.name);
    return (c?.typeLine || '').toLowerCase().includes('land') || c?.superType === 'Land';
  };

  const nonlands = allCards.filter((c) => c.card.superType !== 'Land');
  const creatureCount = nonlands
    .filter((c) => c.card.superType === 'Creature')
    .reduce((s, c) => s + (c.qty || 1), 0);
  const instantSorceryCount = nonlands
    .filter((c) => c.card.superType === 'Instant' || c.card.superType === 'Sorcery')
    .reduce((s, c) => s + (c.qty || 1), 0);
  const flyingCount = nonlands.filter((c) =>
    (c.card.oracleText || '').toLowerCase().includes('flying')
  ).length;
  const tokenMentions = nonlands.filter((c) =>
    /create .* token/.test((c.card.oracleText || '').toLowerCase())
  ).length;
  const counterMentions = nonlands.filter((c) =>
    /counter target spell/.test((c.card.oracleText || '').toLowerCase())
  ).length;

  const avgMv =
    nonlands.reduce((s, c) => s + (c.card.cmc || 0) * (c.qty || 1), 0) /
    Math.max(1, nonlands.reduce((s, c) => s + (c.qty || 1), 0));

  // Theme classification
  let themeTitle = `${deck.format} Midrange`;
  let themeSummary = deck.subtitle || 'Balance curve threats with timely interaction.';

  if (flyingCount >= 6 && tokenMentions >= 2) {
    themeTitle = 'Evasive Flyers & Tokens';
    themeSummary =
      'Generate airborne pressure while holding up instant-speed interaction to protect your board and punish opponent spells.';
  } else if (counterMentions >= 4 || instantSorceryCount >= 18) {
    themeTitle = 'Tempo & Spellslinger';
    themeSummary =
      'Stick an efficient threat early, keep mana open on key turns for disruption, and convert spells into card advantage.';
  } else if (tokenMentions >= 5) {
    themeTitle = 'Go-Wide Token Engine';
    themeSummary =
      'Build a wide board state, protect your token makers from sweepers, and leverage buffs or combat swarms to close games.';
  } else if (avgMv <= 2.2 && creatureCount >= 16) {
    themeTitle = 'Low-Curve Aggro';
    themeSummary =
      'Curve out aggressively from Turn 1, maximize damage before opponents stabilize, and save burn/removal for blockers.';
  } else if (avgMv >= 3.4) {
    themeTitle = 'Ramp & Big Threats';
    themeSummary =
      'Prioritize early mana acceleration to land haymakers ahead of curve, then win through superior card quality.';
  }

  if (cmdrEntry) {
    themeSummary = `Commander: ${cmdrEntry.name}. ${themeSummary}`;
  }

  // Live board snapshots
  const handCards = (player?.hand || []).map((h) => ({ ...h, card: getCard(h.name) }));
  const handLands = handCards.filter((h) => isLandItem(h));
  const handNonlands = handCards.filter((h) => !isLandItem(h));
  const playerBf = player?.battlefield || [];
  const playerLandsCount = playerBf.filter((c) => isLandItem(c)).length;
  const cmdrInZone = player?.commandZone?.[0];
  const oppLife = bot?.life ?? 40;
  const myLife = player?.life ?? 40;

  const playableNonlands = getManaCheck
    ? handNonlands.filter((h) => getManaCheck(h, 0)?.playable)
    : [];
  const playableInstants = playableNonlands.filter(
    (h) =>
      (h.card.typeLine || '').toLowerCase().includes('instant') ||
      h.card.superType === 'Instant' ||
      (h.card.oracleText || '').toLowerCase().includes('flash')
  );
  const handRamp = playableNonlands.filter((h) =>
    Boolean(getPermanentManaSource(h.card, deck.colors || []))
  );
  const handInteraction = handNonlands.filter((h) =>
    /counter target|destroy target|exile target|return target/.test(
      (h.card.oracleText || '').toLowerCase()
    )
  );
  const cmdrCheck =
    cmdrInZone && getManaCheck ? getManaCheck(cmdrInZone, player?.cmdrTax || 0) : null;
  const cmdrAffordable = Boolean(cmdrInZone && cmdrCheck?.playable);

  const botCreatures = (bot?.battlefield || [])
    .filter((c) => !c.phasedOut && isCreatureCard(getCard(c.name)))
    .map((c) => ({ ...c, card: getCard(c.name), stats: getCreatureStats(getCard(c.name), c.tokenStats) }))
    .sort((a, b) => b.stats.power - a.stats.power);
  const botBlockers = botCreatures.filter((c) => !c.tapped && !c.cantBlock);
  const botFlyers = botCreatures.filter((c) => c.stats.keywords?.includes('flying'));
  const botDeathtouch = botCreatures.filter((c) => c.stats.keywords?.includes('deathtouch'));
  const botDorks = botCreatures.filter((c) => Boolean(getPermanentManaSource(c.card)));

  const totalAtkPower = readyAttackers.reduce(
    (s, a) => s + Math.max(0, getCreatureStats(getCard(a.name), a.tokenStats).power),
    0
  );
  const flyerAtkPower = readyAttackers
    .filter((a) => getCreatureStats(getCard(a.name), a.tokenStats).keywords?.includes('flying'))
    .reduce((s, a) => s + Math.max(0, getCreatureStats(getCard(a.name), a.tokenStats).power), 0);
  const oppCanBlockFlyers = botBlockers.some(
    (b) => b.stats.keywords?.includes('flying') || b.stats.keywords?.includes('reach')
  );

  // Trigger-aware detection on player's live battlefield
  const triggerSources = playerBf
    .filter((c) => !c.phasedOut)
    .map((c) => {
      const cd = getCard(c.name);
      const atkT = parseAttackTriggers(cd);
      const dmgT = parseCombatDamageTriggers(cd);
      return atkT.length || dmgT.length ? { name: c.name, atkT, dmgT } : null;
    })
    .filter(Boolean);

  // Live situation badge & tone
  let situationLabel = `T${turn} · ${stageLabel} · ${availableMana} Mana`;
  let situationTone = 'neutral';
  if (phase === 'declare_block') {
    situationLabel = `BLOCKING · ${botAttackers.length} incoming`;
    situationTone = 'danger';
  } else if (!isYourTurn) {
    situationLabel = `OPP TURN · ${availableMana} Mana Open`;
    situationTone = 'warning';
  } else if (totalAtkPower >= oppLife && oppLife > 0 && readyAttackers.length > 0) {
    situationLabel = `LETHAL ON BOARD · ${totalAtkPower} dmg`;
    situationTone = 'positive';
  } else if (myLife <= 12 || cmdrDamageTaken >= 14 || poisonTaken >= 6) {
    situationLabel = `LOW LIFE · Stabilize (${myLife})`;
    situationTone = 'danger';
  } else if (phase === 'declare_attack') {
    situationLabel = `COMBAT · Pick Attackers (${readyAttackers.length})`;
    situationTone = 'warning';
  }

  // Dynamic Focus Plays reacting to CURRENT turn state
  const focusPlays = [];

  if (phase === 'declare_block') {
    const incomingPower = botAttackers.reduce(
      (s, a) => s + Math.max(0, getCreatureStats(getCard(a.name)).power),
      0
    );
    const hasTrample = botAttackers.some((a) =>
      getCreatureStats(getCard(a.name)).keywords?.includes('trample')
    );
    const hasFlying = botAttackers.some((a) =>
      getCreatureStats(getCard(a.name)).keywords?.includes('flying')
    );
    focusPlays.push(
      `Incoming ${incomingPower} combat damage${incomingPower >= myLife ? ' — LETHAL if unblocked!' : '.'}`
    );
    if (hasFlying) {
      focusPlays.push('Watch flying attackers — only creatures with Flying or Reach can block them.');
    }
    if (hasTrample) {
      focusPlays.push('Attacker has Trample — single chump blocks only soak up to toughness.');
    }
    if (playableInstants.length > 0) {
      focusPlays.push(`Instant speed option: ${playableInstants[0].name} is castable right now.`);
    }
  } else if (!isYourTurn) {
    if (playableInstants.length > 0) {
      focusPlays.push(
        `Hold priority — you can cast ${playableInstants.slice(0, 2).map((x) => x.name).join(' or ')} on opponent's turn.`
      );
    } else {
      focusPlays.push('Opponent is acting — plan your next turn draw and mana sequencing.');
    }
  } else {
    // Remaining draws reminder
    if (drawsUsedThisTurn < maxTurnDraws) {
      focusPlays.push(
        `You still have ${maxTurnDraws - drawsUsedThisTurn} turn draw${maxTurnDraws - drawsUsedThisTurn > 1 ? 's' : ''} available (click Draw).`
      );
    }

    // Land drop check — respects landPlayedThisTurn!
    if (!landPlayedThisTurn) {
      if (handLands.length >= 1) {
        focusPlays.push(
          `Land drop ready: play ${handLands[0].name} to reach ${playerLandsCount + 1} lands on Turn ${turn}.`
        );
      } else if (handNonlands.length > 0 && playerLandsCount < 4) {
        focusPlays.push('No land in hand — prioritize card draw or mana rocks to avoid missing drops.');
      }
    }

    // Immediate castable plays right now!
    if (cmdrAffordable) {
      focusPlays.push(
        `Commander online: ${cmdrInZone.name} is castable right now — drop it to activate your engine!`
      );
    }
    if (handRamp.length > 0 && playerLandsCount < 6) {
      focusPlays.push(`Ramp now: cast ${handRamp[0].name} to pull ahead on mana.`);
    } else if (playableNonlands.length > 0) {
      const names = playableNonlands.slice(0, 2).map((c) => c.name).join(', ');
      focusPlays.push(
        `Castable right now (${availableMana} mana): ${names}${playableNonlands.length > 2 ? ` +${playableNonlands.length - 2}` : ''}.`
      );
    } else if (landPlayedThisTurn && availableMana === 0 && readyAttackers.length === 0) {
      focusPlays.push('All mana spent & no attackers — advance to End Turn.');
    }

    // Combat & trigger advice
    if (readyAttackers.length > 0 && turnStage !== 'main2') {
      if (totalAtkPower >= oppLife && oppLife > 0) {
        focusPlays.push(
          `Swing for potential lethal (${totalAtkPower} power vs ${oppLife} life)!`
        );
      } else if (flyerAtkPower > 0 && !oppCanBlockFlyers) {
        focusPlays.push(
          `Unblocked air lane: ${flyerAtkPower} flying damage guaranteed${triggerSources.length ? ` + triggers (${triggerSources[0].name})` : ''}.`
        );
      } else if (phase === 'declare_attack') {
        focusPlays.push(
          triggerSources.length > 0
            ? `Pick attackers to fire ${triggerSources[0].name}'s combat trigger.`
            : 'Pick safe attackers — keep a blocker back if opponent can counter-swing.'
        );
      } else {
        focusPlays.push(
          `Combat ready: ${readyAttackers.length} attacker${readyAttackers.length > 1 ? 's' : ''} (${totalAtkPower} power) can swing.`
        );
      }
    } else if (turnStage === 'main2') {
      focusPlays.push(
        availableMana > 0
          ? `Main 2: deploy permanents with ${availableMana} mana left or hold instant interaction.`
          : 'Main 2 complete — pass turn when ready.'
      );
    }

    if (handInteraction.length > 0 && playableNonlands.some((x) => x.uid === handInteraction[0].uid)) {
      focusPlays.push(`Hold ${handInteraction[0].name} for a key threat, wipe, or opponent commander.`);
    }
  }

  // Dynamic Counterplay Suggestions reacting to Bot's actual board, threats & recent log
  const botCounters = [];
  const botRecent = gameLog.slice(0, 6).map((l) => l.msg.toLowerCase()).join(' | ');

  if (cmdrDamageTaken >= 14) {
    botCounters.push(`Danger: ${cmdrDamageTaken}/21 Commander damage taken — remove or chump-block their commander!`);
  }
  if (poisonTaken >= 6) {
    botCounters.push(`Danger: ${poisonTaken}/10 Poison counters — prioritize clearing infect/toxic threats.`);
  }
  if (botFlyers.length > 0) {
    botCounters.push(
      `Opponent has ${botFlyers.length} flyer${botFlyers.length > 1 ? 's' : ''} (${botFlyers[0].name}) — keep flying/reach blockers or instant removal.`
    );
  }
  if (botCreatures[0]?.stats.power >= 4) {
    botCounters.push(
      `Top threat: ${botCreatures[0].name} (${botCreatures[0].stats.power}/${botCreatures[0].stats.toughness}) — answer before combat compounds.`
    );
  }
  if (botDorks.length > 0) {
    botCounters.push(
      `Opponent accelerates via ${botDorks[0].name} — early removal stalls their curve.`
    );
  }
  if (botDeathtouch.length > 0) {
    botCounters.push(
      `Deathtouch alert (${botDeathtouch[0].name}) — avoid blocking it with your best creature.`
    );
  }
  if (botRecent.includes('cultivate') || botRecent.includes('farseek') || botRecent.includes('kodama')) {
    botCounters.push('Opponent ramped lands recently — pressure their life total before bombs land.');
  }
  if (botRecent.includes('hits you for') && readyAttackers.length === 0 && playerBf.filter((c) => isCreatureCard(getCard(c.name))).length === 0) {
    botCounters.push('You took unblocked damage — prioritize deploying blockers next.');
  }
  if (triggerSources.length > 0 && isYourTurn) {
    botCounters.push(
      `Active synergy: ${triggerSources.slice(0, 2).map((s) => s.name).join(', ')} reward attacking/connecting.`
    );
  }
  if (!strictRules) {
    botCounters.push('Free Play is ON — switch to Strict for realistic mana & draw sequencing.');
  }
  if (botCounters.length === 0) {
    botCounters.push('Opponent board is quiet — develop your mana base and apply pressure safely.');
  }

  return {
    themeTitle,
    themeSummary,
    situationLabel,
    situationTone,
    focusPlays: focusPlays.slice(0, 5),
    botCounters: botCounters.slice(0, 4),
  };
}
