import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  X,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { evaluateTradeFairness } from '../../services/tradeTransfer.js';
import { formatUSD } from '../../services/scryfall.js';

export function TradeProposalCard({
  proposal,
  myUid,
  binders = [],
  decks = [],
  atlasDecks = [],
  atlasPool = [],
  onAccept,
  onDecline,
  onCancel,
  onCounter,
  onUpdateRouting,
  onConfirmComplete,
  onOpenChat,
}) {
  const isSender = proposal.fromUid === myUid;
  const lastActor = proposal.lastActionBy || proposal.fromUid;
  const isMyTurn = (proposal.status === 'pending' || proposal.status === 'countered') && lastActor !== myUid;
  const mySideKey = isSender ? 'fromRouting' : 'toRouting';
  const myConfirmKey = isSender ? 'fromConfirmed' : 'toConfirmed';
  const myAppliedKey = isSender ? 'fromApplied' : 'toApplied';
  const otherConfirmed = isSender ? Boolean(proposal.toConfirmed) : Boolean(proposal.fromConfirmed);
  const myConfirmed = Boolean(proposal[myConfirmKey]);
  const myApplied = Boolean(proposal[myAppliedKey]);

  const otherName = isSender ? proposal.toName : proposal.fromName;
  const otherHandle = isSender ? proposal.toHandle : proposal.fromHandle;
  const otherUid = isSender ? proposal.toUid : proposal.fromUid;

  const giveCards = isSender ? proposal.offerCards || [] : proposal.requestCards || [];
  const receiveCards = isSender ? proposal.requestCards || [] : proposal.offerCards || [];
  const adj = isSender ? Number(proposal.cashAdjustmentUsd || 0) : -Number(proposal.cashAdjustmentUsd || 0);

  const routing = proposal[mySideKey] || {
    sendFrom: 'collection',
    deckEmptyAction: 'missing',
    receiveTo: 'collection',
  };

  const [sendFrom, setSendFrom] = useState(routing.sendFrom || 'collection');
  const [deckEmptyAction, setDeckEmptyAction] = useState(routing.deckEmptyAction || 'missing');
  const [receiveTo, setReceiveTo] = useState(routing.receiveTo || 'collection');
  const [showCounter, setShowCounter] = useState(false);
  const [counterCash, setCounterCash] = useState(String(proposal.cashAdjustmentUsd || 0));
  const [counterNote, setCounterNote] = useState('');
  const [busy, setBusy] = useState(false);

  const fairness = useMemo(
    () => evaluateTradeFairness(giveCards, receiveCards, adj, 100),
    [giveCards, receiveCards, adj]
  );

  const atlasWarnings = useMemo(() => {
    const names = new Set((atlasPool || []).map((p) => String(p.name || '').toLowerCase()));
    return giveCards.filter((c) => names.has(String(c.n || c.name || '').toLowerCase())).map((c) => c.n || c.name);
  }, [giveCards, atlasPool]);

  const statusMeta = {
    pending: { label: isMyTurn ? 'Action needed' : 'Awaiting reply', cls: 'bg-[var(--warning-soft)] text-[var(--warning)]' },
    countered: { label: isMyTurn ? 'Counter received' : 'Counter sent', cls: 'bg-[var(--warning-soft)] text-[var(--warning)]' },
    accepted: { label: 'Accepted · Ready to swap', cls: 'bg-[var(--positive-soft)] text-[var(--positive)]' },
    completed: { label: myApplied ? 'Completed & synced' : 'Completed · Syncing…', cls: 'bg-[var(--positive-soft)] text-[var(--positive)]' },
    declined: { label: 'Declined', cls: 'bg-[var(--danger-soft)] text-[var(--danger)]' },
    cancelled: { label: 'Cancelled', cls: 'bg-[var(--surface-subtle)] text-[var(--ink-muted)]' },
  }[proposal.status] || { label: proposal.status, cls: 'bg-[var(--surface-subtle)] text-[var(--ink-muted)]' };

  const verdictCls =
    fairness.verdict === 'In Your Favor'
      ? 'bg-[var(--positive-soft)] text-[var(--positive)]'
      : fairness.verdict === 'Short'
      ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
      : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)]';

  const saveRouting = async (patch) => {
    const next = { sendFrom, deckEmptyAction, receiveTo, ...patch };
    setSendFrom(next.sendFrom);
    setDeckEmptyAction(next.deckEmptyAction);
    setReceiveTo(next.receiveTo);
    setBusy(true);
    try {
      await onUpdateRouting?.(proposal.id, mySideKey, next);
    } finally {
      setBusy(false);
    }
  };

  const canEditRouting = ['pending', 'countered', 'accepted'].includes(proposal.status) && !myConfirmed;

  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <ArrowLeftRight className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
          <div className="min-w-0">
            <div className="text-[14px] font-semibold text-[var(--ink)] truncate">
              Trade with {otherName}
              {otherHandle && <span className="font-normal text-[var(--ink-muted)] ml-1.5">@{otherHandle}</span>}
            </div>
            <div className="text-[11px] font-mono-num text-[var(--ink-muted)]">
              {new Date(proposal.updatedAt || proposal.createdAt).toLocaleDateString()}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`font-mono-num text-[10.5px] px-2.5 py-0.5 rounded-full font-medium ${verdictCls}`}>
            {fairness.verdict} ({fairness.diff >= 0 ? '+' : ''}{formatUSD(fairness.diff)})
          </span>
          <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium ${statusMeta.cls}`}>
            {statusMeta.label}
          </span>
        </div>
      </div>

      {/* Two sides */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/55 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11.5px] text-[var(--ink-muted)]">
            <span>You send</span>
            <span className="font-mono-num font-medium text-[var(--ink)]">{formatUSD(fairness.offerTotal)}</span>
          </div>
          {giveCards.length === 0 ? (
            <div className="text-[12px] text-[var(--ink-muted)] italic">No cards</div>
          ) : (
            giveCards.map((c, i) => (
              <div key={`${c.n}-${i}`} className="flex items-center justify-between text-[12.5px] gap-2">
                <span className="truncate text-[var(--ink)]">
                  <span className="font-mono-num text-[var(--ink-muted)] mr-1">{c.q || 1}×</span>
                  {c.n}
                  {c.f ? <span className="text-[10px] font-mono-num text-[var(--warning)] ml-1">Foil</span> : null}
                </span>
                <span className="font-mono-num text-[11px] text-[var(--ink-muted)] shrink-0">
                  {formatUSD((Number(c.usd) || 0) * (Number(c.q) || 1))}
                </span>
              </div>
            ))
          )}
          {adj > 0 && (
            <div className="pt-1 border-t border-[var(--line)] flex justify-between text-[11.5px] text-[var(--ink-secondary)]">
              <span>+ Cash added</span>
              <span className="font-mono-num">{formatUSD(adj)}</span>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/55 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11.5px] text-[var(--ink-muted)]">
            <span>You receive</span>
            <span className="font-mono-num font-medium text-[var(--ink)]">{formatUSD(fairness.requestTotal)}</span>
          </div>
          {receiveCards.length === 0 ? (
            <div className="text-[12px] text-[var(--ink-muted)] italic">No cards</div>
          ) : (
            receiveCards.map((c, i) => (
              <div key={`${c.n}-${i}`} className="flex items-center justify-between text-[12.5px] gap-2">
                <span className="truncate text-[var(--ink)]">
                  <span className="font-mono-num text-[var(--ink-muted)] mr-1">{c.q || 1}×</span>
                  {c.n}
                  {c.f ? <span className="text-[10px] font-mono-num text-[var(--warning)] ml-1">Foil</span> : null}
                </span>
                <span className="font-mono-num text-[11px] text-[var(--ink-muted)] shrink-0">
                  {formatUSD((Number(c.usd) || 0) * (Number(c.q) || 1))}
                </span>
              </div>
            ))
          )}
          {adj < 0 && (
            <div className="pt-1 border-t border-[var(--line)] flex justify-between text-[11.5px] text-[var(--ink-secondary)]">
              <span>+ Cash received</span>
              <span className="font-mono-num">{formatUSD(Math.abs(adj))}</span>
            </div>
          )}
        </div>
      </div>

      {proposal.note && (
        <p className="text-[12.5px] text-[var(--ink-secondary)] leading-relaxed">“{proposal.note}”</p>
      )}

      {atlasWarnings.length > 0 && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-[var(--warning-soft)] text-[var(--warning)] text-[12px]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            In your <strong>Atlas Global Pool</strong>: {atlasWarnings.join(', ')}. Removing copies may leave Atlas decks needing a replacement.
          </span>
        </div>
      )}

      {/* Vault Routing Pickers (Source -> Destination inside YOUR own vault) */}
      {canEditRouting && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Take outgoing cards from</label>
            <select
              value={sendFrom}
              disabled={busy}
              onChange={(e) => saveRouting({ sendFrom: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12px] cursor-pointer"
            >
              <option value="collection">Auto (prefer matching binder / foil)</option>
              {binders.map((b) => (
                <option key={b.id || b.name} value={`binder:${b.name}`}>Binder: {b.name}</option>
              ))}
              {decks.map((d) => (
                <option key={d.id} value={`deck:${d.id}`}>Deck: {d.name}</option>
              ))}
            </select>
            {sendFrom.startsWith('deck:') && (
              <select
                value={deckEmptyAction}
                disabled={busy}
                onChange={(e) => saveRouting({ deckEmptyAction: e.target.value })}
                className="w-full mt-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--line)] text-[11.5px] cursor-pointer"
              >
                <option value="missing">Keep slot in deck (mark Missing)</option>
                <option value="proxy">Keep slot in deck (mark Proxy)</option>
                <option value="remove">Remove card from deck list</option>
              </select>
            )}
          </div>
          <div>
            <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Place incoming cards into</label>
            <select
              value={receiveTo}
              disabled={busy}
              onChange={(e) => saveRouting({ receiveTo: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12px] cursor-pointer"
            >
              <option value="collection">General Collection ({binders[0]?.name || 'Main Case'})</option>
              {binders.map((b) => (
                <option key={b.id || b.name} value={`binder:${b.name}`}>Binder: {b.name}</option>
              ))}
              {decks.map((d) => (
                <option key={d.id} value={`deck:${d.id}`}>Collection + Deck: {d.name}</option>
              ))}
              <option value="atlas_pool">Collection + Atlas Global Pool</option>
              {atlasDecks.map((d) => (
                <option key={d.id} value={`atlas_core:${d.id}`}>Collection + Atlas Core: {d.name}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Counter editor */}
      {showCounter && (
        <div className="p-3 rounded-xl border border-[var(--line-strong)] bg-[var(--bg)]/70 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="number"
              step="0.5"
              value={counterCash}
              onChange={(e) => setCounterCash(e.target.value)}
              placeholder="Cash adjustment ($)"
              className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px] font-mono-num"
            />
            <input
              value={counterNote}
              onChange={(e) => setCounterNote(e.target.value)}
              placeholder="Counter note (optional)"
              className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px]"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCounter(false)}
              className="px-3 py-1 rounded-full text-[12px] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onCounter?.(proposal, Number(counterCash) || 0, counterNote);
                  setShowCounter(false);
                } finally {
                  setBusy(false);
                }
              }}
              className="px-3.5 py-1 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium cursor-pointer"
            >
              Send counter
            </button>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--line)]">
        <button
          type="button"
          onClick={() => onOpenChat?.(otherUid)}
          className="text-[12px] text-[var(--ink-secondary)] hover:text-[var(--ink)] underline cursor-pointer"
        >
          Message {otherName}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {isMyTurn && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => onDecline?.(proposal.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Decline
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowCounter((s) => !s)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Counter
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onAccept?.(proposal.id)}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Accept
              </button>
            </>
          )}

          {!isMyTurn && (proposal.status === 'pending' || proposal.status === 'countered') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onCancel?.(proposal.id)}
              className="px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
            >
              Cancel proposal
            </button>
          )}

          {proposal.status === 'accepted' && !myConfirmed && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onConfirmComplete?.(proposal, myConfirmKey, otherConfirmed)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--positive)] text-white text-[12px] font-medium hover:opacity-90 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Confirm cards traded
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}

          {proposal.status === 'accepted' && myConfirmed && (
            <span className="text-[11.5px] text-[var(--ink-muted)] font-mono-num">
              Waiting for {otherName} to confirm…
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
