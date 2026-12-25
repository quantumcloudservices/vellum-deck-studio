import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lightbulb,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  COACH_ARCHETYPES,
  COACH_BRACKETS,
  analyzeDeckWithCoach,
  fetchCoachSuggestions,
} from '../../services/deckBuilderCoach.js';
import { formatUSD } from '../../services/scryfall.js';
import { CardArtwork } from '../CardArtwork.jsx';
import { ManaCost } from '../ManaSymbols.jsx';

export function DeckBuilderCoach({
  deck,
  getCard,
  ownedMap = {},
  lastAddedCard = null,
  onClose,
  onAddSuggestedCard,
  onInspectCard,
  onCacheCards,
}) {
  const storageKey = `vellum_coach_${deck?.id || 'default'}`;
  const saved = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || '{}');
    } catch {
      return {};
    }
  }, [storageKey]);

  const [bracket, setBracket] = useState(saved.bracket || 3);
  const [archetypeOverride, setArchetypeOverride] = useState(saved.archetype || 'auto');
  const [focusBucket, setFocusBucket] = useState('synergy');
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [fetchErr, setFetchErr] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ bracket, archetype: archetypeOverride }));
    } catch {
      // ignore
    }
  }, [storageKey, bracket, archetypeOverride]);

  const analysis = useMemo(
    () =>
      analyzeDeckWithCoach({
        deck,
        getCard,
        ownedMap,
        bracket,
        archetypeOverride,
        lastAddedCard,
      }),
    [deck, getCard, ownedMap, bracket, archetypeOverride, lastAddedCard]
  );

  const loadSuggestions = async (bucket = focusBucket) => {
    if (!deck) return;
    setLoading(true);
    setFetchErr('');
    try {
      const hits = await fetchCoachSuggestions({
        deck,
        archetype: analysis.archetype,
        bracket,
        focusBucket: bucket,
        getCard,
      });
      setSuggestions(hits);
      if (hits.length) onCacheCards?.(hits.map((h) => h.card));
    } catch {
      setFetchErr('Could not load Scryfall suggestions right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSuggestions(focusBucket);
  }, [deck?.id, bracket, archetypeOverride, focusBucket]);

  const bracketMeta = COACH_BRACKETS.find((b) => b.id === bracket) || COACH_BRACKETS[2];

  return (
    <aside
      aria-label="Deck Builder Coach"
      className="rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] p-5 space-y-5 animate-view"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-[var(--line)]">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Lightbulb className="w-4 h-4 text-[#d8a962] shrink-0" />
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Deck Builder Coach</h2>
            <span className="font-mono-num text-[10.5px] px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--ink)] whitespace-nowrap">
              {analysis.readiness}% baseline fit
            </span>
          </div>
          <p className="text-[12.5px] text-[var(--ink-secondary)]">
            Detected style: <strong className="text-[var(--ink)]">{analysis.archetype.label}</strong>
            {analysis.archetype.commanderName ? ` · built around ${analysis.archetype.commanderName}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
          aria-label="Close Builder Coach"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Live Added Card Reaction */}
      {analysis.lastAddedFeedback && (
        <div
          className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl text-[12.5px] ${
            analysis.lastAddedFeedback.tone === 'warn'
              ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
              : 'bg-[var(--positive-soft)] text-[var(--positive)]'
          }`}
        >
          {analysis.lastAddedFeedback.tone === 'warn' ? (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>
            <strong>Just added {analysis.lastAddedFeedback.name}:</strong> {analysis.lastAddedFeedback.note}
          </span>
        </div>
      )}

      {/* Goal / Archetype + Bracket Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="block text-[11.5px] font-medium text-[var(--ink-secondary)]">
            Deck plan / goal
          </label>
          <select
            value={archetypeOverride}
            onChange={(e) => setArchetypeOverride(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] text-[13px] cursor-pointer"
          >
            {COACH_ARCHETYPES.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
          <p className="text-[11.5px] text-[var(--ink-muted)] leading-snug">
            {analysis.archetype.strategyNote}
          </p>
        </div>

        {deck?.format === 'Commander' && (
          <div className="space-y-1.5">
            <label className="block text-[11.5px] font-medium text-[var(--ink-secondary)]">
              Target Power Bracket
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {COACH_BRACKETS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBracket(b.id)}
                  className={`py-1.5 rounded-lg font-mono-num text-[11.5px] font-semibold border cursor-pointer transition-colors ${
                    bracket === b.id
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                      : 'bg-[var(--bg)] border-[var(--line-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                  }`}
                  title={b.desc}
                >
                  {b.code}
                </button>
              ))}
            </div>
            <p className="text-[11.5px] text-[var(--ink-muted)] leading-snug">
              <strong className="text-[var(--ink)]">{bracketMeta.code} {bracketMeta.label}:</strong> {bracketMeta.desc}
            </p>
          </div>
        )}
      </div>

      {/* Baseline Deck Recipe (Click any bucket to suggest cards!) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold">
            Baseline Recipe · {analysis.totalMain}/{analysis.targetSize} cards
          </h3>
          <span className="font-mono-num text-[11.5px] text-[var(--ink-muted)]">
            Avg MV {analysis.avgMv} (goal ≤ {analysis.maxAvgMv}) · {analysis.lowCurveCount} early plays (MV ≤ 2)
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2">
          {analysis.bucketStats.map((b) => {
            const pct = Math.min(100, Math.round((b.actual / Math.max(1, b.target)) * 100));
            const selected = focusBucket === b.id;
            const barColor =
              b.status === 'good'
                ? 'var(--positive)'
                : b.status === 'low'
                ? 'var(--warning)'
                : 'var(--mana-u)';
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setFocusBucket(b.id)}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer space-y-1.5 ${
                  selected
                    ? 'border-[var(--ink)] bg-[var(--accent-soft)]'
                    : 'border-[var(--line)] bg-[var(--bg)]/55 hover:border-[var(--line-strong)]'
                }`}
                title={`${b.tip} Click for suggestions.`}
              >
                <div className="text-[10.5px] text-[var(--ink-muted)] truncate">{b.label}</div>
                <div className="font-mono-num text-[13.5px] font-semibold text-[var(--ink)]">
                  {b.actual}
                  <span className="text-[11px] font-normal text-[var(--ink-muted)]">/{b.min}–{b.max}</span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${pct}%`, backgroundColor: barColor }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Coach Insights */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {analysis.insights.slice(0, 4).map((ins, i) => (
          <div
            key={`${ins.title}-${i}`}
            className="flex items-start gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/50 px-3.5 py-2.5 text-[12.5px]"
          >
            {ins.tone === 'warn' ? (
              <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
            ) : ins.tone === 'good' ? (
              <CheckCircle2 className="w-4 h-4 text-[var(--positive)] shrink-0 mt-0.5" />
            ) : (
              <Sparkles className="w-4 h-4 text-[var(--ink-muted)] shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-medium text-[var(--ink)]">{ins.title}</div>
              <div className="text-[11.5px] text-[var(--ink-muted)] leading-snug mt-0.5">{ins.text}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Targeted Scryfall Card Suggestions */}
      <div className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              ['synergy', 'Best for Commander'],
              ['ramp', 'Ramp'],
              ['draw', 'Draw'],
              ['removal', 'Removal'],
              ['wipes', 'Wipes'],
              ['protection', 'Protection'],
              ['lands', 'Lands'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFocusBucket(id)}
                className={`px-3 py-1 rounded-full text-[11.5px] font-medium cursor-pointer transition-colors ${
                  focusBucket === id
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => loadSuggestions(focusBucket)}
            className="inline-flex items-center gap-1 text-[11.5px] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-[12.5px] text-[var(--ink-muted)]">
            <Loader2 className="w-4 h-4 animate-spin" />
            Finding {bracketMeta.code} suggestions matching {analysis.archetype.label}…
          </div>
        ) : fetchErr ? (
          <div className="text-[12.5px] text-[var(--danger)]">{fetchErr}</div>
        ) : suggestions.length === 0 ? (
          <div className="py-6 text-center text-[12.5px] text-[var(--ink-muted)]">
            No extra matches found for this filter. Try another role chip above.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {suggestions.slice(0, 9).map(({ card, reason, isGameChanger }) => {
              const owned = ownedMap[card.name] || 0;
              return (
                <div
                  key={`${card.name}-${card.set}`}
                  className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/55 hover:border-[var(--line-strong)] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onInspectCard?.(card.name)}
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                  >
                    <div className="w-10 h-14 rounded-md overflow-hidden border border-[var(--line)] shrink-0">
                      <CardArtwork card={card} variant="thumb" className="w-full h-full" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[12.5px] font-medium text-[var(--ink)] truncate">{card.name}</div>
                      <div className="flex items-center gap-1.5">
                        <ManaCost cost={card.manaCost} size="xs" />
                        <span className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                          {card.usd ? formatUSD(card.usd) : '—'}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-[var(--ink-muted)] truncate">
                        {reason}
                        {owned > 0 ? ' · Owned' : ''}
                        {isGameChanger ? ' · GC' : ''}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddSuggestedCard?.(card)}
                    className="p-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] hover:opacity-90 cursor-pointer shrink-0"
                    title={`Add ${card.name} to ${deck.name}`}
                    aria-label={`Add ${card.name}`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
