import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  KeyRound,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  AlertCircle,
  UserCheck,
  Flame,
} from 'lucide-react';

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

export function AccountView({
  firebaseConfig,
  firebaseEnvConfigured = false,
  firebaseUser,
  firebaseBusy = false,
  cloudSyncStatus = 'idle', // 'idle' | 'syncing' | 'synced' | 'error'
  lastSyncedAt = null,
  autoCloudSync = true,
  onToggleAutoSync,
  onConfigureFirebase,
  onDisconnectFirebase,
  onGoogleSignIn,
  onEmailSignIn,
  onPasswordReset,
  onResendVerification,
  onUpdateCloudProfile,
  onCloudSignOut,
  onDeleteCloudAccount,
  onPushCloud,
  onPullCloud,
  onStartFreshVault,
  // Local vaults
  accounts = [],
  activeAccount,
  deviceId,
  onSwitchAccount,
  onCreateLocalAccount,
  onRenameLocalAccount,
  // Vault metrics & backup
  collectionCount = 0,
  casesCount = 0,
  decksCount = 0,
  atlasPoolCount = 0,
  onExportVault,
  onRestoreVault,
  onNotify,
  initialAuthTab = 'signin',
}) {
  const [authTab, setAuthTab] = useState(initialAuthTab); // 'signin' | 'signup' | 'reset'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');

  const [editDisplayName, setEditDisplayName] = useState(firebaseUser?.displayName || '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showFbSetup, setShowFbSetup] = useState(false);
  const [fbJsonInput, setFbJsonInput] = useState('');

  const [newLocalName, setNewLocalName] = useState('');
  const [editingLocalName, setEditingLocalName] = useState(activeAccount?.name || '');
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (initialAuthTab === 'signin' || initialAuthTab === 'signup' || initialAuthTab === 'reset') {
      setAuthTab(initialAuthTab);
    }
  }, [initialAuthTab]);

  useEffect(() => {
    setEditDisplayName(firebaseUser?.displayName || '');
    setConfirmDelete(false);
  }, [firebaseUser?.uid, firebaseUser?.displayName]);

  useEffect(() => {
    setEditingLocalName(activeAccount?.name || '');
  }, [activeAccount?.id, activeAccount?.name]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setAuthError('Please enter your email address.');
      return;
    }
    try {
      if (authTab === 'reset') {
        await onPasswordReset?.(cleanEmail);
        setAuthSuccess(`Password reset link sent to ${cleanEmail}. Check your inbox (and spam folder).`);
        return;
      }
      if (password.length < 6) {
        setAuthError('Password must be at least 6 characters.');
        return;
      }
      if (authTab === 'signup' && !displayNameInput.trim()) {
        setAuthError('Enter a display name for your new account.');
        return;
      }
      await onEmailSignIn?.(cleanEmail, password, authTab === 'signup', displayNameInput.trim());
      setPassword('');
      setDisplayNameInput('');
    } catch (err) {
      setAuthError(err?.message || 'Authentication failed.');
    }
  };

  const handleSaveFbConfig = (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      const parsed = JSON.parse(fbJsonInput);
      onConfigureFirebase?.(parsed);
      setFbJsonInput('');
      setShowFbSetup(false);
    } catch (err) {
      setAuthError(err?.message || 'Invalid Firebase JSON config.');
    }
  };

  const handleCreateLocal = (e) => {
    e.preventDefault();
    if (!newLocalName.trim()) return;
    onCreateLocalAccount?.({ name: newLocalName.trim(), email: '', provider: 'local' });
    setNewLocalName('');
  };

  const syncLabel =
    cloudSyncStatus === 'syncing'
      ? 'Syncing…'
      : cloudSyncStatus === 'error'
      ? 'Sync issue'
      : lastSyncedAt
      ? `Synced ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      : 'Ready to sync';

  const memberSince = firebaseUser?.creationTime
    ? new Date(firebaseUser.creationTime).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' })
    : null;

  return (
    <div className="animate-view space-y-6 pb-12 max-w-4xl">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#d8a962] mb-1">
            <Flame className="w-3.5 h-3.5" />
            Vellum Deck Studio · Identity &amp; Vault
          </div>
          <h1 className="text-[26px] sm:text-[32px] md:text-[36px] font-semibold tracking-[-0.03em] leading-[1.08]">
            Account &amp; Sync
          </h1>
          <p className="text-[14px] text-[var(--ink-secondary)] mt-1.5">
            {firebaseUser
              ? 'Manage your profile, cloud auto-sync, backups, and security.'
              : 'Sign up or log in to save your collection, cases, binders, decks, and Atlas pools across every device.'}
          </p>
        </div>
        {firebaseConfig && (
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-mono-num text-[10.5px] border ${
              firebaseUser
                ? 'border-[var(--positive)]/40 bg-[var(--positive-soft)]/50 text-[var(--positive)]'
                : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-muted)]'
            }`}
          >
            <Cloud className="w-3 h-3" />
            {firebaseUser ? syncLabel : `${firebaseConfig.projectId} · Spark Free`}
          </span>
        )}
      </div>

      {/* Vault KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Collection', value: collectionCount, sub: 'Tracked entries' },
          { label: 'Binders & Cases', value: casesCount, sub: 'Storage containers' },
          { label: 'Decks', value: decksCount, sub: 'Active builds' },
          { label: 'Atlas Pool', value: atlasPoolCount, sub: 'Shared staples' },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">{k.label}</div>
            <div className="font-mono-num text-[24px] font-semibold mt-1">{k.value}</div>
            <div className="text-[11px] text-[var(--ink-secondary)]">{k.sub}</div>
          </div>
        ))}
      </div>

      {/* === SIGNED IN: PROFILE + CLOUD SYNC === */}
      {firebaseUser ? (
        <div className="space-y-4">
          {/* Email Verification Banner (only for unverified password accounts) */}
          {!firebaseUser.emailVerified && firebaseUser.providerIds?.includes('password') && (
            <div className="rounded-2xl border border-[var(--warning)]/45 bg-[var(--warning-soft)]/40 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-[13px] text-[var(--ink)]">
                <AlertCircle className="w-4 h-4 text-[var(--warning)] shrink-0" />
                <span>
                  Please verify <strong>{firebaseUser.email}</strong> via the link we emailed you.
                </span>
              </div>
              <button
                type="button"
                disabled={firebaseBusy}
                onClick={async () => {
                  try {
                    await onResendVerification?.();
                    onNotify?.('Verification email sent — check your inbox.');
                  } catch (err) {
                    onNotify?.(err?.message || 'Could not resend verification email.');
                  }
                }}
                className="px-3 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[11.5px] font-semibold cursor-pointer"
              >
                Resend Email
              </button>
            </div>
          )}

          {/* Profile Card */}
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                {firebaseUser.photoURL ? (
                  <img
                    src={firebaseUser.photoURL}
                    alt=""
                    className="w-14 h-14 rounded-full object-cover border border-[var(--line-strong)] shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center text-[20px] font-semibold shrink-0">
                    {(firebaseUser.displayName || firebaseUser.email || 'U').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-[19px] font-semibold truncate">{firebaseUser.displayName}</h2>
                    {firebaseUser.emailVerified && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--positive-soft)] text-[var(--positive)] font-mono-num text-[10px]">
                        <ShieldCheck className="w-3 h-3" />
                        Verified
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink-muted)] font-mono-num text-[10px]">
                      {firebaseUser.providerIds?.includes('google.com') ? 'Google' : 'Email'}
                    </span>
                  </div>
                  <div className="text-[12.5px] font-mono-num text-[var(--ink-muted)] truncate mt-0.5">
                    {firebaseUser.email}{memberSince ? ` · Joined ${memberSince}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={firebaseBusy}
                onClick={() => onCloudSignOut?.()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--line-strong)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAuthError('');
                try {
                  await onUpdateCloudProfile?.({ displayName: editDisplayName });
                } catch (err) {
                  setAuthError(err?.message || 'Could not update display name.');
                }
              }}
              className="flex flex-wrap items-center gap-2 pt-4 border-t border-[var(--line)]"
            >
              <label className="text-[12px] text-[var(--ink-muted)] mr-1">Display name</label>
              <input
                value={editDisplayName}
                onChange={(e) => setEditDisplayName(e.target.value)}
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] text-[13px]"
              />
              <button
                type="submit"
                disabled={firebaseBusy || !editDisplayName.trim() || editDisplayName.trim() === firebaseUser.displayName}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-semibold disabled:opacity-40 cursor-pointer"
              >
                Save Name
              </button>
            </form>
          </section>

          {/* Cloud Sync Card */}
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-[16px] font-semibold">Cloud Firestore Sync</h3>
                <p className="text-[12px] text-[var(--ink-muted)] mt-0.5">
                  Isolated strictly to your UID (<span className="font-mono-num">{firebaseUser.uid.slice(0, 10)}…</span>). Compact payload omits Scryfall cache for fast free-tier sync.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-[12.5px] font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoCloudSync}
                  onChange={(e) => onToggleAutoSync?.(e.target.checked)}
                  className="rounded accent-[#d8a962]"
                />
                Auto-sync changes
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={firebaseBusy}
                onClick={() => onPushCloud?.()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {cloudSyncStatus === 'syncing' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CloudUpload className="w-3.5 h-3.5" />}
                Sync Now (Push)
              </button>
              <button
                type="button"
                disabled={firebaseBusy}
                onClick={() => onPullCloud?.()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--bg)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] disabled:opacity-50 cursor-pointer"
              >
                <CloudDownload className="w-3.5 h-3.5" />
                Pull From Cloud
              </button>
              <button
                type="button"
                disabled={firebaseBusy}
                onClick={() => {
                  if (!window.confirm('Clear your active vault (collection, decks, wishlist, Atlas pool, and print picks) and start fresh? Export a backup first if you want to keep it.')) return;
                  onStartFreshVault?.();
                }}
                className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line)] text-[12px] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Start Fresh Empty Vault
              </button>
            </div>
          </section>

          {/* Danger Zone: Delete Account */}
          <section className="rounded-2xl border border-[var(--danger)]/35 bg-[var(--surface)] p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold text-[var(--danger)]">Delete Cloud Account</h3>
              <p className="text-[12px] text-[var(--ink-muted)] mt-0.5">
                Permanently removes your Firebase login and synced Firestore vault. Your local browser copy remains untouched.
              </p>
            </div>
            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={firebaseBusy}
                  onClick={async () => {
                    setAuthError('');
                    try {
                      await onDeleteCloudAccount?.();
                      setConfirmDelete(false);
                    } catch (err) {
                      setAuthError(err?.message || 'Could not delete account.');
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-[var(--danger)] text-white text-[12px] font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Confirm Permanent Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-2 rounded-full border border-[var(--line-strong)] text-[12px] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="px-3.5 py-2 rounded-full border border-[var(--danger)]/50 text-[var(--danger)] text-[12px] font-medium hover:bg-[var(--danger-soft)] cursor-pointer"
              >
                Delete Account
              </button>
            )}
          </section>
        </div>
      ) : (
        /* === SIGNED OUT: AUTH PORTAL === */
        <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] p-6 space-y-5 max-w-lg">
          {!firebaseConfig ? (
            <div className="space-y-3">
              <h2 className="text-[17px] font-semibold">Connect Firebase Cloud Sync</h2>
              <p className="text-[12.5px] text-[var(--ink-secondary)]">
                Paste your Firebase Web App JSON config (100% free Spark tier) to enable Google &amp; Email sign-in.
              </p>
              <button
                type="button"
                onClick={() => setShowFbSetup((v) => !v)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-semibold cursor-pointer"
              >
                <Cloud className="w-4 h-4" />
                {showFbSetup ? 'Hide Setup' : 'Enter Firebase Config'}
              </button>
              {showFbSetup && (
                <form onSubmit={handleSaveFbConfig} className="space-y-2 pt-2">
                  <textarea
                    value={fbJsonInput}
                    onChange={(e) => setFbJsonInput(e.target.value)}
                    rows={4}
                    placeholder='{"apiKey":"...","authDomain":"...","projectId":"...","appId":"..."}'
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] font-mono-num text-[11px]"
                  />
                  <button type="submit" className="w-full py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-semibold cursor-pointer">
                    Save Config
                  </button>
                </form>
              )}
            </div>
          ) : (
            <>
              <div className="inline-flex p-1 rounded-xl border border-[var(--line)] bg-[var(--bg)] gap-1">
                {[
                  ['signin', 'Sign In'],
                  ['signup', 'Create Account'],
                  ['reset', 'Reset Password'],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setAuthTab(id);
                      setAuthError('');
                      setAuthSuccess('');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[12.5px] font-medium cursor-pointer transition-colors ${
                      authTab === id
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {authTab !== 'reset' && (
                <>
                  <button
                    type="button"
                    disabled={firebaseBusy}
                    onClick={async () => {
                      setAuthError('');
                      setAuthSuccess('');
                      try {
                        await onGoogleSignIn?.();
                      } catch (err) {
                        setAuthError(err?.message || 'Google sign-in failed.');
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl border border-[var(--line-strong)] bg-[var(--bg)] text-[13px] font-semibold hover:bg-[var(--surface-subtle)] disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    <GoogleGMark />
                    {authTab === 'signup' ? 'Sign up with Google' : 'Continue with Google'}
                  </button>
                  <div className="flex items-center gap-3 text-[11px] font-mono-num uppercase text-[var(--ink-muted)]">
                    <span className="flex-1 h-px bg-[var(--line)]" />
                    or email
                    <span className="flex-1 h-px bg-[var(--line)]" />
                  </div>
                </>
              )}

              <form onSubmit={handleAuthSubmit} className="space-y-3">
                {authTab === 'signup' && (
                  <div className="space-y-1">
                    <label className="text-[11.5px] text-[var(--ink-secondary)]">Display Name</label>
                    <input
                      value={displayNameInput}
                      onChange={(e) => setDisplayNameInput(e.target.value)}
                      placeholder="e.g. Alex Mercer"
                      autoComplete="name"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] text-[13px]"
                    />
                  </div>
                )}
                <div className="space-y-1">
                  <label className="text-[11.5px] text-[var(--ink-secondary)]">Email Address</label>
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] text-[13px]"
                  />
                </div>
                {authTab !== 'reset' && (
                  <div className="space-y-1">
                    <label className="text-[11.5px] text-[var(--ink-secondary)]">Password</label>
                    <input
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      type="password"
                      autoComplete={authTab === 'signup' ? 'new-password' : 'current-password'}
                      placeholder="At least 6 characters"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] text-[13px]"
                    />
                  </div>
                )}
                <button
                  type="submit"
                  disabled={firebaseBusy}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {authTab === 'reset' ? <KeyRound className="w-3.5 h-3.5" /> : <Mail className="w-3.5 h-3.5" />}
                  {authTab === 'signup'
                    ? 'Create Free Account'
                    : authTab === 'reset'
                    ? 'Send Reset Link'
                    : 'Sign In'}
                </button>
              </form>

              <p className="text-[11px] text-[var(--ink-muted)] leading-snug">
                By creating an account, you agree to our{' '}
                <a href={`${import.meta.env.BASE_URL}terms.html`} target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--ink)]">Terms</a>
                {' '}and{' '}
                <a href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--ink)]">Privacy Policy</a>.
                {!firebaseEnvConfigured && (
                  <>
                    {' · '}
                    <button type="button" onClick={() => onDisconnectFirebase?.()} className="underline hover:text-[var(--danger)] cursor-pointer">
                      Disconnect config
                    </button>
                  </>
                )}
              </p>
            </>
          )}
        </section>
      )}

      {authError && (
        <div className="rounded-xl border border-[var(--danger)]/45 bg-[var(--danger-soft)]/50 px-4 py-2.5 text-[12.5px] text-[var(--danger)] max-w-lg">
          {authError}
        </div>
      )}
      {authSuccess && (
        <div className="rounded-xl border border-[var(--positive)]/45 bg-[var(--positive-soft)]/50 px-4 py-2.5 text-[12.5px] text-[var(--positive)] max-w-lg inline-flex items-center gap-2">
          <UserCheck className="w-4 h-4 shrink-0" />
          {authSuccess}
        </div>
      )}

      {/* === BACKUP & TRANSFER === */}
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[14.5px] font-semibold">Portable Vault Backup</h3>
          <span className="font-mono-num text-[10px] text-[var(--positive)]">IndexedDB mirrored</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onExportVault?.()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--bg)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Backup (.json)
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--bg)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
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
      </section>

      {/* === LOCAL GUEST VAULTS (Offline / Device Testing) === */}
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-4">
        <div>
          <h3 className="text-[14.5px] font-semibold">Local Device Vaults</h3>
          <p className="text-[12px] text-[var(--ink-muted)] mt-0.5 font-mono-num">
            Device ID: {deviceId} · Isolated offline profiles
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={editingLocalName}
            onChange={(e) => setEditingLocalName(e.target.value)}
            className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px]"
          />
          <button
            type="button"
            disabled={!editingLocalName.trim()}
            onClick={() => {
              onRenameLocalAccount?.(activeAccount.id, editingLocalName.trim());
              onNotify?.(`Renamed local profile to "${editingLocalName.trim()}"`);
            }}
            className="px-3 py-1.5 rounded-lg border border-[var(--line-strong)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Rename Active
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {accounts.map((acct) => {
            const active = acct.id === activeAccount?.id;
            return (
              <button
                key={acct.id}
                type="button"
                onClick={() => !active && onSwitchAccount?.(acct.id)}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left cursor-pointer ${
                  active
                    ? 'border-[var(--ink)] bg-[var(--accent-soft)]'
                    : 'border-[var(--line)] bg-[var(--bg)]/50 hover:border-[var(--line-strong)]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[11px] font-semibold shrink-0"
                    style={{ backgroundColor: acct.avatarColor || '#6366f1' }}
                  >
                    {(acct.name || 'P').slice(0, 1).toUpperCase()}
                  </span>
                  <span className="text-[12.5px] font-medium truncate">{acct.name}</span>
                </div>
                {active && <Check className="w-3.5 h-3.5 text-[var(--ink)] shrink-0" />}
              </button>
            );
          })}
        </div>
        <form onSubmit={handleCreateLocal} className="flex flex-wrap gap-2 pt-2 border-t border-[var(--line)]">
          <input
            value={newLocalName}
            onChange={(e) => setNewLocalName(e.target.value)}
            placeholder="New local vault name (e.g. Testing)"
            className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px]"
          />
          <button
            type="submit"
            disabled={!newLocalName.trim()}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-semibold disabled:opacity-45 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Local Vault
          </button>
        </form>
      </section>
    </div>
  );
}
