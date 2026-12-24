import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Check, Mail, Download, Upload, CloudUpload, CloudDownload, LogOut, Flame } from 'lucide-react';

function GoogleGMark() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

export function AccountModal({
  open,
  accounts = [],
  activeAccount,
  deviceId,
  firebaseConfig,
  firebaseEnvConfigured = false,
  firebaseUser,
  firebaseBusy = false,
  onConfigureFirebase,
  onDisconnectFirebase,
  onGoogleSignIn,
  onEmailSignIn,
  onCloudSignOut,
  onDeleteCloudAccount,
  onPushCloud,
  onPullCloud,
  onClose,
  onSwitchAccount,
  onCreateAccount,
  onRenameAccount,
  onExportVault,
  onRestoreVault,
  onNotify,
}) {
  const fileInputRef = React.useRef(null);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [editingName, setEditingName] = useState(activeAccount?.name || '');
  const [showFbSetup, setShowFbSetup] = useState(false);
  const [fbJsonInput, setFbJsonInput] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPass, setAuthPass] = useState('');
  const [createEmailMode, setCreateEmailMode] = useState(false);
  const [confirmDeleteCloud, setConfirmDeleteCloud] = useState(false);
  const [fbError, setFbError] = useState('');

  React.useEffect(() => {
    if (open && activeAccount) {
      setEditingName(activeAccount.name);
      setNewName('');
      setNewEmail('');
    }
  }, [open, activeAccount?.id]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSaveFbConfig = (e) => {
    e.preventDefault();
    setFbError('');
    try {
      const parsed = JSON.parse(fbJsonInput);
      onConfigureFirebase?.(parsed);
      setFbJsonInput('');
      setShowFbSetup(false);
    } catch (err) {
      setFbError(err?.message || 'Paste a valid Firebase web app JSON object with apiKey & projectId.');
    }
  };

  const handleEmailAuth = async (e) => {
    e.preventDefault();
    setFbError('');
    if (!authEmail.trim() || authPass.length < 6) {
      setFbError('Enter a valid email and password (6+ characters).');
      return;
    }
    try {
      await onEmailSignIn?.(authEmail.trim(), authPass, createEmailMode);
      setAuthPass('');
    } catch (err) {
      setFbError(err?.message || 'Email authentication failed.');
    }
  };

  const handleCreate = (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onCreateAccount({ name: newName.trim(), email: newEmail.trim(), provider: 'local' });
    setNewName('');
    setNewEmail('');
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Accounts"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal w-full max-w-lg max-h-[88vh] flex flex-col rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] overflow-hidden"
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        <div className="px-6 pt-5 pb-4 border-b border-[var(--line)] flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[19px] font-semibold tracking-[-0.02em]">Accounts & Device Vault</h2>
            <p className="text-[12px] text-[var(--ink-muted)] mt-0.5 font-mono-num">
              Device ID: {deviceId} · Isolated local storage
            </p>
          </div>
          <button onClick={onClose} aria-label="Close accounts" className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {/* Active Account */}
          <div className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/55 space-y-2.5">
            <div className="text-[11px] font-mono-num uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              Active Local Profile
            </div>
            <div className="flex items-center gap-2.5">
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-white text-[14px] font-semibold shrink-0"
                style={{ backgroundColor: activeAccount?.avatarColor || '#6366f1' }}
              >
                {(activeAccount?.name || 'P').slice(0, 1).toUpperCase()}
              </div>
              <input
                value={editingName}
                onChange={(e) => setEditingName(e.target.value)}
                className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[13px]"
              />
              <button
                type="button"
                disabled={!editingName.trim()}
                onClick={() => {
                  const clean = editingName.trim();
                  if (!clean) return;
                  onRenameAccount(activeAccount.id, clean);
                  onNotify?.(`Updated profile name to "${clean}"`);
                }}
                className="px-3 py-1.5 rounded-lg border border-[var(--line-strong)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] disabled:opacity-45 cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>

          {/* Switch Local Accounts */}
          <div className="space-y-2">
            <div className="text-[11px] font-mono-num uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              Local Accounts on This Device ({accounts.length})
            </div>
            <div className="space-y-1.5">
              {accounts.map((acct) => {
                const active = acct.id === activeAccount?.id;
                return (
                  <button
                    key={acct.id}
                    type="button"
                    onClick={() => {
                      if (!active) {
                        onSwitchAccount(acct.id);
                        onClose();
                      }
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--ink)] bg-[var(--accent-soft)]'
                        : 'border-[var(--line)] hover:border-[var(--line-strong)] bg-[var(--surface)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[12px] font-semibold shrink-0"
                        style={{ backgroundColor: acct.avatarColor || '#6366f1' }}
                      >
                        {(acct.name || 'P').slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium truncate">{acct.name}</div>
                        <div className="text-[10.5px] font-mono-num text-[var(--ink-muted)] truncate">
                          {acct.email || 'Local vault'} · created {acct.createdAt}
                        </div>
                      </div>
                    </div>
                    {active && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] font-mono-num text-[10px]">
                        <Check className="w-3 h-3" />
                        Active
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Create Independent Local Account */}
          <form onSubmit={handleCreate} className="space-y-2.5 pt-3 border-t border-[var(--line)]">
            <div className="text-[11px] font-mono-num uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              Create Independent Local Account
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Display name (e.g. Alex)"
                className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[13px]"
              />
              <input
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Email (optional)"
                type="email"
                className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[13px]"
              />
            </div>
            <button
              type="submit"
              disabled={!newName.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium hover:opacity-90 disabled:opacity-45 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Separate Vault & Switch
            </button>
          </form>

          {/* Portable Full-Vault Backup & Restore (JSON + IndexedDB Mirror) */}
          <div className="space-y-2.5 pt-3 border-t border-[var(--line)]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono-num uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Vault Backup & Transfer
              </span>
              <span className="text-[10px] font-mono-num text-[var(--positive)]">
                IndexedDB mirrored
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onExportVault?.()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--line-strong)] bg-[var(--bg)]/50 text-[12px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Export Backup (.json)
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--line-strong)] bg-[var(--bg)]/50 text-[12px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                Restore (.json)
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  try {
                    const text = await file.text();
                    onRestoreVault?.(text);
                  } catch {
                    onNotify?.('Failed reading backup file.');
                  }
                }}
              />
            </div>
            <p className="text-[11px] text-[var(--ink-muted)] leading-snug">
              Exports your collection, binders, decks, wishlist, and custom printings so you can move safely between devices.
            </p>
          </div>

          {/* Firebase Spark Free-Tier Cloud Auth & Firestore Sync */}
          <div className="space-y-2.5 pt-3 border-t border-[var(--line)]">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-num uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <Flame className="w-3 h-3 text-[#d8a962]" />
                Firebase Cloud Sync
              </span>
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-mono-num px-1.5 py-0.5 rounded ${
                  firebaseUser
                    ? 'bg-[var(--positive-soft)] text-[var(--positive)]'
                    : firebaseConfig
                    ? 'bg-[#d8a962]/15 text-[#d8a962]'
                    : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)]'
                }`}
              >
                {firebaseUser
                  ? 'Connected'
                  : firebaseConfig
                  ? firebaseConfig.projectId
                  : 'Spark Free Tier'}
              </span>
            </div>

            {firebaseUser ? (
              <div className="space-y-2.5 p-3 rounded-xl border border-[var(--positive)]/35 bg-[var(--positive-soft)]/30">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {firebaseUser.photoURL ? (
                      <img
                        src={firebaseUser.photoURL}
                        alt=""
                        className="w-8 h-8 rounded-full border border-[var(--line-strong)] object-cover shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center text-[12px] font-bold shrink-0">
                        {(firebaseUser.displayName || firebaseUser.email || 'U').slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold truncate">{firebaseUser.displayName}</div>
                      <div className="text-[10.5px] font-mono-num text-[var(--ink-muted)] truncate">
                        {firebaseUser.email}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={firebaseBusy}
                    onClick={() => onCloudSignOut?.()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] text-[11px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    <LogOut className="w-3 h-3" />
                    Sign Out
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={firebaseBusy}
                    onClick={() => onPushCloud?.()}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    Push Vault to Cloud
                  </button>
                  <button
                    type="button"
                    disabled={firebaseBusy}
                    onClick={() => onPullCloud?.()}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] disabled:opacity-50 cursor-pointer"
                  >
                    <CloudDownload className="w-3.5 h-3.5" />
                    Pull Vault from Cloud
                  </button>
                </div>
                <div className="pt-2 border-t border-[var(--line)]/60 flex items-center justify-between gap-2 text-[10.5px]">
                  <div className="flex items-center gap-2 text-[var(--ink-muted)]">
                    <a href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--ink)]">Privacy</a>
                    <a href={`${import.meta.env.BASE_URL}terms.html`} target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--ink)]">Terms</a>
                  </div>
                  {confirmDeleteCloud ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={firebaseBusy}
                        onClick={async () => {
                          setFbError('');
                          try {
                            await onDeleteCloudAccount?.();
                            setConfirmDeleteCloud(false);
                          } catch (err) {
                            setFbError(err?.message || 'Could not delete account.');
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-[var(--danger)] text-white font-semibold cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCloud(false)}
                        className="text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCloud(true)}
                      className="text-[var(--ink-muted)] hover:text-[var(--danger)] underline cursor-pointer"
                    >
                      Delete cloud account
                    </button>
                  )}
                </div>
              </div>
            ) : firebaseConfig ? (
              <div className="space-y-2.5 p-3 rounded-xl border border-[var(--line)] bg-[var(--bg)]/50">
                <button
                  type="button"
                  disabled={firebaseBusy}
                  onClick={async () => {
                    setFbError('');
                    try {
                      await onGoogleSignIn?.();
                    } catch (err) {
                      setFbError(err?.message || 'Google sign-in failed.');
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-3 py-2.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px] font-semibold hover:bg-[var(--surface-subtle)] disabled:opacity-50 cursor-pointer transition-colors"
                >
                  <GoogleGMark />
                  Sign up / Sign in with Google
                </button>
                <form onSubmit={handleEmailAuth} className="space-y-2 pt-2 border-t border-[var(--line)]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <input
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      type="email"
                      placeholder="Email address"
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12px]"
                    />
                    <input
                      value={authPass}
                      onChange={(e) => setAuthPass(e.target.value)}
                      type="password"
                      placeholder="Password (6+ chars)"
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12px]"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setCreateEmailMode((v) => !v)}
                      className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)] underline cursor-pointer"
                    >
                      {createEmailMode ? 'Have an account? Sign in' : 'New user? Create account'}
                    </button>
                    <button
                      type="submit"
                      disabled={firebaseBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[11.5px] font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      <Mail className="w-3 h-3" />
                      {createEmailMode ? 'Create Account' : 'Sign In'}
                    </button>
                  </div>
                </form>
                <div className="flex items-center justify-between text-[10.5px] text-[var(--ink-muted)] pt-1 border-t border-[var(--line)]">
                  <span>Project: <strong className="font-mono-num">{firebaseConfig.projectId}</strong></span>
                  {firebaseEnvConfigured ? (
                    <span className="font-mono-num text-[var(--positive)]">Spark Free · Active</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onDisconnectFirebase?.()}
                      className="hover:text-[var(--danger)] underline cursor-pointer"
                    >
                      Disconnect Config
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setFbError('');
                    setShowFbSetup((v) => !v);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-[#d8a962]/50 bg-[#d8a962]/10 text-[12.5px] font-semibold text-[var(--ink)] hover:bg-[#d8a962]/18 cursor-pointer transition-colors"
                >
                  <GoogleGMark />
                  {showFbSetup ? 'Hide Firebase Setup' : 'Connect Firebase (Free Spark Tier)'}
                </button>
                {showFbSetup && (
                  <form onSubmit={handleSaveFbConfig} className="p-3 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 space-y-2">
                    <textarea
                      value={fbJsonInput}
                      onChange={(e) => setFbJsonInput(e.target.value)}
                      rows={4}
                      placeholder='{"apiKey":"...","authDomain":"...","projectId":"...","appId":"..."}'
                      className="w-full px-2.5 py-2 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] font-mono-num text-[11px] resize-none"
                    />
                    <button
                      type="submit"
                      className="w-full py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-semibold cursor-pointer"
                    >
                      Save Firebase Web Config
                    </button>
                    <p className="text-[10.5px] text-[var(--ink-muted)] leading-snug">
                      100% free on Firebase Spark tier (no credit card). Enables Google &amp; Email sign-in plus per-user Firestore vault sync locked to your UID via <span className="font-mono-num">firestore.rules</span>.
                    </p>
                  </form>
                )}
              </div>
            )}

            {fbError && (
              <p className="text-[11px] text-[var(--danger)] leading-snug">{fbError}</p>
            )}
            <p className="text-[11px] text-[var(--ink-muted)] leading-snug">
              Local device accounts stay completely isolated until you connect a Firebase Spark project and push/pull your vault.{' '}
              <a href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--ink)]">Privacy Policy</a>
              {' · '}
              <a href={`${import.meta.env.BASE_URL}terms.html`} target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--ink)]">Terms</a>
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
