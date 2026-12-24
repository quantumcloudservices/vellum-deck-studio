import React from 'react';
import { createPortal } from 'react-dom';
import { Zap } from 'lucide-react';

export function TriggerBanner({ triggerBanner, themeClass, onDismiss }) {
  if (!triggerBanner?.length) return null;
  return createPortal(
    <div
      className={`${themeClass} fixed top-24 left-1/2 -translate-x-1/2 z-[142] w-[min(92vw,440px)] flex flex-col gap-1.5 pointer-events-auto`}
      role="status"
      aria-live="polite"
    >
      <div
        onClick={onDismiss}
        className="rounded-2xl border border-[#d8a962]/65 bg-[var(--surface)]/95 backdrop-blur-md text-[var(--ink)] p-2.5 shadow-2xl cursor-pointer"
        title="Click to dismiss triggered abilities"
      >
        <div className="flex items-center justify-between px-1 pb-1.5 border-b border-[var(--line)]">
          <span className="inline-flex items-center gap-1.5 font-mono-num text-[10px] font-bold uppercase tracking-[0.1em] text-[#d8a962]">
            <Zap className="w-3 h-3" />
            Triggered Abilities ({triggerBanner.length})
          </span>
          <span className="font-mono-num text-[9.5px] text-[var(--ink-muted)]">click to dismiss</span>
        </div>
        <div className="mt-1.5 space-y-1 max-h-[160px] overflow-y-auto">
          {triggerBanner.map((trg) => (
            <div
              key={trg.id}
              className="flex items-start gap-2 px-2 py-1 rounded-lg bg-[var(--bg)]/85 border border-[var(--line)] text-[11.5px] leading-snug"
            >
              <span
                className={`mt-0.5 shrink-0 px-1.5 py-0.5 rounded font-mono-num text-[8.5px] font-bold uppercase ${
                  trg.kind === 'combat_dmg'
                    ? 'bg-[#b43c2c]/25 text-[#e8958f] border border-[#cf6d66]/45'
                    : trg.kind === 'etb'
                    ? 'bg-[#2864a8]/25 text-[#9bc6f5] border border-[#6f9fd4]/45'
                    : trg.kind === 'dies'
                    ? 'bg-[#4f465e]/45 text-[#ded9e3] border border-[#9a85ad]/50'
                    : trg.kind === 'token'
                    ? 'bg-[#74ba95]/20 text-[#74ba95] border border-[#74ba95]/45'
                    : 'bg-[#d8a962]/20 text-[#e0b872] border border-[#d8a962]/45'
                }`}
              >
                {trg.kind === 'combat_dmg'
                  ? 'DMG'
                  : trg.kind === 'etb'
                  ? 'ETB'
                  : trg.kind === 'dies'
                  ? 'DIES'
                  : trg.kind === 'token'
                  ? 'TOK'
                  : 'ATK'}
              </span>
              <div className="min-w-0">
                <strong className="font-semibold text-[var(--ink)]">{trg.source}</strong>
                <span className="text-[var(--ink-secondary)]"> → {trg.effect}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}
