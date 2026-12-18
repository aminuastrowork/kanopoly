import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Send,
  Volume2,
} from 'lucide-react';
import type { VoiceChatController } from '../hooks/useVoiceChat';
import type { ChatMessage, Player } from '../types';

const QUICK_PHRASES = [
  "Let's make a deal!",
  'Swap properties?',
  'Counter my offer?',
  'Send it to auction!',
  'Selling for cash',
];

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface ChatVoicePanelProps {
  messages: ChatMessage[];
  localPlayer: Player | undefined;
  isOnline: boolean;
  roomCode: string | null;
  canSend: boolean;
  canTrade: boolean;
  voice: VoiceChatController;
  onSendMessage: (text: string) => void;
  onOpenTrade: () => void;
  onOpenOnlineLobby: () => void;
}

export const ChatVoicePanel: React.FC<ChatVoicePanelProps> = ({
  messages,
  localPlayer,
  isOnline,
  roomCode,
  canSend,
  canTrade,
  voice,
  onSendMessage,
  onOpenTrade,
  onOpenOnlineLobby,
}) => {
  const [draft, setDraft] = useState('');
  const [dictating, setDictating] = useState(false);
  const [dictationSupported, setDictationSupported] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    setDictationSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || !canSend) return;
    onSendMessage(clean);
    setDraft('');
  };

  const handleToggleDictation = () => {
    if (!dictationSupported) return;
    if (dictating) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setDictating(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const RecCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!RecCtor) return;

    try {
      const rec = new RecCtor();
      rec.lang = 'en-NG';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setDraft((prev) => `${prev ? `${prev} ` : ''}${transcript}`.slice(0, 240));
        }
      };
      rec.onerror = () => setDictating(false);
      rec.onend = () => setDictating(false);
      recognitionRef.current = rec;
      setDictating(true);
      rec.start();
    } catch {
      setDictating(false);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Live Voice Lounge Bar */}
      <div className="p-2.5 rounded-xl bg-[#07131e]/90 border border-[#00e5ff]/25 space-y-2">
        {isOnline && roomCode ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    voice.joined
                      ? voice.isSpeaking
                        ? 'bg-[#00e5ff] shadow-[0_0_8px_#00e5ff]'
                        : 'bg-[#10b981]'
                      : voice.peers.length > 0
                        ? 'bg-[#f2d06b]'
                        : 'bg-white/25'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {voice.joined
                      ? voice.muted
                        ? 'Voice Live · Mic Muted'
                        : voice.isSpeaking
                          ? 'Voice Live · Speaking...'
                          : 'Voice Live · Mic Open'
                      : voice.peers.length > 0
                        ? `${voice.peers.length} in Room Voice`
                        : 'Room Voice Channel'}
                  </div>
                  <div className="text-[10px] text-[#a5f3fc]/75 truncate">
                    {voice.joined
                      ? voice.connectedCount > 0
                        ? `Audio linked with ${voice.connectedCount} trader${voice.connectedCount > 1 ? 's' : ''}`
                        : 'Waiting for other traders to join voice'
                      : 'Peer-to-peer audio for live deal haggling'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {!voice.joined ? (
                  <button
                    type="button"
                    onClick={() => void voice.joinVoice()}
                    disabled={voice.connecting}
                    className="btn-cyan min-h-[36px] px-3 rounded-lg text-[11px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>{voice.connecting ? 'Joining...' : 'Join Voice'}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void voice.toggleMute()}
                      aria-label={voice.muted ? 'Unmute microphone' : 'Mute microphone'}
                      className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border transition cursor-pointer ${
                        voice.muted
                          ? 'bg-[#2a1717] border-[#ef4444]/60 text-[#fca5a5]'
                          : voice.isSpeaking
                            ? 'bg-[#0e3a4d] border-[#00e5ff] text-[#a5f3fc]'
                            : 'bg-[#132940] border-[#10b981]/60 text-[#6ee7b7]'
                      }`}
                    >
                      {voice.muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                      <span>{voice.muted ? 'Muted' : 'Mute'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void voice.leaveVoice()}
                      aria-label="Leave voice channel"
                      className="min-h-[36px] min-w-[36px] px-2 rounded-lg bg-[#3b1818] border border-[#ef4444]/50 text-[#fca5a5] hover:bg-[#ef4444] hover:text-white inline-flex items-center justify-center transition cursor-pointer"
                    >
                      <PhoneOff className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {voice.peers.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/10">
                {voice.peers.map((peer) => (
                  <div
                    key={peer.uid}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#0d2234] border border-white/15 text-[11px] text-[#e7dcc5]"
                  >
                    <span>{peer.emoji}</span>
                    <span className="font-semibold text-white max-w-[90px] truncate">
                      {peer.playerName}
                    </span>
                    {peer.muted ? (
                      <MicOff className="w-3 h-3 text-[#fca5a5]" />
                    ) : (
                      <Volume2 className="w-3 h-3 text-[#10b981]" />
                    )}
                  </div>
                ))}
              </div>
            )}

            {voice.error && (
              <div className="text-[11px] text-[#fca5a5] bg-[#2a1717]/80 border border-[#ef4444]/35 rounded-lg px-2.5 py-1.5">
                {voice.error}
              </div>
            )}
          </>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#a5f3fc]">Voice &amp; Table Chat</div>
              <div className="text-[10px] text-[#e7dcc5]/70">
                Host an Online Room for live voice chat, or use mic dictation below.
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenOnlineLobby}
              className="min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold bg-[#132940] border border-[#00e5ff]/45 text-[#a5f3fc] hover:border-[#00e5ff] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Online Room
            </button>
          </div>
        )}
      </div>

      {/* Quick Negotiation Phrases */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 custom-scroll">
        {QUICK_PHRASES.map((phrase) => (
          <button
            key={phrase}
            type="button"
            disabled={!canSend}
            onClick={() => onSendMessage(phrase)}
            className="px-2.5 min-h-[30px] rounded-lg bg-[#0b1f31] border border-[#d4af37]/30 text-[11px] font-medium text-[#e7dcc5] hover:border-[#f2d06b] hover:text-[#f2d06b] disabled:opacity-40 whitespace-nowrap shrink-0 transition cursor-pointer"
          >
            {phrase}
          </button>
        ))}
      </div>

      {/* Message Stream */}
      <div className="custom-scroll h-56 lg:h-52 overflow-y-auto space-y-2 pr-1">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 text-xs text-[#e7dcc5]/55 space-y-1">
            <p>Start haggling with other traders here.</p>
            <p className="text-[11px] text-[#a5f3fc]/65">
              Trade offers &amp; counter-proposals also appear automatically.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine =
              localPlayer &&
              (msg.uid ? msg.uid === localPlayer.uid : msg.senderId === localPlayer.id);

            if (msg.kind === 'offer') {
              return (
                <div
                  key={msg.id}
                  className="p-2.5 rounded-xl bg-[#0e2a40]/90 border border-[#00e5ff]/45 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-bold text-[#a5f3fc] inline-flex items-center gap-1">
                      <ArrowLeftRight className="w-3 h-3" />
                      <span>
                        {msg.senderEmoji} {msg.senderName}
                      </span>
                    </span>
                    <span className="font-mono-num text-[#e7dcc5]/55">{msg.time}</span>
                  </div>
                  <p className="text-xs text-white leading-snug">{msg.text}</p>
                  {canTrade && (
                    <button
                      type="button"
                      onClick={onOpenTrade}
                      className="text-[11px] font-bold text-[#f2d06b] hover:underline cursor-pointer"
                    >
                      Open Negotiation Desk →
                    </button>
                  )}
                </div>
              );
            }

            if (msg.kind === 'system') {
              return (
                <div
                  key={msg.id}
                  className="text-center text-[11px] text-[#e7dcc5]/65 py-1 px-2"
                >
                  {msg.text}
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-3 py-2 border ${
                    isMine
                      ? 'bg-[#1e3a5f] border-[#d4af37]/45 text-white'
                      : 'bg-[#07131e]/90 border-white/15 text-[#faf3e3]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 mb-0.5 text-[10px]">
                    <span
                      className="font-bold truncate"
                      style={{ color: isMine ? '#f2d06b' : msg.senderColor || '#a5f3fc' }}
                    >
                      {msg.senderEmoji} {msg.senderName}
                    </span>
                    <span className="font-mono-num opacity-55 shrink-0">{msg.time}</span>
                  </div>
                  <p className="text-xs leading-snug break-words">{msg.text}</p>
                </div>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {/* Message Composer */}
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5 pt-1">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={240}
          disabled={!canSend}
          placeholder={
            canSend ? 'Message or negotiate a deal...' : 'Start a match to chat'
          }
          className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-[#07131e] border border-[#d4af37]/35 text-xs text-white placeholder-[#e7dcc5]/45 focus:outline-none focus:border-[#00e5ff] disabled:opacity-45"
        />

        {dictationSupported && (
          <button
            type="button"
            onClick={handleToggleDictation}
            disabled={!canSend}
            title={dictating ? 'Stop voice dictation' : 'Speak message to text'}
            aria-label={dictating ? 'Stop voice dictation' : 'Speak message to text'}
            className={`min-w-[42px] min-h-[42px] rounded-xl border flex items-center justify-center transition shrink-0 cursor-pointer disabled:opacity-40 ${
              dictating
                ? 'bg-[#0e3a4d] border-[#00e5ff] text-[#00e5ff] animate-pulse'
                : 'bg-[#132940] border-white/20 text-[#e7dcc5] hover:border-[#00e5ff] hover:text-[#a5f3fc]'
            }`}
          >
            {dictating ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
        )}

        <button
          type="submit"
          disabled={!canSend || !draft.trim()}
          aria-label="Send message"
          className="btn-gold min-w-[42px] min-h-[42px] px-3 rounded-xl flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
