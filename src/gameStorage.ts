import type {
  ChatMessage,
  GameSnapshot,
  LocalModeOption,
  LogEntry,
  MatchFormat,
  Player,
  PropertyOwnership,
  SessionStats,
  TradeOffer,
} from './types';

const SAVED_SESSION_KEY = 'kanopoly_3d_saved_session_v1';
const SAVED_PREFS_KEY = 'kanopoly_3d_prefs_v1';
const SESSION_VERSION = 1;
const ROOM_CODE_RE = /^[A-Z2-9]{4}$/;
export const SESSION_IDLE_TIMEOUT_MS = 3 * 60 * 1000; // 3 minutes of inactivity

export interface SavedLocalSession {
  version: typeof SESSION_VERSION;
  savedAt: number;
  mode: 'local';
  players: Player[];
  owners: Record<number, PropertyOwnership>;
  currentPlayerIdx: number;
  durbarPot: number;
  hasRolled: boolean;
  doublesStreak: number;
  lastCreditorId: number | null;
  lastDice: [number, number];
  logs: LogEntry[];
  chatMessages: ChatMessage[];
  sessionStats: SessionStats;
  roundCount: number;
  matchFormat: MatchFormat;
  localMode: LocalModeOption;
  pendingTrade: TradeOffer | null;
  moveHistory: GameSnapshot[];
}

export interface SavedOnlineSession {
  version: typeof SESSION_VERSION;
  savedAt: number;
  mode: 'online';
  roomCode: string;
  uid: string;
  myPlayerId: number;
  isHost: boolean;
  matchFormat: MatchFormat;
}

export type SavedGameSession = SavedLocalSession | SavedOnlineSession;

export interface SavedPlayerPrefs {
  localPlayerName: string;
  p1AvatarId: string;
  p1ThemeId: string;
  p2PlayerName: string;
  p2AvatarId: string;
  p2ThemeId: string;
  localMode: LocalModeOption;
  matchFormat: MatchFormat;
  soundMuted: boolean;
  is3D: boolean;
  onlinePlayerName: string;
}

function isValidPlayer(p: unknown): p is Player {
  if (!p || typeof p !== 'object') return false;
  const obj = p as Record<string, unknown>;
  return (
    typeof obj.id === 'number' &&
    typeof obj.name === 'string' &&
    typeof obj.cash === 'number' &&
    typeof obj.pos === 'number' &&
    obj.pos >= 0 &&
    obj.pos < 24 &&
    typeof obj.bankrupt === 'boolean' &&
    typeof obj.isAI === 'boolean' &&
    Boolean(obj.token && typeof obj.token === 'object')
  );
}

function sanitizeSavedOwners(raw: unknown): Record<number, PropertyOwnership> {
  const out: Record<number, PropertyOwnership> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 0 || id >= 24) continue;
    if (!val || typeof val !== 'object') continue;
    const v = val as Record<string, unknown>;
    if (typeof v.ownerId !== 'number') continue;
    out[id] = {
      ownerId: v.ownerId,
      level: typeof v.level === 'number' ? Math.max(0, Math.min(3, Math.trunc(v.level))) : 0,
      bashi: Boolean(v.bashi),
      debt: typeof v.debt === 'number' ? Math.max(0, Math.round(v.debt)) : 0,
      mortgaged: Boolean(v.mortgaged),
    };
  }
  return out;
}

export function loadSavedSessionWithStatus(): {
  session: SavedGameSession | null;
  expired: boolean;
} {
  if (typeof window === 'undefined') return { session: null, expired: false };
  try {
    const raw = localStorage.getItem(SAVED_SESSION_KEY);
    if (!raw) return { session: null, expired: false };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || parsed.version !== SESSION_VERSION) {
      return { session: null, expired: false };
    }

    const savedAt = typeof parsed.savedAt === 'number' ? parsed.savedAt : 0;
    if (!savedAt || Date.now() - savedAt > SESSION_IDLE_TIMEOUT_MS) {
      clearSavedSession();
      return { session: null, expired: true };
    }

    if (parsed.mode === 'online') {
      const code = typeof parsed.roomCode === 'string' ? parsed.roomCode.trim().toUpperCase() : '';
      const uid = typeof parsed.uid === 'string' ? parsed.uid : '';
      if (!ROOM_CODE_RE.test(code) || !uid) return { session: null, expired: false };
      return {
        expired: false,
        session: {
          version: SESSION_VERSION,
          savedAt,
          mode: 'online',
          roomCode: code,
          uid,
          myPlayerId: typeof parsed.myPlayerId === 'number' ? parsed.myPlayerId : 0,
          isHost: Boolean(parsed.isHost),
          matchFormat:
            parsed.matchFormat === 'quick15' || parsed.matchFormat === 'wealth4m'
              ? parsed.matchFormat
              : 'classic',
        },
      };
    }

    if (parsed.mode === 'local') {
      const players = parsed.players;
      if (!Array.isArray(players) || players.length < 2 || players.length > 4) {
        return { session: null, expired: false };
      }
      if (!players.every(isValidPlayer)) return { session: null, expired: false };
      const aliveCount = players.filter((p) => !p.bankrupt).length;
      if (aliveCount < 2) return { session: null, expired: false };

      const idx =
        typeof parsed.currentPlayerIdx === 'number' &&
        parsed.currentPlayerIdx >= 0 &&
        parsed.currentPlayerIdx < players.length
          ? Math.trunc(parsed.currentPlayerIdx)
          : 0;

      const rawDice = parsed.lastDice;
      const lastDice: [number, number] =
        Array.isArray(rawDice) &&
        rawDice.length === 2 &&
        typeof rawDice[0] === 'number' &&
        typeof rawDice[1] === 'number'
          ? [
              Math.max(1, Math.min(6, Math.trunc(rawDice[0]))),
              Math.max(1, Math.min(6, Math.trunc(rawDice[1]))),
            ]
          : [4, 3];

      const rawStats = parsed.sessionStats as Partial<SessionStats> | undefined;

      return {
        expired: false,
        session: {
          version: SESSION_VERSION,
          savedAt,
          mode: 'local',
          players,
          owners: sanitizeSavedOwners(parsed.owners),
          currentPlayerIdx: idx,
          durbarPot: typeof parsed.durbarPot === 'number' ? Math.max(0, parsed.durbarPot) : 0,
          hasRolled: Boolean(parsed.hasRolled),
          doublesStreak: typeof parsed.doublesStreak === 'number' ? Math.max(0, parsed.doublesStreak) : 0,
          lastCreditorId: typeof parsed.lastCreditorId === 'number' ? parsed.lastCreditorId : null,
          lastDice,
          logs: Array.isArray(parsed.logs) ? (parsed.logs as LogEntry[]).slice(0, 35) : [],
          chatMessages: Array.isArray(parsed.chatMessages)
            ? (parsed.chatMessages as ChatMessage[]).slice(-50)
            : [],
          sessionStats: {
            turns: typeof rawStats?.turns === 'number' ? rawStats.turns : 0,
            deals: typeof rawStats?.deals === 'number' ? rawStats.deals : 0,
            highestNet: typeof rawStats?.highestNet === 'number' ? rawStats.highestNet : 1500000,
          },
          roundCount: typeof parsed.roundCount === 'number' ? Math.max(0, parsed.roundCount) : 0,
          matchFormat:
            parsed.matchFormat === 'quick15' || parsed.matchFormat === 'wealth4m'
              ? parsed.matchFormat
              : 'classic',
          localMode:
            parsed.localMode === '1ai' ||
            parsed.localMode === '2ai' ||
            parsed.localMode === '3ai' ||
            parsed.localMode === '2p'
              ? parsed.localMode
              : '2ai',
          pendingTrade:
            parsed.pendingTrade && typeof parsed.pendingTrade === 'object'
              ? (parsed.pendingTrade as TradeOffer)
              : null,
          moveHistory: Array.isArray(parsed.moveHistory)
            ? (parsed.moveHistory as GameSnapshot[]).slice(-5)
            : [],
        },
      };
    }

    return { session: null, expired: false };
  } catch {
    return { session: null, expired: false };
  }
}

export function loadSavedSession(): SavedGameSession | null {
  return loadSavedSessionWithStatus().session;
}

export function touchSavedSessionActivity(): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(SAVED_SESSION_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || parsed.version !== SESSION_VERSION) return;
    parsed.savedAt = Date.now();
    localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage errors
  }
}

export function saveLocalSession(session: Omit<SavedLocalSession, 'version' | 'savedAt' | 'mode'>): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: SavedLocalSession = {
      version: SESSION_VERSION,
      savedAt: Date.now(),
      mode: 'local',
      ...session,
      logs: session.logs.slice(0, 35),
      chatMessages: session.chatMessages.slice(-50),
      moveHistory: session.moveHistory.slice(-5),
    };
    localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function saveOnlineSession(
  session: Omit<SavedOnlineSession, 'version' | 'savedAt' | 'mode'>
): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: SavedOnlineSession = {
      version: SESSION_VERSION,
      savedAt: Date.now(),
      mode: 'online',
      ...session,
    };
    localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearSavedSession(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(SAVED_SESSION_KEY);
  } catch {
    // Ignore
  }
}

export function loadSavedPrefs(): Partial<SavedPlayerPrefs> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SAVED_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<SavedPlayerPrefs>) : {};
  } catch {
    return {};
  }
}

export function savePlayerPrefs(prefs: SavedPlayerPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SAVED_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}
