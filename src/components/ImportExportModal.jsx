import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Upload,
  Download,
  FileSpreadsheet,
  FileText,
  FileCode2,
  Loader2,
  Sparkles,
  Copy,
  Check,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Search,
  Trash2,
  ArrowLeft,
} from 'lucide-react';
import {
  detectAndParseText,
  downloadImportTemplate,
  exportCollectionAs,
  exportDeckAs,
  getSampleText,
  hydrateImportedEntries,
  parseImportFile,
  searchFixSuggestions,
} from '../services/importExport.js';
import { formatDecklistText } from '../services/scryfall.js';
import { CardArtwork } from './CardArtwork.jsx';
import { CardHoverPreview } from './CardHoverPreview.jsx';

export function ImportExportModal({
  open,
  initialTab = 'import',
  target = 'collection', // 'collection' | 'deck'
  activeDeckId = null,
  binders = [],
  decks = [],
  collection = [],
  exportEntries = null,
  exportLabel = null,
  getCard,
  scryfallCache,
  onClose,
  onCacheCards,
  onImportCollection,
  onImportDeck,
  onNotify,
}) {
  const [tab, setTab] = useState(initialTab);
  const [step, setStep] = useState('input'); // 'input' | 'review'
  const [rawText, setRawText] = useState('');
  const [fileResult, setFileResult] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  // Review state (after Scryfall matching)
  const [reviewedEntries, setReviewedEntries] = useState([]);
  const [resolvedCache, setResolvedCache] = useState({});
  const [fixingIdx, setFixingIdx] = useState(null);
  const [fixQuery, setFixQuery] = useState('');
  const [fixResults, setFixResults] = useState([]);
  const [fixLoading, setFixLoading] = useState(false);
  const [hoverPreview, setHoverPreview] = useState(null);

  // Collection import options
  const [defaultBinder, setDefaultBinder] = useState(binders[0]?.name || 'Staples');
  const [useFileBinder, setUseFileBinder] = useState(true);
  const [defaultCondition, setDefaultCondition] = useState('NM');

  // Deck import options
  const [deckMode, setDeckMode] = useState(activeDeckId ? 'existing' : 'new');
  const [targetDeckId, setTargetDeckId] = useState(activeDeckId || decks[0]?.id || '');
  const [deckName, setDeckName] = useState('');
  const [deckFormat, setDeckFormat] = useState('Commander');
  const [deckFolder, setDeckFolder] = useState('Brewing');

  // Export scope
  const [collectionScope, setCollectionScope] = useState('filtered');
  const [exportDeckId, setExportDeckId] = useState(activeDeckId || decks[0]?.id || '');

  const fileInputRef = useRef(null);

  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        setRawText('');
        setFileResult(null);
        setReviewedEntries([]);
        setResolvedCache({});
        setFixingIdx(null);
        setError('');
        setStep('input');
      }
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setTab(initialTab);
    setStep('input');
    setReviewedEntries([]);
    setResolvedCache({});
    setFixingIdx(null);
    setFixQuery('');
    setFixResults([]);
    setHoverPreview(null);
    setError('');
    setCopied(false);
    setDefaultBinder(binders[0]?.name || 'Staples');
    setDeckMode(activeDeckId ? 'existing' : 'new');
    setTargetDeckId(activeDeckId || decks[0]?.id || '');
    setExportDeckId(activeDeckId || decks[0]?.id || '');
    setCollectionScope(exportEntries && exportEntries.length !== collection.length ? 'filtered' : 'all');
  }, [open, initialTab, activeDeckId, binders, decks, exportEntries, collection.length]);

  // Debounced Scryfall search when fixing an individual card
  useEffect(() => {
    if (fixingIdx === null) return;
    const q = fixQuery.trim();
    if (q.length < 2) {
      setFixResults([]);
      setFixLoading(false);
      return;
    }
    let cancelled = false;
    setFixLoading(true);
    const timer = setTimeout(async () => {
      const hits = await searchFixSuggestions(q);
      if (!cancelled) {
        setFixResults(hits);
        setFixLoading(false);
      }
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fixingIdx, fixQuery]);

  const defaults = useMemo(
    () => ({
      target,
      defaultBinder,
      defaultCondition,
      useFileBinder,
    }),
    [target, defaultBinder, defaultCondition, useFileBinder]
  );

  const parsed = useMemo(() => {
    if (fileResult) {
      const adjusted = fileResult.entries.map((e) => ({
        ...e,
        binder:
          target === 'collection'
            ? useFileBinder && e.binder
              ? e.binder
              : defaultBinder
            : e.binder,
        condition: e.condition || defaultCondition,
      }));
      return { ...fileResult, entries: adjusted };
    }
    return detectAndParseText(rawText, defaults);
  }, [fileResult, rawText, defaults, target, useFileBinder, defaultBinder, defaultCondition]);

  if (!open) return null;

  const activeEntries = step === 'review' ? reviewedEntries : parsed.entries;
  const totalEntries = activeEntries.length;
  const totalCopies = activeEntries.reduce((s, e) => s + (e.qty || 1), 0);
  const foilCopies = activeEntries.filter((e) => e.foil).reduce((s, e) => s + (e.qty || 1), 0);
  const fuzzyCount = reviewedEntries.filter((e) => e._status === 'fuzzy').length;
  const unmatchedCount = reviewedEntries.filter((e) => e._status === 'unmatched').length;
  const matchedCount = reviewedEntries.filter(
    (e) => e._status === 'exact' || e._status === 'matched' || e._status === 'fixed'
  ).length;

  const selectedExportDeck = decks.find((d) => d.id === exportDeckId) || decks[0] || null;
  const activeCollectionExport =
    collectionScope === 'filtered' && exportEntries ? exportEntries : collection;
  const collectionExportCopies = activeCollectionExport.reduce((s, e) => s + (e.qty || 1), 0);

  const showHover = (e, entry) => {
    const cardObj =
      entry._card ||
      entry._suggestion ||
      scryfallCache?.[entry.name] ||
      getCard?.(entry.name) ||
      { name: entry.name };
    setHoverPreview({
      card: cardObj,
      name: cardObj.name || entry.name,
      foil: Boolean(entry.foil),
      x: e.clientX,
      y: e.clientY,
    });
  };

  const moveHover = (e) => {
    setHoverPreview((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
  };

  const hideHover = () => setHoverPreview(null);

  const handleFile = async (file) => {
    if (!file) return;
    setError('');
    setStep('input');
    try {
      const result = await parseImportFile(file, defaults);
      setFileResult(result);
      setRawText('');
      if (result.entries.length === 0) {
        setError(result.warnings[0] || 'No valid card rows found in that file.');
      }
    } catch (err) {
      setError(`Could not read "${file.name}": ${err?.message || 'unsupported format'}`);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  };

  const clearInput = () => {
    setFileResult(null);
    setRawText('');
    setStep('input');
    setReviewedEntries([]);
    setFixingIdx(null);
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleVerifyCards = async (e) => {
    e?.preventDefault();
    if (parsed.entries.length === 0) {
      setError('Upload a .txt, .csv, or .xlsx file or paste a list first.');
      return;
    }
    setLoading(true);
    setError('');
    setHoverPreview(null);
    try {
      const { resolvedEntries, updatedCache } = await hydrateImportedEntries(
        parsed.entries,
        scryfallCache
      );
      setResolvedCache(updatedCache);
      setReviewedEntries(resolvedEntries);
      setStep('review');
    } catch {
      setError('Could not verify cards right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleApplyFixCard = (idx, cardObj) => {
    if (!cardObj) return;
    setReviewedEntries((prev) =>
      prev.map((row, i) =>
        i === idx
          ? {
              ...row,
              name: cardObj.name,
              set: cardObj.set || row.set,
              collectorNumber: cardObj.collectorNumber || row.collectorNumber,
              _card: cardObj,
              _suggestion: null,
              _autocomplete: null,
              _status: 'fixed',
            }
          : row
      )
    );
    setResolvedCache((prev) => ({ ...prev, [cardObj.name]: cardObj }));
    setFixingIdx(null);
    setFixQuery('');
    setFixResults([]);
  };

  const handleAcceptAllSuggestions = () => {
    setReviewedEntries((prev) =>
      prev.map((row) =>
        row._status === 'fuzzy' && row._suggestion
          ? {
              ...row,
              name: row._suggestion.name,
              set: row._suggestion.set || row.set,
              collectorNumber: row._suggestion.collectorNumber || row.collectorNumber,
              _card: row._suggestion,
              _suggestion: null,
              _status: 'fixed',
            }
          : row
      )
    );
  };

  const handleRemoveReviewRow = (idx) => {
    setReviewedEntries((prev) => prev.filter((_, i) => i !== idx));
    setFixingIdx((cur) => {
      if (cur === null) return null;
      if (cur === idx) return null;
      return cur > idx ? cur - 1 : cur;
    });
    hideHover();
  };

  const handleUpdateReviewRow = (idx, patch) => {
    setReviewedEntries((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  };

  const handleCommitImport = () => {
    const entriesToSave = reviewedEntries.filter((e) => e.name?.trim());
    if (entriesToSave.length === 0) {
      setError('No cards left to import.');
      return;
    }

    const nextCache = { ...resolvedCache };
    for (const e of entriesToSave) {
      if (e._card?.imageNormal) nextCache[e._card.name] = e._card;
    }
    const cardsToCache = Object.values(nextCache).filter((v) => v?.imageNormal);
    if (cardsToCache.length) onCacheCards?.(cardsToCache);

    if (target === 'collection') {
      onImportCollection?.(entriesToSave);
    } else {
      onImportDeck?.({
        mode: deckMode,
        targetDeckId,
        name: deckName.trim(),
        format: deckFormat,
        folder: deckFolder,
        entries: entriesToSave,
        updatedCache: nextCache,
      });
    }

    clearInput();
    setDeckName('');
    onClose();
  };

  const handleExport = (format) => {
    if (target === 'collection') {
      const label =
        collectionScope === 'filtered' && exportLabel ? exportLabel : 'collection';
      const filename = exportCollectionAs(format, activeCollectionExport, getCard, label);
      onNotify?.(`Exported ${activeCollectionExport.length} entries to ${filename}`);
    } else if (selectedExportDeck) {
      const filename = exportDeckAs(format, selectedExportDeck, getCard);
      onNotify?.(`Exported "${selectedExportDeck.name}" to ${filename}`);
    }
  };

  const handleCopyDeckText = () => {
    if (!selectedExportDeck) return;
    navigator.clipboard?.writeText(formatDecklistText(selectedExportDeck));
    setCopied(true);
    onNotify?.(`Copied "${selectedExportDeck.name}" decklist`);
    setTimeout(() => setCopied(false), 1800);
  };

  const modalNode = (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[3px]"
      onClick={() => {
        hideHover();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`${target === 'deck' ? 'Deck' : 'Collection'} Import and Export`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden"
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-[var(--line)]">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[19px] font-semibold tracking-[-0.02em]">
                {target === 'deck' ? 'Deck Import / Export' : 'Collection Import / Export'}
              </h2>
              <span className="font-mono-num text-[10px] uppercase tracking-[0.08em] px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
                TXT · CSV · XLSX
              </span>
            </div>
            <p className="text-[12.5px] text-[var(--ink-muted)] mt-0.5">
              {tab === 'import' && step === 'review'
                ? 'Hover any card for a snapshot. Fix fuzzy or unmatched names before importing.'
                : target === 'deck'
                ? 'Import from Moxfield, Archidekt, Arena, CSV, or Excel spreadsheets.'
                : 'Bulk import or back up your vault using ManaBox, Dragon Shield, CSV, TXT, or Excel.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              hideHover();
              onClose();
            }}
            className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-6 pt-3.5 pb-1 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5 text-[12.5px]">
            <button
              type="button"
              onClick={() => {
                setTab('import');
                hideHover();
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full font-medium transition-all cursor-pointer ${
                tab === 'import'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              Import
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('export');
                hideHover();
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full font-medium transition-all cursor-pointer ${
                tab === 'export'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>
          </div>

          {tab === 'import' && step === 'input' && (
            <button
              type="button"
              onClick={() => {
                const fn = downloadImportTemplate(target);
                onNotify?.(`Downloaded template ${fn}`);
              }}
              className="text-[11.5px] text-[var(--ink-muted)] hover:text-[var(--ink)] underline cursor-pointer"
            >
              Download .xlsx template
            </button>
          )}
          {tab === 'import' && step === 'review' && (
            <button
              type="button"
              onClick={() => {
                setStep('input');
                setFixingIdx(null);
                hideHover();
              }}
              className="inline-flex items-center gap-1 text-[12px] text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to input
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {tab === 'import' && step === 'input' ? (
            <form id="sigil-import-form" onSubmit={handleVerifyCards} className="space-y-4">
              {/* Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`rounded-xl border border-dashed px-4 py-5 text-center transition-colors cursor-pointer ${
                  dragActive
                    ? 'border-[var(--ink)] bg-[var(--accent-soft)]'
                    : 'border-[var(--line-strong)] bg-[var(--bg)]/55 hover:bg-[var(--surface-subtle)]/70'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.csv,.tsv,.xlsx,.xls,.ods"
                  className="hidden"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
                {fileResult ? (
                  <div className="flex items-center justify-center gap-3">
                    <FileSpreadsheet className="w-5 h-5 text-[var(--ink)] shrink-0" />
                    <div className="text-left min-w-0">
                      <div className="text-[13px] font-medium text-[var(--ink)] truncate max-w-[340px]">
                        {fileResult.filename}
                      </div>
                      <div className="text-[11.5px] text-[var(--ink-muted)] font-mono-num">
                        {fileResult.formatDetected} · {totalEntries} unique · {totalCopies} copies
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        clearInput();
                      }}
                      className="p-1.5 rounded-full hover:bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
                      title="Remove file"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[var(--surface)] border border-[var(--line)] mb-1">
                      <Upload className="w-4 h-4 text-[var(--ink)]" />
                    </div>
                    <div className="text-[13px] font-medium text-[var(--ink)]">
                      Drop a <span className="font-mono-num">.txt</span>,{' '}
                      <span className="font-mono-num">.csv</span>, or{' '}
                      <span className="font-mono-num">.xlsx</span> file — or click to browse
                    </div>
                    <div className="text-[11.5px] text-[var(--ink-muted)]">
                      Supports Excel workbooks (.xlsx / .xls), spreadsheets, and plain text lists
                    </div>
                  </div>
                )}
              </div>

              {/* Paste Box */}
              {!fileResult && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11.5px] text-[var(--ink-secondary)]">
                      Or paste plain text / CSV directly
                    </label>
                    <button
                      type="button"
                      onClick={() => setRawText(getSampleText(target))}
                      className="text-[11.5px] text-[var(--ink-muted)] hover:text-[var(--ink)] underline cursor-pointer"
                    >
                      Load sample
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={rawText}
                    onChange={(e) => {
                      setRawText(e.target.value);
                      setError('');
                    }}
                    placeholder={
                      target === 'deck'
                        ? `Commander\n1 Atraxa, Grand Unifier\n\nDeck\n1 Sol Ring (CMM) 410\n4 Lightning Bolt`
                        : `Name,Qty,Set,Collector Number,Finish,Condition,Binder\nSol Ring,2,CMM,410,Non-Foil,NM,Staples\n1 Rhystic Study (WOT) 62 *F*`
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] font-mono-num text-[12px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/20"
                  />
                </div>
              )}

              {/* Destination Options */}
              {target === 'collection' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/50">
                  <div>
                    <label className="block text-[11px] text-[var(--ink-secondary)] mb-1">
                      Default Binder
                    </label>
                    <select
                      value={defaultBinder}
                      onChange={(e) => setDefaultBinder(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px] cursor-pointer"
                    >
                      {binders.map((b) => (
                        <option key={b.id || b.name} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--ink-secondary)] mb-1">
                      Default Condition
                    </label>
                    <select
                      value={defaultCondition}
                      onChange={(e) => setDefaultCondition(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px] font-mono-num cursor-pointer"
                    >
                      {['NM', 'LP', 'MP', 'HP'].map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="flex items-center gap-2 text-[12px] text-[var(--ink-secondary)] pt-4 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={useFileBinder}
                      onChange={(e) => setUseFileBinder(e.target.checked)}
                      className="w-3.5 h-3.5 accent-[var(--ink)] cursor-pointer"
                    />
                    Keep binder column from file
                  </label>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/50 space-y-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDeckMode('new')}
                      className={`px-3 py-1 rounded-full text-[12px] font-medium border cursor-pointer transition-colors ${
                        deckMode === 'new'
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                          : 'bg-[var(--surface)] border-[var(--line-strong)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      New Deck
                    </button>
                    {decks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setDeckMode('existing')}
                        className={`px-3 py-1 rounded-full text-[12px] font-medium border cursor-pointer transition-colors ${
                          deckMode === 'existing'
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                            : 'bg-[var(--surface)] border-[var(--line-strong)] text-[var(--ink-secondary)]'
                        }`}
                      >
                        Merge into Existing Deck
                      </button>
                    )}
                  </div>

                  {deckMode === 'new' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] text-[var(--ink-secondary)] mb-1">
                          Deck Name
                        </label>
                        <input
                          value={deckName}
                          onChange={(e) => setDeckName(e.target.value)}
                          placeholder="Optional name"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--ink-secondary)] mb-1">
                          Format
                        </label>
                        <select
                          value={deckFormat}
                          onChange={(e) => setDeckFormat(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px] cursor-pointer"
                        >
                          <option value="Commander">Commander</option>
                          <option value="Modern">Modern</option>
                          <option value="Standard">Standard</option>
                          <option value="Pioneer">Pioneer</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--ink-secondary)] mb-1">
                          Folder
                        </label>
                        <select
                          value={deckFolder}
                          onChange={(e) => setDeckFolder(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px] cursor-pointer"
                        >
                          <option value="Brewing">Brewing</option>
                          <option value="Casual">Casual</option>
                          <option value="Competitive">Competitive</option>
                          <option value="Favorites">Favorites</option>
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] text-[var(--ink-secondary)] mb-1">
                        Destination Deck
                      </label>
                      <select
                        value={targetDeckId}
                        onChange={(e) => setTargetDeckId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px] cursor-pointer"
                      >
                        {decks.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} ({d.format})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* Quick Input Preview Table with Hover Card Snapshots */}
              {totalEntries > 0 && (
                <div className="rounded-xl border border-[var(--line)] overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-[var(--surface-subtle)]/65 border-b border-[var(--line)] text-[11.5px]">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--ink)]">Detected Cards</span>
                      <span className="font-mono-num px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--line)] text-[10px]">
                        {parsed.formatDetected}
                      </span>
                      <span className="text-[11px] text-[var(--ink-muted)] hidden sm:inline">
                        Hover a row for snapshot
                      </span>
                    </div>
                    <div className="font-mono-num text-[var(--ink-secondary)] flex items-center gap-2">
                      <span>{totalEntries} rows</span>
                      <span>·</span>
                      <span className="text-[var(--ink)] font-medium">{totalCopies} copies</span>
                      {foilCopies > 0 && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <Sparkles className="w-3 h-3" />
                            {foilCopies} foil
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="max-h-[190px] overflow-auto">
                    <table className="w-full text-left border-collapse text-[12px]">
                      <thead>
                        <tr className="border-b border-[var(--line)] text-[10px] font-mono-num uppercase tracking-[0.06em] text-[var(--ink-muted)] bg-[var(--surface)]">
                          <th className="py-1.5 pl-3 pr-2 font-medium w-12">Qty</th>
                          <th className="py-1.5 px-2 font-medium">Card Name</th>
                          <th className="py-1.5 px-2 font-medium">Print</th>
                          {target === 'collection' ? (
                            <>
                              <th className="py-1.5 px-2 font-medium">Finish</th>
                              <th className="py-1.5 px-2 font-medium">Cond.</th>
                              <th className="py-1.5 pr-3 pl-2 font-medium">Binder</th>
                            </>
                          ) : (
                            <th className="py-1.5 pr-3 pl-2 font-medium">Board</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)]">
                        {parsed.entries.slice(0, 10).map((row, idx) => (
                          <tr
                            key={`${row.name}-${idx}`}
                            onMouseEnter={(e) => showHover(e, row)}
                            onMouseMove={moveHover}
                            onMouseLeave={hideHover}
                            className="hover:bg-[var(--surface-subtle)]/55 transition-colors"
                          >
                            <td className="py-1.5 pl-3 pr-2 font-mono-num font-medium">{row.qty}×</td>
                            <td className="py-1.5 px-2 font-medium text-[var(--ink)] truncate max-w-[200px]">
                              {row.name}
                            </td>
                            <td className="py-1.5 px-2 font-mono-num text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
                              {row.set ? `${row.set}${row.collectorNumber ? ` #${row.collectorNumber}` : ''}` : '—'}
                            </td>
                            {target === 'collection' ? (
                              <>
                                <td className="py-1.5 px-2 text-[11px] whitespace-nowrap">
                                  {row.foil ? 'Foil' : 'Regular'}
                                </td>
                                <td className="py-1.5 px-2 font-mono-num text-[11px]">
                                  {row.condition}
                                </td>
                                <td className="py-1.5 pr-3 pl-2 text-[11px] text-[var(--ink-secondary)] truncate max-w-[110px]">
                                  {row.binder}
                                </td>
                              </>
                            ) : (
                              <td className="py-1.5 pr-3 pl-2 text-[11px] capitalize text-[var(--ink-secondary)]">
                                {row.board}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {totalEntries > 10 && (
                    <div className="px-3.5 py-1.5 border-t border-[var(--line)] text-[11px] text-[var(--ink-muted)] bg-[var(--surface-subtle)]/40">
                      + {totalEntries - 10} more {totalEntries - 10 === 1 ? 'row' : 'rows'} — click Verify & Review to check every card
                    </div>
                  )}
                </div>
              )}

              {parsed.warnings?.length > 0 && (
                <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-[var(--warning-soft)] text-[var(--warning)] text-[11.5px]">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {parsed.warnings[0]}
                    {parsed.warnings.length > 1 ? ` (+${parsed.warnings.length - 1} more)` : ''}
                  </span>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-[var(--danger-soft)] text-[var(--danger)] text-[12px]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
            </form>
          ) : tab === 'import' && step === 'review' ? (
            /* STEP 2: REVIEW & FIX UNMATCHED CARDS */
            <div className="space-y-3">
              {/* Summary Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60">
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-mono-num">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--positive-soft)] text-[var(--positive)]">
                    <CheckCircle2 className="w-3 h-3" />
                    {matchedCount} matched
                  </span>
                  {fuzzyCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--warning-soft)] text-[var(--warning)]">
                      <AlertTriangle className="w-3 h-3" />
                      {fuzzyCount} close match{fuzzyCount > 1 ? 'es' : ''}
                    </span>
                  )}
                  {unmatchedCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--danger-soft)] text-[var(--danger)]">
                      <AlertCircle className="w-3 h-3" />
                      {unmatchedCount} not found
                    </span>
                  )}
                </div>
                {fuzzyCount > 0 && (
                  <button
                    type="button"
                    onClick={handleAcceptAllSuggestions}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[11.5px] font-medium hover:opacity-90 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    Accept all {fuzzyCount} suggestion{fuzzyCount > 1 ? 's' : ''}
                  </button>
                )}
              </div>

              {/* Editable Review List */}
              <div className="rounded-xl border border-[var(--line)] overflow-hidden divide-y divide-[var(--line)]">
                {reviewedEntries.map((row, idx) => {
                  const isFixing = fixingIdx === idx;
                  const thumbCard = row._card || row._suggestion || { name: row.name };
                  const hasIssue = row._status === 'fuzzy' || row._status === 'unmatched';
                  return (
                    <div
                      key={`${row.name}-${idx}`}
                      className={`px-3.5 py-2.5 space-y-2 transition-colors ${
                        row._status === 'unmatched'
                          ? 'bg-[var(--danger-soft)]/35'
                          : row._status === 'fuzzy'
                          ? 'bg-[var(--warning-soft)]/30'
                          : 'hover:bg-[var(--surface-subtle)]/45'
                      }`}
                    >
                      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                        {/* Card snapshot thumb + name */}
                        <div
                          className="flex items-center gap-2.5 min-w-0 flex-1"
                          onMouseEnter={(e) => showHover(e, row)}
                          onMouseMove={moveHover}
                          onMouseLeave={hideHover}
                        >
                          <div className="w-8 h-11 rounded-[4px] overflow-hidden border border-[var(--line)] shrink-0 bg-[var(--bg)]">
                            <CardArtwork card={thumbCard} variant="thumb" foil={row.foil} className="w-full h-full" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[13px] font-medium text-[var(--ink)] truncate max-w-[240px]">
                                {row.name}
                              </span>
                              {row._status === 'exact' && (
                                <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-[var(--positive-soft)] text-[var(--positive)]">
                                  Exact print
                                </span>
                              )}
                              {row._status === 'matched' && (
                                <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-[var(--positive-soft)] text-[var(--positive)]">
                                  Matched
                                </span>
                              )}
                              {row._status === 'fixed' && (
                                <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--ink)]">
                                  Fixed
                                </span>
                              )}
                              {row._status === 'fuzzy' && (
                                <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-[var(--warning-soft)] text-[var(--warning)]">
                                  Check match
                                </span>
                              )}
                              {row._status === 'unmatched' && (
                                <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-[var(--danger-soft)] text-[var(--danger)]">
                                  Not found
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono-num text-[var(--ink-muted)] truncate">
                              {row._card?.set
                                ? `${row._card.set} #${row._card.collectorNumber || ''}`
                                : row.set
                                ? `${row.set}${row.collectorNumber ? ` #${row.collectorNumber}` : ''}`
                                : row._card?.typeLine || 'Unverified printing'}
                              {target === 'deck' ? ` · ${row.board}` : ` · ${row.foil ? 'Foil' : 'Regular'} · ${row.condition}`}
                            </div>
                          </div>
                        </div>

                        {/* Qty + Actions */}
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            min={1}
                            max={99}
                            value={row.qty}
                            onChange={(e) =>
                              handleUpdateReviewRow(idx, {
                                qty: Math.max(1, parseInt(e.target.value, 10) || 1),
                              })
                            }
                            className="w-12 px-1.5 py-1 rounded-md bg-[var(--surface)] border border-[var(--line-strong)] font-mono-num text-[11.5px] text-center"
                            title="Quantity"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (isFixing) {
                                setFixingIdx(null);
                              } else {
                                setFixingIdx(idx);
                                setFixQuery(row._suggestion?.name || row.name);
                              }
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-medium border cursor-pointer transition-colors ${
                              hasIssue
                                ? 'bg-[var(--surface)] border-[var(--ink)] text-[var(--ink)] hover:bg-[var(--surface-subtle)]'
                                : 'border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)]'
                            }`}
                          >
                            <Search className="w-3 h-3" />
                            {isFixing ? 'Close' : 'Fix / Swap'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveReviewRow(idx)}
                            className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                            title="Remove card"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* One-click Fuzzy Suggestion */}
                      {row._status === 'fuzzy' && row._suggestion && !isFixing && (
                        <div className="flex flex-wrap items-center justify-between gap-2 ml-10 px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12px]">
                          <span
                            className="text-[var(--ink-secondary)]"
                            onMouseEnter={(e) =>
                              showHover(e, {
                                ...row,
                                _card: row._suggestion,
                                name: row._suggestion.name,
                              })
                            }
                            onMouseMove={moveHover}
                            onMouseLeave={hideHover}
                          >
                            Did you mean{' '}
                            <strong className="text-[var(--ink)]">{row._suggestion.name}</strong>
                            {row._suggestion.set && (
                              <span className="font-mono-num text-[11px] text-[var(--ink-muted)] ml-1">
                                ({row._suggestion.set})
                              </span>
                            )}
                            ?
                          </span>
                          <button
                            type="button"
                            onClick={() => handleApplyFixCard(idx, row._suggestion)}
                            className="px-2.5 py-1 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] font-medium hover:opacity-90 cursor-pointer"
                          >
                            Use match
                          </button>
                        </div>
                      )}

                      {/* Inline Autocomplete Chips */}
                      {row._status === 'unmatched' && row._autocomplete?.length > 0 && !isFixing && (
                        <div className="flex flex-wrap items-center gap-1.5 ml-10 text-[11px]">
                          <span className="text-[var(--ink-muted)]">Try:</span>
                          {row._autocomplete.map((cand) => (
                            <button
                              key={cand}
                              type="button"
                              onClick={() => {
                                setFixingIdx(idx);
                                setFixQuery(cand);
                              }}
                              className="px-2 py-0.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] hover:border-[var(--ink)] text-[var(--ink)] cursor-pointer"
                            >
                              {cand}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Inline Search Picker to Fix Card */}
                      {isFixing && (
                        <div className="ml-10 p-2.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] space-y-2">
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              autoFocus
                              value={fixQuery}
                              onChange={(e) => setFixQuery(e.target.value)}
                              placeholder="Search Scryfall for the exact card name…"
                              className="w-full pl-8 pr-8 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/20"
                            />
                            {fixLoading && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--ink-muted)] absolute right-3 top-1/2 -translate-y-1/2" />
                            )}
                          </div>
                          {fixResults.length > 0 ? (
                            <div className="max-h-[168px] overflow-y-auto divide-y divide-[var(--line)]">
                              {fixResults.map((cand) => (
                                <button
                                  type="button"
                                  key={`${cand.name}-${cand.set}-${cand.collectorNumber}`}
                                  onClick={() => handleApplyFixCard(idx, cand)}
                                  onMouseEnter={(e) =>
                                    showHover(e, { _card: cand, name: cand.name, foil: row.foil })
                                  }
                                  onMouseMove={moveHover}
                                  onMouseLeave={hideHover}
                                  className="w-full flex items-center justify-between gap-2 px-2 py-1.5 hover:bg-[var(--surface-subtle)] text-left cursor-pointer"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <div className="w-6 h-8 rounded-[3px] overflow-hidden border border-[var(--line)] shrink-0">
                                      <CardArtwork card={cand} variant="thumb" className="w-full h-full" />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-[12px] font-medium text-[var(--ink)] truncate">
                                        {cand.name}
                                      </div>
                                      <div className="text-[10.5px] font-mono-num text-[var(--ink-muted)] truncate">
                                        {cand.set} #{cand.collectorNumber} · {cand.typeLine}
                                      </div>
                                    </div>
                                  </div>
                                  <span className="text-[11px] font-medium text-[var(--ink)] shrink-0">
                                    Select
                                  </span>
                                </button>
                              ))}
                            </div>
                          ) : (
                            !fixLoading &&
                            fixQuery.trim().length >= 2 && (
                              <div className="text-[11.5px] text-[var(--ink-muted)] px-1 py-1">
                                No matching cards found on Scryfall.
                              </div>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {error && (
                <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-[var(--danger-soft)] text-[var(--danger)] text-[12px]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
            </div>
          ) : (
            /* EXPORT TAB */
            <div className="space-y-4">
              {target === 'collection' ? (
                <div className="p-4 rounded-xl border border-[var(--line)] bg-[var(--bg)]/55 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[13.5px] font-semibold text-[var(--ink)]">
                        Export Scope
                      </div>
                      <div className="text-[12px] text-[var(--ink-muted)] font-mono-num">
                        {activeCollectionExport.length} entries · {collectionExportCopies} total copies
                      </div>
                    </div>
                    {exportEntries && exportEntries.length !== collection.length && (
                      <div className="inline-flex rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5 text-[11.5px]">
                        <button
                          type="button"
                          onClick={() => setCollectionScope('filtered')}
                          className={`px-3 py-1 rounded-full font-medium cursor-pointer ${
                            collectionScope === 'filtered'
                              ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                              : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          Current View ({exportEntries.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setCollectionScope('all')}
                          className={`px-3 py-1 rounded-full font-medium cursor-pointer ${
                            collectionScope === 'all'
                              ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                              : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          Full Vault ({collection.length})
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl border border-[var(--line)] bg-[var(--bg)]/55 space-y-2">
                  <label className="block text-[11.5px] font-medium text-[var(--ink-secondary)]">
                    Select Deck to Export
                  </label>
                  <select
                    value={exportDeckId}
                    onChange={(e) => setExportDeckId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[13px] cursor-pointer"
                  >
                    {decks.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.format} · {d.cards.reduce((s, c) => s + c.qty, 0)} cards)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => handleExport('xlsx')}
                  className="group p-4 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] hover:border-[var(--ink)] transition-all text-left space-y-2 cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-lg bg-[var(--surface-subtle)] flex items-center justify-center group-hover:scale-105 transition-transform">
                    <FileSpreadsheet className="w-4.5 h-4.5 text-[var(--ink)]" />
                  </div>
                  <div>
                    <div className="text-[13.5px] font-semibold text-[var(--ink)]">
                      Excel (.xlsx)
                    </div>
                    <div className="text-[11.5px] text-[var(--ink-muted)] mt-0.5 leading-snug">
                      Formatted workbook with auto-sized columns & numeric prices.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleExport('csv')}
                  className="group p-4 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] hover:border-[var(--ink)] transition-all text-left space-y-2 cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-lg bg-[var(--surface-subtle)] flex items-center justify-center group-hover:scale-105 transition-transform">
                    <FileCode2 className="w-4.5 h-4.5 text-[var(--ink)]" />
                  </div>
                  <div>
                    <div className="text-[13.5px] font-semibold text-[var(--ink)]">
                      CSV (.csv)
                    </div>
                    <div className="text-[11.5px] text-[var(--ink-muted)] mt-0.5 leading-snug">
                      Universal spreadsheet format for Google Sheets & trackers.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleExport('txt')}
                  className="group p-4 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] hover:border-[var(--ink)] transition-all text-left space-y-2 cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-lg bg-[var(--surface-subtle)] flex items-center justify-center group-hover:scale-105 transition-transform">
                    <FileText className="w-4.5 h-4.5 text-[var(--ink)]" />
                  </div>
                  <div>
                    <div className="text-[13.5px] font-semibold text-[var(--ink)]">
                      Plain Text (.txt)
                    </div>
                    <div className="text-[11.5px] text-[var(--ink-muted)] mt-0.5 leading-snug">
                      {target === 'deck'
                        ? 'Arena, MTGO, Moxfield, and Archidekt decklist format.'
                        : 'Portable qty + name + set # collector list (*F* for foils).'}
                    </div>
                  </div>
                </button>
              </div>

              {target === 'deck' && selectedExportDeck && (
                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={handleCopyDeckText}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-[var(--positive)]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copied ? 'Copied Plain Text' : 'Copy Plain Text to Clipboard'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-3.5 border-t border-[var(--line)] bg-[var(--bg)]/45">
          <div className="text-[11.5px] text-[var(--ink-muted)]">
            {tab === 'export'
              ? 'All exports run locally in your browser.'
              : step === 'review'
              ? fuzzyCount + unmatchedCount > 0
                ? `${fuzzyCount + unmatchedCount} item${fuzzyCount + unmatchedCount > 1 ? 's need' : ' needs'} attention before importing.`
                : 'Every card matched cleanly — ready to import!'
              : 'Verify cards first to catch typos and preview snapshots.'}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                hideHover();
                onClose();
              }}
              className="px-4 py-2 rounded-full text-[13px] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              {tab === 'export' ? 'Done' : 'Cancel'}
            </button>
            {tab === 'import' && step === 'input' && (
              <button
                type="submit"
                form="sigil-import-form"
                disabled={loading || totalEntries === 0}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:opacity-90 disabled:opacity-45 cursor-pointer"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                {loading
                  ? 'Checking Scryfall…'
                  : `Verify & Review ${totalCopies || ''}`}
              </button>
            )}
            {tab === 'import' && step === 'review' && (
              <button
                type="button"
                onClick={handleCommitImport}
                disabled={totalEntries === 0}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:opacity-90 disabled:opacity-45 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Import {totalCopies} {totalCopies === 1 ? 'Card' : 'Cards'}
              </button>
            )}
          </div>
        </div>
      </div>

      <CardHoverPreview preview={hoverPreview} />
    </div>
  );

  return createPortal(modalNode, document.body);
}
