import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowLeft, Check, Link2, Mail } from 'lucide-react';
import { KanopolyLogo } from './KanopolyLogo';
import {
  AVATAR_ICONS,
  buildCustomToken,
  calcNetWorth,
  calcRent,
  canBuildEvenly,
  canSellEvenly,
  countOwnedInGroup,
  fmt,
  fmtShort,
  getMortgageValue,
  getStructureLabel,
  getStructureRefund,
  getTokenById,
  getUnmortgageCost,
  GROUPS,
  hasFullGroup,
  hasGroupBuildings,
  INVESTMENTS,
  MATCH_FORMATS,
  SPACES,
  TOKEN_COLOR_THEMES,
} from '../gameData';
import type {
  DrawnCardState,
  EmailDeliveryStatus,
  HallOfFameEntry,
  LocalModeOption,
  MatchFormat,
  OnlineRoomDoc,
  Player,
  PropertyOwnership,
  SessionStats,
} from '../types';

/* ==================== REUSABLE TOKEN CUSTOMIZER ==================== */
interface TokenCustomizerProps {
  traderName: string;
  avatarId: string;
  themeId: string;
  onSelectAvatar: (id: string) => void;
  onSelectTheme: (id: string) => void;
}

const TokenCustomizer: React.FC<TokenCustomizerProps> = ({
  traderName,
  avatarId,
  themeId,
  onSelectAvatar,
  onSelectTheme,
}) => {
  const previewToken = buildCustomToken(avatarId, themeId);
  const currentAvatar = AVATAR_ICONS.find((a) => a.id === avatarId) || AVATAR_ICONS[0];
  const currentTheme = TOKEN_COLOR_THEMES.find((t) => t.id === themeId) || TOKEN_COLOR_THEMES[0];

  return (
    <div className="space-y-3.5">
      {/* Live 3D Board Token Preview */}
      <div className="p-3 rounded-xl bg-[#07131e]/85 border border-[#d4af37]/30 flex items-center gap-3.5">
        <div
          className="w-14 h-14 rounded-full flex items-center justify-center text-2xl shrink-0 border-2 shadow-lg transition-transform duration-200"
          style={{
            background: previewToken.gradient || previewToken.color,
            borderColor: previewToken.ringColor || '#ffffff',
            boxShadow: `0 6px 18px rgba(0, 0, 0, 0.55), 0 0 14px ${previewToken.color}55`,
          }}
          aria-hidden="true"
        >
          {previewToken.emoji}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-extrabold text-white truncate">
            {traderName.trim() || 'Sarkin Trade'}
          </div>
          <div className="text-xs text-[#f2d06b] font-semibold mt-0.5 truncate">
            {currentAvatar.name} · {currentTheme.name}
          </div>
          <div className="text-[11px] text-[#e7dcc5]/65 mt-0.5">
            Live board token &amp; ownership marker preview
          </div>
        </div>
      </div>

      {/* Custom Avatar Icon Picker */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-semibold text-[#f2d06b]">Avatar Icon</label>
          <span className="text-xs text-[#a5f3fc]">{currentAvatar.name}</span>
        </div>
        <div className="grid grid-cols-6 gap-1.5 sm:gap-2">
          {AVATAR_ICONS.map((icon) => {
            const active = icon.id === avatarId;
            return (
              <button
                key={icon.id}
                type="button"
                onClick={() => onSelectAvatar(icon.id)}
                title={icon.name}
                aria-label={`Select ${icon.name} avatar`}
                aria-pressed={active}
                className={`min-h-[44px] rounded-xl border-2 flex items-center justify-center text-lg transition cursor-pointer ${
                  active
                    ? 'border-[#00e5ff] bg-[#1e3a5f] shadow-md scale-[1.03]'
                    : 'border-white/15 bg-[#07131e] opacity-80 hover:opacity-100 hover:border-[#d4af37]/50'
                }`}
              >
                {icon.emoji}
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Token Color Theme Picker */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-semibold text-[#f2d06b]">Token Color Theme</label>
          <span className="text-xs text-[#a5f3fc]">{currentTheme.name}</span>
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
          {TOKEN_COLOR_THEMES.map((theme) => {
            const active = theme.id === themeId;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => onSelectTheme(theme.id)}
                title={theme.name}
                aria-label={`Select ${theme.name} color theme`}
                aria-pressed={active}
                className={`min-h-[44px] rounded-xl border-2 flex items-center justify-center transition cursor-pointer ${
                  active
                    ? 'scale-105 shadow-lg'
                    : 'opacity-85 hover:opacity-100 border-white/20'
                }`}
                style={{
                  background: theme.gradient,
                  borderColor: active ? '#ffffff' : theme.ringColor + '66',
                  boxShadow: active ? `0 0 0 2px #00e5ff, 0 4px 12px ${theme.color}66` : undefined,
                }}
              >
                {active && <Check className="w-4 h-4 text-white drop-shadow" strokeWidth={3} />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ==================== SETUP / LOBBY MODAL ==================== */
interface SetupModalProps {
  open: boolean;
  onClose?: () => void;
  canDismiss: boolean;
  localPlayerName: string;
  onLocalPlayerNameChange: (v: string) => void;
  p1AvatarId: string;
  onP1AvatarChange: (id: string) => void;
  p1ThemeId: string;
  onP1ThemeChange: (id: string) => void;
  p2PlayerName: string;
  onP2PlayerNameChange: (v: string) => void;
  p2AvatarId: string;
  onP2AvatarChange: (id: string) => void;
  p2ThemeId: string;
  onP2ThemeChange: (id: string) => void;
  localMode: LocalModeOption;
  onLocalModeChange: (v: LocalModeOption) => void;
  matchFormat: MatchFormat;
  onMatchFormatChange: (v: MatchFormat) => void;
  initialTab?: 'local' | 'online';
  invitedRoomCode?: string | null;
  onStartLocal: () => void;
  // Online multiplayer props
  authUser: User | null;
  authLoading: boolean;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  onlinePlayerName: string;
  onOnlinePlayerNameChange: (v: string) => void;
  joinCode: string;
  onJoinCodeChange: (v: string) => void;
  onlineRoom: OnlineRoomDoc | null;
  isHost: boolean;
  onlineBusy: boolean;
  onlineError: string;
  onCreateRoom: () => void;
  onJoinRoom: () => void;
  onStartOnlineMatch: () => void;
  onCopyCode: () => void;
  copiedCode: boolean;
  onCopyInviteLink: () => void;
  copiedLink: boolean;
  onLeaveRoomLobby?: () => void;
  sessionNotice?: string | null;
  onDismissSessionNotice?: () => void;
}

export const SetupModal: React.FC<SetupModalProps> = ({
  open,
  onClose,
  canDismiss,
  localPlayerName,
  onLocalPlayerNameChange,
  p1AvatarId,
  onP1AvatarChange,
  p1ThemeId,
  onP1ThemeChange,
  p2PlayerName,
  onP2PlayerNameChange,
  p2AvatarId,
  onP2AvatarChange,
  p2ThemeId,
  onP2ThemeChange,
  localMode,
  onLocalModeChange,
  matchFormat,
  onMatchFormatChange,
  initialTab,
  invitedRoomCode,
  onStartLocal,
  authUser,
  authLoading,
  onSignInGoogle,
  onSignOut,
  onlinePlayerName,
  onOnlinePlayerNameChange,
  joinCode,
  onJoinCodeChange,
  onlineRoom,
  isHost,
  onlineBusy,
  onlineError,
  onCreateRoom,
  onJoinRoom,
  onStartOnlineMatch,
  onCopyCode,
  copiedCode,
  onCopyInviteLink,
  copiedLink,
  onLeaveRoomLobby,
  sessionNotice,
  onDismissSessionNotice,
}) => {
  const [tab, setTab] = useState<'local' | 'online'>(initialTab || 'local');
  const [editingHotseatPlayer, setEditingHotseatPlayer] = useState<1 | 2>(1);

  useEffect(() => {
    if (open && initialTab) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isHotseat = localMode === '2p';
  const showP2 = isHotseat && editingHotseatPlayer === 2;

  const handleBackClick = () => {
    if (tab === 'online' && onlineRoom && onLeaveRoomLobby) {
      onLeaveRoomLobby();
      return;
    }
    if (onClose) {
      onClose();
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 bg-[#050d15]/92 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="fade-in w-full max-w-lg max-h-modal-92 flex flex-col rounded-t-3xl sm:rounded-2xl bg-gradient-to-b from-[#16314f] to-[#0a1c2c] border-t-2 sm:border-2 border-[#d4af37] shadow-2xl overflow-hidden">
        {/* Mobile bottom-sheet grab handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-[#0d2234]">
          <div className="w-10 h-1 rounded-full bg-[#d4af37]/45" />
        </div>

        <div className="px-3 sm:px-5 py-3 sm:py-4 bg-[#0d2234] border-b border-[#d4af37]/35 flex items-center justify-between gap-2 shrink-0">
          {onClose || (tab === 'online' && onlineRoom && onLeaveRoomLobby) ? (
            <button
              type="button"
              onClick={handleBackClick}
              aria-label={tab === 'online' && onlineRoom ? 'Back to room list' : 'Back to board'}
              className="inline-flex items-center gap-1 min-h-[40px] px-2.5 rounded-xl bg-[#07131e] border border-[#d4af37]/35 text-xs font-bold text-[#f2d06b] hover:border-[#00e5ff] hover:text-[#a5f3fc] transition cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          ) : (
            <div className="w-16" />
          )}
          <div className="flex items-center justify-center gap-2.5 min-w-0">
            <KanopolyLogo variant="full" className="w-12 h-12 sm:w-14 sm:h-14 p-0.5 shrink-0" />
            <div className="text-left min-w-0">
              <div className="font-royal text-lg sm:text-2xl font-extrabold text-[#f2d06b] tracking-wider leading-tight">
                KANOPOLY 3D
              </div>
              <p className="text-[10px] sm:text-xs text-[#a5f3fc] mt-0.5 truncate">
                Kano Market, Culture &amp; Tech Innovation
              </p>
            </div>
          </div>
          {(canDismiss || Boolean(onClose)) && onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close lobby"
              className="w-10 h-10 rounded-full bg-[#07131e] border border-[#d4af37]/30 text-[#f2d06b] font-bold hover:bg-[#c2593f] hover:text-white transition cursor-pointer flex items-center justify-center shrink-0"
            >
              ✕
            </button>
          ) : (
            <div className="w-10" />
          )}
        </div>

        <div className="custom-scroll flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {sessionNotice && (
            <div className="p-3 rounded-xl bg-[#451a03]/85 border border-[#f59e0b]/70 text-xs text-[#fde68a] flex items-start justify-between gap-2.5">
              <span className="leading-snug font-semibold">{sessionNotice}</span>
              {onDismissSessionNotice && (
                <button
                  type="button"
                  onClick={onDismissSessionNotice}
                  aria-label="Dismiss notice"
                  className="text-[#fde68a]/80 hover:text-white font-bold shrink-0 px-1 cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          )}

          {/* Mode Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#07131e] border border-[#d4af37]/30">
            <button
              type="button"
              onClick={() => setTab('local')}
              className={`min-h-[42px] rounded-lg text-xs font-extrabold transition cursor-pointer ${
                tab === 'local'
                  ? 'bg-[#d4af37] text-[#161005]'
                  : 'text-[#e7dcc5] hover:text-white'
              }`}
            >
              Solo / Local
            </button>
            <button
              type="button"
              onClick={() => setTab('online')}
              className={`min-h-[42px] rounded-lg text-xs font-extrabold transition cursor-pointer ${
                tab === 'online'
                  ? 'bg-[#00e5ff] text-[#031922]'
                  : 'text-[#e7dcc5] hover:text-white'
              }`}
            >
              Online Multiplayer
            </button>
          </div>

          {tab === 'local' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#f2d06b] mb-1">Match Mode</label>
                  <select
                    value={localMode}
                    onChange={(e) => {
                      const next = e.target.value as LocalModeOption;
                      onLocalModeChange(next);
                      if (next !== '2p') setEditingHotseatPlayer(1);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#07131e] border border-[#d4af37]/40 text-xs sm:text-sm text-white focus:outline-none focus:border-[#00e5ff]"
                  >
                    <option value="1ai">1 vs 1 (AI Trader)</option>
                    <option value="2ai">1 vs 2 (AI Traders)</option>
                    <option value="3ai">1 vs 3 (AI Traders)</option>
                    <option value="2p">2 Players (Hotseat)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#f2d06b] mb-1">
                    Match Format
                  </label>
                  <select
                    value={matchFormat}
                    onChange={(e) => onMatchFormatChange(e.target.value as MatchFormat)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#07131e] border border-[#d4af37]/40 text-xs sm:text-sm text-white focus:outline-none focus:border-[#00e5ff]"
                  >
                    {MATCH_FORMATS.map((fmtOpt) => (
                      <option key={fmtOpt.id} value={fmtOpt.id}>
                        {fmtOpt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isHotseat && (
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#07131e] border border-white/15">
                  <button
                    type="button"
                    onClick={() => setEditingHotseatPlayer(1)}
                    className={`min-h-[38px] rounded-lg text-xs font-bold transition cursor-pointer ${
                      editingHotseatPlayer === 1
                        ? 'bg-[#1e3a5f] text-[#f2d06b] border border-[#d4af37]/50'
                        : 'text-[#e7dcc5]/70 hover:text-white'
                    }`}
                  >
                    Player 1 Token
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingHotseatPlayer(2)}
                    className={`min-h-[38px] rounded-lg text-xs font-bold transition cursor-pointer ${
                      editingHotseatPlayer === 2
                        ? 'bg-[#1e3a5f] text-[#a5f3fc] border border-[#00e5ff]/50'
                        : 'text-[#e7dcc5]/70 hover:text-white'
                    }`}
                  >
                    Player 2 Token
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#f2d06b] mb-1">
                  {showP2 ? 'Player 2 Name' : isHotseat ? 'Player 1 Name' : 'Your Name'}
                </label>
                <input
                  type="text"
                  value={showP2 ? p2PlayerName : localPlayerName}
                  onChange={(e) =>
                    showP2
                      ? onP2PlayerNameChange(e.target.value)
                      : onLocalPlayerNameChange(e.target.value)
                  }
                  maxLength={16}
                  placeholder={showP2 ? 'Player 2' : 'Sarkin Trade'}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#07131e] border border-[#d4af37]/40 text-sm text-white focus:outline-none focus:border-[#00e5ff]"
                />
              </div>

              <TokenCustomizer
                traderName={showP2 ? p2PlayerName : localPlayerName}
                avatarId={showP2 ? p2AvatarId : p1AvatarId}
                themeId={showP2 ? p2ThemeId : p1ThemeId}
                onSelectAvatar={showP2 ? onP2AvatarChange : onP1AvatarChange}
                onSelectTheme={showP2 ? onP2ThemeChange : onP1ThemeChange}
              />
            </div>
          ) : (
            <div className="space-y-4">
              {invitedRoomCode && !onlineRoom && (
                <div className="p-3 rounded-xl bg-[#1e3a5f] border border-[#f2d06b]/60 text-xs text-[#fde68a] font-semibold">
                  You were invited to Room <span className="font-mono-num">{invitedRoomCode}</span>!
                  Sign in with Google and tap Join below.
                </div>
              )}

              <div className="p-3 rounded-xl bg-[#0e7490]/20 border border-[#00e5ff]/35 text-xs text-[#cffafe] leading-relaxed">
                Create a 4-character Room Code or share an invite link to sync turns, 3D dice,
                custom board tokens, trades, and investments live across devices.
              </div>

              {!authUser ? (
                <div className="p-4 rounded-xl bg-[#07131e] border border-[#d4af37]/30 text-center space-y-3">
                  <p className="text-xs text-[#e7dcc5]/85">
                    Sign in with Google to host or join live rooms and post scores to the Hall of Fame.
                  </p>
                  <button
                    type="button"
                    onClick={onSignInGoogle}
                    disabled={authLoading}
                    className="btn-cyan w-full min-h-[46px] rounded-xl text-xs tracking-wide cursor-pointer"
                  >
                    {authLoading ? 'Signing in...' : 'Sign in with Google'}
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#07131e]/80 border border-white/10 text-xs">
                    <span className="text-[#e7dcc5] truncate">
                      Signed in as{' '}
                      <strong className="text-white">{authUser.displayName || 'Trader'}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="text-[#fca5a5] hover:underline font-semibold ml-2 shrink-0 py-1 cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </div>

                  {!onlineRoom ? (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#f2d06b] mb-1">
                            Trader Name
                          </label>
                          <input
                            type="text"
                            value={onlinePlayerName}
                            onChange={(e) => onOnlinePlayerNameChange(e.target.value)}
                            maxLength={16}
                            placeholder="Kano Trader"
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#07131e] border border-[#00e5ff]/40 text-sm text-white focus:outline-none focus:border-[#00e5ff]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#f2d06b] mb-1">
                            Match Format
                          </label>
                          <select
                            value={matchFormat}
                            onChange={(e) => onMatchFormatChange(e.target.value as MatchFormat)}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#07131e] border border-[#00e5ff]/40 text-xs sm:text-sm text-white focus:outline-none focus:border-[#00e5ff]"
                          >
                            {MATCH_FORMATS.map((fmtOpt) => (
                              <option key={fmtOpt.id} value={fmtOpt.id}>
                                {fmtOpt.short}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <TokenCustomizer
                        traderName={onlinePlayerName}
                        avatarId={p1AvatarId}
                        themeId={p1ThemeId}
                        onSelectAvatar={onP1AvatarChange}
                        onSelectTheme={onP1ThemeChange}
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={onCreateRoom}
                          disabled={onlineBusy}
                          className="btn-cyan min-h-[46px] rounded-xl text-xs tracking-wide cursor-pointer"
                        >
                          {onlineBusy ? 'Creating...' : 'Create Room'}
                        </button>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={joinCode}
                            onChange={(e) => onJoinCodeChange(e.target.value.toUpperCase())}
                            placeholder="CODE"
                            maxLength={4}
                            className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-[#07131e] border border-[#d4af37]/50 text-xs font-mono-num font-extrabold text-center uppercase text-[#f2d06b] focus:outline-none focus:border-[#00e5ff]"
                          />
                          <button
                            type="button"
                            onClick={onJoinRoom}
                            disabled={onlineBusy}
                            className="btn-gold min-h-[46px] px-4 rounded-xl text-xs whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Join
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-[#07131e] border border-[#d4af37]/40 space-y-3">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div>
                          <span className="text-[11px] text-[#e7dcc5]/70 block">Room Code</span>
                          <span className="font-mono-num text-lg font-extrabold text-[#00e5ff] tracking-widest">
                            {onlineRoom.roomCode}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={onCopyCode}
                            className="min-h-[38px] px-3 rounded-lg bg-[#1e3a5f] text-xs font-semibold text-[#f2d06b] border border-[#d4af37]/40 hover:border-[#f2d06b] cursor-pointer"
                          >
                            {copiedCode ? 'Copied' : 'Copy Code'}
                          </button>
                          <button
                            type="button"
                            onClick={onCopyInviteLink}
                            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[#0e7490]/40 text-xs font-semibold text-[#a5f3fc] border border-[#00e5ff]/50 hover:bg-[#0e7490]/65 cursor-pointer"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>{copiedLink ? 'Link Copied' : 'Invite Link'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-[11px] text-[#e7dcc5]/65">
                          Players in Lobby ({onlineRoom.players.length}/4)
                        </div>
                        {onlineRoom.players.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-[#10263a]/80 text-xs"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="w-7 h-7 rounded-full flex items-center justify-center text-sm border shrink-0"
                                style={{
                                  background: p.token.gradient || p.token.color,
                                  borderColor: p.token.ringColor || '#ffffff',
                                }}
                              >
                                {p.token.emoji}
                              </span>
                              <strong className="text-white truncate">{p.name}</strong>
                            </span>
                            {p.uid === onlineRoom.hostUid && (
                              <span className="text-[10px] font-semibold text-[#f2d06b] shrink-0">
                                Host
                              </span>
                            )}
                          </div>
                        ))}
                      </div>

                      {isHost ? (
                        <button
                          type="button"
                          onClick={onStartOnlineMatch}
                          disabled={onlineBusy}
                          className="btn-gold w-full min-h-[46px] rounded-xl text-xs tracking-wide cursor-pointer"
                        >
                          {onlineBusy ? 'Starting...' : 'Start Match for Room'}
                        </button>
                      ) : (
                        <p className="text-xs text-center text-[#a5f3fc]">
                          Waiting for host to start the match...
                        </p>
                      )}

                      {onLeaveRoomLobby && (
                        <button
                          type="button"
                          onClick={onLeaveRoomLobby}
                          className="w-full min-h-[40px] rounded-xl bg-[#10263a] border border-white/15 text-xs font-semibold text-[#e7dcc5]/85 hover:border-[#d4af37]/50 hover:text-white transition cursor-pointer"
                        >
                          ← Back to Create / Join Room
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}

              {onlineError && (
                <p className="text-xs text-[#fca5a5] text-center leading-snug">{onlineError}</p>
              )}
            </div>
          )}
        </div>

        {/* Pinned Footer CTA for Local Mode so Start Game is always 1 thumb-tap away on mobile */}
        {tab === 'local' && (
          <div className="px-4 sm:px-5 pt-3 pb-safe bg-[#0d2234]/95 border-t border-[#d4af37]/25 shrink-0">
            <button
              type="button"
              onClick={onStartLocal}
              className="btn-gold w-full min-h-[48px] rounded-xl text-sm tracking-wide cursor-pointer"
            >
              Start Game
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/* ==================== TILE INSPECT / BUY / MANAGE MODAL ==================== */
interface TileModalProps {
  spaceId: number | null;
  justLanded: boolean;
  players: Player[];
  owners: Record<number, PropertyOwnership>;
  currentPlayerIdx: number;
  isMyTurn: boolean;
  onClose: () => void;
  onBuy: (spaceId: number, onBashi: boolean) => void;
  onStartAuction: (spaceId: number) => void;
  onSettleBashi: (spaceId: number) => void;
  onUpgrade: (spaceId: number) => void;
  onDowngrade: (spaceId: number) => void;
  onMortgage: (spaceId: number) => void;
  onUnmortgage: (spaceId: number) => void;
}

export const TileModal: React.FC<TileModalProps> = ({
  spaceId,
  justLanded,
  players,
  owners,
  currentPlayerIdx,
  isMyTurn,
  onClose,
  onBuy,
  onStartAuction,
  onSettleBashi,
  onUpgrade,
  onDowngrade,
  onMortgage,
  onUnmortgage,
}) => {
  if (spaceId === null) return null;
  const sp = SPACES[spaceId];
  if (!sp) return null;

  const activePlayer = players[currentPlayerIdx];
  const info = owners[spaceId];
  const owner = info ? players.find((p) => p.id === info.ownerId) : undefined;
  const isMine = Boolean(
    owner && activePlayer && owner.id === activePlayer.id && isMyTurn && !activePlayer.isAI
  );
  const grp = sp.group ? GROUPS[sp.group] : null;
  const fullGroup = activePlayer && sp.group ? hasFullGroup(activePlayer.id, sp.group, owners) : false;
  const buildEvenOk = activePlayer ? canBuildEvenly(spaceId, activePlayer.id, owners) : false;
  const sellEvenOk = activePlayer ? canSellEvenly(spaceId, activePlayer.id, owners) : false;
  const groupHasBuildings = hasGroupBuildings(sp.group, owners);
  const mortVal = getMortgageValue(sp);
  const unmortCost = getUnmortgageCost(sp);
  const sellRefund = getStructureRefund(sp);

  return (
    <div
      className="fixed inset-0 z-40 bg-[#050d15]/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="fade-in w-full max-w-sm rounded-t-3xl sm:rounded-2xl bg-[#0d2234] border-t-2 sm:border-2 border-[#d4af37] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="h-3"
          style={{
            background: sp.flagship
              ? 'linear-gradient(90deg,#00e5ff,#1e3a5f,#00e5ff)'
              : grp?.color || '#d4af37',
          }}
        />
        <div className="p-5 pb-safe space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-royal text-lg font-extrabold text-[#f2d06b]">
                {sp.emoji ? `${sp.emoji} ` : ''}
                {sp.name}
              </h3>
              <p className="text-xs text-[#a5f3fc]">
                {grp ? grp.label : sp.type.toUpperCase()}
                {sp.sub ? ` · ${sp.sub}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close property details"
              className="w-10 h-10 rounded-full bg-[#07131e] text-[#f2d06b] font-bold hover:bg-[#c2593f] hover:text-white transition cursor-pointer flex items-center justify-center shrink-0"
            >
              ✕
            </button>
          </div>

          {sp.type === 'prop' && sp.price && sp.rent && sp.buildCost ? (
            <>
              <div className="grid grid-cols-3 gap-2 text-center text-xs bg-[#07131e]/85 p-3 rounded-xl border border-white/10 font-mono-num">
                <div>
                  <div className="text-[10px] text-[#e7dcc5]/60 font-sans">Price</div>
                  <div className="font-bold text-[#f2d06b] mt-0.5">{fmtShort(sp.price)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#e7dcc5]/60 font-sans">Rent</div>
                  <div className="font-bold text-[#10b981] mt-0.5">
                    {fmtShort(info ? calcRent(sp, info, owners) : sp.rent)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#e7dcc5]/60 font-sans">Level</div>
                  <div className="font-bold text-[#22d3ee] mt-0.5">{info ? info.level : 0}/3</div>
                </div>
              </div>

              {sp.group === 'transit' && (
                <div className="text-[11px] leading-snug px-3 py-2 rounded-xl bg-[#07131e]/80 border border-[#00e5ff]/25 text-[#a5f3fc]">
                  Transport Network: 1 / 2 / 3 / 4 hubs owned ={' '}
                  <strong className="text-white font-mono-num">1× / 2× / 3.2× / 4.8×</strong> fare
                  {owner && (
                    <span className="text-[#f2d06b] font-semibold">
                      {' '}
                      · {owner.name} holds {countOwnedInGroup(owner.id, 'transit', owners)}/4
                    </span>
                  )}
                </div>
              )}

              <div className="text-xs text-[#e7dcc5]/85">
                Owner:{' '}
                <strong className="text-white">{owner ? owner.name : 'Available on Market'}</strong>
                {info?.bashi && (
                  <span className="text-[#fca5a5] ml-1.5 font-mono-num">
                    (Bashi debt: {fmt(info.debt)})
                  </span>
                )}
                {info?.mortgaged && (
                  <span className="text-[#fde68a] ml-1.5 font-semibold">
                    (Mortgaged · ₦0 rent)
                  </span>
                )}
              </div>

              {!info && justLanded && activePlayer && !activePlayer.isAI && isMyTurn && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => onBuy(sp.id, false)}
                      disabled={activePlayer.cash < sp.price}
                      className="btn-gold min-h-[46px] rounded-xl text-xs cursor-pointer"
                    >
                      Buy {fmtShort(sp.price)}
                    </button>
                    <button
                      type="button"
                      onClick={() => onBuy(sp.id, true)}
                      disabled={activePlayer.cash < Math.round(sp.price * 0.5)}
                      className="btn-cyan min-h-[46px] rounded-xl text-xs cursor-pointer"
                    >
                      Bashi {fmtShort(sp.price * 0.5)}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartAuction(sp.id)}
                    className="w-full min-h-[42px] rounded-xl text-xs font-bold bg-[#1e3a5f] border border-[#d4af37]/45 text-[#f2d06b] hover:border-[#f2d06b] transition cursor-pointer"
                  >
                    Pass &amp; Send to Auction (Opens at {fmtShort(Math.round(sp.price * 0.5))})
                  </button>
                </div>
              )}

              {isMine && info && (
                <div className="pt-1 space-y-2">
                  {info.bashi ? (
                    <button
                      type="button"
                      onClick={() => onSettleBashi(sp.id)}
                      disabled={activePlayer.cash < info.debt}
                      className="btn-gold w-full min-h-[46px] rounded-xl text-xs cursor-pointer"
                    >
                      Settle Bashi ({fmtShort(info.debt)})
                    </button>
                  ) : info.mortgaged ? (
                    <button
                      type="button"
                      onClick={() => onUnmortgage(sp.id)}
                      disabled={activePlayer.cash < unmortCost}
                      className="btn-gold w-full min-h-[46px] rounded-xl text-xs cursor-pointer"
                    >
                      Redeem Mortgage ({fmtShort(unmortCost)} incl. 10%)
                    </button>
                  ) : (
                    <>
                      {info.level < 3 ? (
                        <button
                          type="button"
                          onClick={() => onUpgrade(sp.id)}
                          disabled={!buildEvenOk || activePlayer.cash < sp.buildCost}
                          className="btn-cyan w-full min-h-[44px] rounded-xl text-xs cursor-pointer"
                        >
                          {!fullGroup
                            ? 'Own full sector to build'
                            : !buildEvenOk
                              ? 'Build evenly across sector first'
                              : `Build ${getStructureLabel(sp, info.level + 1)} (${fmtShort(sp.buildCost)})`}
                        </button>
                      ) : (
                        <div className="text-center text-xs text-[#10b981] font-semibold">
                          Fully developed landmark
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        {info.level > 0 && (
                          <button
                            type="button"
                            onClick={() => onDowngrade(sp.id)}
                            disabled={!sellEvenOk}
                            className="min-h-[42px] rounded-xl text-xs font-bold bg-[#1e3a5f] border border-[#d4af37]/40 text-[#fde68a] disabled:opacity-35 cursor-pointer"
                          >
                            Sell Level (+{fmtShort(sellRefund)})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onMortgage(sp.id)}
                          disabled={groupHasBuildings}
                          className={`${
                            info.level > 0 ? '' : 'col-span-2'
                          } min-h-[42px] rounded-xl text-xs font-bold bg-[#132940] border border-white/20 text-[#fca5a5] hover:border-[#fca5a5] disabled:opacity-35 cursor-pointer`}
                        >
                          {groupHasBuildings
                            ? 'Sell sector builds to mortgage'
                            : `Mortgage (+${fmtShort(mortVal)})`}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-[#e7dcc5]/85 leading-relaxed">{sp.sub || sp.name}</p>
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== CARD EVENT MODAL ==================== */
interface CardModalProps {
  drawn: DrawnCardState | null;
  onClose: () => void;
}

export const CardModal: React.FC<CardModalProps> = ({ drawn, onClose }) => {
  if (!drawn) return null;
  return (
    <div className="fixed inset-0 z-50 bg-[#050d15]/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="fade-in w-full max-w-sm rounded-t-3xl sm:rounded-2xl bg-gradient-to-b from-[#1e3a5f] to-[#0b1f31] border-t-2 sm:border-2 border-[#d4af37] p-6 pb-safe text-center shadow-2xl space-y-3">
        <div className="text-xs font-bold tracking-wider text-[#a5f3fc]">
          {drawn.deck === 'sarkin' ? 'Sarkin Kasuwa' : 'Amana (Trust)'}
        </div>
        <div className="text-4xl">{drawn.card.emoji}</div>
        <h3 className="font-royal text-lg font-extrabold text-[#f2d06b]">{drawn.card.title}</h3>
        <p className="text-xs text-[#e7dcc5] leading-relaxed">{drawn.card.body}</p>
        <button
          type="button"
          onClick={onClose}
          className="btn-gold w-full min-h-[46px] rounded-xl text-xs tracking-wide cursor-pointer"
        >
          Continue
        </button>
      </div>
    </div>
  );
};

/* ==================== INVEST EXCHANGE MODAL ==================== */
interface InvestModalProps {
  open: boolean;
  activePlayer: Player | undefined;
  isMyTurn: boolean;
  onClose: () => void;
  onBuyUnit: (id: string) => void;
  onSellUnit: (id: string) => void;
}

export const InvestModal: React.FC<InvestModalProps> = ({
  open,
  activePlayer,
  isMyTurn,
  onClose,
  onBuyUnit,
  onSellUnit,
}) => {
  if (!open) return null;
  const canTrade = Boolean(activePlayer && !activePlayer.isAI && isMyTurn && !activePlayer.bankrupt);

  return (
    <div
      className="fixed inset-0 z-40 bg-[#050d15]/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="fade-in w-full max-w-lg max-h-modal-90 flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#0d2234] border-t-2 sm:border-2 border-[#00e5ff] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-[#0a2334]">
          <div className="w-10 h-1 rounded-full bg-[#00e5ff]/45" />
        </div>
        <div className="px-5 py-3.5 bg-[#0a2334] border-b border-[#00e5ff]/35 flex items-center justify-between">
          <div>
            <h3 className="font-royal text-base font-bold text-[#a5f3fc]">Kano Invest Exchange</h3>
            <p className="text-xs text-[#e7dcc5]/75">
              Dividends pay out each time you pass Sabon Zongo (GO)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close exchange"
            className="w-10 h-10 rounded-full bg-[#07131e] text-[#a5f3fc] font-bold hover:bg-[#c2593f] hover:text-white transition cursor-pointer flex items-center justify-center shrink-0"
          >
            ✕
          </button>
        </div>

        <div className="custom-scroll p-4 pb-safe overflow-y-auto space-y-3">
          {!activePlayer ? (
            <div className="text-center text-xs text-[#e7dcc5]/70 py-8">
              Start a game to trade Kano investments.
            </div>
          ) : (
            <>
              <div className="p-3 rounded-xl bg-[#07131e] border border-[#00e5ff]/30 flex items-center justify-between text-xs gap-2">
                <span className="text-[#e7dcc5] truncate">
                  Active Trader: <strong className="text-white">{activePlayer.name}</strong>
                </span>
                <span className="font-mono-num font-extrabold text-[#f2d06b] shrink-0">
                  Cash: {fmt(activePlayer.cash)}
                </span>
              </div>

              {INVESTMENTS.map((inv) => {
                const held = activePlayer.investments?.[inv.id] || 0;
                return (
                  <div
                    key={inv.id}
                    className="p-3.5 rounded-xl bg-[#0b1f31] border border-white/15 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs flex-wrap">
                        <span>{inv.emoji}</span>
                        <span className="font-bold text-white">{inv.name}</span>
                        <span className="text-[11px] text-[#a5f3fc]/80">· {inv.risk} risk</span>
                      </div>
                      <p className="text-[11px] text-[#e7dcc5]/75 mt-0.5">{inv.desc}</p>
                      <div
                        className="text-[11px] mt-1 font-mono-num font-bold"
                        style={{ color: inv.color }}
                      >
                        Unit: {fmt(inv.unit)} · Est. {Math.round(inv.baseYield * 100)}%/GO · Held:{' '}
                        {held}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onBuyUnit(inv.id)}
                        disabled={!canTrade || activePlayer.cash < inv.unit}
                        className="btn-cyan min-h-[38px] px-3.5 rounded-lg text-[11px] whitespace-nowrap cursor-pointer"
                      >
                        +1 Unit
                      </button>
                      <button
                        type="button"
                        onClick={() => onSellUnit(inv.id)}
                        disabled={!canTrade || held <= 0}
                        className="min-h-[38px] px-3.5 rounded-lg text-[11px] font-bold bg-[#1e3a5f] border border-white/20 text-white disabled:opacity-35 hover:bg-[#284b79] cursor-pointer"
                      >
                        Sell
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== LEADERBOARD MODAL ==================== */
interface LeaderboardModalProps {
  open: boolean;
  players: Player[];
  owners: Record<number, PropertyOwnership>;
  sessionStats: SessionStats;
  durbarPot: number;
  hallOfFame: HallOfFameEntry[];
  loadingHof: boolean;
  onClose: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  open,
  players,
  owners,
  sessionStats,
  durbarPot,
  hallOfFame,
  loadingHof,
  onClose,
}) => {
  const [view, setView] = useState<'live' | 'hof'>('live');
  if (!open) return null;

  const sorted = [...players]
    .map((player) => ({
      player,
      nw: calcNetWorth(player, owners),
      props: Object.values(owners).filter((o) => o.ownerId === player.id).length,
    }))
    .sort((a, b) => {
      if (a.player.bankrupt !== b.player.bankrupt) return a.player.bankrupt ? 1 : -1;
      if (b.nw.total !== a.nw.total) return b.nw.total - a.nw.total;
      return b.nw.cash - a.nw.cash;
    });

  const sortedHof = [...hallOfFame].sort((a, b) => b.netWorth - a.netWorth);

  const medals = ['👑', '🥈', '🥉', '#4'];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050d15]/84 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="fade-in w-full max-w-lg max-h-modal-90 flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#0d2234] text-[#faf3e3] border-t-2 sm:border-2 border-[#d4af37] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-[#1e3a5f]">
          <div className="w-10 h-1 rounded-full bg-[#d4af37]/45" />
        </div>
        <div className="px-5 py-3.5 bg-[#1e3a5f] border-b border-[#d4af37]/40 flex items-center justify-between">
          <div>
            <h3 className="font-royal text-base font-bold text-[#f2d06b]">Kasuwa Leaderboard</h3>
            <p className="text-xs text-[#e7dcc5]/75">Live match standings &amp; Hall of Fame</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close leaderboard"
            className="w-10 h-10 rounded-full bg-[#07131e] text-[#f2d06b] font-bold hover:bg-[#c2593f] hover:text-white transition cursor-pointer flex items-center justify-center shrink-0"
          >
            ✕
          </button>
        </div>

        <div className="p-4 pb-0">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#07131e] border border-[#d4af37]/25">
            <button
              type="button"
              onClick={() => setView('live')}
              className={`min-h-[40px] rounded-lg text-xs font-bold transition cursor-pointer ${
                view === 'live' ? 'bg-[#d4af37] text-[#161005]' : 'text-[#e7dcc5]/80 hover:text-white'
              }`}
            >
              Live Standings
            </button>
            <button
              type="button"
              onClick={() => setView('hof')}
              className={`min-h-[40px] rounded-lg text-xs font-bold transition cursor-pointer ${
                view === 'hof' ? 'bg-[#00e5ff] text-[#031922]' : 'text-[#e7dcc5]/80 hover:text-white'
              }`}
            >
              Hall of Fame
            </button>
          </div>
        </div>

        <div className="custom-scroll p-4 pb-safe overflow-y-auto space-y-3">
          {view === 'live' ? (
            <>
              <div className="grid grid-cols-3 gap-2 text-center font-mono-num">
                <div className="p-2.5 rounded-xl bg-[#07131e] border border-[#d4af37]/30">
                  <div className="text-[10px] font-sans text-[#e7dcc5]/65">Turns</div>
                  <div className="text-sm font-extrabold text-[#f2d06b]">{sessionStats.turns}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#07131e] border border-[#d4af37]/30">
                  <div className="text-[10px] font-sans text-[#e7dcc5]/65">Deals</div>
                  <div className="text-sm font-extrabold text-[#22d3ee]">{sessionStats.deals}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#07131e] border border-[#d4af37]/30">
                  <div className="text-[10px] font-sans text-[#e7dcc5]/65">Durbar Pot</div>
                  <div className="text-sm font-extrabold text-[#10b981]">{fmtShort(durbarPot)}</div>
                </div>
              </div>

              {sorted.length === 0 ? (
                <div className="text-center text-xs text-[#e7dcc5]/65 py-6">
                  Start a match to populate live standings.
                </div>
              ) : (
                sorted.map((entry, i) => (
                  <div
                    key={entry.player.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                      i === 0
                        ? 'bg-[#1e3a5f] border-[#d4af37]'
                        : 'bg-[#0b1f31] border-[#d4af37]/25'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-base w-6 text-center shrink-0 font-bold">
                        {medals[i] || i + 1}
                      </span>
                      <span
                        className="w-9 h-9 rounded-full flex items-center justify-center text-base border-2 shrink-0"
                        style={{
                          background: entry.player.token.gradient || entry.player.token.color,
                          borderColor: entry.player.token.ringColor || '#ffffff',
                        }}
                      >
                        {entry.player.token.emoji}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-white truncate">
                          {entry.player.name}
                          {entry.player.bankrupt ? ' (Out)' : ''}
                        </div>
                        <div className="text-[11px] text-[#e7dcc5]/70 font-mono-num">
                          {entry.props} hubs · Cash {fmtShort(entry.nw.cash)} · Inv{' '}
                          {fmtShort(entry.nw.invVal)}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono-num">
                      <div className="text-[10px] font-sans text-[#d4af37]">Net Worth</div>
                      <div className="text-sm font-extrabold text-[#f2d06b]">
                        {fmtShort(entry.nw.total)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </>
          ) : loadingHof ? (
            <div className="text-center text-xs text-[#a5f3fc] py-8">Loading Hall of Fame...</div>
          ) : sortedHof.length === 0 ? (
            <div className="text-center text-xs text-[#e7dcc5]/65 py-8">
              Win a match to record the first Sarkin Kasuwa champion in the Hall of Fame.
            </div>
          ) : (
            sortedHof.map((item, idx) => {
              const tok = getTokenById(item.tokenId);
              return (
                <div
                  key={item.id}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                    idx === 0
                      ? 'bg-[#1e3a5f] border-[#d4af37]'
                      : 'bg-[#0b1f31] border-[#d4af37]/25'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-sm font-mono-num w-6 text-center text-[#f2d06b] font-bold shrink-0">
                      {idx === 0 ? '👑' : `#${idx + 1}`}
                    </span>
                    <span
                      className="w-9 h-9 rounded-full flex items-center justify-center text-base border-2 shrink-0"
                      style={{
                        background: tok.gradient || tok.color,
                        borderColor: tok.ringColor || '#ffffff',
                      }}
                    >
                      {tok.emoji}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{item.playerName}</div>
                      <div className="text-[11px] text-[#e7dcc5]/70 font-mono-num">
                        {item.turns} turns · {item.deals} deals · {item.mode}
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <div className="text-[10px] font-sans text-[#d4af37]">Net Worth</div>
                    <div className="text-sm font-extrabold text-[#f2d06b]">
                      {fmtShort(item.netWorth)}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== RULES MODAL ==================== */
export const RulesModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-[#050d15]/84 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="fade-in w-full max-w-lg max-h-modal-90 flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#0d2234] text-[#faf3e3] border-t-2 sm:border-2 border-[#d4af37] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-[#1e3a5f]">
          <div className="w-10 h-1 rounded-full bg-[#d4af37]/45" />
        </div>
        <div className="px-5 py-3.5 bg-[#1e3a5f] border-b border-[#d4af37]/40 flex items-center justify-between">
          <h3 className="font-royal text-base font-bold text-[#f2d06b]">How to Play Kanopoly 3D</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rules"
            className="w-10 h-10 rounded-full bg-[#07131e] text-[#f2d06b] font-bold hover:bg-[#c2593f] hover:text-white transition cursor-pointer flex items-center justify-center shrink-0"
          >
            ✕
          </button>
        </div>
        <div className="custom-scroll p-5 pb-safe overflow-y-auto space-y-3 text-xs text-[#e7dcc5]/90 leading-relaxed">
          <p>
            <strong className="text-[#f2d06b]">Goal:</strong> Build the highest net worth by owning
            Kano&apos;s key business sectors — Markets, Private Schools, Hospitals, Commercial
            Banks, Supermarkets &amp; Shopping Mall, Tech Hubs (including flagship{' '}
            <strong>Enovatelab Limited</strong>), and Transport Fleets.
          </p>
          <p>
            <strong className="text-[#f2d06b]">Movement &amp; GO:</strong> Roll the 3D dice (or press
            Space) to move. Passing <em>Sabon Zongo (GO)</em> pays <strong>₦200,000</strong> plus
            live investment dividends.
          </p>
          <p>
            <strong className="text-[#f2d06b]">Transport Network:</strong> Own Taxis, Haulage
            Trucks, Express Buses, and <em>Max Air Kano</em> to scale fare rent automatically across
            the board (<strong>1× / 2× / 3.2× / 4.8×</strong> for 1 to 4 hubs).
          </p>
          <p>
            <strong className="text-[#f2d06b]">Doubles &amp; Tribunal:</strong> Rolling doubles
            grants an extra roll! Rolling 3 consecutive doubles sends you to the Kasuwa Tribunal.
            Escape via doubles, paying ₦100k, or using a <em>Royal Pardon Pass</em>.
          </p>
          <p>
            <strong className="text-[#f2d06b]">Monopolies, Even Building &amp; Mortgages:</strong>{' '}
            Owning a complete sector doubles base rent and unlocks sector-themed upgrades (Campuses,
            Medical Centres, Bank HQs, Mall Towers, and Plazas). Sell upgrades at 50% or mortgage
            unimproved hubs for 50% cash (redeem at 55%) to avoid bankruptcy.
          </p>
          <p>
            <strong className="text-[#f2d06b]">Negotiation &amp; Auctions:</strong> Pass on any
            unowned property to launch a live <em>Kasuwa Auction</em>. Use the{' '}
            <em>Negotiation Desk</em> to propose multi-round counter-offers with properties, Naira,
            and Royal Pardon Passes.
          </p>
          <p>
            <strong className="text-[#f2d06b]">Invest Exchange &amp; Bashi:</strong> Acquire hubs at
            50% down on Bashi credit (rent frozen until settled), or stake Naira in live Kano
            venture pools for GO dividends.
          </p>
        </div>
      </div>
    </div>
  );
};

/* ==================== PAUSE MODAL ==================== */
interface PauseModalProps {
  open: boolean;
  canUndo: boolean;
  onResume: () => void;
  onUndo: () => void;
  onEndGame: () => void;
  onLobby: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  open,
  canUndo,
  onResume,
  onUndo,
  onEndGame,
  onLobby,
}) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-[#050d15]/88 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="fade-in w-full sm:max-w-xs rounded-t-3xl sm:rounded-2xl bg-[#10263a] border-t-2 sm:border-2 border-[#d4af37] p-6 pb-safe text-center space-y-3 shadow-2xl">
        <KanopolyLogo variant="medallion" className="w-16 h-16 mx-auto" />
        <h3 className="font-royal text-xl font-extrabold text-[#f2d06b]">Game Paused</h3>
        <button
          type="button"
          onClick={onResume}
          className="btn-gold w-full min-h-[46px] rounded-xl text-xs tracking-wide cursor-pointer"
        >
          Resume
        </button>
        <button
          type="button"
          onClick={() => {
            onUndo();
            onResume();
          }}
          disabled={!canUndo}
          className="w-full min-h-[46px] rounded-xl text-xs font-bold bg-[#1e3a5f] border border-[#d4af37]/40 text-[#f2d06b] disabled:opacity-40 cursor-pointer"
        >
          Undo Last Move
        </button>
        <button
          type="button"
          onClick={onEndGame}
          className="w-full min-h-[46px] rounded-xl text-xs font-extrabold bg-[#7f1d1d] hover:bg-[#991b1b] border border-[#f87171]/55 text-white tracking-wide transition cursor-pointer"
        >
          End Game &amp; Crown Leader
        </button>
        <button
          type="button"
          onClick={onLobby}
          className="btn-terracotta w-full min-h-[46px] rounded-xl text-xs tracking-wide cursor-pointer"
        >
          Back to Lobby
        </button>
      </div>
    </div>
  );
};

/* ==================== END GAME CONFIRM MODAL ==================== */
interface EndGameConfirmModalProps {
  open: boolean;
  isOnline: boolean;
  leaderName: string | null;
  leaderEmoji: string | null;
  leaderNetWorth: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export const EndGameConfirmModal: React.FC<EndGameConfirmModalProps> = ({
  open,
  isOnline,
  leaderName,
  leaderEmoji,
  leaderNetWorth,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;
  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      className="fixed inset-0 z-50 bg-[#050d15]/88 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="fade-in w-full max-w-sm rounded-t-3xl sm:rounded-2xl bg-gradient-to-b from-[#16314f] to-[#0a1c2c] border-t-2 sm:border-2 border-[#f87171]/70 p-6 pb-safe text-center space-y-4 shadow-2xl">
        <div className="text-4xl">🏁</div>
        <div>
          <h3 className="font-royal text-xl font-extrabold text-[#f2d06b] mb-1.5">
            End Current Match?
          </h3>
          <p className="text-xs text-[#e7dcc5]/85 leading-relaxed">
            {isOnline
              ? 'This finishes the online room match for all players and crowns the highest net worth leader.'
              : 'This ends the match immediately and crowns the trader with the highest net worth.'}
          </p>
        </div>

        {leaderName && (
          <div className="p-3 rounded-xl bg-[#07131e] border border-[#d4af37]/40">
            <div className="text-[11px] text-[#a5f3fc] font-semibold">Current #1 Leader</div>
            <div className="text-sm font-extrabold text-white mt-0.5">
              👑 {leaderEmoji || '🏛️'} {leaderName}
            </div>
            <div className="text-xs font-mono-num font-bold text-[#f2d06b] mt-0.5">
              {fmt(leaderNetWorth)}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[46px] rounded-xl text-xs font-bold bg-[#132940] border border-white/20 text-[#e7dcc5] hover:border-[#d4af37]/50 transition cursor-pointer"
          >
            Keep Playing
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-[46px] rounded-xl text-xs font-extrabold bg-[#b91c1c] hover:bg-[#dc2626] border border-[#fca5a5]/50 text-white tracking-wide transition cursor-pointer"
          >
            End &amp; Crown Leader
          </button>
        </div>
      </div>
    </div>
  );
};

/* ==================== VICTORY MODAL ==================== */
interface VictoryModalProps {
  winnerText: string | null;
  isOnline: boolean;
  authUser: User | null;
  emailStatus: EmailDeliveryStatus;
  onSendWinningsEmail: () => void;
  onSignInForEmail: () => void;
  onQuickRematch: () => void;
  onPlayAgain: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  winnerText,
  isOnline,
  authUser,
  emailStatus,
  onSendWinningsEmail,
  onSignInForEmail,
  onQuickRematch,
  onPlayAgain,
}) => {
  if (!winnerText) return null;
  return (
    <div className="fixed inset-0 z-50 bg-[#050d15]/90 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="fade-in w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-gradient-to-b from-[#1e3a5f] to-[#0f2537] border-t-2 sm:border-2 border-[#d4af37] p-6 pb-safe text-center shadow-2xl space-y-4">
        <div className="text-5xl">👑</div>
        <div>
          <h2 className="font-royal text-2xl font-extrabold text-[#f2d06b] mb-2">SARKIN KASUWA!</h2>
          <p className="text-sm text-[#e7dcc5] leading-relaxed">{winnerText}</p>
        </div>

        {/* Resend Winnings Email Receipt Box */}
        <div className="p-3 rounded-xl bg-[#07131e]/90 border border-[#00e5ff]/30 space-y-2">
          <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#a5f3fc]">
            <Mail className="w-3.5 h-3.5" />
            <span>Winnings Certificate Email</span>
          </div>

          {!authUser ? (
            <button
              type="button"
              onClick={onSignInForEmail}
              className="w-full min-h-[40px] px-3 rounded-lg bg-[#0e3a4d] border border-[#00e5ff]/50 text-xs font-bold text-[#cffafe] hover:bg-[#134e66] transition cursor-pointer"
            >
              Sign in with Google to Email Winnings
            </button>
          ) : emailStatus.state === 'sending' ? (
            <p className="text-xs text-[#f2d06b] font-semibold">
              Sending official winnings certificate to {authUser.email}...
            </p>
          ) : emailStatus.state === 'sent' ? (
            <div className="space-y-1.5">
              <p className="text-xs text-[#6ee7b7] font-semibold">
                Sent to {emailStatus.sentTo || authUser.email}
              </p>
              <button
                type="button"
                onClick={onSendWinningsEmail}
                className="text-[11px] font-semibold text-[#a5f3fc] hover:underline cursor-pointer"
              >
                Resend certificate
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {emailStatus.message && (
                <p
                  className={`text-[11px] leading-snug ${
                    emailStatus.state === 'unconfigured' ? 'text-[#fde68a]' : 'text-[#fca5a5]'
                  }`}
                >
                  {emailStatus.message}
                </p>
              )}
              <button
                type="button"
                onClick={onSendWinningsEmail}
                className="w-full min-h-[40px] px-3 rounded-lg bg-[#0e3a4d] border border-[#00e5ff]/50 text-xs font-bold text-[#cffafe] hover:bg-[#134e66] transition cursor-pointer"
              >
                Email Winnings to {authUser.email}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onQuickRematch}
            className="btn-gold min-h-[46px] rounded-xl text-xs sm:text-sm tracking-wide cursor-pointer"
          >
            {isOnline ? 'Host Rematch Room' : 'Quick Rematch'}
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="min-h-[46px] rounded-xl text-xs sm:text-sm font-bold bg-[#132940] border border-[#d4af37]/45 text-[#f2d06b] hover:border-[#f2d06b] transition cursor-pointer"
          >
            Back to Lobby
          </button>
        </div>
      </div>
    </div>
  );
};
