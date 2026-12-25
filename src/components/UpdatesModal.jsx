import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Sparkles } from 'lucide-react';
import { APP_VERSION, CHANGELOG } from '../data/changelog.js';

const TYPE_META = {
  new: { label: 'New', dot: 'bg-[var(--positive)]', badge: 'bg-[var(--positive-soft)] text-[var(--positive)]' },
  improved: { label: 'Improved', dot: 'bg-[var(--ink-secondary)]', badge: 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)]' },
  fixed: { label: 'Fixed', dot: 'bg-[var(--warning)]', badge: 'bg-[var(--warning)]/15 text-[var(--warning)]' },
};

export function UpdatesModal({ open, onClose }) {
  const [filter, setFilter] = useState('all'); // 'all' | 'new' | 'improved' | 'fixed'

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const visibleReleases = CHANGELOG.map((rel) => ({
    ...rel,
    changes:
      filter === 'all' ? rel.changes : rel.changes.filter((c) => c.type === filter),
  })).filter((rel) => rel.changes.length > 0);

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-start justify-center pt-[4vh] sm:pt-[6vh] px-3 sm:px-4 bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="What's New in Vellum"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal w-full max-w-2xl max-h-[88vh] rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] overflow-hidden flex flex-col"
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--line)] space-y-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <Sparkles className="w-4 h-4 text-[var(--ink)] shrink-0" />
                <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  What&apos;s New
                </h2>
                <span className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)]">
                  v{APP_VERSION}
                </span>
              </div>
              <p className="text-[12.5px] text-[var(--ink-muted)] mt-0.5">
                Recent improvements, new features, and fixes shipped with each deploy.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
              aria-label="Close updates"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="inline-flex items-center gap-1 p-0.5 rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] text-[11.5px]">
            {[
              ['all', 'All'],
              ['new', 'New'],
              ['improved', 'Improved'],
              ['fixed', 'Fixed'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`px-3 py-1 rounded-full font-medium cursor-pointer transition-colors ${
                  filter === id
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Timeline */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {visibleReleases.map((rel, idx) => (
            <section
              key={rel.version}
              className={`space-y-2.5 ${idx > 0 ? 'pt-5 border-t border-[var(--line)]' : ''}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono-num text-[12px] font-semibold px-2 py-0.5 rounded-md border border-[var(--line-strong)] bg-[var(--bg)] text-[var(--ink)]">
                    v{rel.version}
                  </span>
                  {rel.version === APP_VERSION && (
                    <span className="font-mono-num text-[10px] font-medium uppercase tracking-[0.06em] px-2 py-0.5 rounded-full bg-[var(--positive-soft)] text-[var(--positive)]">
                      Latest
                    </span>
                  )}
                  <h3 className="text-[14.5px] font-semibold text-[var(--ink)]">
                    {rel.title}
                  </h3>
                </div>
                <span className="font-mono-num text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
                  {rel.date}
                </span>
              </div>

              {rel.summary && (
                <p className="text-[12.5px] text-[var(--ink-secondary)] leading-relaxed">
                  {rel.summary}
                </p>
              )}

              <ul className="space-y-2 pt-0.5">
                {rel.changes.map((c, cIdx) => {
                  const meta = TYPE_META[c.type] || TYPE_META.improved;
                  return (
                    <li
                      key={`${rel.version}-${cIdx}`}
                      className="flex items-start gap-2.5 text-[12.5px] leading-snug text-[var(--ink-secondary)]"
                    >
                      <span
                        className={`font-mono-num text-[9.5px] font-semibold uppercase tracking-[0.05em] px-1.5 py-0.5 rounded shrink-0 mt-0.5 w-[64px] text-center ${meta.badge}`}
                      >
                        {meta.label}
                      </span>
                      <span className="text-[var(--ink)]/90">{c.text}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--line)] bg-[var(--bg)]/60 flex items-center justify-between gap-3 shrink-0">
          <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
            Running Vellum v{APP_VERSION}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium hover:opacity-90 cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
