import React, { useMemo, useState } from 'react';
import {
  Wand2,
  Loader2,
  Layers,
  Play,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Check,
  AlertCircle,
  Image as ImageIcon,
} from 'lucide-react';
import {
  EXAMPLE_PROMPTS,
  generateSmartDeck,
  parseDeckPrompt,
} from '../services/deckArchitect.js';
import { CardArtwork } from '../components/CardArtwork.jsx';
import { ColorIdentityPips, ManaPip } from '../components/ManaSymbols.jsx';
import { PrintPickerModal } from '../components/PrintPickerModal.jsx';
import { formatUSD } from '../services/scryfall.js';

const ROLES = ['All', 'Commander', 'Synergy Core', 'Ramp & Fixing', 'Card Advantage', 'Interaction', 'Mana Base'];

export function SmartDeckView({
  getCard,
  ownedMap,
  onCacheCards,
  onSelectPrint,
  onSaveDeck,
  onPlaytestGeneratedDeck,
  onAddMissingToWishlist,
  onInspectCard,
  onNotify,
  onShareDeckToCommunity,
}) {
  const [prompt, setPrompt] = useState('dragons creating tokens');
  const [format, setFormat] = useState('Commander');
  const [budgetMode, setBudgetMode] = useState('balanced'); // 'budget' | 'balanced' | 'unrestricted'
  const [strictness, setStrictness] = useState('strict'); // 'strict' | 'balanced'
  const [preferOwned, setPreferOwned] = useState(false);
  const [printOverrides, setPrintOverrides] = useState({}); // cardName -> normalized print
  const [pickingPrintFor, setPickingPrintFor] = useState(null);

  const liveIntent = useMemo(
    () => parseDeckPrompt(prompt, format, budgetMode),
    [prompt, format, budgetMode]
  );

  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [deckTitle, setDeckTitle] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [saved, setSaved] = useState(false);
  const [variant, setVariant] = useState(0);
  const [lastSignature, setLastSignature] = useState('');

  const runGenerate = async (
    overridePrompt = prompt,
    overrideFormat = format,
    forceNewVariant = false,
    overrideBudgetMode = budgetMode
  ) => {
    const cleanPrompt = overridePrompt.trim();
    if (!cleanPrompt) return;
    const signature = `${cleanPrompt.toLowerCase()}::${overrideFormat}::${overrideBudgetMode}::${strictness}::${preferOwned}`;
    const isSameRequest = forceNewVariant || (signature === lastSignature && Boolean(result));
    const nextVariant = isSameRequest ? variant + 1 : 0;

    setGenerating(true);
    setError('');
    setSaved(false);
    setRoleFilter('All');
    setPrintOverrides({});
    setProgress(
      isSameRequest
        ? `Rolling fresh suggestion #${nextVariant + 1}…`
        : 'Initializing deck architect…'
    );

    try {
      const brew = await generateSmartDeck({
        prompt: cleanPrompt,
        format: overrideFormat,
        budgetMode: overrideBudgetMode,
        strictness,
        preferOwned,
        ownedMap,
        variant: nextVariant,
        excludeCommander: isSameRequest ? result?.commander : null,
        previousCardNames: isSameRequest ? (result?.cards || []).map((c) => c.name) : [],
        onProgress: setProgress,
      });

      if (brew.discoveredCards?.length) {
        onCacheCards?.(brew.discoveredCards);
      }

      if (brew.cards.length <= 2) {
        setError('Could not reach Scryfall right now. Check your connection and try again.');
      }

      setResult(brew);
      setDeckTitle(brew.name);
      setVariant(nextVariant);
      setLastSignature(signature);
    } catch (err) {
      console.error('[SmartDeck] generation failed:', err);
      if (err?.code === 'RATE_LIMIT') {
        setError(`Scryfall is briefly rate-limiting requests. Please wait ~${err.retrySec || 15}s and try again.`);
      } else {
        setError('Something went wrong while building that deck. Try a simpler prompt.');
      }
    } finally {
      setGenerating(false);
      setProgress('');
    }
  };

  const handleSwapCommander = (cmdrCard) => {
    if (!result) return;
    const withoutOld = result.cards.filter(
      (c) => c.board !== 'commander' && c.name.toLowerCase() !== cmdrCard.name.toLowerCase()
    );
    const updatedCards = [
      { name: cmdrCard.name, qty: 1, board: 'commander', proxy: false },
      ...withoutOld,
    ];
    const nextRoleMap = { ...result.roleMap, [cmdrCard.name]: 'Commander' };
    setResult({
      ...result,
      commander: cmdrCard.name,
      coverCard: cmdrCard.name,
      colors: cmdrCard.colorIdentity?.length ? cmdrCard.colorIdentity : result.colors,
      cards: updatedCards,
      roleMap: nextRoleMap,
    });
    setSaved(false);
  };

  const getDisplayCard = (name) => printOverrides[name] || getCard(name);

  const handleSave = () => {
    if (!result) return;
    // Persist any custom-chosen printings to app cache so Decks & Collection reflect them
    const chosenPrints = Object.values(printOverrides);
    if (chosenPrints.length) {
      chosenPrints.forEach((p) => onSelectPrint?.(p));
    }
    const deckObj = {
      id: `deck-${Date.now()}`,
      name: deckTitle.trim() || result.name,
      subtitle: result.subtitle,
      format: result.format,
      folder: 'Brewing',
      commander: result.commander,
      coverCard: result.coverCard,
      colors: result.colors,
      updatedAt: new Date().toISOString().slice(0, 10),
      cards: result.cards.map((c) => {
        const ov = printOverrides[c.name];
        return ov ? { ...c, set: ov.set, collectorNumber: ov.collectorNumber } : c;
      }),
    };
    onSaveDeck(deckObj);
    setSaved(true);
  };

  const stats = useMemo(() => {
    if (!result) return null;
    let totalCards = 0;
    let ownedCards = 0;
    let totalValue = 0;
    let missingCount = 0;
    let missingCost = 0;
    let mvSum = 0;
    let nonland = 0;
    const roleCounts = {};
    const curve = Array.from({ length: 8 }, (_, i) => ({
      mv: i,
      label: i === 7 ? '7+' : String(i),
      count: 0,
    }));

    for (const entry of result.cards) {
      const card = getDisplayCard(entry.name);
      const role = result.roleMap[entry.name] || 'Synergy Core';
      roleCounts[role] = (roleCounts[role] || 0) + entry.qty;
      const have = Math.min(ownedMap[entry.name] || 0, entry.qty);
      const miss = Math.max(0, entry.qty - (ownedMap[entry.name] || 0));

      totalCards += entry.qty;
      ownedCards += have;
      missingCount += miss;
      totalValue += (card.usd || 0) * entry.qty;
      missingCost += (card.usd || 0) * miss;

      if (card.superType !== 'Land') {
        nonland += entry.qty;
        mvSum += (card.cmc || 0) * entry.qty;
        curve[Math.min(7, Math.floor(card.cmc || 0))].count += entry.qty;
      }
    }

    return {
      totalCards,
      ownedCards,
      missingCount,
      totalValue,
      missingCost,
      avgMv: nonland > 0 ? mvSum / nonland : 0,
      roleCounts,
      curve,
      maxCurve: Math.max(...curve.map((c) => c.count), 1),
    };
  }, [result, getCard, ownedMap, printOverrides]);

  const visibleCards = useMemo(() => {
    if (!result) return [];
    return result.cards.filter((entry) => {
      if (roleFilter === 'All') return true;
      return (result.roleMap[entry.name] || 'Synergy Core') === roleFilter;
    });
  }, [result, roleFilter]);

  const handleAddMissing = () => {
    if (!result) return;
    const missing = [];
    for (const c of result.cards) {
      const miss = Math.max(0, c.qty - (ownedMap[c.name] || 0));
      if (miss > 0) missing.push({ name: c.name, qty: miss });
    }
    if (missing.length === 0) {
      onNotify?.('You already own every card in this list');
      return;
    }
    onAddMissingToWishlist(missing);
  };

  return (
    <div className="animate-view space-y-8 pb-12">
      {/* Header */}
      <div className="border-b border-[var(--line)] pb-6">
        <h1 className="text-[32px] md:text-[38px] font-semibold tracking-[-0.03em] leading-[1.08] text-[var(--ink)]">
          Smart Deck Studio
        </h1>
        <p className="text-[14px] text-[var(--ink-secondary)] mt-1.5 max-w-[62ch]">
          Describe an archetype, tribe, or mechanic in plain English. Vellum parses your intent and queries Scryfall live to assemble a balanced, format-legal list.
        </p>
      </div>

      {/* Prompt Composer */}
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 md:p-6 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runGenerate();
          }}
          className="space-y-4"
        >
          <div className="relative">
            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  runGenerate();
                }
              }}
              placeholder="Describe your dream deck… e.g. dragons creating tokens, dimir mill control, budget mono-red goblins"
              className="w-full px-4 py-3.5 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] text-[15px] leading-relaxed placeholder:text-[var(--ink-muted)] resize-none focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/20"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {/* Format selector */}
              <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5 text-[12px]">
                {['Commander', 'Modern', 'Standard'].map((fmt) => (
                  <button
                    type="button"
                    key={fmt}
                    onClick={() => setFormat(fmt)}
                    className={`px-3 py-1 rounded-full font-medium cursor-pointer transition-colors ${
                      format === fmt
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>

              {/* Strictness selector */}
              <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5 text-[12px]">
                {[
                  ['strict', 'Strict Theme'],
                  ['balanced', 'Balanced'],
                ].map(([val, label]) => (
                  <button
                    type="button"
                    key={val}
                    onClick={() => setStrictness(val)}
                    className={`px-3 py-1 rounded-full font-medium cursor-pointer transition-colors ${
                      strictness === val
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Budget selector */}
              <select
                value={budgetMode}
                onChange={(e) => setBudgetMode(e.target.value)}
                className="px-3 py-1.5 rounded-full bg-[var(--surface)] border border-[var(--line-strong)] text-[12px] font-medium cursor-pointer"
              >
                <option value="budget">Budget (≤$6/card)</option>
                <option value="balanced">Balanced (≤$25/card)</option>
                <option value="unrestricted">Unrestricted</option>
              </select>

              {/* Prefer owned */}
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[var(--line)] bg-[var(--bg)]/60 text-[12px] text-[var(--ink-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={preferOwned}
                  onChange={(e) => setPreferOwned(e.target.checked)}
                  className="accent-[var(--ink)] w-3.5 h-3.5 cursor-pointer"
                />
                Prefer cards I own
              </label>
            </div>

            <button
              type="submit"
              disabled={generating || !prompt.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13.5px] font-medium hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer"
            >
              {generating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wand2 className="w-4 h-4" />
              )}
              {generating ? 'Building Deck…' : 'Generate Deck'}
            </button>
          </div>
        </form>

        {/* Live Parsed Intent Preview */}
        {prompt.trim().length >= 3 && (
          <div className="flex flex-wrap items-center gap-2 text-[11.5px] pt-1">
            <span className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              Detected
            </span>
            {liveIntent.tribe && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink)] font-medium">
                Tribe: {liveIntent.tribe.label}
              </span>
            )}
            {liveIntent.themes.map((t) => (
              <span key={t.id} className="px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink)] font-medium">
                Theme: {t.label}
              </span>
            ))}
            {liveIntent.extraKeywords.map((kw) => (
              <span key={kw} className="px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
                Keyword: “{kw}”
              </span>
            ))}
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
              Colors:
              {liveIntent.colors.map((c) => (
                <ManaPip key={c} symbol={c} size="xs" />
              ))}
            </span>
            {liveIntent.isBudget && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--positive-soft)] text-[var(--positive)]">
                Budget ≤$6
              </span>
            )}
          </div>
        )}

        {/* Example Starter Prompts */}
        <div className="pt-3 border-t border-[var(--line)] flex flex-wrap items-center gap-2">
          <span className="font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)] mr-1">
            Try
          </span>
          {EXAMPLE_PROMPTS.map((ex) => (
            <button
              key={ex.label}
              type="button"
              disabled={generating}
              onClick={() => {
                setPrompt(ex.prompt);
                setFormat(ex.format);
                runGenerate(ex.prompt, ex.format);
              }}
              className="px-3 py-1 rounded-full border border-[var(--line)] bg-[var(--bg)]/70 text-[12px] text-[var(--ink-secondary)] hover:border-[var(--line-strong)] hover:text-[var(--ink)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {ex.label}
            </button>
          ))}
        </div>
      </section>

      {/* Generating Indicator */}
      {generating && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-6 py-10 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--ink)]" />
          <div className="text-[14px] font-medium text-[var(--ink)]">{progress}</div>
          <div className="text-[12px] text-[var(--ink-muted)]">
            Querying real card synergies, format legality, and mana base ratios on Scryfall.
          </div>
        </div>
      )}

      {error && !generating && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-[var(--warning-soft)] text-[var(--warning)] text-[13px]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Generated Deck Showcase */}
      {result && !generating && stats && (
        <div className="space-y-6 animate-view">
          {/* Banner */}
          <div className="relative rounded-2xl overflow-hidden border border-[var(--line)] min-h-[200px] flex items-end plate-ticks">
            <div className="absolute inset-0">
              <CardArtwork
                card={getCard(result.coverCard || result.cards[0]?.name)}
                variant="art_crop"
                loading="eager"
                className="w-full h-full"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/20" />
            </div>

            <div className="relative z-10 w-full p-6 md:p-7 flex flex-wrap items-end justify-between gap-6 text-white">
              <div className="space-y-2.5 max-w-xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-num text-[10.5px] uppercase tracking-[0.1em] px-2.5 py-0.5 rounded-full bg-white/18 backdrop-blur-sm">
                    {result.format} · {stats.totalCards} cards
                  </span>
                  <span className="font-mono-num text-[10.5px] px-2.5 py-0.5 rounded-full bg-[#2b6b4d]/85 text-white backdrop-blur-sm">
                    {result.relevancePct}% on-prompt
                  </span>
                  {variant > 0 && (
                    <span className="font-mono-num text-[10.5px] px-2.5 py-0.5 rounded-full bg-white/18 backdrop-blur-sm">
                      Variation #{variant + 1}
                    </span>
                  )}
                  {result.parsed.tribe && (
                    <span className="font-mono-num text-[10.5px] px-2.5 py-0.5 rounded-full bg-white/18 backdrop-blur-sm">
                      Tribe: {result.parsed.tribe.label}
                    </span>
                  )}
                  {result.parsed.themes.map((t) => (
                    <span
                      key={t.id}
                      className="font-mono-num text-[10.5px] px-2.5 py-0.5 rounded-full bg-white/18 backdrop-blur-sm"
                    >
                      {t.label}
                    </span>
                  ))}
                  <ColorIdentityPips colors={result.colors} size="xs" />
                </div>

                <input
                  value={deckTitle}
                  onChange={(e) => {
                    setDeckTitle(e.target.value);
                    setSaved(false);
                  }}
                  aria-label="Generated deck name"
                  className="bg-transparent border-b border-transparent hover:border-white/40 focus:border-white text-[28px] md:text-[36px] font-semibold tracking-[-0.03em] leading-none text-white focus:outline-none w-full"
                />

                <div className="text-[13px] text-white/80 font-mono-num">
                  Est. {formatUSD(stats.totalValue)} · {stats.ownedCards}/{stats.totalCards} already in your vault
                  {stats.missingCost > 0 && ` · ${formatUSD(stats.missingCost)} to complete`}
                </div>
                {budgetMode !== 'budget' && result.cards?.some((c) => (getCard(c.name)?.usd || 0) >= 25) && (
                  <button
                    type="button"
                    onClick={() => {
                      setBudgetMode('budget');
                      runGenerate(prompt, format, true, 'budget');
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 border border-white/25 text-white text-[11px] font-medium hover:bg-white/25 cursor-pointer"
                  >
                    Rebuild in Budget Mode (≤$6/card)
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => runGenerate(prompt, format, true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 border border-white/30 text-white text-[12.5px] font-medium backdrop-blur-sm hover:bg-white/25 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Regenerate
                </button>
                <button
                  onClick={handleAddMissing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 border border-white/30 text-white text-[12.5px] font-medium backdrop-blur-sm hover:bg-white/25 cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Wish Missing ({stats.missingCount})
                </button>
                <button
                  onClick={() => {
                    const chosenPrints = Object.values(printOverrides);
                    if (chosenPrints.length) {
                      chosenPrints.forEach((p) => onSelectPrint?.(p));
                    }
                    onPlaytestGeneratedDeck({
                      ...result,
                      name: deckTitle.trim() || result.name,
                      cards: result.cards.map((c) => {
                        const ov = printOverrides[c.name];
                        return ov ? { ...c, set: ov.set, collectorNumber: ov.collectorNumber } : c;
                      }),
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 border border-white/30 text-white text-[12.5px] font-medium backdrop-blur-sm hover:bg-white/25 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Playtest
                </button>
                {onShareDeckToCommunity && (
                  <button
                    type="button"
                    onClick={() =>
                      onShareDeckToCommunity({
                        ...result,
                        name: deckTitle.trim() || result.name,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 border border-white/30 text-white text-[12.5px] font-medium backdrop-blur-sm hover:bg-white/25 cursor-pointer"
                  >
                    Post Idea
                  </button>
                )}
                <button
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#15171a] text-[13px] font-medium hover:bg-white/90 cursor-pointer"
                >
                  {saved ? <Check className="w-4 h-4 text-[#1f6f4a]" /> : <Layers className="w-4 h-4" />}
                  {saved ? 'Saved to Decks' : 'Save Deck'}
                </button>
              </div>
            </div>
          </div>

          {/* Analytics + Alternate Commanders */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
            {/* Mana Curve */}
            <div className="lg:col-span-5 space-y-2.5 lg:border-r border-[var(--line)] lg:pr-6">
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-semibold">Generated Mana Curve</span>
                <span className="font-mono-num text-[11.5px] text-[var(--ink-muted)]">
                  Avg MV {stats.avgMv.toFixed(2)}
                </span>
              </div>
              <div className="grid grid-cols-8 gap-2 items-end h-[104px] pt-3">
                {stats.curve.map((b) => {
                  const pct = b.count > 0 ? Math.max(10, (b.count / stats.maxCurve) * 100) : 0;
                  return (
                    <div key={b.mv} className="flex flex-col items-center justify-end h-full gap-1">
                      <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                        {b.count || ''}
                      </span>
                      <div className="w-full h-[64px] flex items-end rounded-sm bg-[var(--surface-subtle)]/70 overflow-hidden">
                        <div
                          className="w-full rounded-t-[3px] bg-[var(--ink)] transition-all duration-300"
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                        {b.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Swap Commander Options OR Prompt Breakdown */}
            <div className="lg:col-span-7 space-y-3">
              {result.commanderOptions?.length > 1 ? (
                <>
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="font-semibold">Commander Matches</span>
                    <span className="text-[11.5px] text-[var(--ink-muted)]">Click to swap</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                    {result.commanderOptions.map((c) => {
                      const active = result.commander === c.name;
                      return (
                        <button
                          key={c.name}
                          onClick={() => handleSwapCommander(c)}
                          className={`group text-left rounded-lg overflow-hidden border p-1 transition-all cursor-pointer ${
                            active
                              ? 'border-[var(--ink)] ring-1 ring-[var(--ink)] bg-[var(--surface-subtle)]'
                              : 'border-[var(--line)] hover:border-[var(--line-strong)]'
                          }`}
                        >
                          <div className="aspect-[16/10] rounded overflow-hidden">
                            <CardArtwork card={c} variant="art_crop" className="w-full h-full" />
                          </div>
                          <div className="text-[10.5px] font-medium truncate mt-1 px-0.5 text-[var(--ink)]">
                            {c.name}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="space-y-2.5">
                  <div className="text-[13px] font-semibold">Detected Blueprint</div>
                  <div className="flex flex-wrap gap-2 text-[12px]">
                    <span className="px-2.5 py-1 rounded-full bg-[var(--surface-subtle)]">
                      Format: <strong>{result.format}</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-[var(--surface-subtle)] inline-flex items-center gap-1.5">
                      Colors:
                      {result.colors.map((c) => (
                        <ManaPip key={c} symbol={c} size="xs" />
                      ))}
                    </span>
                    {result.parsed.isBudget && (
                      <span className="px-2.5 py-1 rounded-full bg-[var(--positive-soft)] text-[var(--positive)]">
                        Budget Cap Active
                      </span>
                    )}
                    <span className="px-2.5 py-1 rounded-full bg-[var(--surface-subtle)]">
                      Synergy Engine: {result.parsed.tribe?.label || result.parsed.themes[0]?.label || 'Custom'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Role Filter Pills */}
          <div className="flex flex-wrap items-center gap-2 pb-1">
            {ROLES.filter((r) => r === 'All' || (stats.roleCounts[r] || 0) > 0).map((role) => {
              const active = roleFilter === role;
              const count = role === 'All' ? stats.totalCards : stats.roleCounts[role] || 0;
              return (
                <button
                  key={role}
                  onClick={() => setRoleFilter(role)}
                  className={`px-3.5 py-1.5 rounded-full border text-[12.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                      : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                  }`}
                >
                  {role}
                  <span className="font-mono-num text-[11px] ml-1.5 opacity-70">{count}</span>
                </button>
              );
            })}
          </div>

          {/* Visual Card Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-x-4 gap-y-5">
            {visibleCards.map((entry) => {
              const card = getDisplayCard(entry.name);
              const have = ownedMap[entry.name] || 0;
              const isOwned = have >= entry.qty;
              const role = result.roleMap[entry.name] || 'Synergy Core';
              const hasCustomPrint = Boolean(printOverrides[entry.name]);
              return (
                <div key={`${entry.board}-${entry.name}`} className="group flex flex-col">
                  <div
                    onClick={() => onInspectCard(entry.name)}
                    className="relative aspect-[63/88] bg-transparent cursor-pointer plate-ticks transition-transform duration-300 ease-out group-hover:-translate-y-1"
                    style={{ borderRadius: '4.8% / 3.45%' }}
                  >
                    <CardArtwork card={card} className="w-full h-full drop-shadow-[0_14px_24px_rgba(16,18,22,0.22)]" />
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setPickingPrintFor(entry.name);
                      }}
                      className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/78 text-white text-[10.5px] font-medium backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black cursor-pointer"
                      title="Choose alternate printing / art"
                    >
                      <ImageIcon className="w-3 h-3" />
                      Print
                    </button>
                  </div>
                  <div className="mt-2 px-0.5 space-y-0.5">
                    <div className="flex items-center justify-between gap-1.5 text-[12.5px]">
                      <span className="font-medium truncate text-[var(--ink)]">{entry.name}</span>
                      <span className="font-mono-num text-[11px] text-[var(--ink-muted)] shrink-0">
                        {formatUSD(card.usd || 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10.5px] font-mono-num gap-1.5">
                      <span className="text-[var(--ink-muted)] truncate" title={result.reasonMap?.[entry.name] || role}>
                        <strong className="text-[var(--ink)] font-medium">{entry.qty}×</strong> · {result.reasonMap?.[entry.name] || role}
                      </span>
                      <span className={isOwned ? 'text-[var(--positive)] shrink-0' : 'text-[var(--ink-muted)] shrink-0'}>
                        {isOwned ? 'Owned' : 'Need'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono-num text-[var(--ink-muted)]">
                      <button
                        onClick={() => setPickingPrintFor(entry.name)}
                        className={`inline-flex items-center gap-1 hover:text-[var(--ink)] cursor-pointer ${
                          hasCustomPrint ? 'text-[var(--ink)] font-medium' : ''
                        }`}
                        title="Change edition / artwork"
                      >
                        <ImageIcon className="w-2.5 h-2.5" />
                        {card.set || 'MTG'} #{card.collectorNumber || '—'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <PrintPickerModal
        cardName={pickingPrintFor}
        currentSet={pickingPrintFor ? getDisplayCard(pickingPrintFor)?.set : ''}
        currentCollectorNumber={pickingPrintFor ? getDisplayCard(pickingPrintFor)?.collectorNumber : ''}
        onClose={() => setPickingPrintFor(null)}
        onSelectPrint={(print) => {
          setPrintOverrides((prev) => ({ ...prev, [print.name]: print }));
          onSelectPrint?.(print);
          setSaved(false);
          onNotify?.(`Updated ${print.name} to ${print.set} #${print.collectorNumber}`);
        }}
      />

      {/* Empty Initial Guide */}
      {!result && !generating && (
        <div className="rounded-2xl border border-dashed border-[var(--line-strong)] py-14 px-6 text-center space-y-2.5">
          <Sparkles className="w-6 h-6 mx-auto text-[var(--ink-muted)]" />
          <div className="text-[15px] font-medium text-[var(--ink)]">
            Ready to brew from a single sentence
          </div>
          <p className="text-[13px] text-[var(--ink-muted)] max-w-md mx-auto">
            Click one of the prompt chips above or type your own idea like <strong className="text-[var(--ink)]">“dragons creating tokens”</strong> to generate a complete list with real Scryfall art and balanced lands.
          </p>
        </div>
      )}
    </div>
  );
}
