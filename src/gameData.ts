import type {
  AvatarIconOption,
  BoardSpace,
  GroupDef,
  GroupKey,
  InvestmentDef,
  MarketCard,
  NetWorthBreakdown,
  Player,
  PropertyOwnership,
  TokenColorTheme,
  TokenDef,
  TradeOffer,
} from './types';

export const AVATAR_ICONS: AvatarIconOption[] = [
  { id: 'dala', baseTokenId: 'dala', name: 'Dala Pyramid', emoji: '🥜' },
  { id: 'dye', baseTokenId: 'dye', name: 'Dye Pot', emoji: '🏺' },
  { id: 'kakaki', baseTokenId: 'kakaki', name: 'Kakaki Trumpet', emoji: '🎺' },
  { id: 'tuntu', baseTokenId: 'tuntu', name: 'Tuntu Pouf', emoji: '🛋️' },
  { id: 'keke', baseTokenId: 'keke', name: 'Keke Napep', emoji: '🛺' },
  { id: 'daf', baseTokenId: 'daf', name: 'Daf Truck', emoji: '🚚' },
  { id: 'crown', baseTokenId: 'kakaki', name: 'Emir Crown', emoji: '👑' },
  { id: 'horse', baseTokenId: 'dala', name: 'Durbar Horse', emoji: '🐎' },
  { id: 'gate', baseTokenId: 'tuntu', name: 'Kano Gate', emoji: '🏛️' },
  { id: 'laptop', baseTokenId: 'daf', name: 'Tech Founder', emoji: '💻' },
  { id: 'rocket', baseTokenId: 'keke', name: 'Venture Rocket', emoji: '🚀' },
  { id: 'gem', baseTokenId: 'dye', name: 'Trade Gem', emoji: '💎' },
];

export const TOKEN_COLOR_THEMES: TokenColorTheme[] = [
  {
    id: 'royal-gold',
    name: 'Royal Gold',
    color: '#d4af37',
    gradient: 'linear-gradient(145deg, #f6dc84 0%, #d4af37 55%, #997214 100%)',
    ringColor: '#fef08a',
  },
  {
    id: 'kofar-indigo',
    name: 'Kofar Indigo',
    color: '#1e3a8a',
    gradient: 'linear-gradient(145deg, #3b82f6 0%, #1e3a8a 60%, #172554 100%)',
    ringColor: '#93c5fd',
  },
  {
    id: 'enovate-cyan',
    name: 'Enovate Cyan',
    color: '#0891b2',
    gradient: 'linear-gradient(145deg, #22d3ee 0%, #0891b2 55%, #0c4a6e 100%)',
    ringColor: '#a5f3fc',
  },
  {
    id: 'terracotta',
    name: 'Terracotta',
    color: '#c2593f',
    gradient: 'linear-gradient(145deg, #e07a5f 0%, #c2593f 55%, #8c3723 100%)',
    ringColor: '#fed7aa',
  },
  {
    id: 'emerald-oasis',
    name: 'Emerald Oasis',
    color: '#059669',
    gradient: 'linear-gradient(145deg, #34d399 0%, #059669 55%, #064e3b 100%)',
    ringColor: '#a7f3d0',
  },
  {
    id: 'crimson-durbar',
    name: 'Crimson Durbar',
    color: '#b91c1c',
    gradient: 'linear-gradient(145deg, #f87171 0%, #b91c1c 55%, #7f1d1d 100%)',
    ringColor: '#fecaca',
  },
  {
    id: 'sahel-amber',
    name: 'Sahel Amber',
    color: '#b45309',
    gradient: 'linear-gradient(145deg, #fbbf24 0%, #b45309 58%, #78350f 100%)',
    ringColor: '#fde68a',
  },
  {
    id: 'zaria-plum',
    name: 'Zaria Plum',
    color: '#7e22ce',
    gradient: 'linear-gradient(145deg, #c084fc 0%, #7e22ce 55%, #4c1d95 100%)',
    ringColor: '#e9d5ff',
  },
];

export function buildCustomToken(avatarId: string, themeId: string): TokenDef {
  const avatar = AVATAR_ICONS.find((a) => a.id === avatarId) || AVATAR_ICONS[0];
  const theme = TOKEN_COLOR_THEMES.find((t) => t.id === themeId) || TOKEN_COLOR_THEMES[0];
  return {
    id: avatar.baseTokenId,
    name: `${avatar.name} · ${theme.name}`,
    emoji: avatar.emoji,
    color: theme.color,
    gradient: theme.gradient,
    ringColor: theme.ringColor,
    themeId: theme.id,
  };
}

export const TOKENS: TokenDef[] = [
  buildCustomToken('dala', 'sahel-amber'),
  buildCustomToken('dye', 'kofar-indigo'),
  buildCustomToken('kakaki', 'royal-gold'),
  buildCustomToken('tuntu', 'crimson-durbar'),
  buildCustomToken('keke', 'emerald-oasis'),
  buildCustomToken('daf', 'enovate-cyan'),
];

export const GROUPS: Record<GroupKey, GroupDef> = {
  brown: { label: 'Street Markets', color: '#8d4f2a' },
  craft: { label: 'Heritage Crafts', color: '#2563eb' },
  transit: { label: 'Logistics', color: '#db2777' },
  agro: { label: 'Agro Commodities', color: '#d97706' },
  retail: { label: 'Trade & Textile', color: '#dc2626' },
  industry: { label: 'Industrial', color: '#ca8a04' },
  prime: { label: 'Prime Kano', color: '#059669' },
  tech: { label: 'Tech & Innovation', color: '#00e5ff' },
};

// Exact 7x7 perimeter mapping (24 tiles clockwise starting bottom-left = Sabon Zongo GO)
export const BOARD_COORDS: [number, number][] = [
  [7, 1],
  [7, 2],
  [7, 3],
  [7, 4],
  [7, 5],
  [7, 6],
  [7, 7], // 0..6 bottom
  [6, 7],
  [5, 7],
  [4, 7],
  [3, 7],
  [2, 7],
  [1, 7], // 7..12 right
  [1, 6],
  [1, 5],
  [1, 4],
  [1, 3],
  [1, 2],
  [1, 1], // 13..18 top
  [2, 1],
  [3, 1],
  [4, 1],
  [5, 1],
  [6, 1], // 19..23 left
];

export const SPACES: BoardSpace[] = [
  { id: 0, type: 'go', name: 'Sabon Zongo', sub: 'GO · +₦200k', emoji: '🚩' },
  { id: 1, type: 'prop', group: 'brown', name: 'Rimi Market', price: 120000, rent: 24000, buildCost: 60000 },
  { id: 2, type: 'card', deck: 'amana', name: 'Amana', sub: 'Trust Card', emoji: '🤝' },
  { id: 3, type: 'prop', group: 'brown', name: 'Galadima Market', price: 140000, rent: 28000, buildCost: 60000 },
  { id: 4, type: 'prop', group: 'craft', name: 'Kofar Mata', sub: 'Dye Pits', price: 170000, rent: 34000, buildCost: 80000 },
  { id: 5, type: 'prop', group: 'craft', name: 'Kurmi Works', sub: 'Leather', price: 190000, rent: 38000, buildCost: 80000 },
  { id: 6, type: 'jail', name: 'Tribunal', sub: 'Visiting / Jail', emoji: '⚖️' },

  { id: 7, type: 'prop', group: 'transit', name: 'Sabon Gari', sub: 'Motor Park', price: 210000, rent: 42000, buildCost: 90000 },
  { id: 8, type: 'prop', group: 'tech', tech: true, name: 'Startup Kano', sub: 'Maiduguri Rd', price: 240000, rent: 50000, buildCost: 110000 },
  { id: 9, type: 'card', deck: 'sarkin', name: 'Sarkin Kasuwa', sub: 'Market Card', emoji: '📜' },
  { id: 10, type: 'prop', group: 'agro', name: 'Dawanau', sub: 'Grain Market', price: 250000, rent: 52000, buildCost: 100000 },
  { id: 11, type: 'prop', group: 'agro', name: 'Yankura Market', price: 260000, rent: 54000, buildCost: 100000 },
  { id: 12, type: 'parking', name: 'Durbar Square', sub: 'Free Pot', emoji: '🐎' },

  { id: 13, type: 'prop', group: 'retail', name: 'Farm Centre', sub: 'Phone Hub', price: 280000, rent: 58000, buildCost: 120000 },
  { id: 14, type: 'prop', group: 'tech', tech: true, name: 'Blue Sapphire', sub: 'Tech Hub', price: 290000, rent: 62000, buildCost: 120000 },
  { id: 15, type: 'prop', group: 'retail', name: 'Kantin Kwari', sub: 'Textiles', price: 320000, rent: 68000, buildCost: 130000 },
  { id: 16, type: 'card', deck: 'amana', name: 'Amana', sub: 'Trust Card', emoji: '🤝' },
  { id: 17, type: 'prop', group: 'industry', name: 'Bompai Estate', sub: 'Industrial', price: 340000, rent: 72000, buildCost: 140000 },
  { id: 18, type: 'gotojail', name: 'Go to Tribunal', sub: 'Lockdown', emoji: '🚨' },

  { id: 19, type: 'prop', group: 'industry', name: 'Sharada Estate', sub: 'Industrial', price: 360000, rent: 76000, buildCost: 150000 },
  { id: 20, type: 'prop', group: 'tech', tech: true, name: 'The AI Hub', sub: 'Zoo Road', price: 380000, rent: 82000, buildCost: 160000 },
  { id: 21, type: 'prop', group: 'prime', name: 'Nassarawa GRA', price: 400000, rent: 88000, buildCost: 170000 },
  { id: 22, type: 'prop', group: 'tech', tech: true, flagship: true, name: 'Enovatelab Ltd', sub: 'Flagship Hub', price: 460000, rent: 110000, buildCost: 180000 },
  { id: 23, type: 'prop', group: 'prime', name: 'Gidan Rumfa', sub: 'Emir Precinct', price: 440000, rent: 98000, buildCost: 180000 },
];

export const INVESTMENTS: InvestmentDef[] = [
  {
    id: 'enovate',
    name: 'Enovatelab Venture Pool',
    desc: 'Flagship business & startup growth equity',
    unit: 150000,
    baseYield: 0.2,
    risk: 'High',
    color: '#00e5ff',
    emoji: '🚀',
  },
  {
    id: 'dawanau',
    name: 'Dawanau Grain Futures',
    desc: 'Seasonal commodity harvest dividends',
    unit: 100000,
    baseYield: 0.14,
    risk: 'Med',
    color: '#f59e0b',
    emoji: '🌾',
  },
  {
    id: 'startup',
    name: 'Kano Startup Seed Pool',
    desc: 'Early-stage FinTech & SaaS syndicate',
    unit: 120000,
    baseYield: 0.17,
    risk: 'High',
    color: '#a855f7',
    emoji: '💡',
  },
  {
    id: 'kedco',
    name: 'KEDCO Solar Bonds',
    desc: 'Low-risk clean power infrastructure yield',
    unit: 80000,
    baseYield: 0.09,
    risk: 'Low',
    color: '#10b981',
    emoji: '☀️',
  },
];

export const SARKIN_CARDS: MarketCard[] = [
  {
    title: 'Bumper Groundnut Harvest',
    body: 'Dawanau grain exports surge across West Africa. Collect ₦150,000.',
    emoji: '🥜',
    cash: 150000,
  },
  {
    title: 'Advance to Sabon Zongo (GO)',
    body: 'Express convoy straight to Sabon Zongo! Collect ₦200,000 salary.',
    emoji: '🚩',
    cash: 0,
    moveToSpaceId: 0,
  },
  {
    title: 'Royal Pardon Pass',
    body: 'Emir’s Council grants you a Get Out of Tribunal Free pass. Keep or trade it!',
    emoji: '🎟️',
    cash: 0,
    grantsJailFree: true,
  },
  {
    title: 'Durbar Festival Boom',
    body: 'Tourists flood Gidan Rumfa & Kantin Kwari. Collect ₦120,000.',
    emoji: '🐎',
    cash: 120000,
  },
  {
    title: 'Fuel Hike on Kano-Lagos Line',
    body: 'Logistics costs spike overnight. Pay ₦80,000 to the Durbar Pot.',
    emoji: '⛽',
    cash: -80000,
    toPot: true,
  },
  {
    title: 'Enovatelab Demo Day Grant',
    body: 'Your startup pitch wins investor backing! Collect ₦180,000.',
    emoji: '🚀',
    cash: 180000,
  },
  {
    title: 'Market Stall Inspection',
    body: 'Renovation levy across your portfolio: Pay ₦35,000 per Shago/Plaza level you own.',
    emoji: '🏗️',
    cash: 0,
    perStructureFee: 35000,
    toPot: true,
  },
  {
    title: 'Flash Rainstorm Delay',
    body: 'Market stalls need quick repairs. Pay ₦60,000 to the Durbar Pot.',
    emoji: '🌧️',
    cash: -60000,
    toPot: true,
  },
];

export const AMANA_CARDS: MarketCard[] = [
  {
    title: 'Guild Trust Dividend',
    body: 'Elders settle a long-standing trade dispute in your favor. Collect ₦110,000.',
    emoji: '🤝',
    cash: 110000,
  },
  {
    title: 'Amana Pardon Seal',
    body: 'Keep this Get Out of Tribunal Free pass — use it anytime or trade it at the Desk.',
    emoji: '🎟️',
    cash: 0,
    grantsJailFree: true,
  },
  {
    title: 'Community Zakat Levy',
    body: 'Contribute ₦70,000 toward the Durbar Pot for community support.',
    emoji: '🤲',
    cash: -70000,
    toPot: true,
  },
  {
    title: 'Zero-Interest Credit Line',
    body: 'Your reputation earns a bonus capital injection of ₦130,000.',
    emoji: '💼',
    cash: 130000,
  },
  {
    title: 'Advance to Enovatelab Ltd',
    body: 'VIP invitation to the flagship innovation campus on Zoo Road!',
    emoji: '💻',
    cash: 0,
    moveToSpaceId: 22,
  },
  {
    title: 'Kofar Mata Heritage Prize',
    body: 'Traditional crafts draw international buyers. Collect ₦90,000.',
    emoji: '🏺',
    cash: 90000,
  },
  {
    title: 'Emergency Tribunal Audit',
    body: 'Report directly to the Kasuwa Tribunal! Do not pass GO.',
    emoji: '⚖️',
    cash: 0,
    goToJail: true,
  },
];

export const STARTING_CASH = 1500000;
export const GO_SALARY = 200000;
export const TRIBUNAL_FINE = 100000;
export const MAX_HISTORY = 12;
export const QUICK_MATCH_TURNS = 15;
export const WEALTH_GOAL = 4000000;
export const JAIL_FREE_CARD_VALUE = 100000;

export const MATCH_FORMATS: { id: 'classic' | 'quick15' | 'wealth4m'; label: string; short: string }[] = [
  { id: 'classic', label: 'Classic (Last Trader Standing)', short: 'Classic' },
  { id: 'quick15', label: 'Quick Match (15 Rounds)', short: '15 Rounds' },
  { id: 'wealth4m', label: 'Wealth Race (₦4.0M Goal)', short: '₦4.0M Goal' },
];

export const HAGGLE_PRESETS = [
  'Fair Kasuwa swap — let’s both complete our sectors!',
  'I added Naira sweetener — shake on it?',
  'Help me build this district and we both win.',
  'Best and final offer from my trading desk!',
];

export function getMortgageValue(sp: BoardSpace): number {
  return Math.round((sp.price || 0) * 0.5);
}

export function getUnmortgageCost(sp: BoardSpace): number {
  return Math.round((sp.price || 0) * 0.55); // 50% principal + 10% bank interest
}

export function getStructureRefund(sp: BoardSpace): number {
  return Math.round((sp.buildCost || 0) * 0.5);
}

export function hasGroupBuildings(
  groupKey: GroupKey | undefined,
  owners: Record<number, PropertyOwnership>
): boolean {
  if (!groupKey) return false;
  return SPACES.filter((s) => s.group === groupKey).some((s) => (owners[s.id]?.level || 0) > 0);
}

export function canBuildEvenly(
  spaceId: number,
  playerId: number,
  owners: Record<number, PropertyOwnership>
): boolean {
  const sp = SPACES[spaceId];
  const info = owners[spaceId];
  if (!sp?.group || !info || info.ownerId !== playerId || info.level >= 3 || info.bashi || info.mortgaged) {
    return false;
  }
  const peers = SPACES.filter((s) => s.group === sp.group);
  if (!peers.every((s) => owners[s.id]?.ownerId === playerId && !owners[s.id]?.mortgaged && !owners[s.id]?.bashi)) {
    return false;
  }
  const minLevel = Math.min(...peers.map((s) => owners[s.id]?.level || 0));
  return info.level <= minLevel;
}

export function canSellEvenly(
  spaceId: number,
  playerId: number,
  owners: Record<number, PropertyOwnership>
): boolean {
  const sp = SPACES[spaceId];
  const info = owners[spaceId];
  if (!sp?.group || !info || info.ownerId !== playerId || info.level <= 0) {
    return false;
  }
  const peers = SPACES.filter((s) => s.group === sp.group && owners[s.id]?.ownerId === playerId);
  const maxLevel = Math.max(...peers.map((s) => owners[s.id]?.level || 0));
  return info.level >= maxLevel;
}

export function evaluateAiAuctionMaxBid(
  ai: Player,
  spaceId: number,
  owners: Record<number, PropertyOwnership>
): number {
  const sp = SPACES[spaceId];
  if (!sp || !sp.price) return 0;
  const reserve = 140000;
  const spendable = Math.max(0, ai.cash - reserve);
  if (spendable < 40000) return 0;

  const groupPeers = SPACES.filter((s) => s.group && s.group === sp.group && s.id !== sp.id);
  const ownedPeers = groupPeers.filter((s) => owners[s.id]?.ownerId === ai.id).length;
  const synergyMult = ownedPeers > 0 ? 1.28 : sp.flagship ? 1.18 : 0.94;
  const targetMax = Math.round(sp.price * synergyMult);
  return Math.min(spendable, targetMax);
}

export interface AiTradeDecision {
  status: 'accept' | 'counter' | 'reject';
  reason: string;
  counterOffer?: TradeOffer;
}

export function evaluateAiTrade(
  offer: TradeOffer,
  players: Player[],
  owners: Record<number, PropertyOwnership>
): AiTradeDecision {
  const ai = players.find((p) => p.id === offer.toId);
  const sender = players.find((p) => p.id === offer.fromId);
  if (!ai || !sender) return { status: 'reject', reason: 'Trader not available.' };

  const round = offer.round || 1;
  const offerPardons = offer.offerJailFree || 0;
  const requestPardons = offer.requestJailFree || 0;

  const propWorthForAi = (sid: number, isReceiving: boolean) => {
    const sp = SPACES[sid];
    const info = owners[sid];
    if (!sp || !sp.price) return 0;
    const base =
      (info?.mortgaged ? Math.round(sp.price * 0.5) : sp.price) +
      (info?.level || 0) * (sp.buildCost || 0) -
      (info?.debt || 0);
    const groupPeers = SPACES.filter((s) => s.group && s.group === sp.group && s.id !== sid);
    const aiOwnedPeers = groupPeers.filter((s) => owners[s.id]?.ownerId === ai.id).length;
    const senderOwnedPeers = groupPeers.filter((s) => owners[s.id]?.ownerId === sender.id).length;
    if (isReceiving && aiOwnedPeers > 0) return Math.round(base * 1.3);
    if (!isReceiving && aiOwnedPeers > 0) return Math.round(base * 1.38);
    if (!isReceiving && senderOwnedPeers > 0) return Math.round(base * 1.2);
    return base;
  };

  const incomingValue =
    offer.offerCash +
    offerPardons * JAIL_FREE_CARD_VALUE +
    offer.offerPropIds.reduce((acc, id) => acc + propWorthForAi(id, true), 0);
  const outgoingValue =
    offer.requestCash +
    requestPardons * JAIL_FREE_CARD_VALUE +
    offer.requestPropIds.reduce((acc, id) => acc + propWorthForAi(id, false), 0);

  if (offer.requestCash > Math.max(0, ai.cash - 100000)) {
    // AI can counter with lower cash payout if the core property deal is fair
    const maxAiCash = Math.max(0, Math.floor((ai.cash - 120000) / 20000) * 20000);
    if (round < 4 && incomingValue >= outgoingValue * 0.7 && (offer.requestPropIds.length > 0 || maxAiCash > 0)) {
      return {
        status: 'counter',
        reason: `${ai.name} countered to protect cash reserves.`,
        counterOffer: {
          fromId: ai.id,
          toId: sender.id,
          offerPropIds: [...offer.requestPropIds],
          requestPropIds: [...offer.offerPropIds],
          offerCash: maxAiCash,
          requestCash: offer.offerCash,
          offerJailFree: requestPardons,
          requestJailFree: offerPardons,
          round: round + 1,
          note: `Haba! I need cash liquidity — best I can put in is ${fmtShort(maxAiCash)}. Deal?`,
        },
      };
    }
    return { status: 'reject', reason: `${ai.name} needs to protect cash reserves.` };
  }

  // Slight haggling soften on later rounds
  const requiredRatio = round >= 3 ? 0.98 : 1.04;
  if (incomingValue >= Math.round(outgoingValue * requiredRatio) && incomingValue > 0) {
    return { status: 'accept', reason: `${ai.name} shook hands on the Kasuwa deal!` };
  }

  const gap = Math.max(20000, Math.ceil((outgoingValue * requiredRatio - incomingValue) / 20000) * 20000);

  // If reasonably close (at least 55% of asked value) and under 4 rounds, AI makes an active counter-offer!
  if (round < 4 && outgoingValue > 0 && incomingValue >= outgoingValue * 0.55) {
    const requestedCashCounter = Math.min(sender.cash, offer.offerCash + gap);
    if (requestedCashCounter > offer.offerCash) {
      const added = requestedCashCounter - offer.offerCash;
      return {
        status: 'counter',
        reason: `${ai.name} sent a Round ${round + 1} counter-offer.`,
        counterOffer: {
          fromId: ai.id,
          toId: sender.id,
          offerPropIds: [...offer.requestPropIds],
          requestPropIds: [...offer.offerPropIds],
          offerCash: offer.requestCash,
          requestCash: requestedCashCounter,
          offerJailFree: requestPardons,
          requestJailFree: offerPardons,
          round: round + 1,
          note: `Haba friend! Sweeten your side by ${fmtShort(added)} and we close this deal right now.`,
        },
      };
    }
    // Or reduce AI's cash contribution if sender asked AI for cash
    if (offer.requestCash >= 40000) {
      const reducedAiCash = Math.max(0, offer.requestCash - gap);
      return {
        status: 'counter',
        reason: `${ai.name} sent a Round ${round + 1} counter-offer.`,
        counterOffer: {
          fromId: ai.id,
          toId: sender.id,
          offerPropIds: [...offer.requestPropIds],
          requestPropIds: [...offer.offerPropIds],
          offerCash: reducedAiCash,
          requestCash: offer.offerCash,
          offerJailFree: requestPardons,
          requestJailFree: offerPardons,
          round: round + 1,
          note: `Let’s meet halfway — I’ll include ${fmtShort(reducedAiCash)} cash instead.`,
        },
      };
    }
  }

  return {
    status: 'reject',
    reason: `${ai.name} walked away — wanted about ${fmtShort(gap)} more value.`,
  };
}

export function fmt(n: number): string {
  return '₦' + Math.round(n).toLocaleString();
}

export function fmtShort(n: number): string {
  if (Math.abs(n) >= 1000000) return '₦' + (n / 1000000).toFixed(2) + 'M';
  if (Math.abs(n) >= 1000) return '₦' + Math.round(n / 1000) + 'k';
  return '₦' + Math.round(n);
}

export function calcNetWorth(
  p: Player,
  owners: Record<number, PropertyOwnership>
): NetWorthBreakdown {
  let propVal = 0;
  for (const [sidStr, info] of Object.entries(owners)) {
    if (info.ownerId === p.id) {
      const sp = SPACES[Number(sidStr)];
      if (sp) {
        const baseProp = info.mortgaged ? Math.round((sp.price || 0) * 0.5) : sp.price || 0;
        propVal += baseProp + (info.level || 0) * (sp.buildCost || 0) - (info.debt || 0);
      }
    }
  }
  let invVal = 0;
  for (const inv of INVESTMENTS) {
    invVal += (p.investments?.[inv.id] || 0) * inv.unit;
  }
  return { cash: p.cash, propVal, invVal, total: p.cash + propVal + invVal };
}

export function hasFullGroup(
  playerId: number,
  groupKey: GroupKey | undefined,
  owners: Record<number, PropertyOwnership>
): boolean {
  if (!groupKey) return false;
  const groupSpaces = SPACES.filter((s) => s.group === groupKey);
  return (
    groupSpaces.length > 0 &&
    groupSpaces.every((s) => owners[s.id]?.ownerId === playerId && !owners[s.id]?.mortgaged)
  );
}

export function calcRent(
  sp: BoardSpace,
  info: PropertyOwnership,
  owners: Record<number, PropertyOwnership>
): number {
  if (info.mortgaged || info.bashi) return 0;
  const ownsAll = hasFullGroup(info.ownerId, sp.group, owners);
  if ((info.level || 0) === 0) {
    // Classic Monopoly rule: owning a full color monopoly doubles base rent!
    return Math.round((sp.rent || 0) * (ownsAll ? 2 : 1));
  }
  const mult = [1, 2.5, 4.2, 6.2][info.level || 0] || 1;
  return Math.round((sp.rent || 0) * mult);
}

export function genRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) {
    s += chars[Math.floor(Math.random() * chars.length)];
  }
  return s;
}

export function getTokenById(id: string): TokenDef {
  return TOKENS.find((t) => t.id === id) || TOKENS[0];
}
