import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Gavel, MessageSquare, Repeat2 } from 'lucide-react';
import {
  fmt,
  fmtShort,
  GROUPS,
  HAGGLE_PRESETS,
  hasGroupBuildings,
  JAIL_FREE_CARD_VALUE,
  SPACES,
} from '../gameData';
import type { AuctionState, Player, PropertyOwnership, TradeOffer } from '../types';

/* ==================== KASUWA AUCTION HOUSE MODAL ==================== */
interface AuctionModalProps {
  auction: AuctionState | null;
  players: Player[];
  isOnline: boolean;
  myPlayerId: number;
  onBid: (increment: number) => void;
  onPass: () => void;
}

export const AuctionModal: React.FC<AuctionModalProps> = ({
  auction,
  players,
  isOnline,
  myPlayerId,
  onBid,
  onPass,
}) => {
  if (!auction) return null;
  const sp = SPACES[auction.spaceId];
  if (!sp || !sp.price) return null;

  const grp = sp.group ? GROUPS[sp.group] : null;
  const activeBidder = players[auction.activeBidderIdx];
  const highestBidder =
    auction.highestBidderId !== null
      ? players.find((p) => p.id === auction.highestBidderId)
      : undefined;

  const canHumanBid = Boolean(
    activeBidder &&
      !activeBidder.isAI &&
      !activeBidder.bankrupt &&
      !auction.passedPlayerIds.includes(activeBidder.id) &&
      (!isOnline || activeBidder.id === myPlayerId)
  );

  const minNextBid =
    auction.highestBidderId === null ? auction.highestBid : auction.highestBid + 20000;

  const isStarting = auction.highestBidderId === null;

  return (
    <div className="fixed inset-0 z-50 bg-[#050d15]/88 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="fade-in w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-gradient-to-b from-[#16314f] to-[#0a1c2c] border-t-2 sm:border-2 border-[#d4af37] shadow-2xl overflow-hidden">
        <div
          className="px-4 py-2 flex items-center justify-between text-[11px] font-extrabold tracking-wider uppercase"
          style={{
            background: sp.flagship
              ? 'linear-gradient(90deg,#00e5ff,#1e3a5f,#00e5ff)'
              : grp?.color || '#d4af37',
          }}
        >
          <span className="inline-flex items-center gap-1.5 text-white drop-shadow">
            <span className="w-2 h-2 rounded-full bg-[#fef08a] animate-ping" />
            <span>{isStarting ? 'Live Bid Starting Now' : 'Live Bidding Active'}</span>
          </span>
          <span className="text-white/90 font-mono-num drop-shadow">
            {fmtShort(auction.highestBid)}
          </span>
        </div>

        <div className="p-5 pb-safe space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#a5f3fc]">
                <Gavel className="w-3.5 h-3.5" />
                <span>Kasuwa Auction House</span>
              </div>
              <h3 className="font-royal text-xl font-extrabold text-[#f2d06b] mt-0.5">
                {sp.emoji ? `${sp.emoji} ` : ''}
                {sp.name}
              </h3>
              <p className="text-xs text-[#e7dcc5]/75">
                List Price: <span className="font-mono-num text-white">{fmt(sp.price)}</span>
              </p>
            </div>
            <div className="text-right font-mono-num">
              <div className="text-[10px] font-sans text-[#e7dcc5]/65">
                {isStarting ? 'Opening Floor' : 'Highest Bid'}
              </div>
              <div className="text-lg font-extrabold text-[#10b981]">{fmtShort(auction.highestBid)}</div>
              <div className="text-[11px] font-sans text-[#f2d06b]">
                {highestBidder ? highestBidder.name : 'No bids yet'}
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#07131e]/90 border border-[#d4af37]/30 text-xs text-[#e7dcc5] text-center">
            {auction.statusMessage}
          </div>

          {/* Bidders Strip */}
          <div className="grid grid-cols-2 gap-2">
            {players
              .filter((p) => !p.bankrupt)
              .map((p) => {
                const passed = auction.passedPlayerIds.includes(p.id);
                const isTurn = activeBidder?.id === p.id && !passed;
                const isLeading = auction.highestBidderId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`p-2.5 rounded-xl border flex items-center gap-2 transition ${
                      isTurn
                        ? 'bg-[#1e3a5f] border-[#00e5ff] shadow-[0_0_12px_rgba(0,229,255,0.25)]'
                        : isLeading
                          ? 'bg-[#132c45] border-[#d4af37]'
                          : 'bg-[#07131e]/70 border-white/10'
                    } ${passed ? 'opacity-40 grayscale' : ''}`}
                  >
                    <span
                      className="w-7 h-7 rounded-full flex items-center justify-center text-sm border shrink-0"
                      style={{
                        background: p.token.gradient || p.token.color,
                        borderColor: p.token.ringColor || '#ffffff',
                      }}
                    >
                      {p.token.emoji}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-white truncate">{p.name}</div>
                      <div className="text-[10px] font-mono-num text-[#f2d06b]">
                        {passed ? 'Passed' : isLeading ? 'Leading' : fmtShort(p.cash)}
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>

          {/* Human Bid Controls */}
          {canHumanBid ? (
            <div className="space-y-2.5">
              <div className="text-xs text-center text-[#a5f3fc] font-extrabold bg-[#0e3a4d]/60 border border-[#00e5ff]/40 rounded-lg py-1.5 px-2">
                {activeBidder.name}&apos;s Turn to Bid · Cash {fmtShort(activeBidder.cash)}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[20000, 50000, 100000].map((inc) => {
                  const target =
                    auction.highestBidderId === null
                      ? auction.highestBid + (inc === 20000 ? 0 : inc)
                      : auction.highestBid + inc;
                  const label =
                    auction.highestBidderId === null && inc === 20000
                      ? `Bid ${fmtShort(target)}`
                      : `+${fmtShort(inc)}`;
                  return (
                    <button
                      key={inc}
                      type="button"
                      onClick={() => onBid(auction.highestBidderId === null && inc === 20000 ? 0 : inc)}
                      disabled={activeBidder.cash < target}
                      className="btn-gold min-h-[46px] rounded-xl text-xs font-mono-num cursor-pointer"
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={onPass}
                className="w-full min-h-[44px] rounded-xl text-xs font-bold bg-[#1e3a5f] border border-white/20 text-[#fca5a5] hover:bg-[#2a1d2a] transition cursor-pointer"
              >
                Pass Auction (Min bid {fmtShort(minNextBid)})
              </button>
            </div>
          ) : (
            <div className="text-center text-xs text-[#e7dcc5]/75 py-2">
              Waiting for {activeBidder?.name || 'traders'} to place a bid...
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== KASUWA TRADE & NEGOTIATION DESK MODAL ==================== */
interface TradeModalProps {
  open: boolean;
  activePlayer: Player | undefined;
  players: Player[];
  owners: Record<number, PropertyOwnership>;
  counterFrom: TradeOffer | null;
  feedback: string;
  onClose: () => void;
  onProposeTrade: (offer: TradeOffer) => void;
}

export const TradeModal: React.FC<TradeModalProps> = ({
  open,
  activePlayer,
  players,
  owners,
  counterFrom,
  feedback,
  onClose,
  onProposeTrade,
}) => {
  const proposer = counterFrom
    ? players.find((p) => p.id === counterFrom.toId) || activePlayer
    : activePlayer;
  const opponents = players.filter((p) => !p.bankrupt && proposer && p.id !== proposer.id);

  const [targetId, setTargetId] = useState<number>(opponents[0]?.id ?? -1);
  const [offerPropIds, setOfferPropIds] = useState<number[]>([]);
  const [requestPropIds, setRequestPropIds] = useState<number[]>([]);
  const [offerCash, setOfferCash] = useState(0);
  const [requestCash, setRequestCash] = useState(0);
  const [offerJailFree, setOfferJailFree] = useState(0);
  const [requestJailFree, setRequestJailFree] = useState(0);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    if (counterFrom) {
      // Pre-fill flipped terms for Counter-Offer negotiation!
      setTargetId(counterFrom.fromId);
      setOfferPropIds([...counterFrom.requestPropIds]);
      setRequestPropIds([...counterFrom.offerPropIds]);
      setOfferCash(counterFrom.requestCash);
      setRequestCash(counterFrom.offerCash);
      setOfferJailFree(counterFrom.requestJailFree || 0);
      setRequestJailFree(counterFrom.offerJailFree || 0);
      setNote('');
    } else if (opponents.length > 0 && !opponents.some((o) => o.id === targetId)) {
      setTargetId(opponents[0].id);
      setOfferPropIds([]);
      setRequestPropIds([]);
      setOfferCash(0);
      setRequestCash(0);
      setOfferJailFree(0);
      setRequestJailFree(0);
      setNote('');
    }
  }, [open, counterFrom, opponents, targetId]);

  if (!open || !proposer) return null;

  const targetPlayer = opponents.find((o) => o.id === targetId) || opponents[0];
  const nextRound = counterFrom ? (counterFrom.round || 1) + 1 : 1;

  const myProps = Object.entries(owners)
    .filter(([sid, info]) => {
      const sp = SPACES[Number(sid)];
      return (
        info.ownerId === proposer.id &&
        !info.bashi &&
        sp &&
        !hasGroupBuildings(sp.group, owners)
      );
    })
    .map(([sid]) => SPACES[Number(sid)])
    .filter(Boolean);

  const theirProps = targetPlayer
    ? Object.entries(owners)
        .filter(([sid, info]) => {
          const sp = SPACES[Number(sid)];
          return (
            info.ownerId === targetPlayer.id &&
            !info.bashi &&
            sp &&
            !hasGroupBuildings(sp.group, owners)
          );
        })
        .map(([sid]) => SPACES[Number(sid)])
        .filter(Boolean)
    : [];

  const toggleId = (list: number[], id: number, setter: (v: number[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const myPardons = proposer.jailFreeCards || 0;
  const theirPardons = targetPlayer?.jailFreeCards || 0;

  const offerTotal =
    offerCash +
    offerJailFree * JAIL_FREE_CARD_VALUE +
    offerPropIds.reduce((sum, id) => {
      const p = SPACES[id]?.price || 0;
      return sum + (owners[id]?.mortgaged ? Math.round(p * 0.5) : p);
    }, 0);
  const requestTotal =
    requestCash +
    requestJailFree * JAIL_FREE_CARD_VALUE +
    requestPropIds.reduce((sum, id) => {
      const p = SPACES[id]?.price || 0;
      return sum + (owners[id]?.mortgaged ? Math.round(p * 0.5) : p);
    }, 0);

  const canSubmit =
    Boolean(targetPlayer) &&
    (offerPropIds.length > 0 || offerCash > 0 || offerJailFree > 0) &&
    (requestPropIds.length > 0 || requestCash > 0 || requestJailFree > 0) &&
    offerCash <= Math.max(0, proposer.cash) &&
    requestCash <= Math.max(0, targetPlayer?.cash || 0) &&
    offerJailFree <= myPardons &&
    requestJailFree <= theirPardons;

  return (
    <div
      className="fixed inset-0 z-40 bg-[#050d15]/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="fade-in w-full max-w-xl max-h-modal-92 flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#0d2234] border-t-2 sm:border-2 border-[#d4af37] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-[#1e3a5f]">
          <div className="w-10 h-1 rounded-full bg-[#d4af37]/45" />
        </div>
        <div className="px-5 py-3.5 bg-[#1e3a5f] border-b border-[#d4af37]/40 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            {counterFrom ? (
              <Repeat2 className="w-4 h-4 text-[#00e5ff]" />
            ) : (
              <ArrowLeftRight className="w-4 h-4 text-[#f2d06b]" />
            )}
            <div>
              <h3 className="font-royal text-base font-bold text-[#f2d06b]">
                {counterFrom ? `Counter-Offer · Round ${nextRound}` : 'Kasuwa Negotiation Desk'}
              </h3>
              <p className="text-xs text-[#e7dcc5]/75">
                {counterFrom && targetPlayer
                  ? `Haggling terms with ${targetPlayer.name}`
                  : 'Propose, counter-offer, and haggle deals across Kano'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close negotiation desk"
            className="w-10 h-10 rounded-full bg-[#07131e] text-[#f2d06b] font-bold hover:bg-[#c2593f] hover:text-white transition cursor-pointer flex items-center justify-center"
          >
            ✕
          </button>
        </div>

        <div className="custom-scroll flex-1 overflow-y-auto p-4 space-y-4">
          {!targetPlayer ? (
            <div className="text-center text-xs text-[#e7dcc5]/70 py-8">
              No active opponents available to negotiate with.
            </div>
          ) : (
            <>
              {counterFrom?.note && (
                <div className="p-3 rounded-xl bg-[#10263a] border border-[#00e5ff]/40 text-xs text-[#a5f3fc] flex items-start gap-2">
                  <MessageSquare className="w-4 h-4 shrink-0 mt-0.5 text-[#00e5ff]" />
                  <div>
                    <span className="font-bold text-white">{targetPlayer.name} said: </span>
                    <span>&ldquo;{counterFrom.note}&rdquo;</span>
                  </div>
                </div>
              )}

              {/* Opponent Selector (locked during active counter-offer) */}
              {!counterFrom && (
                <div>
                  <label className="block text-xs font-semibold text-[#f2d06b] mb-1.5">
                    Negotiation Partner
                  </label>
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    {opponents.map((opp) => {
                      const selected = opp.id === targetPlayer.id;
                      return (
                        <button
                          key={opp.id}
                          type="button"
                          onClick={() => {
                            setTargetId(opp.id);
                            setRequestPropIds([]);
                            setRequestCash(0);
                            setRequestJailFree(0);
                          }}
                          className={`min-h-[42px] px-3 rounded-xl border flex items-center gap-2 text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                            selected
                              ? 'bg-[#1e3a5f] border-[#00e5ff] text-white'
                              : 'bg-[#07131e] border-white/15 text-[#e7dcc5]/75 hover:border-[#d4af37]/50'
                          }`}
                        >
                          <span>{opp.token.emoji}</span>
                          <span>{opp.name}</span>
                          <span className="font-mono-num text-[11px] text-[#f2d06b]">
                            {fmtShort(opp.cash)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Two Sides */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* You Offer */}
                <div className="p-3.5 rounded-xl bg-[#07131e]/85 border border-[#d4af37]/30 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#f2d06b]">{proposer.name} Offers</span>
                    <span className="font-mono-num text-[#e7dcc5]/75">
                      {fmtShort(proposer.cash)}
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-32 overflow-y-auto custom-scroll pr-1">
                    {myProps.length === 0 ? (
                      <p className="text-[11px] text-[#e7dcc5]/55">
                        No tradeable hubs (sell buildings on a sector before trading).
                      </p>
                    ) : (
                      myProps.map((sp) => {
                        const checked = offerPropIds.includes(sp.id);
                        const isMort = Boolean(owners[sp.id]?.mortgaged);
                        return (
                          <button
                            key={sp.id}
                            type="button"
                            onClick={() => toggleId(offerPropIds, sp.id, setOfferPropIds)}
                            className={`w-full min-h-[38px] px-2.5 rounded-lg border text-left text-xs flex items-center justify-between transition cursor-pointer ${
                              checked
                                ? 'bg-[#1e3a5f] border-[#f2d06b] text-white font-bold'
                                : 'bg-[#0d2234]/70 border-white/10 text-[#e7dcc5]/85'
                            }`}
                          >
                            <span className="truncate">
                              {sp.name}
                              {isMort ? ' (M)' : ''}
                            </span>
                            <span className="font-mono-num text-[11px] text-[#f2d06b] shrink-0 ml-2">
                              {fmtShort(sp.price || 0)}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {myPardons > 0 && (
                    <button
                      type="button"
                      onClick={() => setOfferJailFree((v) => (v > 0 ? 0 : 1))}
                      className={`w-full min-h-[36px] px-2.5 rounded-lg border text-xs flex items-center justify-between cursor-pointer ${
                        offerJailFree > 0
                          ? 'bg-[#1e3a5f] border-[#f2d06b] text-white font-bold'
                          : 'bg-[#0d2234]/70 border-white/15 text-[#e7dcc5]'
                      }`}
                    >
                      <span>🎟️ Royal Pardon Pass</span>
                      <span className="text-[11px] text-[#f2d06b]">
                        {offerJailFree > 0 ? 'Included' : `Have ${myPardons}`}
                      </span>
                    </button>
                  )}

                  <div className="pt-1 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[#e7dcc5]/75">
                      <span>Cash Offer</span>
                      <span className="font-mono-num font-bold text-[#f2d06b]">
                        {fmtShort(offerCash)}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setOfferCash((c) => Math.min(Math.max(0, proposer.cash), c + 20000))
                        }
                        className="min-h-[36px] rounded-lg bg-[#132940] border border-white/15 text-[11px] font-mono-num text-white cursor-pointer"
                      >
                        +20k
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setOfferCash((c) => Math.min(Math.max(0, proposer.cash), c + 50000))
                        }
                        className="min-h-[36px] rounded-lg bg-[#132940] border border-white/15 text-[11px] font-mono-num text-white cursor-pointer"
                      >
                        +50k
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setOfferCash((c) => Math.min(Math.max(0, proposer.cash), c + 100000))
                        }
                        className="min-h-[36px] rounded-lg bg-[#132940] border border-white/15 text-[11px] font-mono-num text-white cursor-pointer"
                      >
                        +100k
                      </button>
                      <button
                        type="button"
                        onClick={() => setOfferCash(0)}
                        className="min-h-[36px] rounded-lg bg-[#132940] border border-white/15 text-[11px] text-[#fca5a5] cursor-pointer"
                      >
                        0
                      </button>
                    </div>
                  </div>
                </div>

                {/* You Request */}
                <div className="p-3.5 rounded-xl bg-[#07131e]/85 border border-[#00e5ff]/30 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#a5f3fc]">{targetPlayer.name} Gives</span>
                    <span className="font-mono-num text-[#e7dcc5]/75">
                      {fmtShort(targetPlayer.cash)}
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-32 overflow-y-auto custom-scroll pr-1">
                    {theirProps.length === 0 ? (
                      <p className="text-[11px] text-[#e7dcc5]/55">
                        {targetPlayer.name} has no tradeable hubs yet.
                      </p>
                    ) : (
                      theirProps.map((sp) => {
                        const checked = requestPropIds.includes(sp.id);
                        const isMort = Boolean(owners[sp.id]?.mortgaged);
                        return (
                          <button
                            key={sp.id}
                            type="button"
                            onClick={() => toggleId(requestPropIds, sp.id, setRequestPropIds)}
                            className={`w-full min-h-[38px] px-2.5 rounded-lg border text-left text-xs flex items-center justify-between transition cursor-pointer ${
                              checked
                                ? 'bg-[#0e3a4d] border-[#00e5ff] text-white font-bold'
                                : 'bg-[#0d2234]/70 border-white/10 text-[#e7dcc5]/85'
                            }`}
                          >
                            <span className="truncate">
                              {sp.name}
                              {isMort ? ' (M)' : ''}
                            </span>
                            <span className="font-mono-num text-[11px] text-[#a5f3fc] shrink-0 ml-2">
                              {fmtShort(sp.price || 0)}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {theirPardons > 0 && (
                    <button
                      type="button"
                      onClick={() => setRequestJailFree((v) => (v > 0 ? 0 : 1))}
                      className={`w-full min-h-[36px] px-2.5 rounded-lg border text-xs flex items-center justify-between cursor-pointer ${
                        requestJailFree > 0
                          ? 'bg-[#0e3a4d] border-[#00e5ff] text-white font-bold'
                          : 'bg-[#0d2234]/70 border-white/15 text-[#e7dcc5]'
                      }`}
                    >
                      <span>🎟️ Royal Pardon Pass</span>
                      <span className="text-[11px] text-[#a5f3fc]">
                        {requestJailFree > 0 ? 'Requested' : `Has ${theirPardons}`}
                      </span>
                    </button>
                  )}

                  <div className="pt-1 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[#e7dcc5]/75">
                      <span>Request Cash</span>
                      <span className="font-mono-num font-bold text-[#a5f3fc]">
                        {fmtShort(requestCash)}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setRequestCash((c) => Math.min(Math.max(0, targetPlayer.cash), c + 20000))
                        }
                        className="min-h-[36px] rounded-lg bg-[#132940] border border-white/15 text-[11px] font-mono-num text-white cursor-pointer"
                      >
                        +20k
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRequestCash((c) => Math.min(Math.max(0, targetPlayer.cash), c + 50000))
                        }
                        className="min-h-[36px] rounded-lg bg-[#132940] border border-white/15 text-[11px] font-mono-num text-white cursor-pointer"
                      >
                        +50k
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRequestCash((c) => Math.min(Math.max(0, targetPlayer.cash), c + 100000))
                        }
                        className="min-h-[36px] rounded-lg bg-[#132940] border border-white/15 text-[11px] font-mono-num text-white cursor-pointer"
                      >
                        +100k
                      </button>
                      <button
                        type="button"
                        onClick={() => setRequestCash(0)}
                        className="min-h-[36px] rounded-lg bg-[#132940] border border-white/15 text-[11px] text-[#fca5a5] cursor-pointer"
                      >
                        0
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Negotiation Pitch / Haggle Message */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#f2d06b]">
                  Negotiation Pitch (Optional)
                </label>
                <input
                  type="text"
                  maxLength={90}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add a haggle note (e.g., Sweetened with ₦50k cash!)"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#07131e] border border-[#d4af37]/35 text-xs text-white focus:outline-none focus:border-[#00e5ff]"
                />
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {HAGGLE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNote(preset)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#10263a] border border-white/10 text-[11px] text-[#e7dcc5]/85 hover:border-[#d4af37]/50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Value Comparison */}
              <div className="p-3 rounded-xl bg-[#07131e] border border-white/10 flex items-center justify-between text-xs font-mono-num">
                <span className="text-[#f2d06b]">Your Side: {fmtShort(offerTotal)}</span>
                <span className="text-[#e7dcc5]/60 font-sans">Round {nextRound}</span>
                <span className="text-[#a5f3fc]">Their Side: {fmtShort(requestTotal)}</span>
              </div>

              {feedback && (
                <p className="text-xs text-center text-[#fde68a] bg-[#1e3a5f]/70 p-2.5 rounded-xl border border-[#d4af37]/30">
                  {feedback}
                </p>
              )}
            </>
          )}
        </div>

        {targetPlayer && (
          <div className="px-4 pt-3 pb-safe bg-[#0d2234] border-t border-white/10 shrink-0">
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() =>
                onProposeTrade({
                  fromId: proposer.id,
                  toId: targetPlayer.id,
                  offerPropIds,
                  requestPropIds,
                  offerCash,
                  requestCash,
                  offerJailFree,
                  requestJailFree,
                  round: nextRound,
                  note: note.trim().slice(0, 90),
                })
              }
              className="btn-gold w-full min-h-[48px] rounded-xl text-sm tracking-wide cursor-pointer"
            >
              {counterFrom
                ? `Send Counter-Offer to ${targetPlayer.name}`
                : `Send Trade Offer to ${targetPlayer.name}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/* ==================== INCOMING TRADE / COUNTER-OFFER REVIEW MODAL ==================== */
interface IncomingTradeModalProps {
  trade: TradeOffer | null;
  players: Player[];
  onAccept: () => void;
  onCounter: (trade: TradeOffer) => void;
  onDecline: () => void;
}

export const IncomingTradeModal: React.FC<IncomingTradeModalProps> = ({
  trade,
  players,
  onAccept,
  onCounter,
  onDecline,
}) => {
  if (!trade) return null;
  const from = players.find((p) => p.id === trade.fromId);
  const to = players.find((p) => p.id === trade.toId);
  if (!from || !to) return null;

  const round = trade.round || 1;

  return (
    <div className="fixed inset-0 z-50 bg-[#050d15]/88 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="fade-in w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-gradient-to-b from-[#16314f] to-[#0a1c2c] border-t-2 sm:border-2 border-[#00e5ff] p-5 pb-safe shadow-2xl space-y-4">
        <div className="text-center">
          <div className="text-xs font-bold text-[#a5f3fc]">
            {round > 1 ? `Counter-Offer · Round ${round}` : 'Incoming Trade Offer · Round 1'}
          </div>
          <h3 className="font-royal text-lg font-extrabold text-[#f2d06b] mt-0.5">
            {from.name} → {to.name}
          </h3>
        </div>

        {trade.note && (
          <div className="p-3 rounded-xl bg-[#07131e]/90 border border-[#d4af37]/35 text-xs text-[#fde68a] italic text-center">
            &ldquo;{trade.note}&rdquo;
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#07131e] border border-[#d4af37]/30 space-y-1.5">
            <div className="font-bold text-[#f2d06b]">{from.name} Gives</div>
            {trade.offerPropIds.map((id) => (
              <div key={id} className="text-white">
                · {SPACES[id]?.name}
              </div>
            ))}
            {(trade.offerJailFree || 0) > 0 && (
              <div className="text-[#fde68a]">🎟️ Royal Pardon Pass x{trade.offerJailFree}</div>
            )}
            {trade.offerCash > 0 && (
              <div className="font-mono-num text-[#10b981] font-bold">
                + {fmt(trade.offerCash)}
              </div>
            )}
          </div>

          <div className="p-3 rounded-xl bg-[#07131e] border border-[#00e5ff]/30 space-y-1.5">
            <div className="font-bold text-[#a5f3fc]">{to.name} Gives</div>
            {trade.requestPropIds.map((id) => (
              <div key={id} className="text-white">
                · {SPACES[id]?.name}
              </div>
            ))}
            {(trade.requestJailFree || 0) > 0 && (
              <div className="text-[#a5f3fc]">🎟️ Royal Pardon Pass x{trade.requestJailFree}</div>
            )}
            {trade.requestCash > 0 && (
              <div className="font-mono-num text-[#f2d06b] font-bold">
                + {fmt(trade.requestCash)}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onAccept}
              className="btn-gold min-h-[46px] rounded-xl text-xs cursor-pointer"
            >
              Accept Deal
            </button>
            <button
              type="button"
              onClick={() => onCounter(trade)}
              className="btn-cyan min-h-[46px] rounded-xl text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Repeat2 className="w-3.5 h-3.5" />
              <span>Counter-Offer</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onDecline}
            className="w-full min-h-[42px] rounded-xl text-xs font-bold bg-[#1e3a5f] border border-white/20 text-[#fca5a5] hover:bg-[#2a1d2a] transition cursor-pointer"
          >
            Decline &amp; Walk Away
          </button>
        </div>
      </div>
    </div>
  );
};
