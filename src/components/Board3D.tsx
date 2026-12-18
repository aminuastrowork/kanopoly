import React, { useEffect, useRef, useState } from 'react';
import { BOARD_COORDS, fmt, fmtShort, GROUPS, SPACES } from '../gameData';
import type { BoardSpace, Player, PropertyOwnership } from '../types';
import { DiceCube3D } from './DiceCube3D';

interface Board3DProps {
  players: Player[];
  owners: Record<number, PropertyOwnership>;
  currentPlayerIdx: number;
  durbarPot: number;
  lastDice: [number, number];
  isSpinningDice: boolean;
  diceSpinSeed: number;
  hoppingPlayerId: number | null;
  gameActive: boolean;
  hasRolled: boolean;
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
  gameActive,
  hasRolled,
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
  const canHumanAct = Boolean(gameActive && activePlayer && !activePlayer.isAI && isMyTurn);

  return (
    <section className="lg:col-span-8 flex flex-col items-center">
      <div className="w-full max-w-[720px] flex items-center justify-between gap-3 text-xs text-[#e7dcc5]/75 px-1 mb-1">
        <span className="truncate">Drag board to orbit 3D · Tap any tile to inspect</span>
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

                <div className="relative z-10 text-center">
                  <div className="font-royal text-sm sm:text-xl font-extrabold tracking-widest text-[#f2d06b] drop-shadow">
                    KANOPOLY 3D
                  </div>
                  <div className="text-[9px] sm:text-[11px] text-[#a5f3fc] tracking-wider font-semibold">
                    Markets · Tech · Enovatelab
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

                  {/* Courtyard CTA (Desktop / Tablet; Mobile uses dedicated thumb bar below board) */}
                  <div className="hidden sm:flex items-center gap-2 w-full justify-center flex-wrap">
                    {(!canHumanAct || !hasRolled) && (
                      <button
                        type="button"
                        onClick={onRoll}
                        disabled={!canHumanAct || isBusy}
                        className="btn-gold px-5 py-2 rounded-xl text-xs sm:text-sm tracking-wide whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Roll Dice
                      </button>
                    )}

                    {canHumanAct && hasRolled && (
                      <button
                        type="button"
                        onClick={onEndTurn}
                        disabled={isBusy}
                        className="btn-terracotta px-5 py-2 rounded-xl text-xs sm:text-sm tracking-wide whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Next Turn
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
                        <div className="flex-1 flex flex-col justify-center px-0.5 w-full">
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

      {/* Mobile Ergonomic Thumb Action Bar (below board, zero sticky bloat) */}
      <div className="sm:hidden w-full max-w-[720px] mt-1 px-0.5">
        <div className="panel-glass rounded-2xl p-3 flex items-center justify-between gap-2.5">
          {activePlayer ? (
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-9 h-9 rounded-full flex items-center justify-center text-base border-2 shrink-0 shadow-md"
                style={{
                  background: activePlayer.token.gradient || activePlayer.token.color,
                  borderColor: activePlayer.token.ringColor || '#ffffff',
                }}
              >
                {activePlayer.token.emoji}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">{activePlayer.name}</div>
                <div className="text-[11px] font-mono-num text-[#f2d06b] font-semibold">
                  {fmtShort(activePlayer.cash)}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#e7dcc5]/70">Open Lobby to start</div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            {canHumanAct && !hasRolled && activePlayer?.inJail && activePlayer.cash >= 100000 && (
              <button
                type="button"
                onClick={onPayTribunal}
                disabled={isBusy}
                className="min-h-[44px] px-3 rounded-xl text-xs font-bold bg-[#1e3a5f] border border-[#f2d06b] text-[#f2d06b] whitespace-nowrap cursor-pointer"
              >
                Pay ₦100k
              </button>
            )}

            {(!canHumanAct || !hasRolled) && (
              <button
                type="button"
                onClick={onRoll}
                disabled={!canHumanAct || isBusy}
                className="btn-gold min-h-[44px] px-5 rounded-xl text-xs tracking-wide whitespace-nowrap cursor-pointer"
              >
                Roll Dice
              </button>
            )}

            {canHumanAct && hasRolled && (
              <button
                type="button"
                onClick={onEndTurn}
                disabled={isBusy}
                className="btn-terracotta min-h-[44px] px-5 rounded-xl text-xs tracking-wide whitespace-nowrap cursor-pointer"
              >
                Next Turn
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
