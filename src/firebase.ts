import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  HallOfFameEntry,
  LogEntry,
  OnlineRoomDoc,
  Player,
  PropertyOwnership,
  TokenId,
} from './types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

const ROOM_CODE_PATTERN = /^[A-Z2-9]{4}$/;
const VALID_TOKEN_IDS: TokenId[] = ['dala', 'dye', 'kakaki', 'tuntu', 'keke', 'daf'];

function sanitizeOwners(owners: Record<number, PropertyOwnership>): Record<string, PropertyOwnership> {
  const out: Record<string, PropertyOwnership> = {};
  const entries = Object.entries(owners).slice(0, 24);
  for (const [k, v] of entries) {
    out[String(k)] = {
      ownerId: Number(v.ownerId),
      level: Math.max(0, Math.min(3, Math.trunc(v.level || 0))),
      bashi: Boolean(v.bashi),
      debt: Math.max(0, Math.round(v.debt || 0)),
      mortgaged: Boolean(v.mortgaged),
    };
  }
  return out;
}

function sanitizeLogs(logs: LogEntry[]): LogEntry[] {
  return logs.slice(0, 35).map((l) => ({
    id: String(l.id).slice(0, 48),
    msg: String(l.msg).slice(0, 220),
    tone: l.tone,
    time: String(l.time).slice(0, 16),
  }));
}

export async function createFirestoreRoom(
  code: string,
  hostUser: User,
  hostPlayer: Player,
  matchFormat: 'classic' | 'quick15' | 'wealth4m' = 'classic'
): Promise<void> {
  const normalizedCode = code.trim().toUpperCase();
  if (!ROOM_CODE_PATTERN.test(normalizedCode)) {
    throw new Error('Room code must be 4 uppercase letters/digits (A-Z, 2-9).');
  }
  const path = `rooms/${normalizedCode}`;
  const ref = doc(db, 'rooms', normalizedCode);
  const payload = {
    roomCode: normalizedCode,
    hostUid: hostUser.uid,
    memberUids: [hostUser.uid],
    status: 'lobby' as const,
    matchFormat,
    turnCount: 0,
    pendingTrade: {},
    players: [{ ...hostPlayer, uid: hostUser.uid }],
    owners: {},
    durbarPot: 0,
    currentPlayerIdx: 0,
    hasRolled: false,
    lastDice: [4, 3] as [number, number],
    logs: [
      {
        id: `init-${Date.now()}`,
        msg: `Room ${normalizedCode} created by ${hostPlayer.name}.`,
        tone: 'cyan' as const,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ],
    winnerName: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinFirestoreRoom(
  code: string,
  user: User,
  playerName: string,
  fallbackToken: Player['token']
): Promise<{ playerId: number; room: OnlineRoomDoc }> {
  const normalizedCode = code.trim().toUpperCase();
  if (!ROOM_CODE_PATTERN.test(normalizedCode)) {
    throw new Error('Enter a valid 4-character room code.');
  }
  const path = `rooms/${normalizedCode}`;
  const ref = doc(db, 'rooms', normalizedCode);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    throw new Error('Room not found. Double-check the 4-character code.');
  }

  const data = snap.data() as OnlineRoomDoc;
  const existingPlayer = data.players.find((p) => p.uid === user.uid);
  if (existingPlayer) {
    return { playerId: existingPlayer.id, room: data };
  }

  if (data.status !== 'lobby') {
    throw new Error('This match has already started.');
  }
  if (data.memberUids.length >= 4 || data.players.length >= 4) {
    throw new Error('This room is already full (max 4 players).');
  }

  const newPlayerId = data.players.length;
  const cleanName = (playerName.trim() || `Trader ${newPlayerId + 1}`).slice(0, 16);
  const joinedPlayer: Player = {
    id: newPlayerId,
    uid: user.uid,
    name: cleanName,
    token: fallbackToken,
    cash: 1500000,
    pos: 0,
    inJail: false,
    jailTurns: 0,
    bankrupt: false,
    isAI: false,
    investments: {},
  };

  const nextLogs = sanitizeLogs([
    {
      id: `join-${Date.now()}`,
      msg: `${cleanName} joined room ${normalizedCode}.`,
      tone: 'green',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
    ...(data.logs || []),
  ]);

  try {
    await updateDoc(ref, {
      memberUids: [...data.memberUids, user.uid],
      players: [...data.players, joinedPlayer],
      logs: nextLogs,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  return {
    playerId: newPlayerId,
    room: {
      ...data,
      memberUids: [...data.memberUids, user.uid],
      players: [...data.players, joinedPlayer],
      logs: nextLogs,
    },
  };
}

export async function startFirestoreRoomMatch(
  code: string,
  players: Player[],
  logs: LogEntry[]
): Promise<void> {
  const normalizedCode = code.trim().toUpperCase();
  const path = `rooms/${normalizedCode}`;
  const ref = doc(db, 'rooms', normalizedCode);
  try {
    await updateDoc(ref, {
      status: 'playing',
      players: players.slice(0, 4),
      logs: sanitizeLogs(logs),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function pushFirestoreRoomState(
  code: string,
  state: {
    players: Player[];
    owners: Record<number, PropertyOwnership>;
    durbarPot: number;
    currentPlayerIdx: number;
    turnCount: number;
    pendingTrade?: Record<string, unknown>;
    hasRolled: boolean;
    lastDice: [number, number];
    logs: LogEntry[];
    status: 'playing' | 'finished';
    winnerName: string;
  }
): Promise<void> {
  const normalizedCode = code.trim().toUpperCase();
  const path = `rooms/${normalizedCode}`;
  const ref = doc(db, 'rooms', normalizedCode);

  const safeIdx = Math.max(0, Math.min(state.players.length - 1, Math.trunc(state.currentPlayerIdx)));
  const d1 = Math.max(1, Math.min(6, Math.trunc(state.lastDice[0])));
  const d2 = Math.max(1, Math.min(6, Math.trunc(state.lastDice[1])));

  try {
    await updateDoc(ref, {
      players: state.players.slice(0, 4),
      owners: sanitizeOwners(state.owners),
      durbarPot: Math.max(0, Math.min(100000000, Math.round(state.durbarPot))),
      currentPlayerIdx: safeIdx,
      turnCount: Math.max(0, Math.min(1000, Math.trunc(state.turnCount || 0))),
      pendingTrade: state.pendingTrade || {},
      hasRolled: Boolean(state.hasRolled),
      lastDice: [d1, d2],
      logs: sanitizeLogs(state.logs),
      status: state.status,
      winnerName: String(state.winnerName || '').slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToRoom(
  code: string,
  onData: (room: OnlineRoomDoc) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const normalizedCode = code.trim().toUpperCase();
  const path = `rooms/${normalizedCode}`;
  const ref = doc(db, 'rooms', normalizedCode);
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onData(snap.data() as OnlineRoomDoc);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function recordCloudHallOfFame(
  user: User,
  entry: {
    playerName: string;
    tokenId: TokenId;
    netWorth: number;
    turns: number;
    deals: number;
    mode: 'local' | 'online';
  }
): Promise<void> {
  const safeId = `hof_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `leaderboard/${safeId}`;
  const tokenId: TokenId = VALID_TOKEN_IDS.includes(entry.tokenId) ? entry.tokenId : 'dala';

  const payload = {
    uid: user.uid,
    playerName: (entry.playerName.trim() || 'Sarkin Trade').slice(0, 24),
    tokenId,
    netWorth: Math.max(0, Math.min(1000000000, Math.round(entry.netWorth))),
    turns: Math.max(0, Math.min(10000, Math.trunc(entry.turns))),
    deals: Math.max(0, Math.min(10000, Math.trunc(entry.deals))),
    mode: entry.mode,
    isPublic: true,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'leaderboard', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchCloudHallOfFame(): Promise<HallOfFameEntry[]> {
  if (!auth.currentUser) return [];
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      orderBy('netWorth', 'desc'),
      limit(15)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        uid: String(data.uid || ''),
        playerName: String(data.playerName || 'Trader'),
        tokenId: (VALID_TOKEN_IDS.includes(data.tokenId) ? data.tokenId : 'dala') as TokenId,
        netWorth: Number(data.netWorth || 0),
        turns: Number(data.turns || 0),
        deals: Number(data.deals || 0),
        mode: data.mode === 'online' ? 'online' : 'local',
      };
    });
  } catch (error) {
    // Fallback gracefully if composite index is still building or offline
    console.warn('Cloud Hall of Fame query fallback:', error);
    try {
      const fallbackQ = query(
        collection(db, path),
        where('isPublic', '==', true),
        limit(25)
      );
      const snap = await getDocs(fallbackQ);
      return snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            uid: String(data.uid || ''),
            playerName: String(data.playerName || 'Trader'),
            tokenId: (VALID_TOKEN_IDS.includes(data.tokenId) ? data.tokenId : 'dala') as TokenId,
            netWorth: Number(data.netWorth || 0),
            turns: Number(data.turns || 0),
            deals: Number(data.deals || 0),
            mode: (data.mode === 'online' ? 'online' : 'local') as 'local' | 'online',
          };
        })
        .sort((a, b) => b.netWorth - a.netWorth)
        .slice(0, 15);
    } catch (innerError) {
      handleFirestoreError(innerError, OperationType.LIST, path);
    }
  }
}
