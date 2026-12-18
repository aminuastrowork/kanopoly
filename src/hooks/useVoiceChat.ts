import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { Unsubscribe } from 'firebase/firestore';
import {
  deleteVoiceSignal,
  joinVoicePeer,
  leaveVoicePeer,
  sendVoiceSignal,
  subscribeToIncomingVoiceSignals,
  subscribeToVoicePeers,
  updateVoicePeerMuted,
} from '../firebase';
import type { Player, VoicePeer, VoiceSignal } from '../types';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

interface UseVoiceChatOptions {
  isOnline: boolean;
  roomCode: string | null;
  authUser: User | null;
  localPlayer: Player | undefined;
}

export interface VoiceChatController {
  joined: boolean;
  connecting: boolean;
  muted: boolean;
  isSpeaking: boolean;
  peers: VoicePeer[];
  connectedCount: number;
  error: string;
  joinVoice: () => Promise<void>;
  leaveVoice: () => Promise<void>;
  toggleMute: () => Promise<void>;
}

export function useVoiceChat({
  isOnline,
  roomCode,
  authUser,
  localPlayer,
}: UseVoiceChatOptions): VoiceChatController {
  const [joined, setJoined] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [peers, setPeers] = useState<VoicePeer[]>([]);
  const [connectedCount, setConnectedCount] = useState(0);
  const [error, setError] = useState('');

  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteAudiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const processedSignalsRef = useRef<Set<string>>(new Set());
  const initiatedOffersRef = useRef<Set<string>>(new Set());
  const signalUnsubRef = useRef<Unsubscribe | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const joinedRef = useRef(false);
  const mutedRef = useRef(false);
  const activeRoomRef = useRef<string | null>(null);
  const activeUidRef = useRef<string | null>(null);

  const syncConnectedCount = useCallback(() => {
    let count = 0;
    peerConnsRef.current.forEach((pc) => {
      if (pc.connectionState === 'connected' || pc.iceConnectionState === 'connected') {
        count += 1;
      }
    });
    setConnectedCount(count);
  }, []);

  const closePeerConnection = useCallback(
    (peerUid: string) => {
      const pc = peerConnsRef.current.get(peerUid);
      if (pc) {
        pc.ontrack = null;
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.close();
        peerConnsRef.current.delete(peerUid);
      }
      const audio = remoteAudiosRef.current.get(peerUid);
      if (audio) {
        audio.pause();
        audio.srcObject = null;
        remoteAudiosRef.current.delete(peerUid);
      }
      pendingIceRef.current.delete(peerUid);
      initiatedOffersRef.current.delete(peerUid);
      syncConnectedCount();
    },
    [syncConnectedCount]
  );

  const teardownAll = useCallback(
    async (notifyFirestore: boolean) => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      if (signalUnsubRef.current) {
        signalUnsubRef.current();
        signalUnsubRef.current = null;
      }
      Array.from(peerConnsRef.current.keys()).forEach((uid) => closePeerConnection(uid));
      processedSignalsRef.current.clear();

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }

      const prevRoom = activeRoomRef.current;
      const prevUid = activeUidRef.current;
      joinedRef.current = false;
      mutedRef.current = false;
      activeRoomRef.current = null;
      activeUidRef.current = null;

      setJoined(false);
      setConnecting(false);
      setMuted(false);
      setIsSpeaking(false);
      setConnectedCount(0);

      if (notifyFirestore && prevRoom && prevUid) {
        await leaveVoicePeer(prevRoom, prevUid);
      }
    },
    [closePeerConnection]
  );

  const getOrCreatePeerConnection = useCallback(
    (remoteUid: string, code: string, user: User): RTCPeerConnection => {
      const existingPc = peerConnsRef.current.get(remoteUid);
      if (existingPc) return existingPc;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnsRef.current.set(remoteUid, pc);

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void sendVoiceSignal(
            code,
            user,
            remoteUid,
            'ice',
            JSON.stringify(event.candidate.toJSON())
          ).catch(() => {});
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (!stream) return;
        let audio = remoteAudiosRef.current.get(remoteUid);
        if (!audio) {
          audio = new Audio();
          audio.autoplay = true;
          remoteAudiosRef.current.set(remoteUid, audio);
        }
        audio.srcObject = stream;
        void audio.play().catch(() => {});
        syncConnectedCount();
      };

      pc.onconnectionstatechange = () => {
        syncConnectedCount();
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeerConnection(remoteUid);
        }
      };

      return pc;
    },
    [closePeerConnection, syncConnectedCount]
  );

  const handleIncomingSignal = useCallback(
    async (signal: VoiceSignal, code: string, user: User) => {
      if (!joinedRef.current) return;
      if (processedSignalsRef.current.has(signal.id)) return;
      processedSignalsRef.current.add(signal.id);

      // Clean up consumed signal immediately to keep subcollection tiny
      void deleteVoiceSignal(code, signal.id);

      try {
        const pc = getOrCreatePeerConnection(signal.fromUid, code, user);

        if (signal.type === 'offer') {
          const offerDesc = JSON.parse(signal.payload) as RTCSessionDescriptionInit;
          await pc.setRemoteDescription(new RTCSessionDescription(offerDesc));

          const queued = pendingIceRef.current.get(signal.fromUid) || [];
          pendingIceRef.current.delete(signal.fromUid);
          for (const ice of queued) {
            await pc.addIceCandidate(new RTCIceCandidate(ice)).catch(() => {});
          }

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await sendVoiceSignal(code, user, signal.fromUid, 'answer', JSON.stringify(answer));
        } else if (signal.type === 'answer') {
          const answerDesc = JSON.parse(signal.payload) as RTCSessionDescriptionInit;
          if (pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(answerDesc));
            const queued = pendingIceRef.current.get(signal.fromUid) || [];
            pendingIceRef.current.delete(signal.fromUid);
            for (const ice of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(ice)).catch(() => {});
            }
          }
        } else if (signal.type === 'ice') {
          const candidate = JSON.parse(signal.payload) as RTCIceCandidateInit;
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          } else {
            const list = pendingIceRef.current.get(signal.fromUid) || [];
            list.push(candidate);
            pendingIceRef.current.set(signal.fromUid, list);
          }
        }
      } catch (err) {
        console.warn('WebRTC voice signal error:', err);
      }
    },
    [getOrCreatePeerConnection]
  );

  // Always subscribe to room voice peers list when inside an online room (so players see who's in voice)
  useEffect(() => {
    if (!isOnline || !roomCode || !authUser) {
      setPeers([]);
      if (joinedRef.current) {
        void teardownAll(true);
      }
      return;
    }

    const unsub = subscribeToVoicePeers(
      roomCode,
      (nextPeers) => setPeers(nextPeers),
      () => {
        // Non-fatal if room hasn't finished syncing yet
      }
    );
    return () => unsub();
  }, [isOnline, roomCode, authUser, teardownAll]);

  // Synchronize WebRTC peer connections with active voice peers whenever we are joined
  useEffect(() => {
    if (!joined || !isOnline || !roomCode || !authUser) return;

    const activeRemoteUids = new Set(
      peers.filter((p) => p.uid !== authUser.uid).map((p) => p.uid)
    );

    // Close connections to peers who left voice
    Array.from(peerConnsRef.current.keys()).forEach((uid) => {
      if (!activeRemoteUids.has(uid)) {
        closePeerConnection(uid);
      }
    });

    // Initiate offers deterministically (lexicographically smaller UID initiates)
    activeRemoteUids.forEach((remoteUid) => {
      if (authUser.uid < remoteUid && !initiatedOffersRef.current.has(remoteUid)) {
        initiatedOffersRef.current.add(remoteUid);
        const pc = getOrCreatePeerConnection(remoteUid, roomCode, authUser);
        void (async () => {
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await sendVoiceSignal(roomCode, authUser, remoteUid, 'offer', JSON.stringify(offer));
          } catch (err) {
            console.warn('WebRTC offer error:', err);
            initiatedOffersRef.current.delete(remoteUid);
          }
        })();
      }
    });
  }, [joined, peers, isOnline, roomCode, authUser, closePeerConnection, getOrCreatePeerConnection]);

  // Clean up on unmount or browser tab close
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (joinedRef.current && activeRoomRef.current && activeUidRef.current) {
        void leaveVoicePeer(activeRoomRef.current, activeUidRef.current);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      void teardownAll(true);
    };
  }, [teardownAll]);

  const joinVoice = useCallback(async () => {
    setError('');
    if (!isOnline || !roomCode || !authUser) {
      setError('Host or join an Online Room to use live multiplayer voice chat.');
      return;
    }
    if (
      typeof RTCPeerConnection === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setError('Live voice chat is not supported in this browser.');
      return;
    }

    setConnecting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      localStreamRef.current = stream;
      activeRoomRef.current = roomCode;
      activeUidRef.current = authUser.uid;
      joinedRef.current = true;
      mutedRef.current = false;

      // Local client-only mic activity meter (no network traffic)
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        audioCtxRef.current = ctx;

        const data = new Uint8Array(analyser.frequencyBinCount);
        let lastCheck = 0;
        const tick = (now: number) => {
          if (!joinedRef.current) return;
          if (now - lastCheck > 120) {
            lastCheck = now;
            if (mutedRef.current) {
              setIsSpeaking(false);
            } else {
              analyser.getByteFrequencyData(data);
              let sum = 0;
              for (let i = 0; i < data.length; i += 1) sum += data[i];
              const avg = sum / data.length;
              setIsSpeaking(avg > 18);
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        // Speaking indicator is optional
      }

      signalUnsubRef.current = subscribeToIncomingVoiceSignals(
        roomCode,
        authUser.uid,
        (sig) => void handleIncomingSignal(sig, roomCode, authUser),
        () => {}
      );

      await joinVoicePeer(roomCode, authUser, {
        playerId: localPlayer?.id ?? 0,
        playerName: localPlayer?.name || authUser.displayName || 'Trader',
        emoji: localPlayer?.token.emoji || '🏛️',
        muted: false,
      });

      setJoined(true);
      setMuted(false);
    } catch (err) {
      await teardownAll(false);
      const msg = err instanceof Error ? err.message : 'Microphone access denied.';
      setError(
        msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('permission')
          ? 'Microphone permission was blocked. Allow mic access to join voice chat.'
          : 'Could not start voice chat. Check your microphone settings.'
      );
    } finally {
      setConnecting(false);
    }
  }, [isOnline, roomCode, authUser, localPlayer, handleIncomingSignal, teardownAll]);

  const leaveVoice = useCallback(async () => {
    setError('');
    await teardownAll(true);
  }, [teardownAll]);

  const toggleMute = useCallback(async () => {
    if (!joinedRef.current || !localStreamRef.current) return;
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    localStreamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setMuted(nextMuted);
    if (nextMuted) setIsSpeaking(false);

    if (roomCode && authUser) {
      try {
        await updateVoicePeerMuted(roomCode, authUser, nextMuted);
      } catch {
        // Non-fatal
      }
    }
  }, [roomCode, authUser]);

  return {
    joined,
    connecting,
    muted,
    isSpeaking,
    peers,
    connectedCount,
    error,
    joinVoice,
    leaveVoice,
    toggleMute,
  };
}
