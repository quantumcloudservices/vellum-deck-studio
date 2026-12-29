import React, { useEffect, useMemo, useState } from 'react';
import {
  Share2,
  Copy,
  Check,
  Download,
  Eye,
  Edit3,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Search,
  Scale,
  Globe,
  Link2,
  Loader2,
  ExternalLink,
  FolderPlus,
  Lock,
} from 'lucide-react';
import { CardArtwork } from '../components/CardArtwork.jsx';
import { ManaCost } from '../components/ManaSymbols.jsx';
import { MarketLogo } from '../components/MarketLogo.jsx';
import { PublicCatalogView } from '../components/trade/PublicCatalogView.jsx';
import { csvEscapeCell, downloadTextFile, formatUSD } from '../services/scryfall.js';
import { getExternalLinks } from '../services/cardInsights.js';
import {
  buildCatalogSnapshotPayload,
  decodeTradePayload,
  encodeTradePayload,
  getCatalogShareUrl,
  isValidCatalogSlug,
  slugifyCatalogId,
} from '../services/tradeShare.js';
import {
  publishPublicCatalog,
  unpublishPublicCatalog,
} from '../services/catalogService.js';

export { encodeTradePayload, decodeTradePayload };

const EUR_TO_USD = 1.09;

function getItemMarkets(card, finish = 'nonfoil') {
  const isFoil = finish === 'foil' || finish === 'etched';
  const tcg = +(Number(isFoil ? (card?.usdFoil ?? (Number(card?.usd) || 0) * 1.65) : (card?.usd || 0)) || 0).toFixed(2);
  const eur = Number(isFoil ? (card?.eurFoil ?? card?.eur ?? 0) : (card?.eur ?? 0)) || 0;
  const cmUsd = eur > 0 ? +(eur * EUR_TO_USD).toFixed(2) : +(tcg * 0.91).toFixed(2);
  const ck = +(tcg * 1.12).toFixed(2);
  return { tcg, cmUsd, cmEur: eur > 0 ? +eur.toFixed(2) : null, hasRealEur: eur > 0, ck };
}

function createCatalogDraft(binders, type = 'trade', index = 1) {
  const tradable = binders.filter((b) => b.tradable).map((b) => b.name);
  const title =
    type === 'sell'
      ? index > 1 ? `Singles for Sale #${index}` : 'Singles for Sale'
      : type === 'both'
      ? index > 1 ? `Trade & Sell Catalog #${index}` : 'Trade & Sell Catalog'
      : index > 1 ? `Trade Binder #${index}` : 'Main Trade Binder';
  return {
    id: `cat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    slug: slugifyCatalogId(title, true),
    isPublished: false,
    lastPublishedAt: null,
    title,
    type,
    handle: '@collector',
    contact: '',
    note:
      type === 'sell'
        ? 'Prices based on TCGplayer Market. Ships sleeved & tracked — PayPal G&S or local pickup.'
        : 'Open to Commander staples, fetchlands, or cash difference. Message me to work out a trade!',
    ratePct: type === 'sell' ? 85 : 100,
    groupBy: 'sections',
    sortBy: 'custom',
    showMarkets: true,
    binderNames: tradable.length ? tradable : binders.slice(0, 1).map((b) => b.name),
    extraCardIds: [],
    excludedIds: {},
    sections: type === 'sell' ? ['High-End Singles', 'Staples & Plays'] : ['Highlight Trades', 'Staples'],
    itemMeta: {}, // entryId -> { section, customPrice, cardNote }
    itemOrder: [], // ordered array of entryIds
  };
}

export function TradeListView({
  collection,
  binders,
  getCard,
  firebaseUser = null,
  firebaseConfigured = false,
  tradeCatalogs = [],
  onSaveTradeCatalogs,
  sharedSnapshot = null, // non-null when opened via #trade= URL (in-app fallback)
  onExitShared,
  onOpenCommunityTrades,
  onInspectCard,
  onNotify,
}) {
  // If opened with a legacy/in-app shared snapshot, show storefront directly
  if (sharedSnapshot) {
    return (
      <PublicCatalogView
        catalog={sharedSnapshot}
        getCard={getCard}
        standalone={false}
        onExit={onExitShared}
        onNotify={onNotify}
      />
    );
  }

  // Ensure at least one catalog exists so users land immediately inside a working studio
  const effectiveCatalogs = useMemo(() => {
    if (Array.isArray(tradeCatalogs) && tradeCatalogs.length > 0) return tradeCatalogs;
    return [createCatalogDraft(binders, 'trade', 1)];
  }, [tradeCatalogs, binders]);

  const [activeCatalogId, setActiveCatalogId] = useState(effectiveCatalogs[0]?.id || '');
  const [subTab, setSubTab] = useState('catalogs'); // 'catalogs' | 'calculator'
  const [previewStorefront, setPreviewStorefront] = useState(false);
  const [query, setQuery] = useState('');
  const [addCardQuery, setAddCardQuery] = useState('');
  const [newSectionName, setNewSectionName] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [copiedLive, setCopiedLive] = useState(false);
  const [copiedSnapshot, setCopiedSnapshot] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [theirValueInput, setTheirValueInput] = useState('');
  const [calcSelectedIds, setCalcSelectedIds] = useState({});

  useEffect(() => {
    if (!effectiveCatalogs.some((c) => c.id === activeCatalogId)) {
      setActiveCatalogId(effectiveCatalogs[0]?.id || '');
    }
  }, [effectiveCatalogs, activeCatalogId]);

  // Seed default catalog into parent state on first visit
  useEffect(() => {
    if ((!tradeCatalogs || tradeCatalogs.length === 0) && onSaveTradeCatalogs && binders.length > 0) {
      onSaveTradeCatalogs(effectiveCatalogs);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const catalog = effectiveCatalogs.find((c) => c.id === activeCatalogId) || effectiveCatalogs[0];

  const updateCatalog = (patch) => {
    const nextList = effectiveCatalogs.map((c) =>
      c.id === catalog.id ? { ...c, ...patch } : c
    );
    onSaveTradeCatalogs?.(nextList);
  };

  const handleCreateCatalog = (type = 'trade') => {
    const draft = createCatalogDraft(binders, type, effectiveCatalogs.length + 1);
    const nextList = [...effectiveCatalogs, draft];
    onSaveTradeCatalogs?.(nextList);
    setActiveCatalogId(draft.id);
    setPreviewStorefront(false);
    setSubTab('catalogs');
    onNotify?.(`Created "${draft.title}"`);
  };

  const handleDeleteCatalog = async () => {
    if (effectiveCatalogs.length <= 1) {
      onNotify?.('Keep at least one catalog — edit this one instead.');
      return;
    }
    if (!window.confirm(`Delete catalog "${catalog.title}"?${catalog.isPublished ? ' Its live public link will also be unpublished.' : ''}`)) {
      return;
    }
    if (catalog.isPublished && firebaseUser?.uid && catalog.slug) {
      try {
        await unpublishPublicCatalog(firebaseUser.uid, catalog.slug);
      } catch {
        // non-fatal cleanup
      }
    }
    const nextList = effectiveCatalogs.filter((c) => c.id !== catalog.id);
    onSaveTradeCatalogs?.(nextList);
    setActiveCatalogId(nextList[0]?.id || '');
    onNotify?.(`Deleted "${catalog.title}"`);
  };

  // Build ordered catalog items from chosen binders + individually added cards
  const catalogEntries = useMemo(() => {
    const binderSet = new Set(catalog.binderNames || []);
    const extraSet = new Set(catalog.extraCardIds || []);
    const orderMap = new Map();
    (catalog.itemOrder || []).forEach((id, idx) => orderMap.set(id, idx));

    const matched = collection.filter((e) => binderSet.has(e.binder) || extraSet.has(e.id));
    const enriched = matched.map((e, idx) => {
      const card = getCard(e.name, e);
      const finish = e.finish || (e.foil ? 'foil' : 'nonfoil');
      const markets = getItemMarkets(card, finish);
      const meta = catalog.itemMeta?.[e.id] || {};
      const autoAsk = +(markets.tcg * ((catalog.ratePct ?? 90) / 100)).toFixed(2);
      const rawCustom =
        meta.customPrice !== undefined && meta.customPrice !== null ? String(meta.customPrice) : '';
      const customPrice =
        rawCustom.trim() !== '' && Number.isFinite(Number(rawCustom)) && Number(rawCustom) >= 0
          ? +Number(rawCustom).toFixed(2)
          : null;
      return {
        ...e,
        card,
        finish,
        foil: finish !== 'nonfoil',
        set: (e.set || card.set || '').toUpperCase(),
        collectorNumber: String(e.collectorNumber || card.collectorNumber || ''),
        markets,
        section: meta.section || '',
        rawCustomPrice: rawCustom,
        customPrice,
        cardNote: meta.cardNote || '',
        asking: customPrice !== null ? customPrice : autoAsk,
        included: !catalog.excludedIds?.[e.id],
        _ord: orderMap.has(e.id) ? orderMap.get(e.id) : 10000 + idx,
      };
    });

    enriched.sort((a, b) => a._ord - b._ord || b.markets.tcg - a.markets.tcg);
    return enriched;
  }, [collection, catalog, getCard]);

  const activeItems = catalogEntries.filter((e) => e.included);

  const visibleEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalogEntries;
    return catalogEntries.filter((e) =>
      `${e.name} ${e.set} ${e.binder} ${e.section} ${e.cardNote}`.toLowerCase().includes(q)
    );
  }, [catalogEntries, query]);

  const addableCollectionHits = useMemo(() => {
    const q = addCardQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const existingIds = new Set(catalogEntries.map((e) => e.id));
    return collection
      .filter((e) => !existingIds.has(e.id))
      .filter((e) => `${e.name} ${e.set || ''} ${e.binder || ''}`.toLowerCase().includes(q))
      .slice(0, 6);
  }, [addCardQuery, collection, catalogEntries]);

  const totals = useMemo(() => {
    let copies = 0;
    let tcg = 0;
    let cmUsd = 0;
    let ck = 0;
    let asking = 0;
    for (const e of activeItems) {
      copies += e.qty;
      tcg += e.markets.tcg * e.qty;
      cmUsd += e.markets.cmUsd * e.qty;
      ck += e.markets.ck * e.qty;
      asking += e.asking * e.qty;
    }
    return { copies, tcg, cmUsd, ck, asking };
  }, [activeItems]);

  const previewPayload = useMemo(
    () => ({
      ...buildCatalogSnapshotPayload(catalog, activeItems),
      slug: catalog.slug,
      source: catalog.isPublished ? 'live' : 'snapshot',
    }),
    [catalog, activeItems]
  );

  // Item & Section Mutators
  const toggleBinder = (name) => {
    const cur = catalog.binderNames || [];
    updateCatalog({
      binderNames: cur.includes(name) ? cur.filter((x) => x !== name) : [...cur, name],
    });
  };

  const addExtraCard = (entryId) => {
    const cur = catalog.extraCardIds || [];
    if (!cur.includes(entryId)) updateCatalog({ extraCardIds: [...cur, entryId] });
    setAddCardQuery('');
  };

  const updateItemMeta = (entryId, patch) => {
    const prev = catalog.itemMeta?.[entryId] || {};
    updateCatalog({
      itemMeta: {
        ...(catalog.itemMeta || {}),
        [entryId]: { ...prev, ...patch },
      },
    });
  };

  const toggleInclude = (entryId, currentlyIncluded) => {
    updateCatalog({
      excludedIds: { ...(catalog.excludedIds || {}), [entryId]: currentlyIncluded },
    });
  };

  const moveItem = (entryId, dir) => {
    const orderedIds = catalogEntries.map((e) => e.id);
    const idx = orderedIds.indexOf(entryId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= orderedIds.length) return;
    [orderedIds[idx], orderedIds[target]] = [orderedIds[target], orderedIds[idx]];
    updateCatalog({ itemOrder: orderedIds });
  };

  const handleAddSection = (e) => {
    e?.preventDefault();
    const clean = newSectionName.trim().slice(0, 60);
    if (!clean) return;
    if ((catalog.sections || []).includes(clean)) {
      setNewSectionName('');
      return;
    }
    updateCatalog({ sections: [...(catalog.sections || []), clean] });
    setNewSectionName('');
  };

  const moveSection = (idx, dir) => {
    const list = [...(catalog.sections || [])];
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    updateCatalog({ sections: list });
  };

  const removeSection = (name) => {
    const nextMeta = { ...(catalog.itemMeta || {}) };
    for (const [k, v] of Object.entries(nextMeta)) {
      if (v?.section === name) nextMeta[k] = { ...v, section: '' };
    }
    updateCatalog({
      sections: (catalog.sections || []).filter((s) => s !== name),
      itemMeta: nextMeta,
    });
  };

  // Publish / Unpublish / Share Actions
  const handlePublishLive = async () => {
    if (!firebaseUser?.uid) {
      onNotify?.('Sign in on Account to publish a live link — or use Snapshot Link to share without signing in.');
      return;
    }
    if (activeItems.length === 0) {
      onNotify?.('Add at least one card before publishing.');
      return;
    }
    setPublishing(true);
    try {
      const slug = slugifyCatalogId(catalog.slug || catalog.title, false);
      const published = await publishPublicCatalog(
        firebaseUser.uid,
        { ...catalog, slug },
        activeItems,
        { isPublic: true }
      );
      updateCatalog({
        slug: published.slug,
        isPublished: true,
        lastPublishedAt: published.updatedAt,
      });
      const url = getCatalogShareUrl(published.slug);
      navigator.clipboard?.writeText(url).catch(() => {});
      setCopiedLive(true);
      onNotify?.(`Published live link & copied! Anyone with the link can browse it.`);
      setTimeout(() => setCopiedLive(false), 2400);
    } catch (err) {
      onNotify?.(err?.message || 'Could not publish catalog.');
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublish = async () => {
    if (!firebaseUser?.uid || !catalog.slug) return;
    setPublishing(true);
    try {
      await unpublishPublicCatalog(firebaseUser.uid, catalog.slug);
      updateCatalog({ isPublished: false });
      onNotify?.('Catalog unpublished — link is no longer public.');
    } catch (err) {
      onNotify?.(err?.message || 'Could not unpublish catalog.');
    } finally {
      setPublishing(false);
    }
  };

  const handleCopyLiveLink = () => {
    const url = getCatalogShareUrl(catalog.slug);
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLive(true);
    onNotify?.('Copied live public catalog link');
    setTimeout(() => setCopiedLive(false), 2000);
  };

  const handleCopySnapshotLink = () => {
    if (activeItems.length === 0) {
      onNotify?.('Add at least one card before copying a snapshot link.');
      return;
    }
    const encoded = encodeTradePayload(buildCatalogSnapshotPayload(catalog, activeItems.slice(0, 120)));
    const url = `${window.location.origin}${window.location.pathname}#trade=${encoded}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedSnapshot(true);
    onNotify?.('Copied self-contained snapshot link (works offline / without login)');
    setTimeout(() => setCopiedSnapshot(false), 2000);
  };

  const handleCopyDiscordList = () => {
    const lines = [
      `**${catalog.title}** (${catalog.handle}) — ${catalog.type === 'sell' ? 'Sell Catalog' : catalog.type === 'both' ? 'Trade & Sell' : 'Trade Binder'} · ${catalog.ratePct}% market`,
      catalog.contact ? `Contact: ${catalog.contact}` : '',
      catalog.note ? `_${catalog.note}_` : '',
      '',
      ...activeItems.map(
        (e) =>
          `${e.qty}× ${e.name}${e.set ? ` [${e.set}${e.collectorNumber ? ` #${e.collectorNumber}` : ''}]` : ''} ${e.condition}${e.finish !== 'nonfoil' ? ` ${e.finish.toUpperCase()}` : ''}${e.section ? ` (${e.section})` : ''} — ${formatUSD(e.asking)}`
      ),
      '',
      `Total (${totals.copies} cards): ${formatUSD(totals.asking)} asking (${formatUSD(totals.tcg)} TCGplayer Market)`,
    ].filter((l, i, arr) => !(l === '' && arr[i - 1] === ''));
    navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
    setCopiedText(true);
    onNotify?.('Copied formatted text catalog');
    setTimeout(() => setCopiedText(false), 2000);
  };

  const handleExportCSV = () => {
    const header = ['Section', 'Name', 'Set', 'CN', 'Qty', 'Finish', 'Condition', 'Binder', 'TCGplayer USD', 'Cardmarket Est USD', 'Card Kingdom Est USD', 'Asking USD', 'Note'];
    const rows = activeItems.map((e) =>
      [
        csvEscapeCell(e.section || ''),
        csvEscapeCell(e.name),
        csvEscapeCell(e.set || ''),
        csvEscapeCell(e.collectorNumber || ''),
        e.qty,
        csvEscapeCell(e.finish === 'etched' ? 'Etched' : e.finish === 'foil' ? 'Foil' : 'Non-Foil'),
        csvEscapeCell(e.condition),
        csvEscapeCell(e.binder || ''),
        e.markets.tcg.toFixed(2),
        e.markets.cmUsd.toFixed(2),
        e.markets.ck.toFixed(2),
        e.asking.toFixed(2),
        csvEscapeCell(e.cardNote || ''),
      ].join(',')
    );
    downloadTextFile(`${slugifyCatalogId(catalog.title)}.csv`, [header.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
    onNotify?.(`Exported ${activeItems.length} catalog listings to CSV`);
  };

  // If user clicked Preview Storefront inside studio
  if (previewStorefront) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)]">
          <div className="flex items-center gap-2 text-[13px]">
            <Eye className="w-4 h-4 text-[var(--positive)]" />
            <span>
              <strong>Public Preview:</strong> Exactly what non-users &amp; users see via your link.
            </span>
          </div>
          <div className="flex items-center gap-2">
            {catalog.isPublished && (
              <button
                type="button"
                onClick={handleCopyLiveLink}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Live Link
              </button>
            )}
            <button
              type="button"
              onClick={() => setPreviewStorefront(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12px] font-medium cursor-pointer hover:bg-[var(--surface-subtle)]"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Back to Editor
            </button>
          </div>
        </div>
        <PublicCatalogView
          catalog={previewPayload}
          getCard={getCard}
          standalone={false}
          onNotify={onNotify}
        />
      </div>
    );
  }

  return (
    <div className="animate-view space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div>
          <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-[-0.03em] leading-[1.08]">
            Trade List &amp; Catalogs
          </h1>
          <p className="text-[14px] text-[var(--ink-secondary)] mt-1.5">
            Create public trading binders or sell catalogs with custom sections, sorting, and top-3 market values—shareable with anyone via link.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenCommunityTrades && (
            <button
              type="button"
              onClick={onOpenCommunityTrades}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              Sync to Friends
            </button>
          )}
          <button
            type="button"
            onClick={() => handleCreateCatalog('trade')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium hover:opacity-90 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Catalog
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5">
          {[
            ['catalogs', 'Public Catalogs'],
            ['calculator', 'Fairness Calculator'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-medium cursor-pointer transition-colors ${
                subTab === id
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {subTab === 'catalogs' && (
          <div className="flex items-center gap-1.5 text-[12px] text-[var(--ink-muted)]">
            <span>Quick create:</span>
            <button type="button" onClick={() => handleCreateCatalog('trade')} className="px-2.5 py-1 rounded-full border border-[var(--line)] hover:border-[var(--line-strong)] hover:text-[var(--ink)] cursor-pointer">
              + Trade Binder
            </button>
            <button type="button" onClick={() => handleCreateCatalog('sell')} className="px-2.5 py-1 rounded-full border border-[var(--line)] hover:border-[var(--line-strong)] hover:text-[var(--ink)] cursor-pointer">
              + Sell Catalog
            </button>
          </div>
        )}
      </div>

      {subTab === 'calculator' ? (() => {
        const mySide = activeItems
          .filter((e) => calcSelectedIds[e.id])
          .reduce((s, e) => s + e.markets.tcg * e.qty, 0);
        const theirSide = Math.max(0, parseFloat(theirValueInput) || 0);
        const delta = +(theirSide - mySide).toFixed(2);
        const maxSide = Math.max(mySide, theirSide, 0.01);
        const pctDiff = mySide > 0 ? Math.round(((theirSide - mySide) / mySide) * 100) : 0;
        const fairnessLabel =
          mySide === 0 && theirSide === 0
            ? 'Select cards below or enter offer'
            : Math.abs(delta) <= Math.max(1, maxSide * 0.05)
            ? 'Balanced / Fair Trade'
            : delta > 0
            ? `In Your Favor (+${formatUSD(delta)})`
            : `Short by ${formatUSD(Math.abs(delta))}`;
        return (
          <div className="p-5 rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[15px] font-semibold">
                <Scale className="w-4 h-4" />
                Trade Fairness Calculator · {catalog.title}
              </div>
              <span
                className={`font-mono-num text-[11.5px] px-2.5 py-0.5 rounded-full border ${
                  mySide === 0 && theirSide === 0
                    ? 'border-[var(--line)] text-[var(--ink-muted)]'
                    : Math.abs(delta) <= Math.max(1, maxSide * 0.05)
                    ? 'border-[var(--line-strong)] bg-[var(--surface-subtle)] text-[var(--ink)]'
                    : delta > 0
                    ? 'border-[var(--positive)]/50 bg-[var(--positive-soft)] text-[var(--positive)]'
                    : 'border-[var(--danger)]/50 bg-[var(--danger-soft)] text-[var(--danger)]'
                }`}
              >
                {fairnessLabel}
                {mySide > 0 && theirSide > 0 ? ` (${pctDiff > 0 ? '+' : ''}${pctDiff}%)` : ''}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60">
                <div className="font-mono-num text-[10px] uppercase text-[var(--ink-muted)]">Your Side (Selected)</div>
                <div className="font-mono-num text-[22px] font-semibold mt-0.5">{formatUSD(mySide)}</div>
                <button
                  type="button"
                  onClick={() => setCalcSelectedIds({})}
                  className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)] underline cursor-pointer mt-1"
                >
                  Clear selection
                </button>
              </div>
              <div className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60">
                <label className="font-mono-num text-[10px] uppercase text-[var(--ink-muted)] block">Their Offer (USD)</label>
                <input
                  type="number"
                  min="0"
                  step="0.25"
                  value={theirValueInput}
                  onChange={(e) => setTheirValueInput(e.target.value)}
                  placeholder="0.00"
                  className="mt-1 w-full bg-transparent font-mono-num text-[22px] font-semibold focus:outline-none border-b border-[var(--line-strong)]"
                />
              </div>
            </div>
            {(mySide > 0 || theirSide > 0) && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                  <span>Your Side · {Math.round((mySide / (mySide + theirSide)) * 100)}%</span>
                  <span>Their Offer · {Math.round((theirSide / (mySide + theirSide)) * 100)}%</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[var(--line)] overflow-hidden flex">
                  <div
                    className="h-full bg-[var(--ink)] transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ width: `${(mySide / (mySide + theirSide)) * 100}%` }}
                  />
                  <div
                    className="h-full transition-[width,background-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{
                      width: `${(theirSide / (mySide + theirSide)) * 100}%`,
                      backgroundColor: delta >= -Math.max(1, maxSide * 0.05) ? 'var(--positive)' : 'var(--warning)',
                    }}
                  />
                </div>
              </div>
            )}
            <div className="flex flex-wrap gap-1.5 max-h-[180px] overflow-y-auto pt-1">
              {activeItems.map((e) => {
                const sel = Boolean(calcSelectedIds[e.id]);
                return (
                  <button
                    key={`calc-${e.id}`}
                    type="button"
                    onClick={() => setCalcSelectedIds((prev) => ({ ...prev, [e.id]: !sel }))}
                    className={`px-2.5 py-1 rounded-full text-[11px] border cursor-pointer transition-colors ${
                      sel
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                        : 'border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--line-strong)]'
                    }`}
                  >
                    {e.name.split(',')[0]} ({formatUSD(e.markets.tcg * e.qty)})
                  </button>
                );
              })}
            </div>
          </div>
        );
      })() : (
        <>
          {/* Saved Catalog Switcher Rail */}
          <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 no-scrollbar">
            {effectiveCatalogs.map((cat) => {
              const active = cat.id === catalog.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCatalogId(cat.id)}
                  className={`shrink-0 min-w-[180px] max-w-[240px] p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'border-[var(--ink)] bg-[var(--surface)] shadow-xs'
                      : 'border-[var(--line)] bg-[var(--surface)]/60 hover:border-[var(--line-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-mono-num text-[9.5px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded-full font-medium ${
                        cat.type === 'sell'
                          ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                          : cat.type === 'both'
                          ? 'bg-[var(--accent-soft)] text-[var(--ink)]'
                          : 'bg-[var(--positive-soft)] text-[var(--positive)]'
                      }`}
                    >
                      {cat.type === 'sell' ? 'Sell' : cat.type === 'both' ? 'Trade/Sell' : 'Trade'}
                    </span>
                    {cat.isPublished ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono-num text-[var(--positive)]">
                        <Globe className="w-3 h-3" /> Live
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono-num text-[var(--ink-muted)]">
                        <Lock className="w-2.5 h-2.5" /> Draft
                      </span>
                    )}
                  </div>
                  <div className="text-[13.5px] font-semibold truncate mt-1.5 text-[var(--ink)]">
                    {cat.title}
                  </div>
                  <div className="text-[11px] font-mono-num text-[var(--ink-muted)] mt-0.5 truncate">
                    {cat.ratePct}% mkt · {(cat.binderNames || []).length} binders
                  </div>
                </button>
              );
            })}
          </div>

          {/* Catalog Settings & Live Publishing Panel */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Catalog Title</label>
                    <input
                      value={catalog.title}
                      onChange={(e) => updateCatalog({ title: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[13.5px] font-medium"
                    />
                  </div>
                </div>

                <div className="inline-flex w-full rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5 text-[12px]">
                  {[
                    ['trade', 'Trade Binder'],
                    ['sell', 'Sell Catalog'],
                    ['both', 'Trade & Sell'],
                  ].map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => updateCatalog({ type: k })}
                      className={`flex-1 py-1.5 rounded-full font-medium cursor-pointer transition-colors ${
                        catalog.type === k ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Public Handle</label>
                    <input
                      value={catalog.handle}
                      onChange={(e) => updateCatalog({ handle: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Contact / Payment</label>
                    <input
                      value={catalog.contact || ''}
                      onChange={(e) => updateCatalog({ contact: e.target.value })}
                      placeholder="Discord, PayPal…"
                      className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px]"
                    />
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-3 lg:border-l border-[var(--line)] lg:pl-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Public Link Slug</label>
                    <input
                      value={catalog.slug || ''}
                      onChange={(e) => updateCatalog({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })}
                      placeholder="my-trade-binder"
                      className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12px] font-mono-num"
                    />
                    <div className="mt-1 font-mono-num text-[10px] text-[var(--ink-muted)] truncate" title={`#catalog=${catalog.slug || ''}`}>
                      {isValidCatalogSlug(catalog.slug || '')
                        ? `#catalog=${catalog.slug}`
                        : 'Use 4–62 lowercase letters, digits, or hyphens'}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Default Organization</label>
                    <select
                      value={catalog.groupBy || 'sections'}
                      onChange={(e) => updateCatalog({ groupBy: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px] cursor-pointer"
                    >
                      <option value="sections">Custom Sections</option>
                      <option value="binder">By Binder</option>
                      <option value="type">By Card Type</option>
                      <option value="color">By Color</option>
                      <option value="rarity">By Rarity</option>
                      <option value="none">Flat List</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Default Sort</label>
                    <select
                      value={catalog.sortBy || 'custom'}
                      onChange={(e) => updateCatalog({ sortBy: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px] cursor-pointer"
                    >
                      <option value="custom">My Custom Order</option>
                      <option value="price_desc">Price: High → Low</option>
                      <option value="price_asc">Price: Low → High</option>
                      <option value="name_asc">Name: A → Z</option>
                      <option value="rarity_desc">Rarity</option>
                      <option value="mv_asc">Mana Value</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
                  <div>
                    <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                      Default Asking Price ({catalog.ratePct}% of TCGplayer Market)
                    </label>
                    <input
                      type="range"
                      min={65}
                      max={120}
                      step={5}
                      value={catalog.ratePct}
                      onChange={(e) => updateCatalog({ ratePct: Number(e.target.value) })}
                      className="w-full accent-[var(--ink)] cursor-pointer"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-[12px] text-[var(--ink-secondary)] cursor-pointer pb-1 select-none">
                    <input
                      type="checkbox"
                      checked={catalog.showMarkets !== false}
                      onChange={(e) => updateCatalog({ showMarkets: e.target.checked })}
                      className="w-4 h-4 accent-[var(--ink)] cursor-pointer"
                    />
                    Show top 3 markets
                  </label>
                </div>

                <div>
                  <label className="block text-[11px] text-[var(--ink-muted)] mb-1">Public Note (shipping, trades wanted, meetup location)</label>
                  <input
                    value={catalog.note || ''}
                    onChange={(e) => updateCatalog({ note: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px]"
                  />
                </div>
              </div>
            </div>

            {/* Publish & Share Action Bar */}
            <div className="pt-4 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={publishing}
                  onClick={handlePublishLive}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                  {catalog.isPublished ? 'Update Live Link' : 'Publish Live Link'}
                </button>
                {catalog.isPublished && (
                  <>
                    <button
                      type="button"
                      onClick={handleCopyLiveLink}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--positive)]/50 bg-[var(--positive-soft)]/50 text-[var(--positive)] text-[12.5px] font-medium cursor-pointer"
                    >
                      {copiedLive ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                      {copiedLive ? 'Copied!' : 'Copy Live Link'}
                    </button>
                    <a
                      href={getCatalogShareUrl(catalog.slug)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-full border border-[var(--line-strong)] text-[12px] hover:bg-[var(--surface-subtle)]"
                    >
                      Open <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      disabled={publishing}
                      onClick={handleUnpublish}
                      className="px-3 py-2 rounded-full text-[12px] text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
                    >
                      Unpublish
                    </button>
                  </>
                )}
                {!firebaseUser && firebaseConfigured && (
                  <span className="text-[11.5px] text-[var(--ink-muted)]">
                    Sign in for a short live link, or use Snapshot Link below.
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewStorefront(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Preview Storefront
                </button>
                <button
                  type="button"
                  onClick={handleCopySnapshotLink}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-[var(--line)] text-[12px] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  title="Self-contained link that works even without signing in"
                >
                  {copiedSnapshot ? <Check className="w-3.5 h-3.5 text-[var(--positive)]" /> : <Share2 className="w-3.5 h-3.5" />}
                  {copiedSnapshot ? 'Copied' : 'Snapshot Link'}
                </button>
                <button
                  type="button"
                  onClick={handleCopyDiscordList}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-[var(--line)] text-[12px] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  {copiedText ? <Check className="w-3.5 h-3.5 text-[var(--positive)]" /> : <Copy className="w-3.5 h-3.5" />}
                  Text
                </button>
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-[var(--line)] text-[12px] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
                {effectiveCatalogs.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDeleteCatalog}
                    className="p-2 rounded-full text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                    aria-label={`Delete ${catalog.title}`}
                    title="Delete catalog"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Sources (Binders + Individual Cards) & Custom Sections */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-3.5">
              <div>
                <div className="text-[12.5px] font-semibold mb-2">Source Binders</div>
                <div className="flex flex-wrap gap-2">
                  {binders.map((b) => {
                    const active = (catalog.binderNames || []).includes(b.name);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => toggleBinder(b.name)}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-[12px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                            : 'border-[var(--line)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: active ? 'var(--accent-ink)' : b.color }}
                        />
                        {b.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--line)]">
                <div className="text-[12px] text-[var(--ink-muted)] mb-1.5">Add individual cards from your Collection</div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={addCardQuery}
                    onChange={(e) => setAddCardQuery(e.target.value)}
                    placeholder="Search your collection to pin a single card…"
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px]"
                  />
                </div>
                {addableCollectionHits.length > 0 && (
                  <div className="mt-2 rounded-xl border border-[var(--line)] bg-[var(--bg)] divide-y divide-[var(--line)] max-h-[180px] overflow-y-auto">
                    {addableCollectionHits.map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => addExtraCard(e.id)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-[12.5px] hover:bg-[var(--surface-subtle)] cursor-pointer"
                      >
                        <span className="truncate font-medium">
                          {e.name}{' '}
                          <span className="font-mono-num text-[10.5px] text-[var(--ink-muted)] font-normal">
                            ({e.set || 'MTG'} · {e.binder} · {e.qty}×)
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--positive)] shrink-0">
                          <Plus className="w-3 h-3" /> Add
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                  <FolderPlus className="w-3.5 h-3.5" />
                  Custom Sections
                </div>
                <span className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                  {(catalog.sections || []).length} shelves
                </span>
              </div>

              <form onSubmit={handleAddSection} className="flex gap-2">
                <input
                  value={newSectionName}
                  onChange={(e) => setNewSectionName(e.target.value)}
                  placeholder="e.g. Foils & Alt Art"
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px]"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium cursor-pointer shrink-0"
                >
                  Add
                </button>
              </form>

              <div className="space-y-1.5 max-h-[140px] overflow-y-auto">
                {(catalog.sections || []).map((sec, idx) => (
                  <div
                    key={sec}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg)]/70 border border-[var(--line)] text-[12px]"
                  >
                    <span className="truncate font-medium">{sec}</span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSection(idx, -1)}
                        className="p-1 hover:bg-[var(--surface-subtle)] rounded disabled:opacity-30 cursor-pointer"
                        aria-label={`Move ${sec} up`}
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === (catalog.sections || []).length - 1}
                        onClick={() => moveSection(idx, 1)}
                        className="p-1 hover:bg-[var(--surface-subtle)] rounded disabled:opacity-30 cursor-pointer"
                        aria-label={`Move ${sec} down`}
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSection(sec)}
                        className="p-1 text-[var(--ink-muted)] hover:text-[var(--danger)] rounded cursor-pointer"
                        aria-label={`Remove section ${sec}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* KPI Strip + Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3.5">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 font-mono-num text-[12.5px]">
              <span><span className="text-[var(--ink-muted)] mr-1">Listings</span><strong>{totals.copies}</strong></span>
              <span className="inline-flex items-center gap-1"><MarketLogo vendor="tcgplayer" size="xs" /><strong>{formatUSD(totals.tcg)}</strong></span>
              <span className="inline-flex items-center gap-1"><MarketLogo vendor="cardmarket" size="xs" /><strong>{formatUSD(totals.cmUsd)}</strong></span>
              <span className="inline-flex items-center gap-1"><MarketLogo vendor="cardkingdom" size="xs" /><strong>{formatUSD(totals.ck)}</strong></span>
              <span><span className="text-[var(--ink-muted)] mr-1">Asking</span><strong className="text-[var(--positive)]">{formatUSD(totals.asking)}</strong></span>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter cards in catalog…"
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px]"
              />
            </div>
          </div>

          {/* Organizer Table */}
          {visibleEntries.length === 0 ? (
            <div className="py-14 text-center rounded-2xl border border-dashed border-[var(--line-strong)] text-[13.5px] text-[var(--ink-muted)]">
              No cards in this catalog yet. Toggle a binder above or search your collection to add individual singles.
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--line)] font-mono-num text-[10px] uppercase tracking-[0.07em] text-[var(--ink-muted)]">
                    <th className="py-3 pl-3 pr-1 w-8"><span className="sr-only">Include</span></th>
                    <th className="py-3 px-1 w-14"><span className="sr-only">Order</span></th>
                    <th className="py-3 px-2 font-medium">Card</th>
                    <th className="py-3 px-2 font-medium">Section</th>
                    <th className="py-3 px-2 font-medium text-right hidden xl:table-cell">TCG / CM / CK</th>
                    <th className="py-3 px-2 font-medium text-right">Ask Price</th>
                    <th className="py-3 pl-2 pr-3 font-medium hidden md:table-cell">Card Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)] text-[12.5px]">
                  {visibleEntries.map((item, idx) => {
                    const ml = getExternalLinks(item.card);
                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors ${item.included ? 'hover:bg-[var(--surface-subtle)]/45' : 'opacity-45'}`}
                      >
                        <td className="py-2.5 pl-3 pr-1">
                          <input
                            type="checkbox"
                            checked={item.included}
                            onChange={() => toggleInclude(item.id, item.included)}
                            className="w-4 h-4 accent-[var(--ink)] cursor-pointer"
                            aria-label={`Include ${item.name}`}
                          />
                        </td>
                        <td className="py-2.5 px-1 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={idx === 0 || Boolean(query.trim())}
                            onClick={() => moveItem(item.id, -1)}
                            className="p-1 hover:bg-[var(--surface-subtle)] rounded disabled:opacity-25 cursor-pointer"
                            aria-label={`Move ${item.name} up`}
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === visibleEntries.length - 1 || Boolean(query.trim())}
                            onClick={() => moveItem(item.id, 1)}
                            className="p-1 hover:bg-[var(--surface-subtle)] rounded disabled:opacity-25 cursor-pointer"
                            aria-label={`Move ${item.name} down`}
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => onInspectCard?.(item.name)}
                              className="shrink-0 cursor-pointer"
                            >
                              <CardArtwork
                                card={item.card}
                                variant="thumb"
                                foil={item.foil}
                                className="w-7 h-10 rounded-[3px] border border-[var(--line)]"
                              />
                            </button>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onInspectCard?.(item.name)}
                                className="font-medium text-[var(--ink)] hover:underline truncate max-w-[180px] block text-left cursor-pointer"
                              >
                                {item.name}
                              </button>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono-num text-[10px] text-[var(--ink-muted)]">
                                <ManaCost cost={item.card?.manaCost} size="xs" />
                                <span className="font-semibold text-[var(--ink)]">{item.qty}×</span>
                                <span>{item.set}{item.collectorNumber ? ` #${item.collectorNumber}` : ''}</span>
                                <span>· {item.condition}</span>
                                {item.finish !== 'nonfoil' && (
                                  <span className="px-1 py-0.5 rounded bg-[var(--warning-soft)] text-[var(--warning)] text-[8.5px] uppercase font-medium">
                                    {item.finish === 'etched' ? 'Etched' : 'Foil'}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <select
                            value={item.section}
                            onChange={(e) => updateItemMeta(item.id, { section: e.target.value })}
                            className="px-2 py-1 rounded-lg bg-[var(--bg)] border border-[var(--line)] text-[11.5px] max-w-[150px] cursor-pointer"
                            aria-label={`Section for ${item.name}`}
                          >
                            <option value="">Unassigned</option>
                            {(catalog.sections || []).map((s) => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-num text-[10.5px] whitespace-nowrap hidden xl:table-cell">
                          <div className="inline-flex items-center gap-2">
                            <a href={ml.tcgplayer} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline" title="TCGplayer Market">
                              <MarketLogo vendor="tcgplayer" size="xs" />{formatUSD(item.markets.tcg)}
                            </a>
                            <a href={ml.cardmarket} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline" title={item.markets.hasRealEur ? `Cardmarket €${item.markets.cmEur.toFixed(2)}` : 'Cardmarket est.'}>
                              <MarketLogo vendor="cardmarket" size="xs" />{formatUSD(item.markets.cmUsd)}
                            </a>
                            <a href={ml.cardkingdom} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline" title="Card Kingdom est.">
                              <MarketLogo vendor="cardkingdom" size="xs" />{formatUSD(item.markets.ck)}
                            </a>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right whitespace-nowrap">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={item.rawCustomPrice}
                            onChange={(e) => {
                              const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                              updateItemMeta(item.id, {
                                customPrice: cleaned === '' ? null : cleaned,
                              });
                            }}
                            placeholder={formatUSD(item.markets.tcg * ((catalog.ratePct ?? 90) / 100)).replace('$', '')}
                            className="w-20 px-2 py-1 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] font-mono-num text-[12px] text-right font-semibold text-[var(--positive)] focus:outline-none focus:border-[var(--ink)]"
                            title="Override asking price (leave blank to use % of TCGplayer Market)"
                            aria-label={`Asking price for ${item.name}`}
                          />
                        </td>
                        <td className="py-2.5 pl-2 pr-3 hidden md:table-cell">
                          <input
                            value={item.cardNote}
                            onChange={(e) => updateItemMeta(item.id, { cardNote: e.target.value })}
                            placeholder="Optional note…"
                            className="w-full min-w-[120px] max-w-[180px] px-2 py-1 rounded-lg bg-[var(--bg)] border border-[var(--line)] text-[11.5px]"
                            aria-label={`Note for ${item.name}`}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
