export type TokenId = 'dala' | 'dye' | 'kakaki' | 'tuntu' | 'keke' | 'daf';

export interface AvatarIconOption {
  id: string;
  baseTokenId: TokenId;
  name: string;
  emoji: string;
}

export interface TokenColorTheme {
  id: string;
  name: string;
  color: string;
  gradient: string;
  ringColor: string;
}

export interface TokenDef {
  id: TokenId;
  name: string;
  emoji: string;
  color: string;
  gradient?: string;
  ringColor?: string;
  themeId?: string;
}

export type GroupKey =
  | 'brown'
  | 'craft'
  | 'transit'
  | 'agro'
  | 'retail'
  | 'industry'
  | 'prime'
  | 'tech';

export interface GroupDef {
  label: string;
  color: string;
}

export type SpaceType = 'go' | 'prop' | 'card' | 'jail' | 'parking' | 'gotojail';

export interface BoardSpace {
  id: number;
  type: SpaceType;
  name: string;
  sub?: string;
  emoji?: string;
  deck?: 'amana' | 'sarkin';
  group?: GroupKey;
  tech?: boolean;
  flagship?: boolean;
  price?: number;
  rent?: number;
  buildCost?: number;
}

export interface PropertyOwnership {
  ownerId: number;
  level: number;
  bashi: boolean;
  debt: number;
}

export interface Player {
  id: number;
  uid?: string;
  name: string;
  token: TokenDef;
  cash: number;
  pos: number;
  inJail: boolean;
  jailTurns: number;
  bankrupt: boolean;
  isAI: boolean;
  investments: Record<string, number>;
}

export type LogTone = 'gold' | 'cyan' | 'red' | 'green' | 'default';

export interface LogEntry {
  id: string;
  msg: string;
  tone: LogTone;
  time: string;
}

export interface InvestmentDef {
  id: string;
  name: string;
  desc: string;
  unit: number;
  baseYield: number;
  risk: 'Low' | 'Med' | 'High';
  color: string;
  emoji: string;
}

export interface MarketCard {
  title: string;
  body: string;
  emoji: string;
  cash: number;
  toPot?: boolean;
}

export interface DrawnCardState {
  deck: 'sarkin' | 'amana';
  card: MarketCard;
}

export interface SessionStats {
  turns: number;
  deals: number;
  highestNet: number;
}

export interface NetWorthBreakdown {
  cash: number;
  propVal: number;
  invVal: number;
  total: number;
}

export interface GameSnapshot {
  players: Player[];
  owners: Record<number, PropertyOwnership>;
  currentPlayerIdx: number;
  durbarPot: number;
  hasRolled: boolean;
  lastDice: [number, number];
  logs: LogEntry[];
  sessionStats: SessionStats;
}

export interface HallOfFameEntry {
  id: string;
  uid?: string;
  playerName: string;
  tokenId: TokenId;
  netWorth: number;
  turns: number;
  deals: number;
  mode: 'local' | 'online';
  createdAtMs?: number;
}

export interface OnlineRoomDoc {
  roomCode: string;
  hostUid: string;
  memberUids: string[];
  status: 'lobby' | 'playing' | 'finished';
  players: Player[];
  owners: Record<string, PropertyOwnership>;
  durbarPot: number;
  currentPlayerIdx: number;
  hasRolled: boolean;
  lastDice: [number, number];
  logs: LogEntry[];
  winnerName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type LocalModeOption = '1ai' | '2ai' | '3ai' | '2p';
