import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type { Unsubscribe } from 'firebase/firestore';
import {
  ArrowLeftRight,
  BookOpen,
  Box,
  Crosshair,
  Flag,
  LayoutGrid,
  MessageSquare,
  Mic,
  MicOff,
  Pause,
  RotateCcw,
  TrendingUp,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  playButtonClick,
  playCoinChime,
  playDealChime,
  playDiceDoubles,
  playDiceRoll,
  playGavelStrike,
  playPropertyPurchase,
  playRentPaid,
  playStructureBuild,
  playTokenHop,
  playTone,
  playVictoryFanfare,
} from './audio';
import { Board3D } from './components/Board3D';
import {
  CardModal,
  EndGameConfirmModal,
  InvestModal,
  LeaderboardModal,
  PauseModal,
  RulesModal,
  SetupModal,
  TileModal,
  VictoryModal,
} from './components/GameModals';
import { KanopolyLogo } from './components/KanopolyLogo';
import { KasuwaSidebar } from './components/KasuwaSidebar';
import {
  AuctionModal,
  IncomingTradeModal,
  TradeModal,
} from './components/TradeAuctionModals';
import {
  auth,
  createFirestoreRoom,
  fetchCloudHallOfFame,
  joinFirestoreRoom,
  pushFirestoreRoomState,
  recordCloudHallOfFame,
  sendRoomMessage,
  sendWinningsEmail,
  signInWithGoogle,
  signOutUser,
  startFirestoreRoomMatch,
  subscribeToRoom,
  subscribeToRoomMessages,
} from './firebase';
import { useVoiceChat } from './hooks/useVoiceChat';
import {
  AMANA_CARDS,
  buildCustomToken,
  calcNetWorth,
  calcRent,
  canBuildEvenly,
  canSellEvenly,
  evaluateAiAuctionMaxBid,
  evaluateAiTrade,
  fmt,
  fmtShort,
  genRoomCode,
  getMortgageValue,
  getStructureLabel,
  getStructureRefund,
  getUnmortgageCost,
  GO_SALARY,
  hasGroupBuildings,
  INVESTMENTS,
  MAX_HISTORY,
  QUICK_MATCH_TURNS,
  SARKIN_CARDS,
  SPACES,
  STARTING_CASH,
  TOKENS,
  TRIBUNAL_FINE,
  WEALTH_GOAL,
} from './gameData';
import {
  clearSavedSession,
  loadSavedPrefs,
  loadSavedSession,
  loadSavedSessionWithStatus,
  saveLocalSession,
  saveOnlineSession,
  savePlayerPrefs,
  SESSION_IDLE_TIMEOUT_MS,
  touchSavedSessionActivity,
  type SavedOnlineSession,
} from './gameStorage';
import type {
  AuctionState,
  ChatMessage,
  ChatMessageKind,
  DrawnCardState,
  EmailDeliveryStatus,
  FloatingEffect,
  GameSnapshot,
  HallOfFameEntry,
  LocalModeOption,
  LogEntry,
  LogTone,
  MatchFormat,
  OnlineRoomDoc,
  Player,
  PropertyOwnership,
  SessionStats,
  TradeOffer,
  WinningsEmailPayload,
} from './types';

const LOCAL_HOF_KEY = 'kanopoly_3d_hof_v1';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function loadLocalHof(): HallOfFameEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_HOF_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 15) : [];
  } catch {
    return [];
  }
}

function saveLocalHof(entry: HallOfFameEntry): HallOfFameEntry[] {
  const existing = loadLocalHof();
  const next = [entry, ...existing]
    .sort((a, b) => b.netWorth - a.netWorth)
    .slice(0, 15);
  try {
    localStorage.setItem(LOCAL_HOF_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

function makeLog(msg: string, tone: LogTone = 'default'): LogEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    msg,
    tone,
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

function parseOwnersMap(
  raw: Record<string, PropertyOwnership> | undefined
): Record<number, PropertyOwnership> {
  const out: Record<number, PropertyOwnership> = {};
  if (!raw) return out;
  for (const [k, v] of Object.entries(raw)) {
    out[Number(k)] = v;
  }
  return out;
}

function isTradeOffer(obj: unknown): obj is TradeOffer {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    'fromId' in obj &&
    'toId' in obj &&
    typeof (obj as TradeOffer).fromId === 'number' &&
    typeof (obj as TradeOffer).toId === 'number'
  );
}

function isAuctionState(obj: unknown): obj is AuctionState {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    'spaceId' in obj &&
    'highestBid' in obj &&
    'activeBidderIdx' in obj &&
    typeof (obj as AuctionState).spaceId === 'number' &&
    typeof (obj as AuctionState).highestBid === 'number' &&
    typeof (obj as AuctionState).activeBidderIdx === 'number'
  );
}

/** Attempt to liquidate AI assets (investments -> structures -> mortgages) to cover negative cash */
function autoLiquidateAi(
  ai: Player,
  owners: Record<number, PropertyOwnership>,
  pushLog: (msg: string, tone?: LogTone) => void
): void {
  if (ai.cash >= 0) return;
  // 1. Sell investments first
  for (const inv of INVESTMENTS) {
    while (ai.cash < 0 && (ai.investments?.[inv.id] || 0) > 0) {
      ai.investments[inv.id] -= 1;
      ai.cash += inv.unit;
      pushLog(`${ai.name} liquidated 1 unit of ${inv.name} to cover debt.`, 'cyan');
    }
  }
  // 2. Sell structures evenly
  let soldAny = true;
  while (ai.cash < 0 && soldAny) {
    soldAny = false;
    for (const [sidStr, info] of Object.entries(owners)) {
      const sid = Number(sidStr);
      const sp = SPACES[sid];
      if (info.ownerId === ai.id && info.level > 0 && sp && canSellEvenly(sid, ai.id, owners)) {
        info.level -= 1;
        const refund = getStructureRefund(sp);
        ai.cash += refund;
        pushLog(`${ai.name} sold a level at ${sp.name} (+${fmtShort(refund)}) to stay solvent.`, 'gold');
        soldAny = true;
        if (ai.cash >= 0) break;
      }
    }
  }
  // 3. Mortgage unimproved properties
  for (const [sidStr, info] of Object.entries(owners)) {
    if (ai.cash >= 0) break;
    const sid = Number(sidStr);
    const sp = SPACES[sid];
    if (
      info.ownerId === ai.id &&
      !info.mortgaged &&
      !info.bashi &&
      sp &&
      !hasGroupBuildings(sp.group, owners)
    ) {
      info.mortgaged = true;
      const mort = getMortgageValue(sp);
      ai.cash += mort;
      pushLog(`${ai.name} mortgaged ${sp.name} (+${fmtShort(mort)}) to cover debt.`, 'gold');
    }
  }
}

/** Transfer all assets of a bankrupt player to creditorId (or back to the Bank if null) */
function settleBankruptAssets(
  bankruptPlayer: Player,
  creditorId: number | null,
  players: Player[],
  owners: Record<number, PropertyOwnership>,
  pushLog: (msg: string, tone?: LogTone) => void
): void {
  bankruptPlayer.bankrupt = true;
  bankruptPlayer.inJail = false;
  const creditor =
    creditorId !== null ? players.find((p) => p.id === creditorId && !p.bankrupt) : undefined;

  if (creditor) {
    const pardons = bankruptPlayer.jailFreeCards || 0;
    if (pardons > 0) {
      creditor.jailFreeCards = (creditor.jailFreeCards || 0) + pardons;
      bankruptPlayer.jailFreeCards = 0;
    }
    let transferred = 0;
    for (const [sidStr, info] of Object.entries(owners)) {
      if (info.ownerId === bankruptPlayer.id) {
        owners[Number(sidStr)] = { ...info, ownerId: creditor.id };
        transferred += 1;
      }
    }
    pushLog(
      `${bankruptPlayer.name} went bankrupt to ${creditor.name}${
        transferred > 0 ? ` — ${transferred} hubs transferred!` : '!'
      }`,
      'red'
    );
  } else {
    for (const [sidStr, info] of Object.entries(owners)) {
      if (info.ownerId === bankruptPlayer.id) {
        delete owners[Number(sidStr)];
      }
    }
    bankruptPlayer.jailFreeCards = 0;
    pushLog(`${bankruptPlayer.name} declared bankruptcy — all hubs returned to the Kano market!`, 'red');
  }
}

function isLegacyAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android\s+[4567]\b/i.test(navigator.userAgent || '');
}

function getRoomParamFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const search = window.location.search || '';
  if (!search) return null;
  try {
    if (typeof URLSearchParams !== 'undefined') {
      const val = new URLSearchParams(search).get('room');
      if (val) return val.trim().toUpperCase();
    }
  } catch {
    // Fall through to regex parser for older Android WebViews
  }
  const match = search.match(/(?:^|[?&])room=([^&]+)/i);
  if (!match || !match[1]) return null;
  try {
    return decodeURIComponent(match[1].replace(/\+/g, ' ')).trim().toUpperCase();
  } catch {
    return match[1].trim().toUpperCase();
  }
}

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand for Android 6 Chrome < 66 and embedded WebViews
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

export default function App() {
  // Hydrate saved match & player preferences once on mount (prevents lobby flash on refresh)
  const bootRef = useRef<{
    local: ReturnType<typeof loadSavedSession> extends infer T
      ? Extract<T, { mode: 'local' }> | null
      : null;
    online: SavedOnlineSession | null;
    prefs: ReturnType<typeof loadSavedPrefs>;
    hasUrlInvite: boolean;
    sessionExpiredOnBoot: boolean;
  } | null>(null);

  if (bootRef.current === null) {
    let hasUrlInvite = false;
    try {
      const invited = getRoomParamFromUrl();
      hasUrlInvite = Boolean(invited && /^[A-Z2-9]{4}$/.test(invited));
    } catch {
      hasUrlInvite = false;
    }
    const loaded = hasUrlInvite
      ? { session: null, expired: false }
      : loadSavedSessionWithStatus();
    const saved = loaded.session;
    bootRef.current = {
      local: saved && saved.mode === 'local' ? saved : null,
      online: saved && saved.mode === 'online' ? saved : null,
      prefs: loadSavedPrefs(),
      hasUrlInvite,
      sessionExpiredOnBoot: loaded.expired,
    };
  }
  const boot = bootRef.current;

  // Core Game State (automatically restored if a saved local match exists)
  const [players, setPlayers] = useState<Player[]>(() => boot.local?.players ?? []);
  const [owners, setOwners] = useState<Record<number, PropertyOwnership>>(
    () => boot.local?.owners ?? {}
  );
  const [currentPlayerIdx, setCurrentPlayerIdx] = useState(
    () => boot.local?.currentPlayerIdx ?? 0
  );
  const [durbarPot, setDurbarPot] = useState(() => boot.local?.durbarPot ?? 0);
  const [hasRolled, setHasRolled] = useState(() => boot.local?.hasRolled ?? false);
  const [doublesStreak, setDoublesStreak] = useState(() => boot.local?.doublesStreak ?? 0);
  const [lastCreditorId, setLastCreditorId] = useState<number | null>(
    () => boot.local?.lastCreditorId ?? null
  );
  const [isBusy, setIsBusy] = useState(false);
  const [autoTurnSecondsLeft, setAutoTurnSecondsLeft] = useState<number | null>(null);
  const [gameActive, setGameActive] = useState(() => Boolean(boot.local));
  const [lastDice, setLastDice] = useState<[number, number]>(
    () => boot.local?.lastDice ?? [4, 3]
  );
  const [isSpinningDice, setIsSpinningDice] = useState(false);
  const [diceSpinSeed, setDiceSpinSeed] = useState(0);
  const [hoppingPlayerId, setHoppingPlayerId] = useState<number | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>(() => boot.local?.logs ?? []);
  const [sessionStats, setSessionStats] = useState<SessionStats>(
    () =>
      boot.local?.sessionStats ?? {
        turns: 0,
        deals: 0,
        highestNet: STARTING_CASH,
      }
  );
  const [moveHistory, setMoveHistory] = useState<GameSnapshot[]>(
    () => boot.local?.moveHistory ?? []
  );

  // Pacing, Floating Feedback, Auctions & Negotiation
  const [matchFormat, setMatchFormat] = useState<MatchFormat>(
    () => boot.local?.matchFormat ?? boot.online?.matchFormat ?? boot.prefs.matchFormat ?? 'classic'
  );
  const [roundCount, setRoundCount] = useState(() => boot.local?.roundCount ?? 0);
  const [floatingEffects, setFloatingEffects] = useState<FloatingEffect[]>([]);
  const [auction, setAuction] = useState<AuctionState | null>(null);
  const [tradeOpen, setTradeOpen] = useState(false);
  const [counterFrom, setCounterFrom] = useState<TradeOffer | null>(null);
  const [tradeFeedback, setTradeFeedback] = useState('');
  const [pendingTrade, setPendingTrade] = useState<TradeOffer | null>(
    () => boot.local?.pendingTrade ?? null
  );

  // UI & Modal State
  const [setupOpen, setSetupOpen] = useState(() => !boot.local);
  const [initialLobbyTab, setInitialLobbyTab] = useState<'local' | 'online'>(() =>
    boot.online ? 'online' : 'local'
  );
  const [invitedRoomCode, setInvitedRoomCode] = useState<string | null>(null);
  const [tileModalState, setTileModalState] = useState<{
    spaceId: number | null;
    justLanded: boolean;
  }>({ spaceId: null, justLanded: false });
  const [drawnCard, setDrawnCard] = useState<DrawnCardState | null>(null);
  const [investOpen, setInvestOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [endGameConfirmOpen, setEndGameConfirmOpen] = useState(false);
  const [victoryText, setVictoryText] = useState<string | null>(null);
  const [victorySummary, setVictorySummary] = useState<WinningsEmailPayload | null>(null);
  const [emailStatus, setEmailStatus] = useState<EmailDeliveryStatus>({ state: 'idle' });
  const autoEmailSentKeyRef = useRef<string | null>(null);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(() =>
    boot.sessionExpiredOnBoot
      ? 'Your previous session expired after 3 minutes of inactivity. Start a new match or join a room.'
      : null
  );
  const [idleWarningSeconds, setIdleWarningSeconds] = useState<number | null>(null);
  const lastActivityAtRef = useRef<number>(Date.now());
  const lastTouchPersistRef = useRef<number>(0);
  const [mobileSection, setMobileSection] = useState<'board' | 'ledger' | 'feed'>('board');
  const [commsTab, setCommsTab] = useState<'chat' | 'activity'>('chat');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(
    () => boot.local?.chatMessages ?? []
  );
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const lastSeenChatCountRef = useRef(boot.local?.chatMessages?.length ?? 0);

  // Lobby Configuration (Custom Avatars & Color Themes — restored from saved prefs)
  const [localPlayerName, setLocalPlayerName] = useState(
    () => boot.prefs.localPlayerName || 'Sarkin Trade'
  );
  const [p1AvatarId, setP1AvatarId] = useState(() => boot.prefs.p1AvatarId || 'dala');
  const [p1ThemeId, setP1ThemeId] = useState(() => boot.prefs.p1ThemeId || 'royal-gold');
  const [p2PlayerName, setP2PlayerName] = useState(() => boot.prefs.p2PlayerName || 'Player 2');
  const [p2AvatarId, setP2AvatarId] = useState(() => boot.prefs.p2AvatarId || 'plane');
  const [p2ThemeId, setP2ThemeId] = useState(() => boot.prefs.p2ThemeId || 'enovate-cyan');
  const [localMode, setLocalMode] = useState<LocalModeOption>(
    () => boot.local?.localMode ?? boot.prefs.localMode ?? '2ai'
  );

  // Camera & Audio (Default to smooth 2D on legacy Android 4-7 GPUs unless user chose 3D)
  const [is3D, setIs3D] = useState(() => boot.prefs.is3D ?? !isLegacyAndroidDevice());
  const [camRotX, setCamRotX] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 12 : 32
  );
  const [camRotZ, setCamRotZ] = useState(0);
  const [soundMuted, setSoundMuted] = useState(() => boot.prefs.soundMuted ?? false);

  // Firebase Auth & Online Multiplayer State
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomDoc | null>(null);
  const [myPlayerId, setMyPlayerId] = useState(0);
  const [isHost, setIsHost] = useState(false);
  const [onlinePlayerName, setOnlinePlayerName] = useState(
    () => boot.prefs.onlinePlayerName || 'Kano Trader'
  );
  const [joinCode, setJoinCode] = useState('');
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Hall of Fame
  const [hallOfFame, setHallOfFame] = useState<HallOfFameEntry[]>(() => loadLocalHof());
  const [loadingHof, setLoadingHof] = useState(false);

  // Refs for safe async animations, cancellation & online session auto-restore
  const sessionTokenRef = useRef(0);
  const roomUnsubRef = useRef<Unsubscribe | null>(null);
  const pendingOnlineRestoreRef = useRef<SavedOnlineSession | null>(boot.online);
  const prevAuctionSpaceRef = useRef<number | null>(null);
  const soundMutedRef = useRef(soundMuted);
  soundMutedRef.current = soundMuted;

  const stateRef = useRef({
    players,
    owners,
    currentPlayerIdx,
    durbarPot,
    hasRolled,
    doublesStreak,
    lastCreditorId,
    isBusy,
    gameActive,
    isPaused,
    lastDice,
    logs,
    sessionStats,
    matchFormat,
    roundCount,
    pendingTrade,
    auction,
    isOnline,
    roomCode,
    myPlayerId,
    authUser,
  });
  stateRef.current = {
    players,
    owners,
    currentPlayerIdx,
    durbarPot,
    hasRolled,
    doublesStreak,
    lastCreditorId,
    isBusy,
    gameActive,
    isPaused,
    lastDice,
    logs,
    sessionStats,
    matchFormat,
    roundCount,
    pendingTrade,
    auction,
    isOnline,
    roomCode,
    myPlayerId,
    authUser,
  };

  // Floating Naira Popup Helper
  const spawnFloat = useCallback(
    (spaceId: number | 'center', text: string, tone: FloatingEffect['tone']) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setFloatingEffects((prev) => [...prev.slice(-10), { id, spaceId, text, tone }]);
      window.setTimeout(() => {
        setFloatingEffects((prev) => prev.filter((item) => item.id !== id));
      }, 1650);
    },
    []
  );

  // Tag legacy Android 4-7 browsers for lightweight GPU styling and parse invite link (?room=XXXX)
  useEffect(() => {
    if (isLegacyAndroidDevice()) {
      document.documentElement.classList.add('legacy-android');
    }
    try {
      const invited = getRoomParamFromUrl();
      if (invited && /^[A-Z2-9]{4}$/.test(invited)) {
        setInvitedRoomCode(invited);
        setJoinCode(invited);
        setInitialLobbyTab('online');
        setSetupOpen(true);
      }
    } catch {
      // Ignore URL parse errors
    }
  }, []);

  // Global tactile synthesized click feedback for all active UI buttons
  useEffect(() => {
    const onGlobalButtonClick = (event: MouseEvent) => {
      if (soundMutedRef.current) return;
      const target = event.target as HTMLElement | null;
      if (!target || typeof target.closest !== 'function') return;
      const btn = target.closest('button');
      if (!btn || btn.disabled || btn.dataset.sfx === 'none') return;

      const label = (btn.getAttribute('aria-label') || btn.textContent || '').trim().toLowerCase();
      const cls = btn.className || '';
      if (
        label === '✕' ||
        label.startsWith('close') ||
        label.startsWith('back') ||
        label === 'cancel' ||
        label.startsWith('pass')
      ) {
        playButtonClick(false, 'back');
      } else if (
        cls.includes('btn-gold') ||
        cls.includes('btn-cyan') ||
        cls.includes('btn-terracotta')
      ) {
        playButtonClick(false, 'primary');
      } else {
        playButtonClick(false, 'soft');
      }
    };
    document.addEventListener('click', onGlobalButtonClick, true);
    return () => document.removeEventListener('click', onGlobalButtonClick, true);
  }, []);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      if (user?.displayName) {
        setOnlinePlayerName((prev) =>
          prev === 'Kano Trader' ? user.displayName!.split(' ')[0].slice(0, 16) : prev
        );
      }
    });
    return unsub;
  }, []);

  // Cleanup room listener on unmount
  useEffect(() => {
    return () => {
      if (roomUnsubRef.current) {
        roomUnsubRef.current();
      }
    };
  }, []);

  const syncOnlineIfNeeded = useCallback(
    async (overrides: {
      players: Player[];
      owners: Record<number, PropertyOwnership>;
      durbarPot: number;
      currentPlayerIdx: number;
      turnCount?: number;
      pendingTrade?: TradeOffer | null;
      activeAuction?: AuctionState | null;
      hasRolled: boolean;
      lastDice: [number, number];
      logs: LogEntry[];
      status?: 'playing' | 'finished';
      winnerName?: string;
    }) => {
      const {
        isOnline: onlineNow,
        roomCode: codeNow,
        roundCount: rc,
        pendingTrade: pt,
        auction: auc,
      } = stateRef.current;
      if (!onlineNow || !codeNow) return;
      const tradeToWrite =
        overrides.pendingTrade === undefined
          ? pt
            ? (pt as unknown as Record<string, unknown>)
            : {}
          : overrides.pendingTrade
            ? (overrides.pendingTrade as unknown as Record<string, unknown>)
            : {};
      const auctionToWrite =
        overrides.activeAuction === undefined
          ? auc
            ? (auc as unknown as Record<string, unknown>)
            : {}
          : overrides.activeAuction
            ? (overrides.activeAuction as unknown as Record<string, unknown>)
            : {};
      try {
        await pushFirestoreRoomState(codeNow, {
          players: overrides.players,
          owners: overrides.owners,
          durbarPot: overrides.durbarPot,
          currentPlayerIdx: overrides.currentPlayerIdx,
          turnCount: overrides.turnCount ?? rc,
          pendingTrade: tradeToWrite,
          activeAuction: auctionToWrite,
          hasRolled: overrides.hasRolled,
          lastDice: overrides.lastDice,
          logs: overrides.logs,
          status: overrides.status || 'playing',
          winnerName: overrides.winnerName || '',
        });
      } catch (err) {
        console.error('Online sync failed:', err);
      }
    },
    []
  );

  const pushSnapshot = useCallback(() => {
    const s = stateRef.current;
    if (s.isOnline || !s.gameActive) return;
    const snap: GameSnapshot = JSON.parse(
      JSON.stringify({
        players: s.players,
        owners: s.owners,
        currentPlayerIdx: s.currentPlayerIdx,
        durbarPot: s.durbarPot,
        hasRolled: s.hasRolled,
        doublesStreak: s.doublesStreak,
        lastDice: s.lastDice,
        logs: s.logs.slice(0, 25),
        sessionStats: s.sessionStats,
        roundCount: s.roundCount,
      })
    );
    setMoveHistory((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snap]);
  }, []);

  const handleUndo = useCallback(() => {
    const s = stateRef.current;
    if (s.isOnline || s.isBusy) return;
    setMoveHistory((prev) => {
      if (prev.length === 0) return prev;
      const snap = prev[prev.length - 1];
      sessionTokenRef.current += 1;
      setPlayers(snap.players);
      setOwners(snap.owners);
      setCurrentPlayerIdx(snap.currentPlayerIdx);
      setDurbarPot(snap.durbarPot);
      setHasRolled(snap.hasRolled);
      setDoublesStreak(snap.doublesStreak || 0);
      setLastDice(snap.lastDice);
      setSessionStats(snap.sessionStats);
      setRoundCount(snap.roundCount || 0);
      setLogs([makeLog('Rewound to previous turn snapshot.', 'cyan'), ...snap.logs].slice(0, 35));
      setTileModalState({ spaceId: null, justLanded: false });
      setDrawnCard(null);
      setAuction(null);
      setPendingTrade(null);
      return prev.slice(0, -1);
    });
  }, []);

  const recordVictory = useCallback(
    async (
      winner: Player,
      finalOwners: Record<number, PropertyOwnership>,
      stats: SessionStats,
      onlineMode: boolean
    ) => {
      const nw = calcNetWorth(winner, finalOwners);
      const localEntry: HallOfFameEntry = {
        id: `local_${Date.now()}`,
        playerName: winner.name,
        tokenId: winner.token.id,
        netWorth: nw.total,
        turns: stats.turns,
        deals: stats.deals,
        mode: onlineMode ? 'online' : 'local',
        createdAtMs: Date.now(),
      };
      const updatedLocal = saveLocalHof(localEntry);
      setHallOfFame(updatedLocal);

      const user = stateRef.current.authUser;
      if (user) {
        try {
          await recordCloudHallOfFame(user, {
            playerName: winner.name,
            tokenId: winner.token.id,
            netWorth: nw.total,
            turns: stats.turns,
            deals: stats.deals,
            mode: onlineMode ? 'online' : 'local',
          });
        } catch (err) {
          console.warn('Cloud Hall of Fame save skipped:', err);
        }
      }
    },
    []
  );

  const buildWinningsPayload = useCallback(
    (
      winner: Player,
      allPlayers: Player[],
      finalOwners: Record<number, PropertyOwnership>,
      format: MatchFormat,
      stats: SessionStats,
      onlineMode: boolean,
      activeRoomCode: string | null,
      currentUserUid?: string
    ): WinningsEmailPayload => {
      const winnerNw = calcNetWorth(winner, finalOwners);
      const ownerCounts: Record<number, number> = {};
      Object.values(finalOwners).forEach((info) => {
        ownerCounts[info.ownerId] = (ownerCounts[info.ownerId] || 0) + 1;
      });

      const standings = allPlayers
        .map((pl) => ({
          name: pl.name,
          emoji: pl.token.emoji,
          netWorth: calcNetWorth(pl, finalOwners).total,
          cash: pl.cash,
          properties: ownerCounts[pl.id] || 0,
          bankrupt: pl.bankrupt,
        }))
        .sort((a, b) => b.netWorth - a.netWorth);

      const isCurrentUserWinner = onlineMode
        ? Boolean(currentUserUid && winner.uid === currentUserUid)
        : !winner.isAI;

      return {
        winnerName: winner.name,
        winnerEmoji: winner.token.emoji,
        netWorth: winnerNw.total,
        cash: winner.cash,
        propertyCount: ownerCounts[winner.id] || 0,
        turns: stats.turns,
        deals: stats.deals,
        matchMode: format,
        isOnline: onlineMode,
        roomCode: activeRoomCode,
        standings,
        isCurrentUserWinner,
      };
    },
    []
  );

  const dispatchWinningsEmail = useCallback(
    async (payload: WinningsEmailPayload, user: User) => {
      setEmailStatus({ state: 'sending' });
      const res = await sendWinningsEmail(user, payload);
      if (res.ok) {
        setEmailStatus({
          state: 'sent',
          sentTo: res.sentTo || user.email || undefined,
        });
      } else if (res.configured === false) {
        setEmailStatus({
          state: 'unconfigured',
          message:
            res.error ||
            'Add RESEND_API_KEY in Secrets / Vercel Environment Variables to send winnings emails.',
        });
      } else {
        setEmailStatus({
          state: 'error',
          message: res.error || 'Could not deliver winnings email.',
        });
      }
    },
    []
  );

  const handleSendWinningsEmail = useCallback(() => {
    if (!victorySummary || !authUser) return;
    void dispatchWinningsEmail(victorySummary, authUser);
  }, [victorySummary, authUser, dispatchWinningsEmail]);

  const handleSignInForVictoryEmail = useCallback(async () => {
    try {
      const signedIn = await signInWithGoogle();
      if (signedIn && victorySummary) {
        void dispatchWinningsEmail(victorySummary, signedIn);
      }
    } catch (err) {
      setEmailStatus({
        state: 'error',
        message: err instanceof Error ? err.message : 'Google sign-in was cancelled.',
      });
    }
  }, [victorySummary, dispatchWinningsEmail]);

  // Automatically email the winnings certificate once when the signed-in player wins
  useEffect(() => {
    if (!victorySummary || !authUser || !authUser.emailVerified) return;
    if (!victorySummary.isCurrentUserWinner) return;
    const key = `${victorySummary.winnerName}_${victorySummary.netWorth}_${victorySummary.turns}_${victorySummary.roomCode || 'local'}`;
    if (autoEmailSentKeyRef.current === key) return;
    autoEmailSentKeyRef.current = key;
    void dispatchWinningsEmail(victorySummary, authUser);
  }, [victorySummary, authUser, dispatchWinningsEmail]);

  // Unified Victory Condition Evaluator (Elimination, 15-Round Quick Match, ₦4.0M Wealth Race)
  const evaluateVictory = useCallback(
    (
      nextPlayers: Player[],
      nextOwners: Record<number, PropertyOwnership>,
      nextRoundCount: number,
      format: MatchFormat,
      stats: SessionStats,
      onlineMode: boolean
    ): { finished: boolean; winnerName: string } => {
      const alive = nextPlayers.filter((x) => !x.bankrupt);
      const sNow = stateRef.current;

      if (alive.length === 1) {
        const winner = alive[0];
        const nw = calcNetWorth(winner, nextOwners);
        playVictoryFanfare(soundMutedRef.current);
        setGameActive(false);
        setVictoryText(
          `${winner.name} reigns supreme over Kano's markets & tech hubs with a Net Worth of ${fmt(
            nw.total
          )}!`
        );
        setEmailStatus({ state: 'idle' });
        setVictorySummary(
          buildWinningsPayload(
            winner,
            nextPlayers,
            nextOwners,
            format,
            stats,
            onlineMode,
            sNow.roomCode,
            sNow.authUser?.uid
          )
        );
        void recordVictory(winner, nextOwners, stats, onlineMode);
        return { finished: true, winnerName: winner.name };
      }

      if (format === 'wealth4m') {
        const wealthy = alive
          .map((pl) => ({ pl, nw: calcNetWorth(pl, nextOwners).total }))
          .filter((x) => x.nw >= WEALTH_GOAL)
          .sort((a, b) => b.nw - a.nw);
        if (wealthy.length > 0) {
          const { pl: winner, nw } = wealthy[0];
          playVictoryFanfare(soundMutedRef.current);
          setGameActive(false);
          setVictoryText(
            `${winner.name} hit the ${fmtShort(WEALTH_GOAL)} Wealth Race goal first with ${fmt(nw)}!`
          );
          setEmailStatus({ state: 'idle' });
          setVictorySummary(
            buildWinningsPayload(
              winner,
              nextPlayers,
              nextOwners,
              format,
              stats,
              onlineMode,
              sNow.roomCode,
              sNow.authUser?.uid
            )
          );
          void recordVictory(winner, nextOwners, stats, onlineMode);
          return { finished: true, winnerName: winner.name };
        }
      }

      if (format === 'quick15' && nextRoundCount >= QUICK_MATCH_TURNS) {
        const ranked = alive
          .map((pl) => ({ pl, nw: calcNetWorth(pl, nextOwners).total }))
          .sort((a, b) => b.nw - a.nw);
        if (ranked.length > 0) {
          const { pl: winner, nw } = ranked[0];
          playVictoryFanfare(soundMutedRef.current);
          setGameActive(false);
          setVictoryText(
            `15 Rounds complete! ${winner.name} wins the Quick Match with a Net Worth of ${fmt(nw)}!`
          );
          setEmailStatus({ state: 'idle' });
          setVictorySummary(
            buildWinningsPayload(
              winner,
              nextPlayers,
              nextOwners,
              format,
              stats,
              onlineMode,
              sNow.roomCode,
              sNow.authUser?.uid
            )
          );
          void recordVictory(winner, nextOwners, stats, onlineMode);
          return { finished: true, winnerName: winner.name };
        }
      }

      return { finished: false, winnerName: '' };
    },
    [buildWinningsPayload, recordVictory]
  );

  // Start Solo / Local Match
  const startLocalGame = useCallback(() => {
    if (roomUnsubRef.current) {
      roomUnsubRef.current();
      roomUnsubRef.current = null;
    }
    sessionTokenRef.current += 1;

    setIsOnline(false);
    setRoomCode(null);
    setOnlineRoom(null);
    setIsHost(false);
    setMyPlayerId(0);
    setChatMessages([]);
    setUnreadChatCount(0);
    lastSeenChatCountRef.current = 0;

    const name = localPlayerName.trim() || 'Sarkin Trade';
    const myToken = buildCustomToken(p1AvatarId, p1ThemeId);
    const otherTokens = TOKENS.filter(
      (t) => t.emoji !== myToken.emoji && t.themeId !== myToken.themeId
    );
    const fallbackPool =
      otherTokens.length >= 3 ? otherTokens : TOKENS.filter((t) => t.emoji !== myToken.emoji);

    const nextPlayers: Player[] = [
      {
        id: 0,
        name,
        token: myToken,
        cash: STARTING_CASH,
        pos: 0,
        inJail: false,
        jailTurns: 0,
        jailFreeCards: 0,
        bankrupt: false,
        isAI: false,
        investments: {},
      },
    ];

    if (localMode === '2p') {
      const p2Token = buildCustomToken(p2AvatarId, p2ThemeId);
      nextPlayers.push({
        id: 1,
        name: p2PlayerName.trim() || 'Player 2',
        token: p2Token,
        cash: STARTING_CASH,
        pos: 0,
        inJail: false,
        jailTurns: 0,
        jailFreeCards: 0,
        bankrupt: false,
        isAI: false,
        investments: {},
      });
    } else {
      const aiCount = parseInt(localMode, 10) || 2;
      const aiNames = ['Alhaji Musa', 'Hajiya Amina', 'Tech Aminu'];
      for (let i = 0; i < aiCount; i++) {
        nextPlayers.push({
          id: i + 1,
          name: aiNames[i],
          token: fallbackPool[i % fallbackPool.length],
          cash: STARTING_CASH,
          pos: 0,
          inJail: false,
          jailTurns: 0,
          jailFreeCards: 0,
          bankrupt: false,
          isAI: true,
          investments: {},
        });
      }
    }

    setPlayers(nextPlayers);
    setOwners({});
    setDurbarPot(0);
    setCurrentPlayerIdx(0);
    setHasRolled(false);
    setDoublesStreak(0);
    setLastCreditorId(null);
    setRoundCount(0);
    setIsBusy(false);
    setGameActive(true);
    setIsPaused(false);
    setVictoryText(null);
    setVictorySummary(null);
    setEmailStatus({ state: 'idle' });
    autoEmailSentKeyRef.current = null;
    setSessionExpiredNotice(null);
    setIdleWarningSeconds(null);
    lastActivityAtRef.current = Date.now();
    setDrawnCard(null);
    setAuction(null);
    setPendingTrade(null);
    setCounterFrom(null);
    setTradeOpen(false);
    setTileModalState({ spaceId: null, justLanded: false });
    setMoveHistory([]);
    setSessionStats({ turns: 0, deals: 0, highestNet: STARTING_CASH });
    setLastDice([4, 3]);
    setLogs([
      makeLog(
        `Welcome to Kanopoly 3D! Mode: ${
          matchFormat === 'quick15'
            ? 'Quick Match (15 Rounds)'
            : matchFormat === 'wealth4m'
              ? 'Wealth Race (₦4.0M Goal)'
              : 'Classic Monopoly'
        }.`,
        'gold'
      ),
    ]);
    setSetupOpen(false);
  }, [
    localMode,
    localPlayerName,
    p1AvatarId,
    p1ThemeId,
    p2PlayerName,
    p2AvatarId,
    p2ThemeId,
    matchFormat,
  ]);

  // Core End Turn
  const endTurn = useCallback(async () => {
    const s = stateRef.current;
    if (!s.gameActive || s.isBusy) return;
    if (s.isOnline && s.players[s.currentPlayerIdx]?.id !== s.myPlayerId) return;
    const active = s.players[s.currentPlayerIdx];
    if (active && !active.isAI && !active.bankrupt && active.cash < 0) return;

    let nextIdx = s.currentPlayerIdx;
    let tries = 0;
    let wrapped = false;
    do {
      const prev = nextIdx;
      nextIdx = (nextIdx + 1) % s.players.length;
      if (nextIdx <= prev) wrapped = true;
      tries++;
    } while (s.players[nextIdx]?.bankrupt && tries <= s.players.length);

    const nextRound = wrapped ? s.roundCount + 1 : s.roundCount;
    setRoundCount(nextRound);
    setHasRolled(false);
    setDoublesStreak(0);
    setLastCreditorId(null);
    setCurrentPlayerIdx(nextIdx);
    setTileModalState({ spaceId: null, justLanded: false });

    const victory = evaluateVictory(
      s.players,
      s.owners,
      nextRound,
      s.matchFormat,
      s.sessionStats,
      s.isOnline
    );

    await syncOnlineIfNeeded({
      players: s.players,
      owners: s.owners,
      durbarPot: s.durbarPot,
      currentPlayerIdx: nextIdx,
      turnCount: nextRound,
      hasRolled: false,
      lastDice: s.lastDice,
      logs: s.logs,
      status: victory.finished ? 'finished' : 'playing',
      winnerName: victory.winnerName,
    });
  }, [evaluateVictory, syncOnlineIfNeeded]);

  // Start Kasuwa Property Auction (immediately opens live Bid popup for all players!)
  const startAuctionForSpace = useCallback(
    (spaceId: number, startIdx?: number) => {
      const s = stateRef.current;
      const sp = SPACES[spaceId];
      if (!sp || !sp.price || s.owners[spaceId]) return;
      const opening = Math.round(sp.price * 0.5);
      const activeIds = s.players.filter((p) => !p.bankrupt);
      if (activeIds.length === 0) return;
      const idx = startIdx ?? s.currentPlayerIdx;

      const nextAuction: AuctionState = {
        spaceId,
        highestBid: opening,
        highestBidderId: null,
        passedPlayerIds: [],
        activeBidderIdx: idx,
        statusMessage: `Live bid started for ${sp.name} at ${fmtShort(opening)} — place your bids!`,
      };

      const nextLogs = [
        makeLog(`🔨 LIVE BID STARTED! ${sp.name} opens at ${fmtShort(opening)}.`, 'cyan'),
        ...s.logs,
      ].slice(0, 35);

      prevAuctionSpaceRef.current = spaceId;
      setTileModalState({ spaceId: null, justLanded: false });
      setInvestOpen(false);
      setLeaderboardOpen(false);
      setRulesOpen(false);
      setMobileSection('board');
      playGavelStrike(soundMutedRef.current);
      spawnFloat('center', `🔨 BIDDING: ${sp.name}`, 'cyan');
      setLogs(nextLogs);
      setAuction(nextAuction);

      if (s.isOnline) {
        void syncOnlineIfNeeded({
          players: s.players,
          owners: s.owners,
          durbarPot: s.durbarPot,
          currentPlayerIdx: s.currentPlayerIdx,
          activeAuction: nextAuction,
          hasRolled: s.hasRolled,
          lastDice: s.lastDice,
          logs: nextLogs,
        });
      }
    },
    [spawnFloat, syncOnlineIfNeeded]
  );

  // Core Roll & Turn Resolution (Full Classic Monopoly Rules!)
  const handleRollDice = useCallback(async () => {
    const s = stateRef.current;
    const active = s.players[s.currentPlayerIdx];
    if (
      !s.gameActive ||
      s.isPaused ||
      s.isBusy ||
      s.hasRolled ||
      !active ||
      active.bankrupt ||
      (!active.isAI && active.cash < 0)
    ) {
      return;
    }
    if (s.isOnline && active.id !== s.myPlayerId) return;

    const mySession = sessionTokenRef.current;
    pushSnapshot();

    const nextStats: SessionStats = {
      ...s.sessionStats,
      turns: s.sessionStats.turns + 1,
    };
    setSessionStats(nextStats);
    setIsBusy(true);

    const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
    const nextOwners: Record<number, PropertyOwnership> = JSON.parse(JSON.stringify(s.owners));
    let nextPot = s.durbarPot;
    let nextLogs = [...s.logs];
    const p = nextPlayers[s.currentPlayerIdx];
    let creditorForDebt: number | null = null;
    let pendingAuctionSpaceId: number | null = null;

    const pushLog = (msg: string, tone: LogTone = 'default') => {
      nextLogs = [makeLog(msg, tone), ...nextLogs].slice(0, 35);
      setLogs(nextLogs);
    };

    // AI uses Royal Pardon Pass or pays Tribunal fine proactively
    if (p.isAI && p.inJail) {
      if ((p.jailFreeCards || 0) > 0) {
        p.jailFreeCards = (p.jailFreeCards || 1) - 1;
        p.inJail = false;
        p.jailTurns = 0;
        setPlayers([...nextPlayers]);
        spawnFloat(6, 'PARDON!', 'cyan');
        pushLog(`${p.name} used a Royal Pardon Pass to exit the Tribunal!`, 'cyan');
      } else if (p.cash >= 260000) {
        p.cash -= TRIBUNAL_FINE;
        nextPot += TRIBUNAL_FINE;
        p.inJail = false;
        p.jailTurns = 0;
        setDurbarPot(nextPot);
        setPlayers([...nextPlayers]);
        spawnFloat(6, '-₦100k', 'gold');
        pushLog(`${p.name} paid ₦100,000 settlement to leave Tribunal.`, 'gold');
      }
    }

    const d1 = Math.floor(Math.random() * 6) + 1;
    const d2 = Math.floor(Math.random() * 6) + 1;
    const diceTuple: [number, number] = [d1, d2];
    const isDoubles = d1 === d2;

    playDiceRoll(soundMutedRef.current);
    setLastDice(diceTuple);
    setDiceSpinSeed((prev) => prev + 1);
    setIsSpinningDice(true);

    await sleep(680);
    if (sessionTokenRef.current !== mySession) return;
    setIsSpinningDice(false);

    const total = d1 + d2;
    let escapedJailOnDoubles = false;

    if (p.inJail) {
      if (isDoubles) {
        p.inJail = false;
        p.jailTurns = 0;
        escapedJailOnDoubles = true;
        spawnFloat(6, 'DOUBLES FREE!', 'green');
        pushLog(`${p.name} rolled doubles (${d1}+${d2}) and walked free from Tribunal!`, 'green');
      } else if (p.jailTurns >= 2) {
        p.inJail = false;
        p.jailTurns = 0;
        p.cash -= TRIBUNAL_FINE;
        nextPot += TRIBUNAL_FINE;
        spawnFloat(6, '-₦100k', 'red');
        pushLog(`${p.name} served 3 turns, paid ₦100,000 fine, and exited Tribunal.`, 'gold');
      } else {
        p.jailTurns += 1;
        pushLog(`${p.name} rolled ${d1}+${d2} — still at the Tribunal (${p.jailTurns}/3).`, 'red');
        setPlayers([...nextPlayers]);
        setDurbarPot(nextPot);
        setDoublesStreak(0);
        setHasRolled(true);
        setIsBusy(false);
        await syncOnlineIfNeeded({
          players: nextPlayers,
          owners: nextOwners,
          durbarPot: nextPot,
          currentPlayerIdx: s.currentPlayerIdx,
          hasRolled: true,
          lastDice: diceTuple,
          logs: nextLogs,
        });
        return;
      }
    }

    // Classic Monopoly 3-Consecutive-Doubles Speeding Rule!
    const nextDoublesStreak = isDoubles && !escapedJailOnDoubles ? s.doublesStreak + 1 : 0;
    if (nextDoublesStreak >= 3) {
      p.pos = 6;
      p.inJail = true;
      p.jailTurns = 0;
      playTone(soundMutedRef.current, 180, 0.25, 'sawtooth', 0.055);
      spawnFloat(6, '3× DOUBLES!', 'red');
      pushLog(`${p.name} rolled 3 consecutive doubles! Sent straight to Kasuwa Tribunal!`, 'red');
      setPlayers([...nextPlayers]);
      setDoublesStreak(0);
      setHasRolled(true);
      setIsBusy(false);
      await syncOnlineIfNeeded({
        players: nextPlayers,
        owners: nextOwners,
        durbarPot: nextPot,
        currentPlayerIdx: s.currentPlayerIdx,
        hasRolled: true,
        lastDice: diceTuple,
        logs: nextLogs,
      });
      return;
    }

    if (isDoubles) {
      playDiceDoubles(soundMutedRef.current);
    }

    pushLog(
      `${p.name} rolled ${d1} + ${d2} = ${total}${isDoubles && !escapedJailOnDoubles ? ' (DOUBLES!)' : ''}.`,
      isDoubles && !escapedJailOnDoubles ? 'cyan' : 'default'
    );

    const creditPassGo = () => {
      p.cash += GO_SALARY;
      playCoinChime(soundMutedRef.current);
      spawnFloat(0, '+₦200k', 'gold');
      pushLog(`${p.name} passed Sabon Zongo (GO) — collected ₦200,000!`, 'gold');

      let totalDiv = 0;
      for (const inv of INVESTMENTS) {
        const units = p.investments?.[inv.id] || 0;
        if (units > 0) {
          const swing = 0.75 + Math.random() * 0.65;
          totalDiv += Math.round(units * inv.unit * inv.baseYield * swing);
        }
      }
      if (totalDiv > 0) {
        p.cash += totalDiv;
        spawnFloat('center', `DIV +${fmtShort(totalDiv)}`, 'cyan');
        pushLog(`${p.name} received ${fmt(totalDiv)} in investment dividends!`, 'cyan');
      }
    };

    // Step-by-step hopping movement
    for (let step = 0; step < total; step++) {
      if (sessionTokenRef.current !== mySession) return;
      p.pos = (p.pos + 1) % SPACES.length;
      playTokenHop(soundMutedRef.current, step);
      if (p.pos === 0) {
        creditPassGo();
      }
      setHoppingPlayerId(p.id);
      setPlayers([...nextPlayers]);
      await sleep(130);
    }
    setHoppingPlayerId(null);
    if (sessionTokenRef.current !== mySession) return;

    let sentToJailThisLanding = false;

    const resolvePropertyLanding = (landedSpaceId: number) => {
      const sp = SPACES[landedSpaceId];
      if (!sp || sp.type !== 'prop' || !sp.price) return;
      const info = nextOwners[sp.id];
      if (!info) {
        if (p.isAI) {
          if (p.cash >= sp.price * 1.15) {
            p.cash -= sp.price;
            nextOwners[sp.id] = { ownerId: p.id, level: 0, bashi: false, debt: 0, mortgaged: false };
            nextStats.deals += 1;
            playPropertyPurchase(soundMutedRef.current, false);
            spawnFloat(sp.id, `-${fmtShort(sp.price)}`, 'gold');
            pushLog(`${p.name} bought ${sp.name} for ${fmt(sp.price)}.`, 'gold');
          } else if (p.cash >= sp.price * 0.62) {
            const down = Math.round(sp.price * 0.5);
            p.cash -= down;
            nextOwners[sp.id] = {
              ownerId: p.id,
              level: 0,
              bashi: true,
              debt: sp.price - down,
              mortgaged: false,
            };
            nextStats.deals += 1;
            playPropertyPurchase(soundMutedRef.current, true);
            spawnFloat(sp.id, `BASHI -${fmtShort(down)}`, 'cyan');
            pushLog(`${p.name} acquired ${sp.name} on Bashi (50% down: ${fmt(down)}).`, 'cyan');
          } else {
            // Classic Monopoly: passing on an unowned property sends it to Auction!
            pendingAuctionSpaceId = sp.id;
            pushLog(`${p.name} passed on ${sp.name} — sending to Kasuwa Auction!`, 'cyan');
          }
        } else {
          setTileModalState({ spaceId: sp.id, justLanded: true });
        }
      } else if (info.ownerId !== p.id) {
        const owner = nextPlayers.find((pl) => pl.id === info.ownerId);
        if (owner && !owner.bankrupt) {
          if (info.bashi) {
            pushLog(`${sp.name} is on Bashi credit — rent is frozen!`, 'cyan');
          } else if (info.mortgaged) {
            pushLog(`${sp.name} is mortgaged — no rent owed!`, 'cyan');
          } else {
            const rent = calcRent(sp, info, nextOwners);
            p.cash -= rent;
            owner.cash += rent;
            creditorForDebt = owner.id;
            playRentPaid(soundMutedRef.current);
            spawnFloat(sp.id, `-${fmtShort(rent)}`, 'red');
            pushLog(`${p.name} paid ${fmt(rent)} rent to ${owner.name} at ${sp.name}.`, 'red');
          }
        }
      }
    };

    const sp = SPACES[p.pos];
    if (sp.type === 'gotojail') {
      p.pos = 6;
      p.inJail = true;
      p.jailTurns = 0;
      sentToJailThisLanding = true;
      playTone(soundMutedRef.current, 180, 0.25, 'sawtooth', 0.05);
      spawnFloat(6, 'TRIBUNAL!', 'red');
      pushLog(`${p.name} was sent to Kasuwa Tribunal!`, 'red');
    } else if (sp.type === 'parking') {
      if (nextPot > 0) {
        const won = nextPot;
        p.cash += won;
        nextPot = 0;
        playCoinChime(soundMutedRef.current);
        spawnFloat(12, `+${fmtShort(won)}`, 'green');
        spawnFloat('center', `POT +${fmtShort(won)}`, 'gold');
        pushLog(`${p.name} won the Durbar Pot: ${fmt(won)}!`, 'gold');
      } else {
        pushLog(`${p.name} rested at Durbar Square.`, 'default');
      }
    } else if (sp.type === 'card' && sp.deck) {
      const deckList = sp.deck === 'sarkin' ? SARKIN_CARDS : AMANA_CARDS;
      const card = deckList[Math.floor(Math.random() * deckList.length)];
      if (!p.isAI) {
        setDrawnCard({ deck: sp.deck, card });
      }
      if (card.grantsJailFree) {
        p.jailFreeCards = (p.jailFreeCards || 0) + 1;
        playCoinChime(soundMutedRef.current);
        spawnFloat(p.pos, '🎟️ PARDON!', 'cyan');
        pushLog(`${p.name} drew "${card.title}" — gained a Royal Pardon Pass!`, 'cyan');
      } else if (card.goToJail) {
        p.pos = 6;
        p.inJail = true;
        p.jailTurns = 0;
        sentToJailThisLanding = true;
        playTone(soundMutedRef.current, 180, 0.25, 'sawtooth', 0.05);
        spawnFloat(6, 'AUDIT JAIL!', 'red');
        pushLog(`${p.name} drew "${card.title}" — sent to Tribunal!`, 'red');
      } else if (typeof card.moveToSpaceId === 'number') {
        const dest = card.moveToSpaceId;
        if (dest <= p.pos) {
          creditPassGo();
        }
        p.pos = dest;
        setPlayers([...nextPlayers]);
        spawnFloat(dest, SPACES[dest].name.slice(0, 10), 'cyan');
        pushLog(`${p.name} drew "${card.title}" and advanced to ${SPACES[dest].name}!`, 'gold');
        resolvePropertyLanding(dest);
      } else if (card.perStructureFee) {
        let levels = 0;
        for (const info of Object.values(nextOwners)) {
          if (info.ownerId === p.id) levels += info.level || 0;
        }
        const fee = levels * card.perStructureFee;
        if (fee > 0) {
          p.cash -= fee;
          nextPot += fee;
          playTone(soundMutedRef.current, 240, 0.16, 'triangle', 0.05);
          spawnFloat(p.pos, `-${fmtShort(fee)}`, 'red');
          pushLog(`${p.name} paid ${fmt(fee)} in stall renovation fees (${levels} levels).`, 'red');
        } else {
          pushLog(`${p.name} drew "${card.title}" — no structures built yet, ₦0 fee!`, 'green');
        }
      } else {
        p.cash += card.cash;
        if (card.toPot && card.cash < 0) {
          nextPot += Math.abs(card.cash);
        }
        if (card.cash >= 0) {
          playCoinChime(soundMutedRef.current);
          spawnFloat(p.pos, `+${fmtShort(card.cash)}`, 'green');
        } else {
          playTone(soundMutedRef.current, 240, 0.16, 'triangle', 0.05);
          spawnFloat(p.pos, `-${fmtShort(Math.abs(card.cash))}`, 'red');
        }
        pushLog(
          `${p.name} drew "${card.title}" (${card.cash >= 0 ? '+' : ''}${fmtShort(card.cash)}).`,
          card.cash >= 0 ? 'gold' : 'red'
        );
      }
    } else if (sp.type === 'prop') {
      resolvePropertyLanding(sp.id);
    }

    // Handle AI bankruptcy (with auto-liquidation rescue first!) vs Human Debt Settlement Rescue
    if (p.cash < 0) {
      if (p.isAI) {
        autoLiquidateAi(p, nextOwners, pushLog);
        if (p.cash < 0) {
          settleBankruptAssets(p, creditorForDebt, nextPlayers, nextOwners, pushLog);
        }
      } else {
        setLastCreditorId(creditorForDebt);
        pushLog(
          `${p.name} has a negative balance (${fmt(p.cash)})! Mortgage hubs or sell Shagos to stay solvent.`,
          'red'
        );
      }
    }

    // AI opportunistic debt settlement / unmortgage / even building upgrade
    if (p.isAI && !p.bankrupt) {
      for (const [sidStr, info] of Object.entries(nextOwners)) {
        const sid = Number(sidStr);
        const propSp = SPACES[sid];
        if (!propSp) continue;
        if (info.ownerId === p.id && info.bashi && p.cash > info.debt + 180000) {
          p.cash -= info.debt;
          info.debt = 0;
          info.bashi = false;
          pushLog(`${p.name} cleared Bashi debt on ${propSp.name}.`, 'green');
          break;
        }
        if (info.ownerId === p.id && info.mortgaged) {
          const redeem = getUnmortgageCost(propSp);
          if (p.cash > redeem + 200000) {
            p.cash -= redeem;
            info.mortgaged = false;
            pushLog(`${p.name} redeemed mortgage on ${propSp.name}.`, 'green');
            break;
          }
        }
        if (
          info.ownerId === p.id &&
          propSp.buildCost &&
          canBuildEvenly(sid, p.id, nextOwners) &&
          p.cash > propSp.buildCost + 240000
        ) {
          p.cash -= propSp.buildCost;
          info.level += 1;
          spawnFloat(sid, `LV ${info.level}!`, 'cyan');
          pushLog(`${p.name} upgraded ${propSp.name} to Level ${info.level}!`, 'cyan');
          break;
        }
      }
    }

    const activeNet = calcNetWorth(p, nextOwners).total;
    if (activeNet > nextStats.highestNet) {
      nextStats.highestNet = activeNet;
    }

    // Determine whether player gets a Doubles Bonus Roll!
    const earnedBonusRoll =
      isDoubles && !escapedJailOnDoubles && !sentToJailThisLanding && !p.bankrupt && p.cash >= 0;
    const nextHasRolled = !earnedBonusRoll;
    if (earnedBonusRoll) {
      spawnFloat('center', 'DOUBLES! ROLL AGAIN', 'cyan');
    }

    setPlayers([...nextPlayers]);
    setOwners({ ...nextOwners });
    setDurbarPot(nextPot);
    setSessionStats(nextStats);
    setDoublesStreak(earnedBonusRoll ? nextDoublesStreak : 0);
    setHasRolled(nextHasRolled);
    setIsBusy(false);

    const victory = evaluateVictory(
      nextPlayers,
      nextOwners,
      s.roundCount,
      s.matchFormat,
      nextStats,
      s.isOnline
    );

    if (!victory.finished && pendingAuctionSpaceId !== null && !s.isOnline) {
      startAuctionForSpace(pendingAuctionSpaceId, s.currentPlayerIdx);
    }

    await syncOnlineIfNeeded({
      players: nextPlayers,
      owners: nextOwners,
      durbarPot: nextPot,
      currentPlayerIdx: s.currentPlayerIdx,
      hasRolled: nextHasRolled,
      lastDice: diceTuple,
      logs: nextLogs,
      status: victory.finished ? 'finished' : 'playing',
      winnerName: victory.winnerName,
    });
  }, [evaluateVictory, pushSnapshot, spawnFloat, startAuctionForSpace, syncOnlineIfNeeded]);

  // Automatic AI turn orchestration (paused whenever auction or incoming trade is active)
  useEffect(() => {
    if (!gameActive || isPaused || isBusy || isOnline || auction || pendingTrade) return;
    const active = players[currentPlayerIdx];
    if (!active || !active.isAI || active.bankrupt) return;

    const timer = window.setTimeout(() => {
      if (!hasRolled) {
        void handleRollDice();
      } else {
        void endTurn();
      }
    }, hasRolled ? 720 : 620);

    return () => window.clearTimeout(timer);
  }, [
    gameActive,
    isPaused,
    isBusy,
    isOnline,
    auction,
    pendingTrade,
    players,
    currentPlayerIdx,
    hasRolled,
    handleRollDice,
    endTurn,
  ]);

  // Automatic Human Turn Handoff: seamlessly passes turn once roll & any modal decision finish
  useEffect(() => {
    const active = players[currentPlayerIdx];
    const isHumanTurnReadyToEnd = Boolean(
      gameActive &&
        !isPaused &&
        !isBusy &&
        hasRolled &&
        !victoryText &&
        active &&
        !active.isAI &&
        !active.bankrupt &&
        active.cash >= 0 &&
        (!isOnline || active.id === myPlayerId) &&
        tileModalState.spaceId === null &&
        !drawnCard &&
        !auction &&
        !tradeOpen &&
        !pendingTrade &&
        !investOpen &&
        !setupOpen &&
        !leaderboardOpen &&
        !rulesOpen
    );

    if (!isHumanTurnReadyToEnd) {
      setAutoTurnSecondsLeft(null);
      return;
    }

    setAutoTurnSecondsLeft(2);
    const tickTimer = window.setTimeout(() => {
      setAutoTurnSecondsLeft(1);
    }, 800);
    const endTimer = window.setTimeout(() => {
      setAutoTurnSecondsLeft(null);
      void endTurn();
    }, 1600);

    return () => {
      window.clearTimeout(tickTimer);
      window.clearTimeout(endTimer);
    };
  }, [
    gameActive,
    isPaused,
    isBusy,
    hasRolled,
    victoryText,
    players,
    currentPlayerIdx,
    isOnline,
    myPlayerId,
    tileModalState.spaceId,
    drawnCard,
    auction,
    tradeOpen,
    pendingTrade,
    investOpen,
    setupOpen,
    leaderboardOpen,
    rulesOpen,
    endTurn,
  ]);

  // Human Declare Bankruptcy (from Debt Settlement Banner)
  const handleDeclareBankruptcy = useCallback(async () => {
    const s = stateRef.current;
    const active = s.players[s.currentPlayerIdx];
    if (!active || active.isAI || active.bankrupt || active.cash >= 0) return;

    const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
    const nextOwners: Record<number, PropertyOwnership> = JSON.parse(JSON.stringify(s.owners));
    let nextLogs = [...s.logs];
    const pushLog = (msg: string, tone: LogTone = 'default') => {
      nextLogs = [makeLog(msg, tone), ...nextLogs].slice(0, 35);
    };

    settleBankruptAssets(
      nextPlayers[s.currentPlayerIdx],
      s.lastCreditorId,
      nextPlayers,
      nextOwners,
      pushLog
    );

    let nextIdx = s.currentPlayerIdx;
    let tries = 0;
    do {
      nextIdx = (nextIdx + 1) % nextPlayers.length;
      tries++;
    } while (nextPlayers[nextIdx]?.bankrupt && tries <= nextPlayers.length);

    setPlayers(nextPlayers);
    setOwners(nextOwners);
    setLogs(nextLogs);
    setLastCreditorId(null);
    setDoublesStreak(0);
    setHasRolled(false);
    setCurrentPlayerIdx(nextIdx);
    setTileModalState({ spaceId: null, justLanded: false });

    const victory = evaluateVictory(
      nextPlayers,
      nextOwners,
      s.roundCount,
      s.matchFormat,
      s.sessionStats,
      s.isOnline
    );

    await syncOnlineIfNeeded({
      players: nextPlayers,
      owners: nextOwners,
      durbarPot: s.durbarPot,
      currentPlayerIdx: nextIdx,
      hasRolled: false,
      lastDice: s.lastDice,
      logs: nextLogs,
      status: victory.finished ? 'finished' : 'playing',
      winnerName: victory.winnerName,
    });
  }, [evaluateVictory, syncOnlineIfNeeded]);

  // Property Actions: Buy, Bashi, Settle Bashi, Upgrade, Downgrade (Sell Level), Mortgage, Unmortgage
  const handleBuyProperty = useCallback(
    async (spaceId: number, onBashi: boolean) => {
      const s = stateRef.current;
      const p = s.players[s.currentPlayerIdx];
      const sp = SPACES[spaceId];
      if (!p || !sp || !sp.price || s.owners[spaceId]) return;

      const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
      const actor = nextPlayers[s.currentPlayerIdx];
      const nextOwners = { ...s.owners };
      let logEntry: LogEntry;

      if (onBashi) {
        const down = Math.round(sp.price * 0.5);
        if (actor.cash < down) return;
        actor.cash -= down;
        nextOwners[spaceId] = {
          ownerId: actor.id,
          level: 0,
          bashi: true,
          debt: sp.price - down,
          mortgaged: false,
        };
        playPropertyPurchase(soundMutedRef.current, true);
        spawnFloat(spaceId, `BASHI -${fmtShort(down)}`, 'cyan');
        logEntry = makeLog(
          `${actor.name} acquired ${sp.name} on Bashi (50% down: ${fmt(down)}).`,
          'cyan'
        );
      } else {
        if (actor.cash < sp.price) return;
        actor.cash -= sp.price;
        nextOwners[spaceId] = { ownerId: actor.id, level: 0, bashi: false, debt: 0, mortgaged: false };
        playPropertyPurchase(soundMutedRef.current, false);
        spawnFloat(spaceId, `-${fmtShort(sp.price)}`, 'gold');
        logEntry = makeLog(`${actor.name} bought ${sp.name} for ${fmt(sp.price)}.`, 'gold');
      }

      const nextLogs = [logEntry, ...s.logs].slice(0, 35);
      const nextStats = { ...s.sessionStats, deals: s.sessionStats.deals + 1 };
      setPlayers(nextPlayers);
      setOwners(nextOwners);
      setLogs(nextLogs);
      setSessionStats(nextStats);
      setTileModalState({ spaceId: null, justLanded: false });

      const victory = evaluateVictory(
        nextPlayers,
        nextOwners,
        s.roundCount,
        s.matchFormat,
        nextStats,
        s.isOnline
      );

      await syncOnlineIfNeeded({
        players: nextPlayers,
        owners: nextOwners,
        durbarPot: s.durbarPot,
        currentPlayerIdx: s.currentPlayerIdx,
        hasRolled: s.hasRolled,
        lastDice: s.lastDice,
        logs: nextLogs,
        status: victory.finished ? 'finished' : 'playing',
        winnerName: victory.winnerName,
      });
    },
    [evaluateVictory, spawnFloat, syncOnlineIfNeeded]
  );

  const handleSettleBashi = useCallback(
    async (spaceId: number) => {
      const s = stateRef.current;
      const info = s.owners[spaceId];
      const p = s.players[s.currentPlayerIdx];
      if (!info || !p || info.ownerId !== p.id || !info.bashi || p.cash < info.debt) return;

      pushSnapshot();
      const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
      nextPlayers[s.currentPlayerIdx].cash -= info.debt;
      const nextOwners: Record<number, PropertyOwnership> = {
        ...s.owners,
        [spaceId]: { ...info, bashi: false, debt: 0 },
      };
      const nextLogs = [
        makeLog(`${p.name} cleared Bashi debt on ${SPACES[spaceId].name}!`, 'green'),
        ...s.logs,
      ].slice(0, 35);

      playCoinChime(soundMutedRef.current);
      spawnFloat(spaceId, 'SETTLED!', 'green');
      setPlayers(nextPlayers);
      setOwners(nextOwners);
      setLogs(nextLogs);
      setTileModalState({ spaceId: null, justLanded: false });

      await syncOnlineIfNeeded({
        players: nextPlayers,
        owners: nextOwners,
        durbarPot: s.durbarPot,
        currentPlayerIdx: s.currentPlayerIdx,
        hasRolled: s.hasRolled,
        lastDice: s.lastDice,
        logs: nextLogs,
      });
    },
    [pushSnapshot, spawnFloat, syncOnlineIfNeeded]
  );

  const handleUpgradeStructure = useCallback(
    async (spaceId: number) => {
      const s = stateRef.current;
      const p = s.players[s.currentPlayerIdx];
      const sp = SPACES[spaceId];
      const info = s.owners[spaceId];
      if (!p || !sp || !sp.buildCost || !info || !canBuildEvenly(spaceId, p.id, s.owners)) return;
      if (p.cash < sp.buildCost) return;

      pushSnapshot();
      const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
      nextPlayers[s.currentPlayerIdx].cash -= sp.buildCost;
      const nextLevel = info.level + 1;
      const nextOwners: Record<number, PropertyOwnership> = {
        ...s.owners,
        [spaceId]: { ...info, level: nextLevel },
      };

      const label = getStructureLabel(sp, nextLevel);
      const nextLogs = [
        makeLog(`${p.name} built ${label} at ${sp.name}!`, 'cyan'),
        ...s.logs,
      ].slice(0, 35);

      playStructureBuild(soundMutedRef.current, nextLevel);
      spawnFloat(spaceId, `LV ${nextLevel}!`, 'cyan');
      setPlayers(nextPlayers);
      setOwners(nextOwners);
      setLogs(nextLogs);
      setTileModalState({ spaceId: null, justLanded: false });

      await syncOnlineIfNeeded({
        players: nextPlayers,
        owners: nextOwners,
        durbarPot: s.durbarPot,
        currentPlayerIdx: s.currentPlayerIdx,
        hasRolled: s.hasRolled,
        lastDice: s.lastDice,
        logs: nextLogs,
      });
    },
    [pushSnapshot, spawnFloat, syncOnlineIfNeeded]
  );

  const handleDowngradeStructure = useCallback(
    async (spaceId: number) => {
      const s = stateRef.current;
      const p = s.players[s.currentPlayerIdx];
      const sp = SPACES[spaceId];
      const info = s.owners[spaceId];
      if (!p || !sp || !info || !canSellEvenly(spaceId, p.id, s.owners)) return;

      pushSnapshot();
      const refund = getStructureRefund(sp);
      const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
      nextPlayers[s.currentPlayerIdx].cash += refund;
      const nextOwners: Record<number, PropertyOwnership> = {
        ...s.owners,
        [spaceId]: { ...info, level: info.level - 1 },
      };
      const nextLogs = [
        makeLog(`${p.name} sold 1 level at ${sp.name} for +${fmt(refund)}.`, 'gold'),
        ...s.logs,
      ].slice(0, 35);

      playCoinChime(soundMutedRef.current);
      spawnFloat(spaceId, `+${fmtShort(refund)}`, 'green');
      setPlayers(nextPlayers);
      setOwners(nextOwners);
      setLogs(nextLogs);

      await syncOnlineIfNeeded({
        players: nextPlayers,
        owners: nextOwners,
        durbarPot: s.durbarPot,
        currentPlayerIdx: s.currentPlayerIdx,
        hasRolled: s.hasRolled,
        lastDice: s.lastDice,
        logs: nextLogs,
      });
    },
    [pushSnapshot, spawnFloat, syncOnlineIfNeeded]
  );

  const handleMortgageProperty = useCallback(
    async (spaceId: number) => {
      const s = stateRef.current;
      const p = s.players[s.currentPlayerIdx];
      const sp = SPACES[spaceId];
      const info = s.owners[spaceId];
      if (
        !p ||
        !sp ||
        !info ||
        info.ownerId !== p.id ||
        info.bashi ||
        info.mortgaged ||
        hasGroupBuildings(sp.group, s.owners)
      ) {
        return;
      }

      pushSnapshot();
      const mortVal = getMortgageValue(sp);
      const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
      nextPlayers[s.currentPlayerIdx].cash += mortVal;
      const nextOwners: Record<number, PropertyOwnership> = {
        ...s.owners,
        [spaceId]: { ...info, mortgaged: true },
      };
      const nextLogs = [
        makeLog(`${p.name} mortgaged ${sp.name} for +${fmt(mortVal)}.`, 'gold'),
        ...s.logs,
      ].slice(0, 35);

      playCoinChime(soundMutedRef.current);
      spawnFloat(spaceId, `+${fmtShort(mortVal)}`, 'gold');
      setPlayers(nextPlayers);
      setOwners(nextOwners);
      setLogs(nextLogs);
      setTileModalState({ spaceId: null, justLanded: false });

      await syncOnlineIfNeeded({
        players: nextPlayers,
        owners: nextOwners,
        durbarPot: s.durbarPot,
        currentPlayerIdx: s.currentPlayerIdx,
        hasRolled: s.hasRolled,
        lastDice: s.lastDice,
        logs: nextLogs,
      });
    },
    [pushSnapshot, spawnFloat, syncOnlineIfNeeded]
  );

  const handleUnmortgageProperty = useCallback(
    async (spaceId: number) => {
      const s = stateRef.current;
      const p = s.players[s.currentPlayerIdx];
      const sp = SPACES[spaceId];
      const info = s.owners[spaceId];
      if (!p || !sp || !info || info.ownerId !== p.id || !info.mortgaged) return;
      const cost = getUnmortgageCost(sp);
      if (p.cash < cost) return;

      pushSnapshot();
      const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
      nextPlayers[s.currentPlayerIdx].cash -= cost;
      const nextOwners: Record<number, PropertyOwnership> = {
        ...s.owners,
        [spaceId]: { ...info, mortgaged: false },
      };
      const nextLogs = [
        makeLog(`${p.name} redeemed mortgage on ${sp.name} for ${fmt(cost)}.`, 'green'),
        ...s.logs,
      ].slice(0, 35);

      playDealChime(soundMutedRef.current);
      spawnFloat(spaceId, 'REDEEMED!', 'green');
      setPlayers(nextPlayers);
      setOwners(nextOwners);
      setLogs(nextLogs);
      setTileModalState({ spaceId: null, justLanded: false });

      await syncOnlineIfNeeded({
        players: nextPlayers,
        owners: nextOwners,
        durbarPot: s.durbarPot,
        currentPlayerIdx: s.currentPlayerIdx,
        hasRolled: s.hasRolled,
        lastDice: s.lastDice,
        logs: nextLogs,
      });
    },
    [pushSnapshot, spawnFloat, syncOnlineIfNeeded]
  );

  // Tribunal Actions: Pay Fine or Use Royal Pardon Pass
  const handlePayTribunal = useCallback(async () => {
    const s = stateRef.current;
    const p = s.players[s.currentPlayerIdx];
    if (!p || !p.inJail || p.cash < TRIBUNAL_FINE) return;
    if (s.isOnline && p.id !== s.myPlayerId) return;

    pushSnapshot();
    const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
    const actor = nextPlayers[s.currentPlayerIdx];
    actor.cash -= TRIBUNAL_FINE;
    actor.inJail = false;
    actor.jailTurns = 0;
    const nextPot = s.durbarPot + TRIBUNAL_FINE;
    const nextLogs = [
      makeLog(`${actor.name} paid ₦100,000 settlement to leave Tribunal.`, 'gold'),
      ...s.logs,
    ].slice(0, 35);

    playTone(soundMutedRef.current, 420, 0.1, 'triangle', 0.05);
    spawnFloat(6, '-₦100k', 'gold');
    setPlayers(nextPlayers);
    setDurbarPot(nextPot);
    setLogs(nextLogs);

    await syncOnlineIfNeeded({
      players: nextPlayers,
      owners: s.owners,
      durbarPot: nextPot,
      currentPlayerIdx: s.currentPlayerIdx,
      hasRolled: s.hasRolled,
      lastDice: s.lastDice,
      logs: nextLogs,
    });
  }, [pushSnapshot, spawnFloat, syncOnlineIfNeeded]);

  const handleUseJailFree = useCallback(async () => {
    const s = stateRef.current;
    const p = s.players[s.currentPlayerIdx];
    if (!p || !p.inJail || (p.jailFreeCards || 0) <= 0) return;
    if (s.isOnline && p.id !== s.myPlayerId) return;

    pushSnapshot();
    const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
    const actor = nextPlayers[s.currentPlayerIdx];
    actor.jailFreeCards = (actor.jailFreeCards || 1) - 1;
    actor.inJail = false;
    actor.jailTurns = 0;
    const nextLogs = [
      makeLog(`${actor.name} presented a Royal Pardon Pass and walked free!`, 'cyan'),
      ...s.logs,
    ].slice(0, 35);

    playCoinChime(soundMutedRef.current);
    spawnFloat(6, 'PARDON FREE!', 'cyan');
    setPlayers(nextPlayers);
    setLogs(nextLogs);

    await syncOnlineIfNeeded({
      players: nextPlayers,
      owners: s.owners,
      durbarPot: s.durbarPot,
      currentPlayerIdx: s.currentPlayerIdx,
      hasRolled: s.hasRolled,
      lastDice: s.lastDice,
      logs: nextLogs,
    });
  }, [pushSnapshot, spawnFloat, syncOnlineIfNeeded]);

  // Auction Bid & Pass Resolution
  const advanceAuction = useCallback(
    async (
      nextPassed: number[],
      nextHighestBid: number,
      nextHighestBidderId: number | null,
      prevIdx: number,
      spaceId: number,
      statusMessage: string
    ) => {
      const s = stateRef.current;
      const alivePlayers = s.players.filter((pl) => !pl.bankrupt);
      const remaining = alivePlayers.filter((pl) => !nextPassed.includes(pl.id));

      // Finalize auction if everyone passed, or 1 bidder remains and holds the highest bid
      const shouldFinalize =
        remaining.length === 0 ||
        (remaining.length === 1 && nextHighestBidderId !== null && remaining[0].id === nextHighestBidderId);

      if (shouldFinalize) {
        const sp = SPACES[spaceId];
        prevAuctionSpaceRef.current = null;
        setAuction(null);
        if (nextHighestBidderId !== null && sp) {
          const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
          const winner = nextPlayers.find((pl) => pl.id === nextHighestBidderId);
          if (winner && winner.cash >= nextHighestBid) {
            winner.cash -= nextHighestBid;
            const nextOwners: Record<number, PropertyOwnership> = {
              ...s.owners,
              [spaceId]: {
                ownerId: winner.id,
                level: 0,
                bashi: false,
                debt: 0,
                mortgaged: false,
              },
            };
            const nextLogs = [
              makeLog(
                `SOLD! ${winner.name} won ${sp.name} at Kasuwa Auction for ${fmt(nextHighestBid)}!`,
                'gold'
              ),
              ...s.logs,
            ].slice(0, 35);
            const nextStats = { ...s.sessionStats, deals: s.sessionStats.deals + 1 };
            playGavelStrike(soundMutedRef.current);
            spawnFloat(spaceId, `SOLD ${fmtShort(nextHighestBid)}`, 'gold');
            setPlayers(nextPlayers);
            setOwners(nextOwners);
            setLogs(nextLogs);
            setSessionStats(nextStats);

            const victory = evaluateVictory(
              nextPlayers,
              nextOwners,
              s.roundCount,
              s.matchFormat,
              nextStats,
              s.isOnline
            );

            await syncOnlineIfNeeded({
              players: nextPlayers,
              owners: nextOwners,
              durbarPot: s.durbarPot,
              currentPlayerIdx: s.currentPlayerIdx,
              activeAuction: null,
              hasRolled: s.hasRolled,
              lastDice: s.lastDice,
              logs: nextLogs,
              status: victory.finished ? 'finished' : 'playing',
              winnerName: victory.winnerName,
            });
            return;
          }
        }
        const noSaleLogs = [
          makeLog(`No bids placed for ${sp?.name || 'property'} — remains on the market.`, 'default'),
          ...s.logs,
        ].slice(0, 35);
        setLogs(noSaleLogs);
        await syncOnlineIfNeeded({
          players: s.players,
          owners: s.owners,
          durbarPot: s.durbarPot,
          currentPlayerIdx: s.currentPlayerIdx,
          activeAuction: null,
          hasRolled: s.hasRolled,
          lastDice: s.lastDice,
          logs: noSaleLogs,
        });
        return;
      }

      // Find next active bidder clockwise
      let nextIdx = prevIdx;
      for (let i = 0; i < s.players.length; i++) {
        nextIdx = (nextIdx + 1) % s.players.length;
        const cand = s.players[nextIdx];
        if (cand && !cand.bankrupt && !nextPassed.includes(cand.id)) {
          break;
        }
      }

      const nextAuctionState: AuctionState = {
        spaceId,
        highestBid: nextHighestBid,
        highestBidderId: nextHighestBidderId,
        passedPlayerIds: nextPassed,
        activeBidderIdx: nextIdx,
        statusMessage,
      };
      setAuction(nextAuctionState);

      if (s.isOnline) {
        await syncOnlineIfNeeded({
          players: s.players,
          owners: s.owners,
          durbarPot: s.durbarPot,
          currentPlayerIdx: s.currentPlayerIdx,
          activeAuction: nextAuctionState,
          hasRolled: s.hasRolled,
          lastDice: s.lastDice,
          logs: s.logs,
        });
      }
    },
    [evaluateVictory, spawnFloat, syncOnlineIfNeeded]
  );

  const handleAuctionBid = useCallback(
    (increment: number) => {
      if (!auction) return;
      const bidder = players[auction.activeBidderIdx];
      if (!bidder) return;
      if (isOnline && bidder.id !== myPlayerId) return;
      const nextBid =
        auction.highestBidderId === null
          ? auction.highestBid + increment
          : auction.highestBid + Math.max(20000, increment);
      if (bidder.cash < nextBid) return;
      playTone(soundMutedRef.current, 560, 0.08, 'triangle', 0.05);
      void advanceAuction(
        auction.passedPlayerIds,
        nextBid,
        bidder.id,
        auction.activeBidderIdx,
        auction.spaceId,
        `${bidder.name} bid ${fmtShort(nextBid)}!`
      );
    },
    [auction, players, isOnline, myPlayerId, advanceAuction]
  );

  const handleAuctionPass = useCallback(() => {
    if (!auction) return;
    const bidder = players[auction.activeBidderIdx];
    if (!bidder) return;
    if (isOnline && bidder.id !== myPlayerId) return;
    const nextPassed = [...auction.passedPlayerIds, bidder.id];
    playTone(soundMutedRef.current, 260, 0.08, 'sine', 0.04);
    void advanceAuction(
      nextPassed,
      auction.highestBid,
      auction.highestBidderId,
      auction.activeBidderIdx,
      auction.spaceId,
      `${bidder.name} passed on the bidding.`
    );
  }, [auction, players, isOnline, myPlayerId, advanceAuction]);

  // AI Auction Auto-Bidding Loop
  useEffect(() => {
    if (!auction) return;
    const bidder = players[auction.activeBidderIdx];
    if (!bidder || !bidder.isAI || bidder.bankrupt) return;

    const timer = window.setTimeout(() => {
      const maxBid = evaluateAiAuctionMaxBid(bidder, auction.spaceId, owners);
      const minNeeded =
        auction.highestBidderId === null ? auction.highestBid : auction.highestBid + 20000;
      if (maxBid >= minNeeded && bidder.cash >= minNeeded && auction.highestBidderId !== bidder.id) {
        handleAuctionBid(auction.highestBidderId === null ? 0 : 20000);
      } else {
        handleAuctionPass();
      }
    }, 620);

    return () => window.clearTimeout(timer);
  }, [auction, players, owners, handleAuctionBid, handleAuctionPass]);

  // Execute Approved Trade Deal
  const executeTradeDeal = useCallback(
    async (offer: TradeOffer, noteMsg?: string) => {
      const s = stateRef.current;
      const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
      const nextOwners: Record<number, PropertyOwnership> = JSON.parse(JSON.stringify(s.owners));
      const from = nextPlayers.find((p) => p.id === offer.fromId);
      const to = nextPlayers.find((p) => p.id === offer.toId);
      if (!from || !to) return;

      const offerPardons = offer.offerJailFree || 0;
      const requestPardons = offer.requestJailFree || 0;

      // Verify funds, pardons, and ownership are still valid
      if (from.cash < offer.offerCash || to.cash < offer.requestCash) return;
      if ((from.jailFreeCards || 0) < offerPardons || (to.jailFreeCards || 0) < requestPardons) return;
      if (offer.offerPropIds.some((id) => nextOwners[id]?.ownerId !== from.id)) return;
      if (offer.requestPropIds.some((id) => nextOwners[id]?.ownerId !== to.id)) return;

      pushSnapshot();
      from.cash = from.cash - offer.offerCash + offer.requestCash;
      to.cash = to.cash - offer.requestCash + offer.offerCash;
      from.jailFreeCards = (from.jailFreeCards || 0) - offerPardons + requestPardons;
      to.jailFreeCards = (to.jailFreeCards || 0) - requestPardons + offerPardons;

      for (const id of offer.offerPropIds) {
        nextOwners[id] = { ...nextOwners[id], ownerId: to.id };
      }
      for (const id of offer.requestPropIds) {
        nextOwners[id] = { ...nextOwners[id], ownerId: from.id };
      }

      const nextLogs = [
        makeLog(
          noteMsg ||
            `DEAL CLOSED! ${from.name} & ${to.name} finalized a Round ${offer.round || 1} negotiation.`,
          'green'
        ),
        ...s.logs,
      ].slice(0, 35);
      const nextStats = { ...s.sessionStats, deals: s.sessionStats.deals + 1 };

      playDealChime(soundMutedRef.current);
      spawnFloat('center', 'DEAL CLOSED!', 'green');
      setPlayers(nextPlayers);
      setOwners(nextOwners);
      setLogs(nextLogs);
      setSessionStats(nextStats);
      setPendingTrade(null);
      setCounterFrom(null);
      setTradeOpen(false);
      setTradeFeedback('');

      const victory = evaluateVictory(
        nextPlayers,
        nextOwners,
        s.roundCount,
        s.matchFormat,
        nextStats,
        s.isOnline
      );

      const summaryText =
        noteMsg ||
        `Deal closed between ${from.name} & ${to.name} (Round ${offer.round || 1}).`;
      const sNow = stateRef.current;
      if (sNow.isOnline && sNow.roomCode && sNow.authUser) {
        void sendRoomMessage(sNow.roomCode, sNow.authUser, {
          senderId: from.id,
          senderName: from.name,
          senderEmoji: from.token.emoji,
          senderColor: from.token.color,
          text: summaryText,
          kind: 'offer',
        }).catch(() => {});
      } else {
        setChatMessages((prev) =>
          [
            ...prev,
            {
              id: `local_msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              senderId: from.id,
              senderName: from.name,
              senderEmoji: from.token.emoji,
              senderColor: from.token.color,
              text: summaryText,
              kind: 'offer' as ChatMessageKind,
              time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              createdAtMs: Date.now(),
            },
          ].slice(-50)
        );
      }

      await syncOnlineIfNeeded({
        players: nextPlayers,
        owners: nextOwners,
        durbarPot: s.durbarPot,
        currentPlayerIdx: s.currentPlayerIdx,
        pendingTrade: null,
        hasRolled: s.hasRolled,
        lastDice: s.lastDice,
        logs: nextLogs,
        status: victory.finished ? 'finished' : 'playing',
        winnerName: victory.winnerName,
      });
    },
    [evaluateVictory, pushSnapshot, spawnFloat, syncOnlineIfNeeded]
  );

  // Multi-Round Deal Negotiation Proposal Handler (Supports AI Counter-Offers & PvP Counter-Offers!)
  const handleProposeTrade = useCallback(
    async (offer: TradeOffer) => {
      const s = stateRef.current;
      const target = s.players.find((p) => p.id === offer.toId);
      if (!target) return;

      if (target.isAI) {
        const verdict = evaluateAiTrade(offer, s.players, s.owners);
        if (verdict.status === 'accept') {
          await executeTradeDeal(offer, verdict.reason);
        } else if (verdict.status === 'counter' && verdict.counterOffer) {
          // AI actively counters back! Open IncomingTradeModal so human can Accept, Counter Back, or Decline
          playTone(soundMutedRef.current, 500, 0.12, 'triangle', 0.05);
          setTradeOpen(false);
          setCounterFrom(null);
          setTradeFeedback('');
          setPendingTrade(verdict.counterOffer);
          setLogs((prev) =>
            [
              makeLog(
                `${target.name} countered (Round ${verdict.counterOffer!.round || 2}) on the Negotiation Desk!`,
                'cyan'
              ),
              ...prev,
            ].slice(0, 35)
          );
        } else {
          playTone(soundMutedRef.current, 230, 0.14, 'triangle', 0.045);
          setTradeFeedback(verdict.reason);
        }
        return;
      }

      // Human-to-Human (Local Hotseat or Online Multiplayer)
      setTradeOpen(false);
      setCounterFrom(null);
      setTradeFeedback('');
      setPendingTrade(offer);

      const sender = s.players.find((p) => p.id === offer.fromId);
      const offerSummary = `${sender?.name || 'Trader'} proposed a Round ${offer.round || 1} ${
        (offer.round || 1) > 1 ? 'counter-offer' : 'trade'
      } to ${target.name}${offer.note ? `: "${offer.note}"` : '.'}`;
      const nextLogs = [makeLog(offerSummary, 'cyan'), ...s.logs].slice(0, 35);
      setLogs(nextLogs);

      if (s.isOnline && s.roomCode && s.authUser && sender) {
        void sendRoomMessage(s.roomCode, s.authUser, {
          senderId: sender.id,
          senderName: sender.name,
          senderEmoji: sender.token.emoji,
          senderColor: sender.token.color,
          text: offerSummary,
          kind: 'offer',
        }).catch(() => {});
      } else if (sender) {
        setChatMessages((prev) =>
          [
            ...prev,
            {
              id: `local_msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              senderId: sender.id,
              senderName: sender.name,
              senderEmoji: sender.token.emoji,
              senderColor: sender.token.color,
              text: offerSummary,
              kind: 'offer' as ChatMessageKind,
              time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              createdAtMs: Date.now(),
            },
          ].slice(-50)
        );
      }

      await syncOnlineIfNeeded({
        players: s.players,
        owners: s.owners,
        durbarPot: s.durbarPot,
        currentPlayerIdx: s.currentPlayerIdx,
        pendingTrade: offer,
        hasRolled: s.hasRolled,
        lastDice: s.lastDice,
        logs: nextLogs,
      });
    },
    [executeTradeDeal, syncOnlineIfNeeded]
  );

  const handleCounterIncomingTrade = useCallback((trade: TradeOffer) => {
    setPendingTrade(null);
    setCounterFrom(trade);
    setTradeFeedback('');
    setTradeOpen(true);
  }, []);

  const handleDeclineTrade = useCallback(async () => {
    const s = stateRef.current;
    const declined = s.pendingTrade;
    setPendingTrade(null);
    setCounterFrom(null);
    if (!declined) return;

    const to = s.players.find((p) => p.id === declined.toId);
    const from = s.players.find((p) => p.id === declined.fromId);
    const nextLogs = [
      makeLog(`${to?.name || 'Trader'} walked away from ${from?.name || 'partner'}'s offer.`, 'default'),
      ...s.logs,
    ].slice(0, 35);
    setLogs(nextLogs);

    await syncOnlineIfNeeded({
      players: s.players,
      owners: s.owners,
      durbarPot: s.durbarPot,
      currentPlayerIdx: s.currentPlayerIdx,
      pendingTrade: null,
      hasRolled: s.hasRolled,
      lastDice: s.lastDice,
      logs: nextLogs,
    });
  }, [syncOnlineIfNeeded]);

  // Investment Actions
  const handleBuyInvestment = useCallback(
    async (invId: string) => {
      const s = stateRef.current;
      const p = s.players[s.currentPlayerIdx];
      const inv = INVESTMENTS.find((x) => x.id === invId);
      if (!p || !inv || p.cash < inv.unit || p.isAI) return;
      if (s.isOnline && p.id !== s.myPlayerId) return;

      pushSnapshot();
      const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
      const actor = nextPlayers[s.currentPlayerIdx];
      actor.cash -= inv.unit;
      actor.investments = actor.investments || {};
      actor.investments[invId] = (actor.investments[invId] || 0) + 1;

      const nextLogs = [
        makeLog(`${actor.name} staked 1 unit in ${inv.name}.`, 'cyan'),
        ...s.logs,
      ].slice(0, 35);
      const nextStats = { ...s.sessionStats, deals: s.sessionStats.deals + 1 };

      playDealChime(soundMutedRef.current);
      spawnFloat('center', `STAKE -${fmtShort(inv.unit)}`, 'cyan');
      setPlayers(nextPlayers);
      setLogs(nextLogs);
      setSessionStats(nextStats);

      await syncOnlineIfNeeded({
        players: nextPlayers,
        owners: s.owners,
        durbarPot: s.durbarPot,
        currentPlayerIdx: s.currentPlayerIdx,
        hasRolled: s.hasRolled,
        lastDice: s.lastDice,
        logs: nextLogs,
      });
    },
    [pushSnapshot, spawnFloat, syncOnlineIfNeeded]
  );

  const handleSellInvestment = useCallback(
    async (invId: string) => {
      const s = stateRef.current;
      const p = s.players[s.currentPlayerIdx];
      const inv = INVESTMENTS.find((x) => x.id === invId);
      if (!p || !inv || !(p.investments?.[invId] > 0) || p.isAI) return;
      if (s.isOnline && p.id !== s.myPlayerId) return;

      pushSnapshot();
      const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
      const actor = nextPlayers[s.currentPlayerIdx];
      actor.investments[invId] -= 1;
      actor.cash += inv.unit;

      const nextLogs = [
        makeLog(`${actor.name} cashed out 1 unit of ${inv.name}.`, 'gold'),
        ...s.logs,
      ].slice(0, 35);

      playCoinChime(soundMutedRef.current);
      spawnFloat('center', `+${fmtShort(inv.unit)}`, 'green');
      setPlayers(nextPlayers);
      setLogs(nextLogs);

      await syncOnlineIfNeeded({
        players: nextPlayers,
        owners: s.owners,
        durbarPot: s.durbarPot,
        currentPlayerIdx: s.currentPlayerIdx,
        hasRolled: s.hasRolled,
        lastDice: s.lastDice,
        logs: nextLogs,
      });
    },
    [pushSnapshot, spawnFloat, syncOnlineIfNeeded]
  );

  // Online Multiplayer Handlers
  const attachRoomSubscription = useCallback((code: string, userUid: string) => {
    if (roomUnsubRef.current) {
      roomUnsubRef.current();
    }
    roomUnsubRef.current = subscribeToRoom(
      code,
      (docData) => {
        setOnlineRoom(docData);
        setPlayers(docData.players || []);
        setOwners(parseOwnersMap(docData.owners));
        setDurbarPot(docData.durbarPot || 0);
        setCurrentPlayerIdx(docData.currentPlayerIdx || 0);
        setHasRolled(Boolean(docData.hasRolled));
        if (docData.matchFormat) setMatchFormat(docData.matchFormat);
        setRoundCount(docData.turnCount || 0);
        setPendingTrade(isTradeOffer(docData.pendingTrade) ? docData.pendingTrade : null);

        const incomingAuction = isAuctionState(docData.activeAuction) ? docData.activeAuction : null;
        if (incomingAuction && prevAuctionSpaceRef.current !== incomingAuction.spaceId) {
          const sp = SPACES[incomingAuction.spaceId];
          setTileModalState({ spaceId: null, justLanded: false });
          setInvestOpen(false);
          setLeaderboardOpen(false);
          setRulesOpen(false);
          setMobileSection('board');
          playGavelStrike(soundMutedRef.current);
          if (sp) {
            spawnFloat('center', `🔨 BIDDING: ${sp.name}`, 'cyan');
          }
        }
        prevAuctionSpaceRef.current = incomingAuction ? incomingAuction.spaceId : null;
        setAuction(incomingAuction);

        if (Array.isArray(docData.lastDice) && docData.lastDice.length === 2) {
          setLastDice([docData.lastDice[0], docData.lastDice[1]]);
        }
        setLogs(docData.logs || []);

        const me = docData.players.find((pl) => pl.uid === userUid);
        if (me) setMyPlayerId(me.id);
        setIsHost(docData.hostUid === userUid);

        if (docData.status === 'playing') {
          setGameActive(true);
          setSetupOpen(false);
        } else if (docData.status === 'finished') {
          setGameActive(false);
          clearSavedSession();
          if (docData.winnerName) {
            setVictoryText(`${docData.winnerName} won the online Kanopoly 3D match!`);
            const parsedOwners = parseOwnersMap(docData.owners);
            const roomPlayers = docData.players || [];
            const winnerPlayer =
              roomPlayers.find((pl) => pl.name === docData.winnerName) ||
              [...roomPlayers].sort(
                (a, b) => calcNetWorth(b, parsedOwners).total - calcNetWorth(a, parsedOwners).total
              )[0];
            if (winnerPlayer) {
              setVictorySummary(
                buildWinningsPayload(
                  winnerPlayer,
                  roomPlayers,
                  parsedOwners,
                  docData.matchFormat || 'classic',
                  {
                    turns: docData.turnCount || 0,
                    deals: Object.keys(parsedOwners).length,
                    highestNet: calcNetWorth(winnerPlayer, parsedOwners).total,
                  },
                  true,
                  docData.roomCode || code,
                  userUid
                )
              );
            }
          }
        }
      },
      (err) => {
        const raw = err.message || '';
        if (raw.includes('Missing or insufficient permissions')) {
          clearSavedSession();
          setOnlineRoom(null);
          setRoomCode(null);
          setIsOnline(false);
          setGameActive(false);
          setSetupOpen(true);
          setOnlineError(
            `Room ${code} is full (4/4), finished, or restricted to its existing players.`
          );
        } else {
          setOnlineError(raw || 'Connection lost to online room.');
        }
      },
      () => {
        // Room was removed or no longer exists; clean up stale session
        clearSavedSession();
        setOnlineRoom(null);
        setRoomCode(null);
        setIsOnline(false);
        setGameActive(false);
        setSetupOpen(true);
      }
    );
  }, [spawnFloat, buildWinningsPayload]);

  // Auto-reconnect to a saved Online Room once Firebase Auth restores the user
  useEffect(() => {
    const savedOnline = pendingOnlineRestoreRef.current;
    if (!savedOnline || !authUser) return;
    if (savedOnline.uid !== authUser.uid) {
      pendingOnlineRestoreRef.current = null;
      return;
    }
    pendingOnlineRestoreRef.current = null;
    setRoomCode(savedOnline.roomCode);
    setIsOnline(true);
    setMyPlayerId(savedOnline.myPlayerId);
    setIsHost(savedOnline.isHost);
    attachRoomSubscription(savedOnline.roomCode, authUser.uid);
  }, [authUser, attachRoomSubscription]);

  // Automatic persistence: save active local match, active online room pointer, or clear on match finish
  useEffect(() => {
    if (victoryText) {
      clearSavedSession();
      return;
    }
    if (isOnline && roomCode && authUser) {
      saveOnlineSession({
        roomCode,
        uid: authUser.uid,
        myPlayerId,
        isHost,
        matchFormat,
      });
      return;
    }
    if (gameActive && !isOnline && players.length >= 2) {
      saveLocalSession({
        players,
        owners,
        currentPlayerIdx,
        durbarPot,
        hasRolled,
        doublesStreak,
        lastCreditorId,
        lastDice,
        logs,
        chatMessages,
        sessionStats,
        roundCount,
        matchFormat,
        localMode,
        pendingTrade,
        moveHistory,
      });
    }
  }, [
    victoryText,
    isOnline,
    roomCode,
    authUser,
    myPlayerId,
    isHost,
    matchFormat,
    gameActive,
    players,
    owners,
    currentPlayerIdx,
    durbarPot,
    hasRolled,
    doublesStreak,
    lastCreditorId,
    lastDice,
    logs,
    chatMessages,
    sessionStats,
    roundCount,
    localMode,
    pendingTrade,
    moveHistory,
  ]);

  // Persist player customization & UI preferences across refreshes
  useEffect(() => {
    savePlayerPrefs({
      localPlayerName,
      p1AvatarId,
      p1ThemeId,
      p2PlayerName,
      p2AvatarId,
      p2ThemeId,
      localMode,
      matchFormat,
      soundMuted,
      is3D,
      onlinePlayerName,
    });
  }, [
    localPlayerName,
    p1AvatarId,
    p1ThemeId,
    p2PlayerName,
    p2AvatarId,
    p2ThemeId,
    localMode,
    matchFormat,
    soundMuted,
    is3D,
    onlinePlayerName,
  ]);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthLoading(true);
    setOnlineError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Google sign-in was cancelled.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleGoogleSignOut = useCallback(async () => {
    if (roomUnsubRef.current) {
      roomUnsubRef.current();
      roomUnsubRef.current = null;
    }
    pendingOnlineRestoreRef.current = null;
    clearSavedSession();
    setOnlineRoom(null);
    setRoomCode(null);
    setIsOnline(false);
    await signOutUser();
  }, []);

  const handleLeaveRoomLobby = useCallback(() => {
    if (roomUnsubRef.current) {
      roomUnsubRef.current();
      roomUnsubRef.current = null;
    }
    pendingOnlineRestoreRef.current = null;
    clearSavedSession();
    setOnlineRoom(null);
    setRoomCode(null);
    setIsOnline(false);
    setIsHost(false);
    setInvitedRoomCode(null);
    setOnlineError('');
    if (window.location.search.includes('room=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const handleCreateRoom = useCallback(async () => {
    if (!authUser) return;
    setOnlineBusy(true);
    setOnlineError('');
    try {
      const code = genRoomCode();
      const name = (onlinePlayerName.trim() || authUser.displayName || 'Host').slice(0, 16);
      const customToken = buildCustomToken(p1AvatarId, p1ThemeId);
      const hostPlayer: Player = {
        id: 0,
        uid: authUser.uid,
        name,
        token: customToken,
        cash: STARTING_CASH,
        pos: 0,
        inJail: false,
        jailTurns: 0,
        jailFreeCards: 0,
        bankrupt: false,
        isAI: false,
        investments: {},
      };
      await createFirestoreRoom(code, authUser, hostPlayer, matchFormat);
      setRoomCode(code);
      setIsOnline(true);
      setIsHost(true);
      setMyPlayerId(0);
      setSessionExpiredNotice(null);
      setIdleWarningSeconds(null);
      lastActivityAtRef.current = Date.now();
      attachRoomSubscription(code, authUser.uid);
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Failed to create room.');
    } finally {
      setOnlineBusy(false);
    }
  }, [authUser, onlinePlayerName, p1AvatarId, p1ThemeId, matchFormat, attachRoomSubscription]);

  const handleJoinRoom = useCallback(async () => {
    if (!authUser) return;
    const code = joinCode.trim().toUpperCase();
    if (code.length !== 4) {
      setOnlineError('Enter a valid 4-character Room Code.');
      return;
    }
    setOnlineBusy(true);
    setOnlineError('');
    try {
      const name = (onlinePlayerName.trim() || authUser.displayName || 'Trader').slice(0, 16);
      const customToken = buildCustomToken(p1AvatarId, p1ThemeId);
      const { playerId } = await joinFirestoreRoom(code, authUser, name, customToken);
      setRoomCode(code);
      setIsOnline(true);
      setMyPlayerId(playerId);
      setInvitedRoomCode(null);
      setSessionExpiredNotice(null);
      setIdleWarningSeconds(null);
      lastActivityAtRef.current = Date.now();
      attachRoomSubscription(code, authUser.uid);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      if (raw.includes('Missing or insufficient permissions')) {
        setOnlineError(
          `Room ${code} is already full (4/4) or has finished. Create a new room or ask the host for an open room code.`
        );
      } else {
        setOnlineError(raw || 'Unable to join room.');
      }
    } finally {
      setOnlineBusy(false);
    }
  }, [authUser, joinCode, onlinePlayerName, p1AvatarId, p1ThemeId, attachRoomSubscription]);

  const handleStartOnlineMatch = useCallback(async () => {
    if (!isHost || !roomCode || !onlineRoom) return;
    setOnlineBusy(true);
    setOnlineError('');
    try {
      const startLogs = [
        makeLog(`Match started in Room ${roomCode}! Roll to trade across Kano.`, 'gold'),
        ...(onlineRoom.logs || []),
      ].slice(0, 35);
      await startFirestoreRoomMatch(roomCode, onlineRoom.players, startLogs);
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Unable to start match.');
    } finally {
      setOnlineBusy(false);
    }
  }, [isHost, roomCode, onlineRoom]);

  const handleCopyRoomCode = useCallback(async () => {
    if (!roomCode) return;
    const ok = await copyTextSafely(roomCode);
    if (ok) {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    }
  }, [roomCode]);

  const handleCopyInviteLink = useCallback(async () => {
    if (!roomCode) return;
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    const ok = await copyTextSafely(inviteUrl);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  }, [roomCode]);

  // Quick Rematch CTA (Local instant replay or Online fresh rematch room)
  const handleQuickRematch = useCallback(async () => {
    setVictoryText(null);
    setVictorySummary(null);
    setEmailStatus({ state: 'idle' });
    autoEmailSentKeyRef.current = null;
    if (!isOnline) {
      startLocalGame();
      return;
    }
    if (roomUnsubRef.current) {
      roomUnsubRef.current();
      roomUnsubRef.current = null;
    }
    setOnlineRoom(null);
    setRoomCode(null);
    setInitialLobbyTab('online');
    setSetupOpen(true);
    if (authUser) {
      await handleCreateRoom();
    }
  }, [isOnline, startLocalGame, authUser, handleCreateRoom]);

  const handleOpenLeaderboard = useCallback(async () => {
    setLeaderboardOpen(true);
    const localList = loadLocalHof();
    setHallOfFame(localList);
    if (authUser) {
      setLoadingHof(true);
      try {
        const cloudList = await fetchCloudHallOfFame();
        if (cloudList.length > 0) {
          setHallOfFame(cloudList);
        }
      } catch {
        // Keep local Hall of Fame on fallback
      } finally {
        setLoadingHof(false);
      }
    }
  }, [authUser]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'Escape') {
        if (tileModalState.spaceId !== null) setTileModalState({ spaceId: null, justLanded: false });
        else if (drawnCard) setDrawnCard(null);
        else if (tradeOpen) {
          setTradeOpen(false);
          setCounterFrom(null);
        } else if (investOpen) setInvestOpen(false);
        else if (leaderboardOpen) setLeaderboardOpen(false);
        else if (rulesOpen) setRulesOpen(false);
        else if (gameActive && !setupOpen) setIsPaused((prev) => !prev);
      } else if (
        e.key === ' ' &&
        gameActive &&
        !isPaused &&
        !setupOpen &&
        !tileModalState.spaceId &&
        !drawnCard &&
        !auction &&
        !tradeOpen &&
        !pendingTrade
      ) {
        e.preventDefault();
        if (!hasRolled) void handleRollDice();
        else void endTurn();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    gameActive,
    isPaused,
    setupOpen,
    tileModalState.spaceId,
    drawnCard,
    auction,
    tradeOpen,
    pendingTrade,
    investOpen,
    leaderboardOpen,
    rulesOpen,
    hasRolled,
    handleRollDice,
    endTurn,
  ]);

  const activePlayer = players[currentPlayerIdx];
  const localChatPlayer = isOnline
    ? players.find((p) => p.id === myPlayerId)
    : activePlayer && !activePlayer.isAI
      ? activePlayer
      : players.find((p) => !p.isAI);

  const voice = useVoiceChat({
    isOnline,
    roomCode,
    authUser,
    localPlayer: localChatPlayer,
  });

  const voiceJoinedRef = useRef(voice.joined);
  const voiceLeaveRef = useRef(voice.leaveVoice);
  voiceJoinedRef.current = voice.joined;
  voiceLeaveRef.current = voice.leaveVoice;

  // 3-minute player inactivity session expiration (live gameplay & online rooms)
  const recordPlayerActivity = useCallback(() => {
    const now = Date.now();
    lastActivityAtRef.current = now;
    setIdleWarningSeconds((prev) => (prev === null ? prev : null));
    if (now - lastTouchPersistRef.current >= 15_000) {
      lastTouchPersistRef.current = now;
      touchSavedSessionActivity();
    }
  }, []);

  const expireIdleSession = useCallback(() => {
    sessionTokenRef.current += 1;
    if (roomUnsubRef.current) {
      roomUnsubRef.current();
      roomUnsubRef.current = null;
    }
    if (voiceJoinedRef.current) {
      void voiceLeaveRef.current();
    }
    pendingOnlineRestoreRef.current = null;
    clearSavedSession();
    setGameActive(false);
    setIsBusy(false);
    setIsPaused(false);
    setOnlineRoom(null);
    setRoomCode(null);
    setIsOnline(false);
    setIsHost(false);
    setAuction(null);
    prevAuctionSpaceRef.current = null;
    setPendingTrade(null);
    setTradeOpen(false);
    setCounterFrom(null);
    setTileModalState({ spaceId: null, justLanded: false });
    setDrawnCard(null);
    setInvestOpen(false);
    setLeaderboardOpen(false);
    setRulesOpen(false);
    setEndGameConfirmOpen(false);
    setIdleWarningSeconds(null);
    setSessionExpiredNotice(
      'Your session expired after 3 minutes of inactivity. Start a new match or rejoin a room.'
    );
    setSetupOpen(true);
  }, []);

  const hasActiveSession = (gameActive || Boolean(onlineRoom)) && !victoryText;

  useEffect(() => {
    if (!hasActiveSession) {
      setIdleWarningSeconds(null);
      return;
    }

    lastActivityAtRef.current = Date.now();
    const activityEvents: (keyof WindowEventMap)[] = [
      'pointerdown',
      'keydown',
      'touchstart',
      'click',
      'wheel',
    ];
    activityEvents.forEach((evt) =>
      window.addEventListener(evt, recordPlayerActivity, { passive: true })
    );

    const checkExpiry = () => {
      const elapsed = Date.now() - lastActivityAtRef.current;
      const remainingMs = SESSION_IDLE_TIMEOUT_MS - elapsed;
      if (remainingMs <= 0) {
        expireIdleSession();
        return;
      }
      if (remainingMs <= 30_000) {
        setIdleWarningSeconds(Math.ceil(remainingMs / 1000));
      } else {
        setIdleWarningSeconds((prev) => (prev === null ? prev : null));
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkExpiry();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const intervalId = window.setInterval(checkExpiry, 1000);

    return () => {
      activityEvents.forEach((evt) => window.removeEventListener(evt, recordPlayerActivity));
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [hasActiveSession, recordPlayerActivity, expireIdleSession]);

  // Real-time Firestore room chat subscription (online rooms)
  useEffect(() => {
    if (!isOnline || !roomCode || !authUser) return;
    const unsub = subscribeToRoomMessages(
      roomCode,
      (msgs) => setChatMessages(msgs),
      () => {}
    );
    return () => unsub();
  }, [isOnline, roomCode, authUser]);

  // Unread chat badge sync
  useEffect(() => {
    const isDesktopViewport = typeof window !== 'undefined' && window.innerWidth >= 1024;
    const viewingChatNow =
      commsTab === 'chat' && (isDesktopViewport || mobileSection === 'feed');
    if (viewingChatNow) {
      lastSeenChatCountRef.current = chatMessages.length;
      setUnreadChatCount(0);
    } else if (chatMessages.length > lastSeenChatCountRef.current) {
      setUnreadChatCount(chatMessages.length - lastSeenChatCountRef.current);
    } else if (chatMessages.length < lastSeenChatCountRef.current) {
      lastSeenChatCountRef.current = chatMessages.length;
      setUnreadChatCount(0);
    }
  }, [chatMessages.length, commsTab, mobileSection]);

  const handleSendChatMessage = useCallback(
    async (text: string) => {
      const clean = text.trim().slice(0, 240);
      if (!clean) return;
      const s = stateRef.current;
      const sender = s.isOnline
        ? s.players.find((p) => p.id === s.myPlayerId)
        : s.players[s.currentPlayerIdx] && !s.players[s.currentPlayerIdx].isAI
          ? s.players[s.currentPlayerIdx]
          : s.players.find((p) => !p.isAI);
      if (!sender) return;

      if (s.isOnline && s.roomCode && s.authUser) {
        try {
          await sendRoomMessage(s.roomCode, s.authUser, {
            senderId: sender.id,
            senderName: sender.name,
            senderEmoji: sender.token.emoji,
            senderColor: sender.token.color,
            text: clean,
            kind: 'chat',
          });
        } catch {
          // Non-fatal
        }
      } else {
        setChatMessages((prev) =>
          [
            ...prev,
            {
              id: `local_msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              senderId: sender.id,
              senderName: sender.name,
              senderEmoji: sender.token.emoji,
              senderColor: sender.token.color,
              text: clean,
              kind: 'chat' as ChatMessageKind,
              time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              createdAtMs: Date.now(),
            },
          ].slice(-50)
        );
      }
    },
    []
  );

  const handleEndGameNow = useCallback(async () => {
    const s = stateRef.current;
    if (!s.gameActive || s.players.length === 0) {
      setEndGameConfirmOpen(false);
      return;
    }

    sessionTokenRef.current += 1;
    const candidates = s.players.filter((pl) => !pl.bankrupt);
    const pool = candidates.length > 0 ? candidates : s.players;
    const ranked = [...pool]
      .map((pl) => ({ pl, nw: calcNetWorth(pl, s.owners).total }))
      .sort((a, b) => b.nw - a.nw);
    const top = ranked[0];
    if (!top) {
      setEndGameConfirmOpen(false);
      return;
    }

    const { pl: winner, nw } = top;
    const endLogs = [
      makeLog(
        `🏁 Match ended! ${winner.name} crowned Sarkin Kasuwa with ${fmt(nw)} Net Worth!`,
        'gold'
      ),
      ...s.logs,
    ].slice(0, 35);

    setEndGameConfirmOpen(false);
    setIsPaused(false);
    setIsBusy(false);
    setAuction(null);
    prevAuctionSpaceRef.current = null;
    setPendingTrade(null);
    setTradeOpen(false);
    setCounterFrom(null);
    setTileModalState({ spaceId: null, justLanded: false });
    setDrawnCard(null);
    setGameActive(false);
    setLogs(endLogs);
    clearSavedSession();
    playVictoryFanfare(soundMutedRef.current);

    setVictoryText(
      `Match ended! ${winner.name} finishes on top with a Net Worth of ${fmt(nw)}!`
    );
    setEmailStatus({ state: 'idle' });
    setVictorySummary(
      buildWinningsPayload(
        winner,
        s.players,
        s.owners,
        s.matchFormat,
        s.sessionStats,
        s.isOnline,
        s.roomCode,
        s.authUser?.uid
      )
    );
    void recordVictory(winner, s.owners, s.sessionStats, s.isOnline);

    if (s.isOnline) {
      await syncOnlineIfNeeded({
        players: s.players,
        owners: s.owners,
        durbarPot: s.durbarPot,
        currentPlayerIdx: s.currentPlayerIdx,
        pendingTrade: null,
        activeAuction: null,
        hasRolled: s.hasRolled,
        lastDice: s.lastDice,
        logs: endLogs,
        status: 'finished',
        winnerName: winner.name,
      });
    }
  }, [buildWinningsPayload, recordVictory, syncOnlineIfNeeded]);

  // Current #1 leader snapshot for End Game confirmation dialog
  const currentLeader = (() => {
    const candidates = players.filter((pl) => !pl.bankrupt);
    const pool = candidates.length > 0 ? candidates : players;
    if (pool.length === 0) return null;
    const ranked = [...pool]
      .map((pl) => ({ pl, nw: calcNetWorth(pl, owners).total }))
      .sort((a, b) => b.nw - a.nw);
    return ranked[0] || null;
  })();

  const isMyTurn = !isOnline || (activePlayer ? activePlayer.id === myPlayerId : false);
  const canUndo = !isOnline && gameActive && !isBusy && !auction && moveHistory.length > 0;
  const canSendChat = Boolean(gameActive && localChatPlayer);
  const canOpenTrade = Boolean(
    gameActive &&
      activePlayer &&
      !activePlayer.isAI &&
      !activePlayer.bankrupt &&
      isMyTurn &&
      !isBusy &&
      !auction &&
      players.filter((p) => !p.bankrupt).length >= 2
  );

  // In online mode, only show IncomingTradeModal to the target player; in local mode, show to recipient
  const visibleIncomingTrade =
    pendingTrade && (!isOnline || pendingTrade.toId === myPlayerId) ? pendingTrade : null;

  // Mobile thumb-dock readiness
  const mobileInDebt = Boolean(
    gameActive &&
      activePlayer &&
      !activePlayer.isAI &&
      !activePlayer.bankrupt &&
      activePlayer.cash < 0 &&
      isMyTurn
  );
  const mobileCanAct = Boolean(
    gameActive && activePlayer && !activePlayer.isAI && !activePlayer.bankrupt && isMyTurn && !mobileInDebt
  );
  const mobileHasPardon = Boolean(activePlayer && (activePlayer.jailFreeCards || 0) > 0);

  return (
    <div className="min-h-screen-safe flex flex-col overflow-x-hidden">
      {/* 3-Minute Inactivity Warning Toast (last 30 seconds) */}
      {idleWarningSeconds !== null && (
        <div
          role="alert"
          className="fixed top-14 lg:top-16 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.5rem)] max-w-md px-3.5 py-2.5 rounded-xl bg-[#451a03]/95 border-2 border-[#f59e0b] shadow-2xl flex items-center justify-between gap-3"
        >
          <span className="text-xs font-bold text-[#fde68a]">
            Inactive — session expires in{' '}
            <span className="font-mono-num text-white">{idleWarningSeconds}s</span>
          </span>
          <button
            type="button"
            onClick={recordPlayerActivity}
            className="btn-gold px-3 min-h-[34px] rounded-lg text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            Keep Playing
          </button>
        </div>
      )}

      {/* ================= TOP BAR (DESKTOP 3-ZONE / MOBILE COMPACT APP BAR) ================= */}
      <header className="sticky top-0 z-30 bg-[#081521]/95 backdrop-blur-md border-b border-[#d4af37]/30 px-3 sm:px-6 h-12 lg:h-14 flex items-center">
        <div className="w-full max-w-[1440px] mx-auto flex items-center justify-between gap-2 lg:gap-8">
          <button
            type="button"
            onClick={() => setSetupOpen(true)}
            className="font-royal text-sm sm:text-lg font-extrabold tracking-wide text-[#f2d06b] whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] flex items-center gap-2"
          >
            <KanopolyLogo variant="medallion" className="w-8 h-8 sm:w-9 sm:h-9" />
            <span>KANOPOLY 3D</span>
            {isOnline && roomCode && (
              <span className="lg:hidden font-mono-num text-[11px] font-bold text-[#a5f3fc] bg-[#0e3a4d] border border-[#00e5ff]/40 px-1.5 py-0.5 rounded-md">
                {roomCode}
              </span>
            )}
          </button>

          {/* Desktop Center Nav */}
          <nav className="hidden lg:flex items-center gap-7 text-sm font-semibold text-[#e7dcc5]/85">
            <button
              type="button"
              onClick={handleOpenLeaderboard}
              className="hover:text-[#f2d06b] transition whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] px-1 flex items-center"
            >
              Rank
            </button>
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="hover:text-[#f2d06b] transition whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] px-1 flex items-center"
            >
              Rules
            </button>
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className="hover:text-[#f2d06b] transition whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] px-1 flex items-center"
            >
              Lobby
            </button>
          </nav>

          {/* Desktop Right CTA */}
          <div className="hidden lg:block shrink-0">
            <button
              type="button"
              onClick={() => setInvestOpen(true)}
              className="btn-cyan px-4 min-h-[36px] rounded-lg text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              Invest Exchange
            </button>
          </div>

          {/* Mobile Compact Utility Icons (replaces desktop second toolbar) */}
          <div className="flex lg:hidden items-center gap-1 shrink-0">
            {isOnline && roomCode && (
              <button
                type="button"
                onClick={() =>
                  voice.joined ? void voice.toggleMute() : void voice.joinVoice()
                }
                aria-label={
                  voice.joined
                    ? voice.muted
                      ? 'Unmute voice chat'
                      : 'Mute voice chat'
                    : 'Join live voice chat'
                }
                className={`inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg border transition cursor-pointer ${
                  voice.joined
                    ? voice.muted
                      ? 'bg-[#2a1717] border-[#ef4444]/60 text-[#fca5a5]'
                      : 'bg-[#0e3a4d] border-[#00e5ff] text-[#a5f3fc]'
                    : 'bg-[#132940] border-[#06b6d4]/45 text-[#a5f3fc]'
                }`}
              >
                {voice.joined && voice.muted ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setIs3D((prev) => !prev)}
              aria-label="Toggle 3D or 2D view"
              className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] px-2 rounded-lg text-[11px] font-bold bg-[#132940] border border-[#06b6d4]/45 text-[#a5f3fc] cursor-pointer"
            >
              {is3D ? '3D' : '2D'}
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo}
              aria-label="Undo last move"
              className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg bg-[#132940] border border-[#d4af37]/30 text-[#f2d06b] disabled:opacity-30 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleOpenLeaderboard}
              aria-label="Leaderboard"
              className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg bg-[#132940] border border-[#d4af37]/30 text-[#f2d06b] cursor-pointer"
            >
              <Trophy className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              aria-label="Rules"
              className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg bg-[#132940] border border-[#d4af37]/30 text-[#e7dcc5] cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSoundMuted((prev) => !prev)}
              aria-label={soundMuted ? 'Unmute audio' : 'Mute audio'}
              className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg bg-[#132940] border border-[#d4af37]/30 text-[#f8f2e4] cursor-pointer"
            >
              {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => (gameActive ? setIsPaused((prev) => !prev) : setSetupOpen(true))}
              aria-label={gameActive ? 'Pause or Lobby' : 'Open Lobby'}
              className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg bg-[#132940] border border-[#d4af37]/45 text-[#f2d06b] cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
            {gameActive && (
              <button
                type="button"
                onClick={() => setEndGameConfirmOpen(true)}
                aria-label="End Game"
                title="End Game"
                className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg bg-[#7f1d1d]/85 border border-[#f87171]/60 text-[#fecaca] cursor-pointer"
              >
                <Flag className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ================= DESKTOP WORKSPACE CONTROLS BAR (HIDDEN ON MOBILE APP VIEW) ================= */}
      <div className="hidden lg:block w-full max-w-[1440px] mx-auto px-6 pt-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
          <div className="flex items-center gap-2 text-xs text-[#e7dcc5]/75 min-w-0">
            <span className="truncate">Kano Market, Tech &amp; Culture</span>
            {isOnline && roomCode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num font-bold text-[#a5f3fc] shrink-0">
                  Room {roomCode}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isOnline && roomCode && (
              <button
                type="button"
                onClick={() =>
                  voice.joined ? void voice.toggleMute() : void voice.joinVoice()
                }
                title={
                  voice.joined
                    ? voice.muted
                      ? 'Unmute room voice mic'
                      : 'Mute room voice mic'
                    : 'Join room live voice chat'
                }
                className={`inline-flex items-center gap-1.5 px-2.5 min-h-[34px] rounded-lg text-xs font-semibold border transition whitespace-nowrap shrink-0 cursor-pointer ${
                  voice.joined
                    ? voice.muted
                      ? 'bg-[#2a1717] border-[#ef4444]/60 text-[#fca5a5]'
                      : 'bg-[#0e3a4d] border-[#00e5ff] text-[#a5f3fc]'
                    : 'bg-[#132940] border-[#06b6d4]/50 text-[#a5f3fc] hover:border-[#00e5ff]'
                }`}
              >
                {voice.joined && voice.muted ? (
                  <MicOff className="w-3.5 h-3.5" />
                ) : (
                  <Mic className="w-3.5 h-3.5" />
                )}
                <span>
                  {voice.joined
                    ? voice.muted
                      ? 'Mic Muted'
                      : 'Voice Live'
                    : voice.peers.length > 0
                      ? `Voice (${voice.peers.length})`
                      : 'Join Voice'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setCounterFrom(null);
                setTradeFeedback('');
                setTradeOpen(true);
              }}
              disabled={!canOpenTrade}
              title="Open Kasuwa Negotiation Desk"
              className="inline-flex items-center gap-1.5 px-2.5 min-h-[34px] rounded-lg text-xs font-semibold bg-[#132940] border border-[#d4af37]/50 text-[#f2d06b] hover:border-[#f2d06b] disabled:opacity-35 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Negotiate</span>
            </button>

            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo}
              title="Undo last move"
              className="inline-flex items-center gap-1.5 px-2.5 min-h-[34px] rounded-lg text-xs font-semibold bg-[#132940] border border-[#d4af37]/35 text-[#f2d06b] hover:border-[#d4af37] disabled:opacity-35 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>

            <button
              type="button"
              onClick={() => setIs3D((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-2.5 min-h-[34px] rounded-lg text-xs font-semibold bg-[#132940] border border-[#06b6d4]/50 text-[#a5f3fc] hover:bg-[#0e7490]/35 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Box className="w-3.5 h-3.5" />
              <span>{is3D ? '3D' : '2D'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIs3D(true);
                setCamRotX(32);
                setCamRotZ(0);
              }}
              title="Reset 3D Camera Angle"
              className="inline-flex items-center gap-1.5 px-2.5 min-h-[34px] rounded-lg text-xs font-semibold bg-[#132940] border border-[#d4af37]/35 text-[#f2d06b] hover:border-[#d4af37] transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={() => gameActive && setIsPaused((prev) => !prev)}
              disabled={!gameActive}
              title="Pause Game"
              className="inline-flex items-center gap-1.5 px-2.5 min-h-[34px] rounded-lg text-xs font-semibold bg-[#132940] border border-[#d4af37]/35 text-[#e7dcc5] hover:border-[#d4af37] disabled:opacity-35 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>Pause</span>
            </button>

            <button
              type="button"
              onClick={() => gameActive && setEndGameConfirmOpen(true)}
              disabled={!gameActive}
              title="End Game & Crown Leader"
              className="inline-flex items-center gap-1.5 px-2.5 min-h-[34px] rounded-lg text-xs font-bold bg-[#7f1d1d]/85 border border-[#f87171]/55 text-[#fecaca] hover:bg-[#991b1b] hover:text-white disabled:opacity-35 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>End Game</span>
            </button>

            <button
              type="button"
              onClick={() => setSoundMuted((prev) => !prev)}
              aria-label={soundMuted ? 'Unmute audio' : 'Mute audio'}
              className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-lg bg-[#132940] border border-[#d4af37]/35 hover:border-[#d4af37] text-[#f8f2e4] transition shrink-0 cursor-pointer"
            >
              {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* ================= MAIN GAME LAYOUT ================= */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-2 sm:px-6 pt-2 pb-[138px] lg:py-3 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        <div className={`${mobileSection === 'board' ? 'block' : 'hidden lg:block'} lg:col-span-8`}>
          <Board3D
            players={players}
            owners={owners}
            currentPlayerIdx={currentPlayerIdx}
            durbarPot={durbarPot}
            lastDice={lastDice}
            isSpinningDice={isSpinningDice}
            diceSpinSeed={diceSpinSeed}
            hoppingPlayerId={hoppingPlayerId}
            floatingEffects={floatingEffects}
            matchFormat={matchFormat}
            roundCount={roundCount}
            doublesStreak={doublesStreak}
            gameActive={gameActive}
            hasRolled={hasRolled}
            autoTurnSecondsLeft={autoTurnSecondsLeft}
            isBusy={isBusy}
            isMyTurn={isMyTurn}
            is3D={is3D}
            camRotX={camRotX}
            camRotZ={camRotZ}
            onOrbitChange={(rx, rz) => {
              setCamRotX(rx);
              setCamRotZ(rz);
            }}
            onTileClick={(spaceId) => setTileModalState({ spaceId, justLanded: false })}
            onRoll={() => void handleRollDice()}
            onEndTurn={() => void endTurn()}
            onPayTribunal={() => void handlePayTribunal()}
            onUseJailFree={() => void handleUseJailFree()}
            onDeclareBankruptcy={() => void handleDeclareBankruptcy()}
          />
        </div>

        <KasuwaSidebar
          players={players}
          owners={owners}
          currentPlayerIdx={currentPlayerIdx}
          localPlayer={localChatPlayer}
          isOnline={isOnline}
          roomCode={roomCode}
          logs={logs}
          chatMessages={chatMessages}
          unreadChatCount={unreadChatCount}
          commsTab={commsTab}
          onCommsTabChange={setCommsTab}
          voice={voice}
          canSendChat={canSendChat}
          onSendChat={(txt) => void handleSendChatMessage(txt)}
          mobileSection={mobileSection}
          onOpenInvest={() => setInvestOpen(true)}
          onOpenTrade={() => {
            setCounterFrom(null);
            setTradeFeedback('');
            setTradeOpen(true);
          }}
          onOpenOnlineLobby={() => {
            setInitialLobbyTab('online');
            setSetupOpen(true);
          }}
          canTrade={canOpenTrade}
        />
      </main>

      {/* ================= FIXED MOBILE APP BOTTOM DOCK (< 1024px) ================= */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#081521]/96 backdrop-blur-md border-t border-[#d4af37]/35">
        {/* Thumb-Zone Turn Action Strip */}
        <div className="px-3 py-2 flex items-center justify-between gap-2 border-b border-white/10">
          {activePlayer ? (
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-8 h-8 rounded-full flex items-center justify-center text-sm border-2 shrink-0"
                style={{
                  background: activePlayer.token.gradient || activePlayer.token.color,
                  borderColor: activePlayer.token.ringColor || '#ffffff',
                }}
              >
                {activePlayer.token.emoji}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">{activePlayer.name}</div>
                <div
                  className={`text-[11px] font-mono-num font-bold ${
                    activePlayer.cash < 0 ? 'text-[#f87171]' : 'text-[#f2d06b]'
                  }`}
                >
                  {fmtShort(activePlayer.cash)}
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className="text-xs font-bold text-[#f2d06b] cursor-pointer"
            >
              Tap to launch match
            </button>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            {mobileCanAct && !hasRolled && activePlayer?.inJail && mobileHasPardon && (
              <button
                type="button"
                onClick={() => void handleUseJailFree()}
                disabled={isBusy}
                className="min-h-[42px] px-2.5 rounded-xl text-[11px] font-bold bg-[#0e3a4d] border border-[#00e5ff] text-[#a5f3fc] whitespace-nowrap cursor-pointer"
              >
                🎟️ Pardon
              </button>
            )}
            {mobileCanAct && !hasRolled && activePlayer?.inJail && activePlayer.cash >= 100000 && (
              <button
                type="button"
                onClick={() => void handlePayTribunal()}
                disabled={isBusy}
                className="min-h-[42px] px-2.5 rounded-xl text-[11px] font-bold bg-[#1e3a5f] border border-[#f2d06b] text-[#f2d06b] whitespace-nowrap cursor-pointer"
              >
                Pay ₦100k
              </button>
            )}
            {(!mobileCanAct || !hasRolled) && (
              <button
                type="button"
                onClick={() => {
                  setMobileSection('board');
                  void handleRollDice();
                }}
                disabled={!mobileCanAct || isBusy}
                className="btn-gold min-h-[42px] px-4 rounded-xl text-xs tracking-wide whitespace-nowrap cursor-pointer"
              >
                {doublesStreak > 0 && !hasRolled ? 'Bonus Roll' : 'Roll Dice'}
              </button>
            )}
            {mobileCanAct && hasRolled && (
              <button
                type="button"
                onClick={() => void endTurn()}
                disabled={isBusy}
                className="btn-terracotta min-h-[42px] px-4 rounded-xl text-xs tracking-wide whitespace-nowrap cursor-pointer font-mono-num"
              >
                {autoTurnSecondsLeft !== null
                  ? `Next (${autoTurnSecondsLeft}s)`
                  : 'Next Turn'}
              </button>
            )}
          </div>
        </div>

        {/* 5-Tab Mobile Bottom Navigation */}
        <nav
          aria-label="Mobile game navigation"
          className="grid grid-cols-5 px-1 pt-1 pb-[max(0.4rem,env(safe-area-inset-bottom))]"
        >
          <button
            type="button"
            onClick={() => setMobileSection('board')}
            className={`min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
              mobileSection === 'board' ? 'text-[#f2d06b]' : 'text-[#e7dcc5]/65'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            <span>Board</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileSection('ledger')}
            className={`min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
              mobileSection === 'ledger' ? 'text-[#f2d06b]' : 'text-[#e7dcc5]/65'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Traders</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCounterFrom(null);
              setTradeFeedback('');
              setTradeOpen(true);
            }}
            disabled={!canOpenTrade}
            className="min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-bold text-[#a5f3fc] disabled:opacity-35 transition cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4" />
            <span>Deals</span>
          </button>

          <button
            type="button"
            onClick={() => setInvestOpen(true)}
            className="min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-bold text-[#22d3ee] transition cursor-pointer"
          >
            <TrendingUp className="w-4 h-4" />
            <span>Invest</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileSection('feed');
              setCommsTab('chat');
            }}
            className={`relative min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
              mobileSection === 'feed' ? 'text-[#f2d06b]' : 'text-[#e7dcc5]/65'
            }`}
          >
            <div className="relative">
              <MessageSquare className="w-4 h-4" />
              {(voice.joined || voice.peers.length > 0) && (
                <span
                  className={`absolute -top-1 -right-1.5 w-2 h-2 rounded-full ${
                    voice.joined ? 'bg-[#10b981]' : 'bg-[#00e5ff]'
                  }`}
                />
              )}
              {unreadChatCount > 0 && mobileSection !== 'feed' && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[14px] h-[14px] px-1 rounded-full bg-[#00e5ff] text-[#031922] text-[9px] font-mono-num font-extrabold flex items-center justify-center">
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </div>
            <span>Chat</span>
          </button>
        </nav>
      </div>

      {/* ================= MODALS ================= */}
      <SetupModal
        open={setupOpen}
        canDismiss={true}
        onClose={() => {
          setSetupOpen(false);
          setOnlineError('');
          if (!isOnline && window.location.search.includes('room=')) {
            window.history.replaceState({}, '', window.location.pathname);
          }
        }}
        localPlayerName={localPlayerName}
        onLocalPlayerNameChange={setLocalPlayerName}
        p1AvatarId={p1AvatarId}
        onP1AvatarChange={setP1AvatarId}
        p1ThemeId={p1ThemeId}
        onP1ThemeChange={setP1ThemeId}
        p2PlayerName={p2PlayerName}
        onP2PlayerNameChange={setP2PlayerName}
        p2AvatarId={p2AvatarId}
        onP2AvatarChange={setP2AvatarId}
        p2ThemeId={p2ThemeId}
        onP2ThemeChange={setP2ThemeId}
        localMode={localMode}
        onLocalModeChange={setLocalMode}
        matchFormat={matchFormat}
        onMatchFormatChange={setMatchFormat}
        initialTab={initialLobbyTab}
        invitedRoomCode={invitedRoomCode}
        onStartLocal={startLocalGame}
        authUser={authUser}
        authLoading={authLoading}
        onSignInGoogle={() => void handleGoogleSignIn()}
        onSignOut={() => void handleGoogleSignOut()}
        onlinePlayerName={onlinePlayerName}
        onOnlinePlayerNameChange={setOnlinePlayerName}
        joinCode={joinCode}
        onJoinCodeChange={setJoinCode}
        onlineRoom={onlineRoom}
        isHost={isHost}
        onlineBusy={onlineBusy}
        onlineError={onlineError}
        onCreateRoom={() => void handleCreateRoom()}
        onJoinRoom={() => void handleJoinRoom()}
        onStartOnlineMatch={() => void handleStartOnlineMatch()}
        onCopyCode={() => void handleCopyRoomCode()}
        copiedCode={copiedCode}
        onCopyInviteLink={() => void handleCopyInviteLink()}
        copiedLink={copiedLink}
        onLeaveRoomLobby={handleLeaveRoomLobby}
        sessionNotice={sessionExpiredNotice}
        onDismissSessionNotice={() => setSessionExpiredNotice(null)}
      />

      <TileModal
        spaceId={tileModalState.spaceId}
        justLanded={tileModalState.justLanded}
        players={players}
        owners={owners}
        currentPlayerIdx={currentPlayerIdx}
        isMyTurn={isMyTurn}
        onClose={() => {
          const sid = tileModalState.spaceId;
          const shouldLaunchBid = Boolean(
            tileModalState.justLanded &&
              sid !== null &&
              SPACES[sid]?.type === 'prop' &&
              !owners[sid] &&
              isMyTurn &&
              activePlayer &&
              !activePlayer.isAI
          );
          setTileModalState({ spaceId: null, justLanded: false });
          if (shouldLaunchBid && sid !== null) {
            startAuctionForSpace(sid);
          }
        }}
        onBuy={(id, bashi) => void handleBuyProperty(id, bashi)}
        onStartAuction={(id) => startAuctionForSpace(id)}
        onSettleBashi={(id) => void handleSettleBashi(id)}
        onUpgrade={(id) => void handleUpgradeStructure(id)}
        onDowngrade={(id) => void handleDowngradeStructure(id)}
        onMortgage={(id) => void handleMortgageProperty(id)}
        onUnmortgage={(id) => void handleUnmortgageProperty(id)}
      />

      <AuctionModal
        auction={auction}
        players={players}
        isOnline={isOnline}
        myPlayerId={myPlayerId}
        onBid={handleAuctionBid}
        onPass={handleAuctionPass}
      />

      <TradeModal
        open={tradeOpen}
        activePlayer={activePlayer}
        players={players}
        owners={owners}
        counterFrom={counterFrom}
        feedback={tradeFeedback}
        onClose={() => {
          setTradeOpen(false);
          setCounterFrom(null);
          setTradeFeedback('');
        }}
        onProposeTrade={(offer) => void handleProposeTrade(offer)}
      />

      <IncomingTradeModal
        trade={visibleIncomingTrade}
        players={players}
        onAccept={() => {
          if (visibleIncomingTrade) void executeTradeDeal(visibleIncomingTrade);
        }}
        onCounter={handleCounterIncomingTrade}
        onDecline={() => void handleDeclineTrade()}
      />

      <CardModal drawn={drawnCard} onClose={() => setDrawnCard(null)} />

      <InvestModal
        open={investOpen}
        activePlayer={activePlayer}
        isMyTurn={isMyTurn}
        onClose={() => setInvestOpen(false)}
        onBuyUnit={(id) => void handleBuyInvestment(id)}
        onSellUnit={(id) => void handleSellInvestment(id)}
      />

      <LeaderboardModal
        open={leaderboardOpen}
        players={players}
        owners={owners}
        sessionStats={sessionStats}
        durbarPot={durbarPot}
        hallOfFame={hallOfFame}
        loadingHof={loadingHof}
        onClose={() => setLeaderboardOpen(false)}
      />

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />

      <PauseModal
        open={isPaused}
        canUndo={canUndo}
        onResume={() => setIsPaused(false)}
        onUndo={handleUndo}
        onEndGame={() => {
          setIsPaused(false);
          setEndGameConfirmOpen(true);
        }}
        onLobby={() => {
          setIsPaused(false);
          setSetupOpen(true);
        }}
      />

      <EndGameConfirmModal
        open={endGameConfirmOpen}
        isOnline={isOnline}
        leaderName={currentLeader?.pl.name || null}
        leaderEmoji={currentLeader?.pl.token.emoji || null}
        leaderNetWorth={currentLeader?.nw || 0}
        onConfirm={() => void handleEndGameNow()}
        onCancel={() => setEndGameConfirmOpen(false)}
      />

      <VictoryModal
        winnerText={victoryText}
        isOnline={isOnline}
        authUser={authUser}
        emailStatus={emailStatus}
        onSendWinningsEmail={handleSendWinningsEmail}
        onSignInForEmail={() => void handleSignInForVictoryEmail()}
        onQuickRematch={() => void handleQuickRematch()}
        onPlayAgain={() => {
          clearSavedSession();
          setVictoryText(null);
          setVictorySummary(null);
          setEmailStatus({ state: 'idle' });
          autoEmailSentKeyRef.current = null;
          setSetupOpen(true);
        }}
      />
    </div>
  );
}
