import React from 'react';
import { ArrowLeftRight, MessageSquare, ScrollText } from 'lucide-react';
import { calcNetWorth, fmtShort } from '../gameData';
import type { VoiceChatController } from '../hooks/useVoiceChat';
import type { ChatMessage, LogEntry, LogTone, Player, PropertyOwnership } from '../types';
import { ChatVoicePanel } from './ChatVoicePanel';

interface KasuwaSidebarProps {
  players: Player[];
  owners: Record<number, PropertyOwnership>;
  currentPlayerIdx: number;
  localPlayer: Player | undefined;
  isOnline: boolean;
  roomCode: string | null;
  logs: LogEntry[];
  chatMessages: ChatMessage[];
  unreadChatCount: number;
  commsTab: 'chat' | 'activity';
  onCommsTabChange: (tab: 'chat' | 'activity') => void;
  voice: VoiceChatController;
  canSendChat: boolean;
  onSendChat: (text: string) => void;
  onOpenInvest: () => void;
  onOpenTrade: () => void;
  onOpenOnlineLobby: () => void;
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
  localPlayer,
  isOnline,
  roomCode,
  logs,
  chatMessages,
  unreadChatCount,
  commsTab,
  onCommsTabChange,
  voice,
  canSendChat,
  onSendChat,
  onOpenInvest,
  onOpenTrade,
  onOpenOnlineLobby,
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
      {/* Kasuwa Ledger (Live Net-Worth Leaderboard) */}
      <div className={`${showLedgerMobile ? 'block' : 'hidden lg:block'} panel-glass rounded-2xl p-4`}>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-royal text-sm font-bold text-[#f2d06b] tracking-wider">
            Kasuwa Leaderboard
          </h2>
          <span className="text-xs text-[#e7dcc5]/70 font-medium whitespace-nowrap">
            {isOnline && roomCode ? `Online · ${roomCode}` : 'By Net Worth'}
          </span>
        </div>

        <div className="space-y-2.5">
          {players.length === 0 ? (
            <p className="text-xs text-[#e7dcc5]/60 py-2">
              Launch a match from the lobby to view trader rankings.
            </p>
          ) : (
            [...players]
              .map((p) => ({
                player: p,
                nw: calcNetWorth(p, owners),
                propsCount: Object.values(owners).filter((o) => o.ownerId === p.id).length,
              }))
              .sort((a, b) => {
                if (a.player.bankrupt !== b.player.bankrupt) {
                  return a.player.bankrupt ? 1 : -1;
                }
                if (b.nw.total !== a.nw.total) return b.nw.total - a.nw.total;
                return b.nw.cash - a.nw.cash;
              })
              .map(({ player: p, nw, propsCount }, rankIdx) => {
                const totalForBar = Math.max(
                  1,
                  Math.max(0, nw.cash) + Math.max(0, nw.propVal) + nw.invVal
                );
                const cashPct = (Math.max(0, nw.cash) / totalForBar) * 100;
                const propPct = (Math.max(0, nw.propVal) / totalForBar) * 100;
                const invPct = (Math.max(0, nw.invVal) / totalForBar) * 100;
                const isTurn = Boolean(active && p.id === active.id && !p.bankrupt);
                const isLeader = rankIdx === 0 && !p.bankrupt;

                return (
                  <div
                    key={p.id}
                    className={`p-3 rounded-xl border transition ${
                      isTurn
                        ? 'bg-[#1e3a5f]/90 border-[#f2d06b] shadow-lg'
                        : isLeader
                          ? 'bg-[#132c45]/85 border-[#d4af37]/55'
                          : 'bg-[#07131e]/70 border-white/10'
                    } ${p.bankrupt ? 'opacity-45 grayscale' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-6 text-center text-xs font-mono-num font-extrabold shrink-0 ${
                            isLeader ? 'text-[#f2d06b]' : 'text-[#e7dcc5]/60'
                          }`}
                          title={`Rank #${rankIdx + 1} by Net Worth`}
                        >
                          {isLeader ? '👑' : `#${rankIdx + 1}`}
                        </span>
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
                            {isTurn && (
                              <span className="text-[10px] font-bold text-[#f2d06b] shrink-0">
                                • Turn
                              </span>
                            )}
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
                            {propsCount} hubs · Cash {fmtShort(p.cash)}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 font-mono-num">
                        <div
                          className={`text-xs font-extrabold ${
                            isLeader ? 'text-[#f2d06b]' : 'text-[#a5f3fc]'
                          }`}
                        >
                          {fmtShort(nw.total)}
                        </div>
                        <div className="text-[10px] text-[#e7dcc5]/60 font-sans">Net Worth</div>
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

      {/* Negotiation Chat & Voice / Market Activity Tabbed Card */}
      <div className={`${showFeedMobile ? 'block' : 'hidden lg:block'} panel-glass rounded-2xl p-4`}>
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#07131e] border border-[#d4af37]/25 flex-1">
            <button
              type="button"
              onClick={() => onCommsTabChange('chat')}
              className={`min-h-[34px] px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                commsTab === 'chat'
                  ? 'bg-[#d4af37] text-[#161005]'
                  : 'text-[#e7dcc5]/80 hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span>Chat &amp; Voice</span>
              {(voice.joined || voice.peers.length > 0) && (
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    voice.joined ? 'bg-[#10b981]' : 'bg-[#00e5ff]'
                  }`}
                />
              )}
              {unreadChatCount > 0 && commsTab !== 'chat' && (
                <span className="px-1.5 py-0.5 rounded-md bg-[#00e5ff] text-[#031922] text-[10px] font-mono-num font-extrabold leading-none">
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onCommsTabChange('activity')}
              className={`min-h-[34px] px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                commsTab === 'activity'
                  ? 'bg-[#1e3a5f] text-[#f2d06b] border border-[#d4af37]/40'
                  : 'text-[#e7dcc5]/80 hover:text-white'
              }`}
            >
              <ScrollText className="w-3.5 h-3.5 shrink-0" />
              <span>Activity</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenInvest}
            className="text-xs font-semibold text-[#22d3ee] hover:underline whitespace-nowrap cursor-pointer py-1 pl-1 shrink-0"
          >
            Exchange
          </button>
        </div>

        {commsTab === 'chat' ? (
          <ChatVoicePanel
            messages={chatMessages}
            localPlayer={localPlayer}
            isOnline={isOnline}
            roomCode={roomCode}
            canSend={canSendChat}
            canTrade={canTrade}
            voice={voice}
            onSendMessage={onSendChat}
            onOpenTrade={onOpenTrade}
            onOpenOnlineLobby={onOpenOnlineLobby}
          />
        ) : (
          <div className="custom-scroll max-h-72 overflow-y-auto space-y-1.5 text-xs pr-1">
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
        )}
      </div>
    </aside>
  );
};
