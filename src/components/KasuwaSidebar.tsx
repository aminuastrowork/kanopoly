import React from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { calcNetWorth, fmtShort } from '../gameData';
import type { LogEntry, LogTone, Player, PropertyOwnership } from '../types';

interface KasuwaSidebarProps {
  players: Player[];
  owners: Record<number, PropertyOwnership>;
  currentPlayerIdx: number;
  isOnline: boolean;
  roomCode: string | null;
  logs: LogEntry[];
  onOpenInvest: () => void;
  onOpenTrade: () => void;
  canTrade: boolean;
  mobileSection?: 'board' | 'ledger' | 'feed';
}

const LOG_TONE_CLASSES: Record<LogTone, string> = {
  gold: 'border-[#d4af37]/30 text-[#fde68a]',
  cyan: 'border-[#00e5ff]/30 text-[#a5f3fc]',
  red: 'border-[#ef4444]/30 text-[#fca5a5]',
  green: 'border-[#10b981]/30 text-[#6ee7b7]',
  default: 'border-white/10 text-[#e7dcc5]',
};

export const KasuwaSidebar: React.FC<KasuwaSidebarProps> = ({
  players,
  owners,
  currentPlayerIdx,
  isOnline,
  roomCode,
  logs,
  onOpenInvest,
  onOpenTrade,
  canTrade,
  mobileSection = 'board',
}) => {
  const active = players[currentPlayerIdx];
  const showLedgerMobile = mobileSection === 'ledger';
  const showFeedMobile = mobileSection === 'feed';

  return (
    <aside
      className={`${
        mobileSection === 'board' ? 'hidden lg:block' : 'block'
      } lg:col-span-4 space-y-3 sm:space-y-4`}
    >
      {/* Kasuwa Ledger */}
      <div className={`${showLedgerMobile ? 'block' : 'hidden lg:block'} panel-glass rounded-2xl p-4`}>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-royal text-sm font-bold text-[#f2d06b] tracking-wider">
            Kasuwa Ledger
          </h2>
          <span className="text-xs text-[#e7dcc5]/70 font-medium whitespace-nowrap">
            {isOnline && roomCode ? `Online · ${roomCode}` : 'Local Mode'}
          </span>
        </div>

        <div className="space-y-2.5">
          {players.length === 0 ? (
            <p className="text-xs text-[#e7dcc5]/60 py-2">
              Launch a match from the lobby to view trader balances.
            </p>
          ) : (
            players.map((p) => {
              const nw = calcNetWorth(p, owners);
              const totalForBar = Math.max(
                1,
                Math.max(0, nw.cash) + Math.max(0, nw.propVal) + nw.invVal
              );
              const cashPct = (Math.max(0, nw.cash) / totalForBar) * 100;
              const propPct = (Math.max(0, nw.propVal) / totalForBar) * 100;
              const invPct = (Math.max(0, nw.invVal) / totalForBar) * 100;
              const isTurn = Boolean(active && p.id === active.id && !p.bankrupt);
              const propsCount = Object.values(owners).filter((o) => o.ownerId === p.id).length;

              return (
                <div
                  key={p.id}
                  className={`p-3 rounded-xl border transition ${
                    isTurn
                      ? 'bg-[#1e3a5f]/90 border-[#f2d06b] shadow-lg'
                      : 'bg-[#07131e]/70 border-white/10'
                  } ${p.bankrupt ? 'opacity-45 grayscale' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-9 h-9 rounded-full flex items-center justify-center text-base border-2 shrink-0 shadow-sm"
                        style={{
                          background: p.token.gradient || p.token.color,
                          borderColor: p.token.ringColor || '#ffffff',
                        }}
                      >
                        {p.token.emoji}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                          <span className="truncate">{p.name}</span>
                          {p.isAI && (
                            <span className="text-[10px] font-semibold text-[#67e8f9] shrink-0">
                              AI
                            </span>
                          )}
                          {p.inJail && (
                            <span className="text-[10px] font-semibold text-[#fca5a5] shrink-0">
                              Tribunal
                            </span>
                          )}
                          {(p.jailFreeCards || 0) > 0 && (
                            <span
                              className="text-[10px] font-semibold text-[#fde68a] shrink-0"
                              title="Royal Pardon (Get Out of Tribunal Free)"
                            >
                              🎟️×{p.jailFreeCards}
                            </span>
                          )}
                          {p.bankrupt && (
                            <span className="text-[10px] font-semibold text-[#fca5a5] shrink-0">
                              Out
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#e7dcc5]/70 font-mono-num">
                          {propsCount} hubs · Inv {fmtShort(nw.invVal)}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 font-mono-num">
                      <div
                        className={`text-xs font-extrabold ${
                          p.cash < 0 ? 'text-[#f87171]' : 'text-[#f2d06b]'
                        }`}
                      >
                        {fmtShort(p.cash)}
                      </div>
                      <div className="text-[10px] text-[#a5f3fc]">NW {fmtShort(nw.total)}</div>
                    </div>
                  </div>

                  {/* Cash / Properties / Investments Net Worth Bar */}
                  <div
                    className="w-full h-1.5 rounded-full bg-black/50 overflow-hidden flex"
                    title={`Cash ${fmtShort(nw.cash)} · Properties ${fmtShort(nw.propVal)} · Investments ${fmtShort(nw.invVal)}`}
                  >
                    <div style={{ width: `${cashPct}%`, background: '#d4af37' }} />
                    <div style={{ width: `${propPct}%`, background: '#c2593f' }} />
                    <div style={{ width: `${invPct}%`, background: '#00e5ff' }} />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {players.length > 0 && (
          <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-2 text-[11px] text-[#e7dcc5]/65">
            <span className="truncate">Gold: Cash · Terracotta: Hubs · Cyan: Invest</span>
            <button
              type="button"
              onClick={onOpenTrade}
              disabled={!canTrade}
              className="inline-flex items-center gap-1 px-2.5 min-h-[32px] rounded-lg bg-[#132940] border border-[#d4af37]/40 text-[#f2d06b] font-semibold hover:border-[#f2d06b] disabled:opacity-35 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeftRight className="w-3 h-3" />
              <span>Trade</span>
            </button>
          </div>
        )}
      </div>

      {/* Market Activity Feed */}
      <div className={`${showFeedMobile ? 'block' : 'hidden lg:block'} panel-glass rounded-2xl p-4`}>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="font-royal text-sm font-bold text-[#f2d06b] tracking-wider">
            Market Activity
          </h3>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenTrade}
              disabled={!canTrade}
              className="text-xs font-semibold text-[#f2d06b] hover:underline disabled:opacity-35 whitespace-nowrap cursor-pointer py-1"
            >
              Trade Desk
            </button>
            <button
              type="button"
              onClick={onOpenInvest}
              className="text-xs font-semibold text-[#22d3ee] hover:underline whitespace-nowrap cursor-pointer py-1"
            >
              Open Exchange
            </button>
          </div>
        </div>

        <div className="custom-scroll max-h-60 overflow-y-auto space-y-1.5 text-xs pr-1">
          {logs.length === 0 ? (
            <div className="text-[#e7dcc5]/55 italic text-xs py-2">No market activity yet.</div>
          ) : (
            logs.map((entry) => (
              <div
                key={entry.id}
                className={`px-3 py-2 rounded-lg bg-[#07131e]/70 border ${LOG_TONE_CLASSES[entry.tone]} flex justify-between gap-2.5`}
              >
                <span className="leading-snug">{entry.msg}</span>
                <span className="text-[10px] font-mono-num opacity-55 shrink-0">{entry.time}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </aside>
  );
};
