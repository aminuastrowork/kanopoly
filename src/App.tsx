import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type { Unsubscribe } from 'firebase/firestore';
import {
  Box,
  Crosshair,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { playTone } from './audio';
import { Board3D } from './components/Board3D';
import {
  CardModal,
  InvestModal,
  LeaderboardModal,
  PauseModal,
  RulesModal,
  SetupModal,
  TileModal,
  VictoryModal,
} from './components/GameModals';
import { KasuwaSidebar } from './components/KasuwaSidebar';
import {
  auth,
  createFirestoreRoom,
  fetchCloudHallOfFame,
  joinFirestoreRoom,
  pushFirestoreRoomState,
  recordCloudHallOfFame,
  signInWithGoogle,
  signOutUser,
  startFirestoreRoomMatch,
  subscribeToRoom,
} from './firebase';
import {
  AMANA_CARDS,
  buildCustomToken,
  calcNetWorth,
  calcRent,
  fmt,
  fmtShort,
  genRoomCode,
  GO_SALARY,
  hasFullGroup,
  INVESTMENTS,
  MAX_HISTORY,
  SARKIN_CARDS,
  SPACES,
  STARTING_CASH,
  TOKENS,
  TRIBUNAL_FINE,
} from './gameData';
import type {
  DrawnCardState,
  GameSnapshot,
  HallOfFameEntry,
  LocalModeOption,
  LogEntry,
  LogTone,
  OnlineRoomDoc,
  Player,
  PropertyOwnership,
  SessionStats,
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

export default function App() {
  // Core Game State
  const [players, setPlayers] = useState<Player[]>([]);
  const [owners, setOwners] = useState<Record<number, PropertyOwnership>>({});
  const [currentPlayerIdx, setCurrentPlayerIdx] = useState(0);
  const [durbarPot, setDurbarPot] = useState(0);
  const [hasRolled, setHasRolled] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [gameActive, setGameActive] = useState(false);
  const [lastDice, setLastDice] = useState<[number, number]>([4, 3]);
  const [isSpinningDice, setIsSpinningDice] = useState(false);
  const [diceSpinSeed, setDiceSpinSeed] = useState(0);
  const [hoppingPlayerId, setHoppingPlayerId] = useState<number | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [sessionStats, setSessionStats] = useState<SessionStats>({
    turns: 0,
    deals: 0,
    highestNet: STARTING_CASH,
  });
  const [moveHistory, setMoveHistory] = useState<GameSnapshot[]>([]);

  // UI & Modal State
  const [setupOpen, setSetupOpen] = useState(true);
  const [tileModalState, setTileModalState] = useState<{
    spaceId: number | null;
    justLanded: boolean;
  }>({ spaceId: null, justLanded: false });
  const [drawnCard, setDrawnCard] = useState<DrawnCardState | null>(null);
  const [investOpen, setInvestOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [victoryText, setVictoryText] = useState<string | null>(null);

  // Lobby Configuration (Custom Avatars & Color Themes)
  const [localPlayerName, setLocalPlayerName] = useState('Sarkin Trade');
  const [p1AvatarId, setP1AvatarId] = useState('dala');
  const [p1ThemeId, setP1ThemeId] = useState('royal-gold');
  const [p2PlayerName, setP2PlayerName] = useState('Player 2');
  const [p2AvatarId, setP2AvatarId] = useState('dye');
  const [p2ThemeId, setP2ThemeId] = useState('enovate-cyan');
  const [localMode, setLocalMode] = useState<LocalModeOption>('2ai');

  // Camera & Audio (Gentler 3D angle on narrow phone screens)
  const [is3D, setIs3D] = useState(true);
  const [camRotX, setCamRotX] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 20 : 32
  );
  const [camRotZ, setCamRotZ] = useState(0);
  const [soundMuted, setSoundMuted] = useState(false);

  // Firebase Auth & Online Multiplayer State
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomDoc | null>(null);
  const [myPlayerId, setMyPlayerId] = useState(0);
  const [isHost, setIsHost] = useState(false);
  const [onlinePlayerName, setOnlinePlayerName] = useState('Kano Trader');
  const [joinCode, setJoinCode] = useState('');
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // Hall of Fame
  const [hallOfFame, setHallOfFame] = useState<HallOfFameEntry[]>(() => loadLocalHof());
  const [loadingHof, setLoadingHof] = useState(false);

  // Refs for safe async animations & cancellation
  const sessionTokenRef = useRef(0);
  const roomUnsubRef = useRef<Unsubscribe | null>(null);
  const soundMutedRef = useRef(soundMuted);
  soundMutedRef.current = soundMuted;

  const stateRef = useRef({
    players,
    owners,
    currentPlayerIdx,
    durbarPot,
    hasRolled,
    isBusy,
    gameActive,
    isPaused,
    lastDice,
    logs,
    sessionStats,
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
    isBusy,
    gameActive,
    isPaused,
    lastDice,
    logs,
    sessionStats,
    isOnline,
    roomCode,
    myPlayerId,
    authUser,
  };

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
      hasRolled: boolean;
      lastDice: [number, number];
      logs: LogEntry[];
      status?: 'playing' | 'finished';
      winnerName?: string;
    }) => {
      const { isOnline: onlineNow, roomCode: codeNow } = stateRef.current;
      if (!onlineNow || !codeNow) return;
      try {
        await pushFirestoreRoomState(codeNow, {
          players: overrides.players,
          owners: overrides.owners,
          durbarPot: overrides.durbarPot,
          currentPlayerIdx: overrides.currentPlayerIdx,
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
        lastDice: s.lastDice,
        logs: s.logs.slice(0, 25),
        sessionStats: s.sessionStats,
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
      setLastDice(snap.lastDice);
      setSessionStats(snap.sessionStats);
      setLogs([makeLog('Rewound to previous turn snapshot.', 'cyan'), ...snap.logs].slice(0, 35));
      setTileModalState({ spaceId: null, justLanded: false });
      setDrawnCard(null);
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

    const name = localPlayerName.trim() || 'Sarkin Trade';
    const myToken = buildCustomToken(p1AvatarId, p1ThemeId);
    const otherTokens = TOKENS.filter(
      (t) => t.emoji !== myToken.emoji && t.themeId !== myToken.themeId
    );
    const fallbackPool = otherTokens.length >= 3 ? otherTokens : TOKENS.filter((t) => t.emoji !== myToken.emoji);

    const nextPlayers: Player[] = [
      {
        id: 0,
        name,
        token: myToken,
        cash: STARTING_CASH,
        pos: 0,
        inJail: false,
        jailTurns: 0,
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
    setIsBusy(false);
    setGameActive(true);
    setIsPaused(false);
    setVictoryText(null);
    setDrawnCard(null);
    setTileModalState({ spaceId: null, justLanded: false });
    setMoveHistory([]);
    setSessionStats({ turns: 0, deals: 0, highestNet: STARTING_CASH });
    setLastDice([4, 3]);
    setLogs([
      makeLog(
        'Welcome to Kanopoly 3D! Explore Kano markets and flagship Enovatelab Limited.',
        'gold'
      ),
    ]);
    setSetupOpen(false);
  }, [localMode, localPlayerName, p1AvatarId, p1ThemeId, p2PlayerName, p2AvatarId, p2ThemeId]);

  // Core End Turn
  const endTurn = useCallback(async () => {
    const s = stateRef.current;
    if (!s.gameActive || s.isBusy) return;
    if (s.isOnline && s.players[s.currentPlayerIdx]?.id !== s.myPlayerId) return;

    let nextIdx = s.currentPlayerIdx;
    let tries = 0;
    do {
      nextIdx = (nextIdx + 1) % s.players.length;
      tries++;
    } while (s.players[nextIdx]?.bankrupt && tries <= s.players.length);

    setHasRolled(false);
    setCurrentPlayerIdx(nextIdx);
    setTileModalState({ spaceId: null, justLanded: false });

    await syncOnlineIfNeeded({
      players: s.players,
      owners: s.owners,
      durbarPot: s.durbarPot,
      currentPlayerIdx: nextIdx,
      hasRolled: false,
      lastDice: s.lastDice,
      logs: s.logs,
    });
  }, [syncOnlineIfNeeded]);

  // Core Roll & Turn Resolution
  const handleRollDice = useCallback(async () => {
    const s = stateRef.current;
    const active = s.players[s.currentPlayerIdx];
    if (!s.gameActive || s.isPaused || s.isBusy || s.hasRolled || !active || active.bankrupt) {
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

    // Work on cloned mutable copies during the turn sequence
    let nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
    let nextOwners: Record<number, PropertyOwnership> = JSON.parse(JSON.stringify(s.owners));
    let nextPot = s.durbarPot;
    let nextLogs = [...s.logs];
    const p = nextPlayers[s.currentPlayerIdx];

    const pushLog = (msg: string, tone: LogTone = 'default') => {
      nextLogs = [makeLog(msg, tone), ...nextLogs].slice(0, 35);
      setLogs(nextLogs);
    };

    // AI pays Tribunal fine proactively if flush
    if (p.isAI && p.inJail && p.cash >= 260000) {
      p.cash -= TRIBUNAL_FINE;
      nextPot += TRIBUNAL_FINE;
      p.inJail = false;
      p.jailTurns = 0;
      setDurbarPot(nextPot);
      setPlayers([...nextPlayers]);
      pushLog(`${p.name} paid ₦100,000 settlement to leave Tribunal.`, 'gold');
    }

    const d1 = Math.floor(Math.random() * 6) + 1;
    const d2 = Math.floor(Math.random() * 6) + 1;
    const diceTuple: [number, number] = [d1, d2];

    playTone(soundMutedRef.current, 320, 0.1, 'square', 0.04);
    setLastDice(diceTuple);
    setDiceSpinSeed((prev) => prev + 1);
    setIsSpinningDice(true);

    await sleep(680);
    if (sessionTokenRef.current !== mySession) return;
    setIsSpinningDice(false);

    const total = d1 + d2;
    if (p.inJail) {
      if (d1 === d2 || p.jailTurns >= 2) {
        p.inJail = false;
        p.jailTurns = 0;
        pushLog(`${p.name} cleared the Kasuwa Tribunal!`, 'green');
      } else {
        p.jailTurns += 1;
        pushLog(`${p.name} rolled ${d1}+${d2} — still at the Tribunal.`, 'red');
        setPlayers([...nextPlayers]);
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

    pushLog(`${p.name} rolled ${d1} + ${d2} = ${total}.`, 'default');

    // Step-by-step hopping movement
    for (let step = 0; step < total; step++) {
      if (sessionTokenRef.current !== mySession) return;
      p.pos = (p.pos + 1) % SPACES.length;
      if (p.pos === 0) {
        p.cash += GO_SALARY;
        playTone(soundMutedRef.current, 580, 0.12, 'triangle', 0.06);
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
          pushLog(`${p.name} received ${fmt(totalDiv)} in investment dividends!`, 'cyan');
        }
      }
      setHoppingPlayerId(p.id);
      setPlayers([...nextPlayers]);
      await sleep(135);
    }
    setHoppingPlayerId(null);
    if (sessionTokenRef.current !== mySession) return;

    // Resolve landing
    const sp = SPACES[p.pos];
    let matchStatus: 'playing' | 'finished' = 'playing';
    let winnerName = '';

    const checkBankruptcyInline = () => {
      if (p.cash < 0) {
        p.bankrupt = true;
        pushLog(`${p.name} went bankrupt and exited the market!`, 'red');
        const alive = nextPlayers.filter((x) => !x.bankrupt);
        if (alive.length === 1) {
          const winner = alive[0];
          const nw = calcNetWorth(winner, nextOwners);
          matchStatus = 'finished';
          winnerName = winner.name;
          setGameActive(false);
          setVictoryText(
            `${winner.name} reigns supreme over Kano's markets & tech hubs with a Net Worth of ${fmt(
              nw.total
            )}!`
          );
          void recordVictory(winner, nextOwners, nextStats, s.isOnline);
        }
      }
    };

    if (sp.type === 'gotojail') {
      p.pos = 6;
      p.inJail = true;
      p.jailTurns = 0;
      playTone(soundMutedRef.current, 180, 0.25, 'sawtooth', 0.05);
      pushLog(`${p.name} was sent to Kasuwa Tribunal!`, 'red');
    } else if (sp.type === 'parking') {
      if (nextPot > 0) {
        p.cash += nextPot;
        playTone(soundMutedRef.current, 660, 0.16, 'triangle', 0.06);
        pushLog(`${p.name} won the Durbar Pot: ${fmt(nextPot)}!`, 'gold');
        nextPot = 0;
      } else {
        pushLog(`${p.name} rested at Durbar Square.`, 'default');
      }
    } else if (sp.type === 'card' && sp.deck) {
      const deckList = sp.deck === 'sarkin' ? SARKIN_CARDS : AMANA_CARDS;
      const card = deckList[Math.floor(Math.random() * deckList.length)];
      p.cash += card.cash;
      if (card.toPot && card.cash < 0) {
        nextPot += Math.abs(card.cash);
      }
      playTone(soundMutedRef.current, card.cash >= 0 ? 640 : 240, 0.16, 'triangle', 0.05);
      pushLog(
        `${p.name} drew "${card.title}" (${card.cash >= 0 ? '+' : ''}${fmtShort(card.cash)}).`,
        card.cash >= 0 ? 'gold' : 'red'
      );
      if (!p.isAI) {
        setDrawnCard({ deck: sp.deck, card });
      }
      checkBankruptcyInline();
    } else if (sp.type === 'prop' && sp.price) {
      const info = nextOwners[sp.id];
      if (!info) {
        if (p.isAI) {
          if (p.cash >= sp.price * 1.15) {
            p.cash -= sp.price;
            nextOwners[sp.id] = { ownerId: p.id, level: 0, bashi: false, debt: 0 };
            nextStats.deals += 1;
            playTone(soundMutedRef.current, 540, 0.14, 'triangle', 0.05);
            pushLog(`${p.name} bought ${sp.name} for ${fmt(sp.price)}.`, 'gold');
          } else if (p.cash >= sp.price * 0.6) {
            const down = Math.round(sp.price * 0.5);
            p.cash -= down;
            nextOwners[sp.id] = { ownerId: p.id, level: 0, bashi: true, debt: sp.price - down };
            nextStats.deals += 1;
            playTone(soundMutedRef.current, 460, 0.12, 'triangle', 0.05);
            pushLog(
              `${p.name} acquired ${sp.name} on Bashi (50% down: ${fmt(down)}).`,
              'cyan'
            );
          }
        } else {
          setTileModalState({ spaceId: sp.id, justLanded: true });
        }
      } else if (info.ownerId !== p.id) {
        const owner = nextPlayers.find((pl) => pl.id === info.ownerId);
        if (owner && !owner.bankrupt) {
          if (info.bashi) {
            pushLog(`${sp.name} is on Bashi credit — rent is frozen!`, 'cyan');
          } else {
            const rent = calcRent(sp, info, nextOwners);
            p.cash -= rent;
            owner.cash += rent;
            playTone(soundMutedRef.current, 260, 0.14, 'triangle', 0.05);
            pushLog(`${p.name} paid ${fmt(rent)} rent to ${owner.name} at ${sp.name}.`, 'red');
            checkBankruptcyInline();
          }
        }
      }
    }

    // AI opportunistic debt settlement / building upgrade / investment
    if (p.isAI && !p.bankrupt && matchStatus === 'playing') {
      for (const [sidStr, info] of Object.entries(nextOwners)) {
        const sid = Number(sidStr);
        const propSp = SPACES[sid];
        if (info.ownerId === p.id && info.bashi && p.cash > info.debt + 180000) {
          p.cash -= info.debt;
          info.debt = 0;
          info.bashi = false;
          pushLog(`${p.name} cleared Bashi debt on ${propSp.name}.`, 'green');
          break;
        }
        if (
          info.ownerId === p.id &&
          !info.bashi &&
          info.level < 3 &&
          propSp?.buildCost &&
          hasFullGroup(p.id, propSp.group, nextOwners) &&
          p.cash > propSp.buildCost + 240000
        ) {
          p.cash -= propSp.buildCost;
          info.level += 1;
          pushLog(`${p.name} upgraded ${propSp.name} to Level ${info.level}!`, 'cyan');
          break;
        }
      }
    }

    const activeNet = calcNetWorth(p, nextOwners).total;
    if (activeNet > nextStats.highestNet) {
      nextStats.highestNet = activeNet;
    }

    setPlayers([...nextPlayers]);
    setOwners({ ...nextOwners });
    setDurbarPot(nextPot);
    setSessionStats(nextStats);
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
      status: matchStatus,
      winnerName,
    });
  }, [pushSnapshot, recordVictory, syncOnlineIfNeeded]);

  // Automatic AI turn orchestration
  useEffect(() => {
    if (!gameActive || isPaused || isBusy || isOnline) return;
    const active = players[currentPlayerIdx];
    if (!active || !active.isAI || active.bankrupt) return;

    const timer = window.setTimeout(() => {
      if (!hasRolled) {
        void handleRollDice();
      } else {
        void endTurn();
      }
    }, hasRolled ? 700 : 600);

    return () => window.clearTimeout(timer);
  }, [gameActive, isPaused, isBusy, isOnline, players, currentPlayerIdx, hasRolled, handleRollDice, endTurn]);

  // Property Actions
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
        nextOwners[spaceId] = { ownerId: actor.id, level: 0, bashi: true, debt: sp.price - down };
        playTone(soundMutedRef.current, 460, 0.12, 'triangle', 0.05);
        logEntry = makeLog(
          `${actor.name} acquired ${sp.name} on Bashi (50% down: ${fmt(down)}).`,
          'cyan'
        );
      } else {
        if (actor.cash < sp.price) return;
        actor.cash -= sp.price;
        nextOwners[spaceId] = { ownerId: actor.id, level: 0, bashi: false, debt: 0 };
        playTone(soundMutedRef.current, 540, 0.14, 'triangle', 0.06);
        logEntry = makeLog(`${actor.name} bought ${sp.name} for ${fmt(sp.price)}.`, 'gold');
      }

      const nextLogs = [logEntry, ...s.logs].slice(0, 35);
      setPlayers(nextPlayers);
      setOwners(nextOwners);
      setLogs(nextLogs);
      setSessionStats((prev) => ({ ...prev, deals: prev.deals + 1 }));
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
    [syncOnlineIfNeeded]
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

      playTone(soundMutedRef.current, 620, 0.12, 'triangle', 0.06);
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
    [pushSnapshot, syncOnlineIfNeeded]
  );

  const handleUpgradeStructure = useCallback(
    async (spaceId: number) => {
      const s = stateRef.current;
      const p = s.players[s.currentPlayerIdx];
      const sp = SPACES[spaceId];
      const info = s.owners[spaceId];
      if (!p || !sp || !sp.buildCost || !info || info.ownerId !== p.id || info.level >= 3 || info.bashi) {
        return;
      }
      if (!hasFullGroup(p.id, sp.group, s.owners) || p.cash < sp.buildCost) return;

      pushSnapshot();
      const nextPlayers: Player[] = JSON.parse(JSON.stringify(s.players));
      nextPlayers[s.currentPlayerIdx].cash -= sp.buildCost;
      const nextLevel = info.level + 1;
      const nextOwners: Record<number, PropertyOwnership> = {
        ...s.owners,
        [spaceId]: { ...info, level: nextLevel },
      };

      const label = sp.flagship
        ? 'Enovatelab Campus Tower'
        : sp.tech
          ? 'Tech Node'
          : nextLevel === 3
            ? 'Plaza Tower'
            : 'Shago';
      const nextLogs = [
        makeLog(`${p.name} built a ${label} at ${sp.name}!`, 'cyan'),
        ...s.logs,
      ].slice(0, 35);

      playTone(soundMutedRef.current, 720, 0.15, 'triangle', 0.06);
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
    [pushSnapshot, syncOnlineIfNeeded]
  );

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
  }, [pushSnapshot, syncOnlineIfNeeded]);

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

      playTone(soundMutedRef.current, 680, 0.1, 'triangle', 0.05);
      setPlayers(nextPlayers);
      setLogs(nextLogs);
      setSessionStats((prev) => ({ ...prev, deals: prev.deals + 1 }));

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
    [pushSnapshot, syncOnlineIfNeeded]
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

      playTone(soundMutedRef.current, 460, 0.1, 'triangle', 0.05);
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
    [pushSnapshot, syncOnlineIfNeeded]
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
          if (docData.winnerName) {
            setVictoryText(`${docData.winnerName} won the online Kanopoly 3D match!`);
          }
        }
      },
      (err) => {
        setOnlineError(err.message || 'Connection lost to online room.');
      }
    );
  }, []);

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
    setOnlineRoom(null);
    setRoomCode(null);
    setIsOnline(false);
    await signOutUser();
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
        bankrupt: false,
        isAI: false,
        investments: {},
      };
      await createFirestoreRoom(code, authUser, hostPlayer);
      setRoomCode(code);
      setIsOnline(true);
      setIsHost(true);
      setMyPlayerId(0);
      attachRoomSubscription(code, authUser.uid);
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Failed to create room.');
    } finally {
      setOnlineBusy(false);
    }
  }, [authUser, onlinePlayerName, p1AvatarId, p1ThemeId, attachRoomSubscription]);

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
      attachRoomSubscription(code, authUser.uid);
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Unable to join room.');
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
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Fallback ignored
    }
  }, [roomCode]);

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
        else if (investOpen) setInvestOpen(false);
        else if (leaderboardOpen) setLeaderboardOpen(false);
        else if (rulesOpen) setRulesOpen(false);
        else if (gameActive && !setupOpen) setIsPaused((prev) => !prev);
      } else if (e.key === ' ' && gameActive && !isPaused && !setupOpen && !tileModalState.spaceId && !drawnCard) {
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
    investOpen,
    leaderboardOpen,
    rulesOpen,
    hasRolled,
    handleRollDice,
    endTurn,
  ]);

  const activePlayer = players[currentPlayerIdx];
  const isMyTurn = !isOnline || (activePlayer ? activePlayer.id === myPlayerId : false);
  const canUndo = !isOnline && gameActive && !isBusy && moveHistory.length > 0;

  return (
    <div className="min-h-[100dvh] flex flex-col overflow-x-hidden">
      {/* ================= TOP BAR (3-ZONE CONTRACT) ================= */}
      <header className="sticky top-0 z-30 bg-[#081521]/94 backdrop-blur-md border-b border-[#d4af37]/30 px-3 sm:px-6 h-14 flex items-center">
        <div className="w-full max-w-[1440px] mx-auto flex items-center justify-between gap-3 sm:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setSetupOpen(true)}
            className="font-royal text-sm sm:text-lg font-extrabold tracking-wide text-[#f2d06b] whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] flex items-center"
          >
            KANOPOLY 3D
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="flex items-center gap-3 sm:gap-7 text-xs sm:text-sm font-semibold text-[#e7dcc5]/85">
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

          {/* Zone 3: Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setInvestOpen(true)}
              className="btn-cyan px-3 sm:px-4 min-h-[38px] sm:min-h-[36px] rounded-lg text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="sm:hidden">Invest</span>
              <span className="hidden sm:inline">Invest Exchange</span>
            </button>
          </div>
        </div>
      </header>

      {/* ================= WORKSPACE CONTROLS BAR ================= */}
      <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 pt-2.5 sm:pt-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
          <div className="hidden sm:flex items-center gap-2 text-xs text-[#e7dcc5]/75 min-w-0">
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

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar w-full sm:w-auto justify-between sm:justify-end">
            {isOnline && roomCode && (
              <span className="sm:hidden font-mono-num text-xs font-bold text-[#a5f3fc] whitespace-nowrap shrink-0 pr-1">
                Room {roomCode}
              </span>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                title="Undo last move"
                className="inline-flex items-center gap-1.5 px-2.5 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs font-semibold bg-[#132940] border border-[#d4af37]/35 text-[#f2d06b] hover:border-[#d4af37] disabled:opacity-35 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Undo</span>
              </button>

              <button
                type="button"
                onClick={() => setIs3D((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs font-semibold bg-[#132940] border border-[#06b6d4]/50 text-[#a5f3fc] hover:bg-[#0e7490]/35 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Box className="w-3.5 h-3.5" />
                <span>{is3D ? '3D' : '2D'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIs3D(true);
                  setCamRotX(window.innerWidth < 640 ? 20 : 32);
                  setCamRotZ(0);
                }}
                title="Reset 3D Camera Angle"
                className="inline-flex items-center gap-1.5 px-2.5 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs font-semibold bg-[#132940] border border-[#d4af37]/35 text-[#f2d06b] hover:border-[#d4af37] transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>

              <button
                type="button"
                onClick={() => gameActive && setIsPaused((prev) => !prev)}
                disabled={!gameActive}
                title="Pause Game"
                className="inline-flex items-center gap-1.5 px-2.5 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs font-semibold bg-[#132940] border border-[#d4af37]/35 text-[#e7dcc5] hover:border-[#d4af37] disabled:opacity-35 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Pause</span>
              </button>

              <button
                type="button"
                onClick={() => setSoundMuted((prev) => !prev)}
                aria-label={soundMuted ? 'Unmute audio' : 'Mute audio'}
                className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] sm:min-w-[34px] sm:min-h-[34px] rounded-lg bg-[#132940] border border-[#d4af37]/35 hover:border-[#d4af37] text-[#f8f2e4] transition shrink-0 cursor-pointer"
              >
                {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ================= MAIN GAME LAYOUT ================= */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-2 sm:px-6 py-2.5 sm:py-3 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        <Board3D
          players={players}
          owners={owners}
          currentPlayerIdx={currentPlayerIdx}
          durbarPot={durbarPot}
          lastDice={lastDice}
          isSpinningDice={isSpinningDice}
          diceSpinSeed={diceSpinSeed}
          hoppingPlayerId={hoppingPlayerId}
          gameActive={gameActive}
          hasRolled={hasRolled}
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
        />

        <KasuwaSidebar
          players={players}
          owners={owners}
          currentPlayerIdx={currentPlayerIdx}
          isOnline={isOnline}
          roomCode={roomCode}
          logs={logs}
          onOpenInvest={() => setInvestOpen(true)}
        />
      </main>

      {/* ================= MODALS ================= */}
      <SetupModal
        open={setupOpen}
        canDismiss={gameActive}
        onClose={() => setSetupOpen(false)}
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
      />

      <TileModal
        spaceId={tileModalState.spaceId}
        justLanded={tileModalState.justLanded}
        players={players}
        owners={owners}
        currentPlayerIdx={currentPlayerIdx}
        isMyTurn={isMyTurn}
        onClose={() => setTileModalState({ spaceId: null, justLanded: false })}
        onBuy={(id, bashi) => void handleBuyProperty(id, bashi)}
        onSettleBashi={(id) => void handleSettleBashi(id)}
        onUpgrade={(id) => void handleUpgradeStructure(id)}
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
        onLobby={() => {
          setIsPaused(false);
          setGameActive(false);
          setSetupOpen(true);
        }}
      />

      <VictoryModal
        winnerText={victoryText}
        onPlayAgain={() => {
          setVictoryText(null);
          setSetupOpen(true);
        }}
      />
    </div>
  );
}
