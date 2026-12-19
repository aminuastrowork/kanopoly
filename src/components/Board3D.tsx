import React, { useEffect, useRef, useState } from 'react';
import {
  BOARD_COORDS,
  fmt,
  fmtShort,
  GROUPS,
  QUICK_MATCH_TURNS,
  SPACES,
  WEALTH_GOAL,
} from '../gameData';
import type { BoardSpace, FloatingEffect, MatchFormat, Player, PropertyOwnership } from '../types';
import { DiceCube3D } from './DiceCube3D';
import { KanopolyLogo } from './KanopolyLogo';

const FLOAT_TONE_STYLES: Record<FloatingEffect['tone'], string> = {
  gold: 'bg-[#b18b1f] text-[#fffbeb]',
  green: 'bg-[#047857] text-[#ecfdf5]',
  red: 'bg-[#b91c1c] text-[#fef2f2]',
  cyan: 'bg-[#0e7490] text-[#ecfeff]',
};

interface Board3DProps {
  players: Player[];
  owners: Record<number, PropertyOwnership>;
  currentPlayerIdx: number;
  durbarPot: number;
  lastDice: [number, number];
  isSpinningDice: boolean;
  diceSpinSeed: number;
  hoppingPlayerId: number | null;
  floatingEffects: FloatingEffect[];
  matchFormat: MatchFormat;
  roundCount: number;
  doublesStreak: number;
  gameActive: boolean;
  hasRolled: boolean;
  autoTurnSecondsLeft?: number | null;
  isBusy: boolean;
  isMyTurn: boolean;
  is3D: boolean;
  camRotX: number;
  camRotZ: number;
  onOrbitChange: (rotX: number, rotZ: number) => void;
  onTileClick: (spaceId: number) => void;
  onRoll: () => void;
  onEndTurn: () => void;
  onPayTribunal: () => void;
  onUseJailFree: () => void;
  onDeclareBankruptcy: () => void;
}

function renderStructures(sp: BoardSpace, info?: PropertyOwnership): React.ReactNode {
  if (!info || info.level <= 0) return null;
  if (sp.flagship) {
    return (
      <div className="structures-wrap">
        <div className="mini-enovate" title="Enovatelab Campus" />
        {Array.from({ length: Math.max(0, info.level - 1) }).map((_, i) => (
          <div key={i} className="mini-tech" />
        ))}
      </div>
    );
  }
  if (sp.tech) {
    return (
      <div className="structures-wrap">
        {Array.from({ length: info.level }).map((_, i) => (
          <div key={i} className="mini-tech" />
        ))}
      </div>
    );
  }
  if (info.level >= 3) {
    return (
      <div className="structures-wrap">
        <div className="mini-plaza" title="Plaza Tower" />
      </div>
    );
  }
  return (
    <div className="structures-wrap">
      {Array.from({ length: info.level }).map((_, i) => (
        <div key={i} className="mini-shago" title="Shago Stall" />
      ))}
    </div>
  );
}

export const Board3D: React.FC<Board3DProps> = ({
  players,
  owners,
  currentPlayerIdx,
  durbarPot,
  lastDice,
  isSpinningDice,
  diceSpinSeed,
  hoppingPlayerId,
  floatingEffects,
  matchFormat,
  roundCount,
  doublesStreak,
  gameActive,
  hasRolled,
  autoTurnSecondsLeft,
  isBusy,
  isMyTurn,
  is3D,
  camRotX,
  camRotZ,
  onOrbitChange,
  onTileClick,
  onRoll,
  onEndTurn,
  onPayTribunal,
  onUseJailFree,
  onDeclareBankruptcy,
}) => {
  const [dragging, setDragging] = useState(false);
  const dragStateRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    startRotX: camRotX,
    startRotZ: camRotZ,
  });

  useEffect(() => {
    const handleMove = (x: number, y: number) => {
      if (!dragStateRef.current.active || !is3D) return;
      const dx = x - dragStateRef.current.startX;
      const dy = y - dragStateRef.current.startY;
      const nextRotZ = Math.max(-45, Math.min(45, dragStateRef.current.startRotZ + dx * 0.16));
      const nextRotX = Math.max(8, Math.min(58, dragStateRef.current.startRotX - dy * 0.16));
      onOrbitChange(nextRotX, nextRotZ);
    };

    const onMouseMove = (e: MouseEvent) => handleMove(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) handleMove(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onEnd = () => {
      if (dragStateRef.current.active) {
        dragStateRef.current.active = false;
        setDragging(false);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onEnd);
    };
  }, [is3D, onOrbitChange]);

  const startDrag = (x: number, y: number, target: EventTarget | null) => {
    if (!is3D) return;
    if (target instanceof HTMLElement && (target.closest('.tile') || target.closest('button'))) {
      return;
    }
    dragStateRef.current = {
      active: true,
      startX: x,
      startY: y,
      startRotX: camRotX,
      startRotZ: camRotZ,
    };
    setDragging(true);
  };

  const activePlayer = players[currentPlayerIdx];
  const inDebt = Boolean(
    gameActive &&
      activePlayer &&
      !activePlayer.isAI &&
      !activePlayer.bankrupt &&
      activePlayer.cash < 0 &&
      isMyTurn
  );
  const canHumanAct = Boolean(
    gameActive && activePlayer && !activePlayer.isAI && !activePlayer.bankrupt && isMyTurn && !inDebt
  );
  const hasJailPass = Boolean(activePlayer && (activePlayer.jailFreeCards || 0) > 0);
  const centerEffects = floatingEffects.filter((ef) => ef.spaceId === 'center');

  const formatLabel =
    matchFormat === 'quick15'
      ? `Round ${Math.min(roundCount + 1, QUICK_MATCH_TURNS)}/${QUICK_MATCH_TURNS}`
      : matchFormat === 'wealth4m'
        ? `Goal ${fmtShort(WEALTH_GOAL)}`
        : null;

  return (
    <section className="lg:col-span-8 flex flex-col items-center">
      {inDebt && activePlayer && (
        <div className="w-full max-w-[720px] mb-2 p-3 rounded-xl bg-[#3b1219]/95 border border-[#ef4444] flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs">
          <div className="text-[#fecaca] text-center sm:text-left">
            <strong className="text-white">Balance Negative ({fmt(activePlayer.cash)})!</strong>{' '}
            Tap your hubs to Mortgage or Sell Shagos, cash out investments, or declare bankruptcy.
          </div>
          <button
            type="button"
            onClick={onDeclareBankruptcy}
            className="min-h-[38px] px-3.5 rounded-lg bg-[#991b1b] hover:bg-[#b91c1c] text-white font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Declare Bankruptcy
          </button>
        </div>
      )}

      <div className="w-full max-w-[720px] flex items-center justify-between gap-3 text-xs text-[#e7dcc5]/75 px-1 mb-1">
        <span className="truncate">
          {formatLabel ? `${formatLabel} · Drag to orbit 3D` : 'Drag board to orbit 3D · Tap any tile'}
        </span>
        <span className="font-semibold text-[#f2d06b] whitespace-nowrap shrink-0">
          {activePlayer && gameActive && !activePlayer.bankrupt
            ? isMyTurn
              ? `${activePlayer.token.emoji} ${activePlayer.name}'s Turn`
              : `Waiting for ${activePlayer.name}...`
            : 'Ready to trade'}
        </span>
      </div>

      <div className="board-stage w-full">
        <div
          className={`board-wrapper ${dragging ? 'dragging' : ''}`}
          style={{
            transform: is3D ? `rotateX(${camRotX}deg) rotateZ(${camRotZ}deg)` : 'rotateX(0deg) rotateZ(0deg)',
          }}
          onMouseDown={(e) => startDrag(e.clientX, e.clientY, e.target)}
          onTouchStart={(e) => {
            if (e.touches[0]) startDrag(e.touches[0].clientX, e.touches[0].clientY, e.target);
          }}
        >
          <div className="board-plinth">
            <div className="board-grid">
              {/* Center Courtyard */}
              <div className="board-center">
                <div className="center-pattern" />

                {centerEffects.map((ef) => (
                  <div
                    key={ef.id}
                    className={`floating-naira-center font-mono-num ${FLOAT_TONE_STYLES[ef.tone]}`}
                  >
                    {ef.text}
                  </div>
                ))}

                <div className="relative z-10 text-center flex flex-col items-center">
                  <KanopolyLogo variant="medallion" className="w-7 h-7 sm:w-11 sm:h-11 mb-0.5 sm:mb-1" />
                  <div className="font-royal text-xs sm:text-xl font-extrabold tracking-widest text-[#f2d06b] drop-shadow leading-tight">
                    KANOPOLY 3D
                  </div>
                  <div className="text-[8px] sm:text-[11px] text-[#a5f3fc] tracking-wider font-semibold">
                    {formatLabel ? `${formatLabel} · Enovatelab` : 'Markets · Tech · Enovatelab'}
                  </div>
                </div>

                {/* Tumbling 3D Dice Cubes */}
                <div className="dice-stage relative z-10">
                  <DiceCube3D value={lastDice[0]} spinSeed={diceSpinSeed} isSpinning={isSpinningDice} />
                  <DiceCube3D value={lastDice[1]} spinSeed={diceSpinSeed + 1} isSpinning={isSpinningDice} />
                </div>

                {/* Action Controls & Durbar Pot */}
                <div className="relative z-10 w-full flex flex-col items-center gap-1.5 sm:gap-2">
                  <div className="flex items-center gap-1.5 sm:gap-2 text-[9px] sm:text-xs font-bold px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-lg bg-[#07131e]/85 border border-[#d4af37]/35 text-[#f2d06b]">
                    <span>Durbar Pot</span>
                    <span className="text-[#e7dcc5]/40">·</span>
                    <span className="font-mono-num text-[#10b981]">{fmt(durbarPot)}</span>
                  </div>

                  {/* Courtyard CTA (Desktop >= 1024px; Mobile/Tablet uses fixed native bottom dock) */}
                  <div className="hidden lg:flex items-center gap-2 w-full justify-center flex-wrap">
                    {(!canHumanAct || !hasRolled) && (
                      <button
                        type="button"
                        onClick={onRoll}
                        disabled={!canHumanAct || isBusy}
                        className="btn-gold px-5 py-2 rounded-xl text-xs sm:text-sm tracking-wide whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {doublesStreak > 0 && !hasRolled ? 'Roll Doubles Bonus' : 'Roll Dice'}
                      </button>
                    )}

                    {canHumanAct && hasRolled && (
                      <button
                        type="button"
                        onClick={onEndTurn}
                        disabled={isBusy}
                        className="btn-terracotta px-5 py-2 rounded-xl text-xs sm:text-sm tracking-wide whitespace-nowrap shrink-0 cursor-pointer font-mono-num"
                      >
                        {autoTurnSecondsLeft !== null && autoTurnSecondsLeft !== undefined
                          ? `Next Turn (${autoTurnSecondsLeft}s)`
                          : 'Next Turn'}
                      </button>
                    )}

                    {canHumanAct && !hasRolled && activePlayer?.inJail && hasJailPass && (
                      <button
                        type="button"
                        onClick={onUseJailFree}
                        disabled={isBusy}
                        className="px-3 py-2 rounded-xl text-[11px] font-bold bg-[#0e3a4d] border border-[#00e5ff] text-[#a5f3fc] hover:bg-[#134e66] transition whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        🎟️ Use Pardon
                      </button>
                    )}

                    {canHumanAct && !hasRolled && activePlayer?.inJail && activePlayer.cash >= 100000 && (
                      <button
                        type="button"
                        onClick={onPayTribunal}
                        disabled={isBusy}
                        className="px-3 py-2 rounded-xl text-[11px] font-bold bg-[#1e3a5f] border border-[#f2d06b] text-[#f2d06b] hover:bg-[#274b7a] transition whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Pay ₦100k
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 24 Perimeter Kano Tiles */}
              {SPACES.map((sp, idx) => {
                const [row, col] = BOARD_COORDS[idx];
                const ownerInfo = owners[sp.id];
                const ownerPlayer = ownerInfo ? players.find((p) => p.id === ownerInfo.ownerId) : undefined;
                const occupants = players.filter((p) => !p.bankrupt && p.pos === sp.id);
                const isCorner =
                  sp.type === 'go' || sp.type === 'jail' || sp.type === 'parking' || sp.type === 'gotojail';
                const isActiveTile = activePlayer && !activePlayer.bankrupt && activePlayer.pos === sp.id;
                const grp = sp.group ? GROUPS[sp.group] : null;
                const tileEffects = floatingEffects.filter((ef) => ef.spaceId === sp.id);

                let tileClass = 'tile';
                if (isCorner) tileClass += ' tile-corner';
                else if (sp.type === 'card') tileClass += ' tile-card';
                else if (sp.flagship) tileClass += ' tile-enovate';
                else if (sp.tech) tileClass += ' tile-tech';
                if (isActiveTile) tileClass += ' tile-active-landing';

                return (
                  <button
                    key={sp.id}
                    type="button"
                    style={{ gridRow: row, gridColumn: col }}
                    onClick={() => onTileClick(sp.id)}
                    className={tileClass}
                    aria-label={`${sp.name}${sp.price ? `, price ${fmtShort(sp.price)}` : ''}`}
                  >
                    {tileEffects.map((ef) => (
                      <span
                        key={ef.id}
                        className={`floating-naira font-mono-num ${FLOAT_TONE_STYLES[ef.tone]}`}
                      >
                        {ef.text}
                      </span>
                    ))}
                    {isCorner ? (
                      <>
                        <span className="text-sm sm:text-lg leading-none">{sp.emoji}</span>
                        <div className="tile-name text-[#f2d06b]">{sp.name}</div>
                        <div className="tile-price text-[#e7dcc5]/75">{sp.sub}</div>
                      </>
                    ) : sp.type === 'card' ? (
                      <>
                        <span className="text-sm sm:text-base leading-none">{sp.emoji}</span>
                        <div className="tile-name text-[#8c3723]">{sp.name}</div>
                        <div className="tile-price text-[#5c3d2e]">{sp.sub}</div>
                      </>
                    ) : (
                      <>
                        <div
                          className="tile-bar"
                          style={{
                            background: sp.flagship
                              ? 'linear-gradient(90deg,#00e5ff,#1e3a5f,#00e5ff)'
                              : grp?.color || '#d4af37',
                          }}
                        />
                        {renderStructures(sp, ownerInfo)}
                        {ownerInfo?.bashi && <span className="bashi-badge">BASHI</span>}
                        {ownerInfo?.mortgaged && (
                          <span className="bashi-badge" style={{ background: '#475569' }}>
                            MORT
                          </span>
                        )}
                        <div className="flex-1 flex flex-col justify-center items-center px-0.5 w-full">
                          {sp.emoji && (
                            <span className="text-[10px] sm:text-xs leading-none mb-0.5">
                              {sp.emoji}
                            </span>
                          )}
                          <div className="tile-name">{sp.name}</div>
                          {sp.sub && (
                            <div className="hidden sm:block text-[7.5px] text-center opacity-70 leading-tight">
                              {sp.sub}
                            </div>
                          )}
                        </div>
                        <div
                          className={`tile-price font-mono-num w-full ${
                            sp.tech ? 'text-[#67e8f9]' : 'text-[#5a3b14]'
                          }`}
                        >
                          {sp.price ? fmtShort(sp.price) : ''}
                        </div>
                        {ownerPlayer && (
                          <span
                            className="owner-dot"
                            style={{
                              background: ownerPlayer.token.gradient || ownerPlayer.token.color,
                              borderColor: ownerPlayer.token.ringColor || '#ffffff',
                            }}
                            title={`Owned by ${ownerPlayer.name}`}
                          />
                        )}
                      </>
                    )}

                    {/* Resting Player Tokens */}
                    {occupants.length > 0 && (
                      <div className="tokens-row">
                        {occupants.map((p) => {
                          const isTurnOwner = activePlayer && p.id === activePlayer.id;
                          const isHopping = hoppingPlayerId === p.id;
                          return (
                            <div
                              key={p.id}
                              className={`token-badge ${isHopping ? 'token-hop' : ''}`}
                              style={{
                                background: p.token.gradient || p.token.color,
                                borderColor: p.token.ringColor || '#ffffff',
                                boxShadow: isTurnOwner
                                  ? '0 0 0 2px #f2d06b, 0 4px 10px rgba(0,0,0,0.75)'
                                  : undefined,
                              }}
                              title={p.name}
                            >
                              {p.token.emoji}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
