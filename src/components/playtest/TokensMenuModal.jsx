import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Copy, Sparkles, Plus, Minus } from 'lucide-react';

const PRESET_TOKENS = [
  ['Faerie', '1/1', '#2864a8'],
  ['Treasure', 'Artifact', '#c7a24b'],
  ['Dragon', '5/5', '#c44a32'],
  ['Angel', '4/4', '#d8d0b8'],
  ['Clue', 'Artifact', '#6f8fa8'],
  ['Food', 'Artifact', '#9e6b4f'],
  ['Blood', 'Artifact', '#9e3232'],
  ['Zombie', '2/2', '#4f465e'],
  ['Goblin', '1/1', '#c44a32'],
  ['Soldier', '1/1', '#d6c8a2'],
  ['Saproling', '1/1', '#5c8a5e'],
  ['Spirit', '1/1', '#9bb8d4'],
];

/**
 * Unified Create Token Menu — opens manually from header OR contextually
 * whenever a card cast, ETB, attack, combat-damage, or activated ability
 * triggers token creation!
 */
export function TokensMenuModal({
  open,
  themeClass,
  tokenPrompt, // null OR { sourceName, reason, token: { name, stats, count, color }, isCopy, doublerNote }
  customTokenName,
  setCustomTokenName,
  customTokenStats,
  setCustomTokenStats,
  playerNonlands,
  onSpawnToken,
  onCreateTokenCopy,
  onClose,
}) {
  const [suggestedQty, setSuggestedQty] = useState(1);

  useEffect(() => {
    if (tokenPrompt?.token?.count) {
      setSuggestedQty(Math.max(1, Math.min(20, tokenPrompt.token.count)));
    } else {
      setSuggestedQty(1);
    }
  }, [tokenPrompt]);

  if (!open) return null;

  return createPortal(
    <div
      className={`${themeClass} fixed inset-0 z-[144] flex items-start justify-end pt-14 pr-3 sm:pr-5 bg-black/40`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Create Token"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal w-72 p-3.5 rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] space-y-3"
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 font-mono-num text-[10px] font-bold uppercase tracking-[0.08em] text-[#d8a962]">
            <Sparkles className="w-3 h-3" />
            {tokenPrompt ? 'Token Triggered!' : 'Create Token'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-0.5 rounded hover:bg-[var(--surface-subtle)] cursor-pointer"
            aria-label="Close tokens"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Contextual Suggested Token Prompt */}
        {tokenPrompt && (
          <div className="p-2.5 rounded-xl border border-[#d8a962]/55 bg-[#d8a962]/12 space-y-2">
            <div className="text-[11.5px] leading-snug">
              <strong className="text-[var(--ink)]">{tokenPrompt.sourceName}</strong>
              <span className="text-[var(--ink-secondary)]"> · {tokenPrompt.reason}</span>
              {tokenPrompt.doublerNote && (
                <div className="font-mono-num text-[9.5px] text-[#e0b872] mt-0.5">
                  {tokenPrompt.doublerNote}
                </div>
              )}
            </div>
            {tokenPrompt.token && !tokenPrompt.isCopy && (
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center rounded-lg border border-[var(--line-strong)] bg-[var(--bg)]">
                  <button
                    type="button"
                    onClick={() => setSuggestedQty((n) => Math.max(1, n - 1))}
                    className="p-1.5 hover:bg-[var(--surface-subtle)] cursor-pointer"
                    aria-label="Decrease token count"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="font-mono-num text-[12px] font-bold px-2">{suggestedQty}</span>
                  <button
                    type="button"
                    onClick={() => setSuggestedQty((n) => Math.min(20, n + 1))}
                    className="p-1.5 hover:bg-[var(--surface-subtle)] cursor-pointer"
                    aria-label="Increase token count"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSpawnToken(
                      tokenPrompt.token.name,
                      tokenPrompt.token.stats,
                      tokenPrompt.token.color || '#7c8087',
                      suggestedQty,
                      tokenPrompt.sourceName
                    );
                    onClose();
                  }}
                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#d8a962] text-[#120f0d] text-[11.5px] font-bold hover:opacity-90 cursor-pointer truncate"
                >
                  Create {suggestedQty}× {tokenPrompt.token.name}
                </button>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5 max-h-[210px] overflow-y-auto">
          {PRESET_TOKENS.map(([n, s, col]) => (
            <button
              type="button"
              key={n}
              onClick={() => {
                onSpawnToken(n, s, col, 1, tokenPrompt?.sourceName || '');
                onClose();
              }}
              className="flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)]/60 text-[11.5px] hover:border-[var(--ink)] cursor-pointer text-left transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: col }} />
                {n}
              </span>
              <span className="font-mono-num text-[9px] text-[var(--ink-muted)]">
                {s === 'Artifact' ? 'Art.' : s}
              </span>
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!customTokenName.trim()) return;
            const nm = customTokenName.trim();
            const st = customTokenStats.trim() || '1/1';
            onSpawnToken(nm, st, '#7c8087', 1, tokenPrompt?.sourceName || '');
            setCustomTokenName('');
            onClose();
          }}
          className="flex items-center gap-1.5 pt-2 border-t border-[var(--line)]"
        >
          <input
            value={customTokenName}
            onChange={(e) => setCustomTokenName(e.target.value)}
            placeholder="Custom name"
            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[11.5px]"
          />
          <input
            value={customTokenStats}
            onChange={(e) => setCustomTokenStats(e.target.value)}
            placeholder="P/T"
            className="w-12 px-1.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[11.5px] font-mono-num text-center"
          />
          <button
            type="submit"
            className="px-2.5 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[11.5px] font-semibold cursor-pointer"
          >
            +
          </button>
        </form>

        {playerNonlands.length > 0 && (
          <div className="pt-2 border-t border-[var(--line)] space-y-1.5">
            <div className="font-mono-num text-[9.5px] uppercase tracking-[0.08em] text-[#d8a962]">
              {tokenPrompt?.isCopy ? 'Select Permanent to Copy (Rule 707)' : 'Copy Permanent (Rule 707)'}
            </div>
            <div className="max-h-28 overflow-y-auto space-y-1">
              {playerNonlands.map((bfItem) => (
                <button
                  key={`cp-${bfItem.uid}`}
                  type="button"
                  onClick={() => {
                    onCreateTokenCopy(bfItem);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-lg border text-[11px] cursor-pointer text-left ${
                    tokenPrompt?.isCopy
                      ? 'border-[#d8a962]/60 bg-[#d8a962]/10 hover:bg-[#d8a962]/20'
                      : 'border-[var(--line)] bg-[var(--bg)]/60 hover:border-[#d8a962]'
                  }`}
                >
                  <span className="truncate">{bfItem.name}</span>
                  <Copy className="w-3 h-3 text-[#d8a962] shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
