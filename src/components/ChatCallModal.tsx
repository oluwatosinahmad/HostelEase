import React, { useState, useEffect, useRef } from 'react';
import {
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Minimize2,
  Maximize2,
  ShieldCheck,
  SwitchCamera,
  PhoneCall,
  Lock,
  Wifi
} from 'lucide-react';
import { api } from '../services/api';
import {
  startCallRingtone,
  stopCallRingtone,
  playCallConnectedTone,
  playCallEndedTone
} from '../utils/sound';

export interface ActiveCallSession {
  conversationId: string;
  peerName: string;
  peerAvatar?: string;
  peerPhone?: string;
  propertyTitle?: string;
  callType: 'VOICE' | 'VIDEO';
  isOnline?: boolean;
  /** 'OUTGOING' when placing a call; 'INCOMING' when answering an incoming call */
  direction?: 'OUTGOING' | 'INCOMING';
  /** Existing server call ID when answering an incoming call */
  callId?: string;
  /** Caller's WebRTC SDP offer when answering an incoming call */
  remoteOffer?: RTCSessionDescriptionInit;
}

interface ChatCallModalProps {
  callSession: ActiveCallSession | null;
  chatTheme: 'dark' | 'light';
  onEndCall: (summary: {
    conversationId: string;
    callType: 'VOICE' | 'VIDEO';
    callStatus: 'COMPLETED' | 'MISSED' | 'CANCELLED' | 'DECLINED';
    durationSeconds: number;
    shouldLogMessage?: boolean;
  }) => void;
  onShowToast?: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const RTC_ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ]
};

const RING_TIMEOUT_MS = 45_000;

export const ChatCallModal: React.FC<ChatCallModalProps> = ({
  callSession,
  chatTheme,
  onEndCall,
  onShowToast
}) => {
  const [callState, setCallState] = useState<'CALLING' | 'RINGING' | 'CONNECTING' | 'CONNECTED' | 'ENDED'>('CALLING');
  const [callStatusBanner, setCallStatusBanner] = useState<string>('Connecting...');
  const [callMode, setCallMode] = useState<'VOICE' | 'VIDEO'>('VOICE');
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [isMinimized, setIsMinimized] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [mediaPermissionNote, setMediaPermissionNote] = useState<string | null>(null);
  const [hasLocalVideo, setHasLocalVideo] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [serverPeerPhone, setServerPeerPhone] = useState<string | undefined>(undefined);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const serverCallIdRef = useRef<string | null>(null);
  const pendingIceOutRef = useRef<RTCIceCandidateInit[]>([]);
  const appliedRemoteIceCountRef = useRef<number>(0);
  const remoteDescSetRef = useRef<boolean>(false);
  const finalizedRef = useRef<boolean>(false);

  const elapsedRef = useRef<number>(0);
  const callStateRef = useRef<string>('CALLING');
  const callModeRef = useRef<'VOICE' | 'VIDEO'>('VOICE');

  useEffect(() => {
    elapsedRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  useEffect(() => {
    callModeRef.current = callMode;
  }, [callMode]);

  const cleanupMediaAndRtc = () => {
    stopCallRingtone();
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {}
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    setHasLocalVideo(false);
    setHasRemoteVideo(false);
  };

  const finalizeCallSession = (
    status: 'COMPLETED' | 'MISSED' | 'CANCELLED' | 'DECLINED',
    notifyServerReason?: 'DECLINED' | 'MISSED' | 'CANCELLED' | 'ENDED'
  ) => {
    if (finalizedRef.current || !callSession) return;
    finalizedRef.current = true;

    const cid = serverCallIdRef.current;
    if (cid && notifyServerReason) {
      api.messages.endCall(cid, notifyServerReason).catch(() => {});
    }

    playCallEndedTone();
    cleanupMediaAndRtc();

    onEndCall({
      conversationId: callSession.conversationId,
      callType: callModeRef.current,
      callStatus: status,
      durationSeconds: elapsedRef.current,
      // Only caller logs the call summary message to avoid duplicate call log cards in chat
      shouldLogMessage: (callSession.direction || 'OUTGOING') === 'OUTGOING'
    });
  };

  // Start Real Peer-to-Peer WebRTC Session
  useEffect(() => {
    if (!callSession) {
      cleanupMediaAndRtc();
      return;
    }

    let cancelled = false;
    let pollInterval: ReturnType<typeof setInterval> | null = null;
    let ringTimeout: ReturnType<typeof setTimeout> | null = null;

    finalizedRef.current = false;
    serverCallIdRef.current = callSession.callId || null;
    pendingIceOutRef.current = [];
    appliedRemoteIceCountRef.current = 0;
    remoteDescSetRef.current = false;

    const isOutgoing = (callSession.direction || 'OUTGOING') === 'OUTGOING';
    const wantVideo = callSession.callType === 'VIDEO';

    setCallMode(callSession.callType);
    setIsCameraOff(!wantVideo);
    setIsMuted(false);
    setIsSpeakerOn(true);
    setIsMinimized(false);
    setElapsedSeconds(0);
    setMediaPermissionNote(null);
    setServerPeerPhone(callSession.peerPhone);
    setCallState(isOutgoing ? 'CALLING' : 'CONNECTING');
    setCallStatusBanner(isOutgoing ? `Calling ${callSession.peerName}...` : 'Connecting call...');

    const setupWebRtcCall = async () => {
      // 1. Acquire local mic (+ camera if Video)
      let localStream: MediaStream | null = null;
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          localStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            video: wantVideo ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : false
          });
        } catch {
          if (wantVideo) {
            try {
              localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
              setMediaPermissionNote('Camera unavailable — continuing with HD Voice audio.');
            } catch {
              setMediaPermissionNote('Microphone permission blocked — allow microphone access in browser settings so they can hear you.');
            }
          } else {
            setMediaPermissionNote('Microphone permission blocked — allow microphone access in browser settings so they can hear you.');
          }
        }
      } else {
        setMediaPermissionNote('Browser does not support live microphone access on this connection (HTTPS required).');
      }

      if (cancelled) {
        localStream?.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = localStream;
      const localVideoTracks = localStream?.getVideoTracks() || [];
      setHasLocalVideo(localVideoTracks.length > 0 && localVideoTracks[0].enabled);

      if (localVideoRef.current && localStream && localVideoTracks.length > 0) {
        localVideoRef.current.srcObject = localStream;
        localVideoRef.current.play().catch(() => {});
      }

      // 2. Initialize RTCPeerConnection
      if (typeof RTCPeerConnection === 'undefined') {
        setMediaPermissionNote('WebRTC calling is not supported by this browser.');
        return;
      }

      const pc = new RTCPeerConnection(RTC_ICE_CONFIG);
      pcRef.current = pc;

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      // Add local tracks (or recvonly transceivers if mic was denied so user can still hear the other party!)
      if (localStream) {
        localStream.getTracks().forEach((track) => {
          pc.addTrack(track, localStream!);
        });
      } else {
        pc.addTransceiver('audio', { direction: 'recvonly' });
        if (wantVideo) {
          pc.addTransceiver('video', { direction: 'recvonly' });
        }
      }

      // Play real remote audio & video when peer connects
      pc.ontrack = (event) => {
        const incomingStreams = event.streams && event.streams.length > 0 ? event.streams[0] : null;
        if (incomingStreams) {
          incomingStreams.getTracks().forEach((t) => {
            if (!remoteStream.getTracks().some((existing) => existing.id === t.id)) {
              remoteStream.addTrack(t);
            }
          });
        } else if (event.track) {
          remoteStream.addTrack(event.track);
        }

        if (event.track.kind === 'video') {
          setHasRemoteVideo(true);
        }

        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
          remoteAudioRef.current.play().catch(() => {});
        }
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
          remoteVideoRef.current.play().catch(() => {});
        }
      };

      // Send local ICE candidates to signaling backend
      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        const jsonCand = event.candidate.toJSON ? event.candidate.toJSON() : event.candidate;
        const cid = serverCallIdRef.current;
        if (cid) {
          api.messages.sendCallIceCandidate(cid, jsonCand).catch(() => {});
        } else {
          pendingIceOutRef.current.push(jsonCand);
        }
      };

      pc.onconnectionstatechange = () => {
        if (cancelled || finalizedRef.current) return;
        if (pc.connectionState === 'connected') {
          stopCallRingtone();
          if (callStateRef.current !== 'CONNECTED') {
            playCallConnectedTone();
            setCallState('CONNECTED');
            setCallStatusBanner('Connected');
          }
        } else if (pc.connectionState === 'failed') {
          setMediaPermissionNote('Network firewall blocked direct audio — try Wi-Fi or dial carrier phone.');
        }
      };

      // Helper to apply remote ICE candidates safely
      const applyRemoteIceCandidates = async (candidates: any[]) => {
        if (!remoteDescSetRef.current || !Array.isArray(candidates)) return;
        while (appliedRemoteIceCountRef.current < candidates.length) {
          const nextCand = candidates[appliedRemoteIceCountRef.current++];
          if (nextCand && pcRef.current) {
            try {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(nextCand));
            } catch {}
          }
        }
      };

      try {
        if (isOutgoing) {
          // CALLER FLOW: Create SDP Offer -> POST /api/messages/calls/initiate -> Ring real Agent!
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: wantVideo
          });
          await pc.setLocalDescription(offer);

          const initRes = await api.messages.initiateCall(
            callSession.conversationId,
            callSession.callType,
            { type: offer.type, sdp: offer.sdp }
          );

          if (cancelled) return;
          const serverCall = initRes.call;
          serverCallIdRef.current = serverCall.id;
          if (serverCall.calleePhone) {
            setServerPeerPhone(serverCall.calleePhone);
          }

          // Flush queued local ICE candidates now that we have callId
          for (const cand of pendingIceOutRef.current) {
            api.messages.sendCallIceCandidate(serverCall.id, cand).catch(() => {});
          }
          pendingIceOutRef.current = [];

          setCallState('RINGING');
          setCallStatusBanner(`Ringing ${serverCall.calleeName || callSession.peerName}...`);
          startCallRingtone();

          // Real 45-second ring timeout if Agent doesn't answer
          ringTimeout = setTimeout(() => {
            if (!cancelled && !finalizedRef.current && callStateRef.current !== 'CONNECTED') {
              onShowToast?.(`${callSession.peerName} didn't answer right now.`, 'info');
              finalizeCallSession('MISSED', 'MISSED');
            }
          }, RING_TIMEOUT_MS);
        } else {
          // CALLEE FLOW (Real Agent Answering): Set Offer -> Create Answer -> POST /answer!
          if (!callSession.callId || !callSession.remoteOffer) {
            throw new Error('Missing incoming call offer details.');
          }
          await pc.setRemoteDescription(new RTCSessionDescription(callSession.remoteOffer));
          remoteDescSetRef.current = true;

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);

          const ansRes = await api.messages.answerCall(callSession.callId, {
            type: answer.type,
            sdp: answer.sdp
          });

          if (cancelled) return;

          // Flush queued local ICE candidates
          for (const cand of pendingIceOutRef.current) {
            api.messages.sendCallIceCandidate(callSession.callId, cand).catch(() => {});
          }
          pendingIceOutRef.current = [];

          // Apply caller's ICE candidates already stored on server
          if (ansRes.call?.callerIceCandidates) {
            await applyRemoteIceCandidates(ansRes.call.callerIceCandidates);
          }

          playCallConnectedTone();
          setCallState('CONNECTED');
          setCallStatusBanner('Connected');
        }
      } catch (err: any) {
        if (!cancelled) {
          onShowToast?.(err?.message || 'Unable to place call right now.', 'error');
          finalizeCallSession('CANCELLED', 'CANCELLED');
        }
        return;
      }

      // 3. Poll signaling state every 1.2s for Answer, ICE candidates, Decline, or Remote Hangup
      pollInterval = setInterval(async () => {
        const cid = serverCallIdRef.current;
        if (!cid || cancelled || finalizedRef.current) return;
        try {
          const { call } = await api.messages.getCallState(cid);
          if (!call || cancelled || finalizedRef.current) return;

          if (isOutgoing) {
            if (call.status === 'ACTIVE' && call.answer && !remoteDescSetRef.current && pcRef.current) {
              stopCallRingtone();
              if (ringTimeout) clearTimeout(ringTimeout);
              await pcRef.current.setRemoteDescription(new RTCSessionDescription(call.answer));
              remoteDescSetRef.current = true;
              playCallConnectedTone();
              setCallState('CONNECTED');
              setCallStatusBanner('Connected');
            }
            if (call.calleeIceCandidates?.length) {
              await applyRemoteIceCandidates(call.calleeIceCandidates);
            }
          } else {
            if (call.callerIceCandidates?.length) {
              await applyRemoteIceCandidates(call.callerIceCandidates);
            }
          }

          if (call.status === 'DECLINED') {
            onShowToast?.(`${callSession.peerName} declined the call.`, 'info');
            finalizeCallSession('DECLINED');
          } else if (call.status === 'MISSED') {
            onShowToast?.(`No answer from ${callSession.peerName}.`, 'info');
            finalizeCallSession('MISSED');
          } else if (call.status === 'ENDED') {
            onShowToast?.('Call ended', 'info');
            finalizeCallSession(elapsedRef.current > 0 ? 'COMPLETED' : 'CANCELLED');
          }
        } catch {
          // Retry on next poll tick
        }
      }, 1200);
    };

    setupWebRtcCall();

    return () => {
      cancelled = true;
      if (pollInterval) clearInterval(pollInterval);
      if (ringTimeout) clearTimeout(ringTimeout);
      if (!finalizedRef.current && serverCallIdRef.current) {
        api.messages.endCall(serverCallIdRef.current, 'ENDED').catch(() => {});
      }
      cleanupMediaAndRtc();
    };
  }, [callSession?.conversationId, callSession?.callType, callSession?.callId, callSession?.direction]);

  // Re-attach video elements when toggling minimized state
  useEffect(() => {
    if (!isMinimized) {
      if (localVideoRef.current && localStreamRef.current && hasLocalVideo && !isCameraOff) {
        localVideoRef.current.srcObject = localStreamRef.current;
        localVideoRef.current.play().catch(() => {});
      }
      if (remoteVideoRef.current && remoteStreamRef.current && hasRemoteVideo) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
        remoteVideoRef.current.play().catch(() => {});
      }
    }
  }, [isMinimized, hasLocalVideo, hasRemoteVideo, isCameraOff]);

  // Live Call Timer strictly when CONNECTED with real peer
  useEffect(() => {
    if (!callSession || callState !== 'CONNECTED') return;
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [callSession, callState]);

  if (!callSession) return null;

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !next;
      });
    }
  };

  const handleToggleSpeaker = () => {
    const next = !isSpeakerOn;
    setIsSpeakerOn(next);
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = !next;
    }
  };

  const handleToggleCamera = () => {
    const nextOff = !isCameraOff;
    setIsCameraOff(nextOff);
    if (localStreamRef.current) {
      const videoTracks = localStreamRef.current.getVideoTracks();
      if (videoTracks.length > 0) {
        videoTracks.forEach((t) => {
          t.enabled = !nextOff;
        });
        setHasLocalVideo(!nextOff);
      } else {
        onShowToast?.('Start a Video Call to stream live camera video.', 'info');
      }
    }
  };

  const handleFlipCamera = async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    if (!navigator.mediaDevices?.getUserMedia || !pcRef.current) return;
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing }
      });
      const newVideoTrack = newStream.getVideoTracks()[0];
      if (newVideoTrack) {
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(newVideoTrack);
        }
        localStreamRef.current?.getVideoTracks().forEach((t) => t.stop());
        if (localStreamRef.current) {
          localStreamRef.current.getVideoTracks().forEach((t) => localStreamRef.current?.removeTrack(t));
          localStreamRef.current.addTrack(newVideoTrack);
        }
        if (localVideoRef.current && localStreamRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
        }
      }
    } catch {
      onShowToast?.('Unable to switch camera on this device.', 'info');
    }
  };

  const handleHangUp = () => {
    const wasConnected = callStateRef.current === 'CONNECTED';
    finalizeCallSession(
      wasConnected ? 'COMPLETED' : 'CANCELLED',
      wasConnected ? 'ENDED' : 'CANCELLED'
    );
  };

  const statusText =
    callState === 'CONNECTED'
      ? formatDuration(elapsedSeconds)
      : callStatusBanner;

  const effectivePeerPhone = serverPeerPhone || callSession.peerPhone;

  // Always keep hidden remote audio element mounted even when minimized!
  const remoteAudioElement = (
    <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
  );

  // Floating Minimized Call Pill
  if (isMinimized) {
    return (
      <>
        {remoteAudioElement}
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[90] w-[calc(100%-1.5rem)] max-w-md animate-in slide-in-from-top-4">
          <div
            onClick={() => setIsMinimized(false)}
            className="bg-[#00a884] hover:bg-emerald-500 text-white rounded-2xl px-4 py-2.5 shadow-2xl border border-emerald-300/40 flex items-center justify-between gap-3 cursor-pointer transition-all"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-black truncate">{callSession.peerName}</p>
                <p className="text-[10px] text-emerald-50 font-bold flex items-center gap-1.5">
                  <span>{callMode === 'VIDEO' ? 'HD Video' : 'Voice Call'}</span>
                  <span>•</span>
                  <span className="font-mono">{statusText}</span>
                  <span>• Tap to expand</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={handleToggleMute}
                className={`p-2 rounded-full transition-colors cursor-pointer ${
                  isMuted ? 'bg-white text-rose-600' : 'bg-black/20 text-white hover:bg-black/30'
                }`}
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setIsMinimized(false)}
                className="p-2 rounded-full bg-black/20 text-white hover:bg-black/30 transition-colors cursor-pointer"
                title="Expand call"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleHangUp}
                className="p-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer"
                title="End call"
              >
                <PhoneOff className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="fixed inset-0 z-[90] bg-[#0b141a]/98 backdrop-blur-2xl flex flex-col items-center justify-between text-white overflow-hidden animate-in fade-in duration-200">
      {remoteAudioElement}

      {/* Ambient Glow */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div
          className={`absolute -top-32 left-1/2 -translate-x-1/2 w-[540px] h-[540px] rounded-full blur-[120px] opacity-30 ${
            callState === 'CONNECTED' ? 'bg-[#00a884]' : 'bg-teal-500'
          }`}
        />
        <div className="absolute bottom-0 inset-x-0 h-56 bg-gradient-to-t from-black/80 to-transparent" />
      </div>

      {/* Fullscreen Remote Peer Video (in HD Video Call once peer connects!) */}
      {callMode === 'VIDEO' && hasRemoteVideo && (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}

      {/* Local Self-View Video (Full-screen while ringing, corner PiP once remote video connects!) */}
      {callMode === 'VIDEO' && hasLocalVideo && !isCameraOff && (
        <video
          ref={localVideoRef}
          autoPlay
          playsInline
          muted
          className={
            hasRemoteVideo
              ? `absolute top-20 right-4 z-20 w-28 h-40 sm:w-36 sm:h-52 rounded-2xl object-cover border-2 border-white/40 shadow-2xl ${
                  facingMode === 'user' ? 'scale-x-[-1]' : ''
                }`
              : `absolute inset-0 w-full h-full object-cover opacity-75 ${
                  facingMode === 'user' ? 'scale-x-[-1]' : ''
                }`
          }
        />
      )}

      {/* Top Bar */}
      <div className="relative z-10 w-full max-w-2xl px-4 sm:px-6 pt-5 pb-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setIsMinimized(true)}
          className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md text-white transition-colors cursor-pointer"
          title="Minimize call to keep chatting"
          aria-label="Minimize call"
        >
          <Minimize2 className="w-5 h-5" />
        </button>

        <div className="flex flex-col items-center text-center">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/40 border border-white/10 backdrop-blur-md text-[10px] font-bold text-emerald-300 tracking-wide">
            <Lock className="w-3 h-3" />
            End-to-end encrypted Hostel Ease Call
          </span>
        </div>

        {callMode === 'VIDEO' && hasLocalVideo && !isCameraOff ? (
          <button
            type="button"
            onClick={handleFlipCamera}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md text-white transition-colors cursor-pointer"
            title="Switch front/back camera"
            aria-label="Switch camera"
          >
            <SwitchCamera className="w-5 h-5" />
          </button>
        ) : (
          <div className="w-10" />
        )}
      </div>

      {/* Center Caller / Callee Identity */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center space-y-5 w-full max-w-md">
        {!(callMode === 'VIDEO' && hasRemoteVideo) && (
          <div className="relative">
            <span
              className={`absolute -inset-4 rounded-full border-2 ${
                callState === 'CONNECTED'
                  ? 'border-[#00a884]/50 animate-ping'
                  : 'border-teal-400/50 animate-pulse'
              }`}
            />
            <span
              className={`absolute -inset-8 rounded-full border ${
                callState === 'CONNECTED' ? 'border-[#00a884]/25' : 'border-teal-500/20'
              }`}
            />

            <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden border-4 border-[#00a884]/80 shadow-2xl bg-gradient-to-br from-[#00a884] to-teal-800 flex items-center justify-center">
              {callSession.peerAvatar ? (
                <img
                  src={callSession.peerAvatar}
                  alt={callSession.peerName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-4xl font-black text-white">
                  {callSession.peerName.charAt(0).toUpperCase()}
                </span>
              )}
            </div>
          </div>
        )}

        <div className="space-y-1.5 bg-black/35 backdrop-blur-md px-5 py-3 rounded-3xl border border-white/10">
          <div className="flex items-center justify-center gap-1.5">
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              {callSession.peerName}
            </h2>
            <ShieldCheck className="w-5 h-5 text-[#00a884] shrink-0" />
          </div>

          {callSession.propertyTitle && (
            <p className="text-xs text-slate-200 font-semibold truncate max-w-[260px] mx-auto">
              🏢 {callSession.propertyTitle}
            </p>
          )}

          <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black ${
                callState === 'CONNECTED'
                  ? 'bg-[#00a884]/25 text-emerald-300 border border-[#00a884]/40 font-mono'
                  : 'bg-white/10 text-slate-100'
              }`}
            >
              <Wifi className="w-3.5 h-3.5" />
              {statusText}
            </span>
            {isMuted && (
              <span className="px-2.5 py-1 rounded-full bg-rose-500/25 text-rose-300 border border-rose-400/30 text-[10px] font-black uppercase">
                Muted
              </span>
            )}
          </div>
        </div>

        {/* Live Voice Equalizer when genuinely CONNECTED */}
        {callState === 'CONNECTED' && !isMuted && !(callMode === 'VIDEO' && hasRemoteVideo) && (
          <div className="flex items-end justify-center gap-1.5 h-8">
            {[35, 70, 100, 55, 85, 45, 90, 60, 40].map((height, idx) => (
              <span
                key={idx}
                style={{ height: `${height}%`, animationDelay: `${idx * 90}ms` }}
                className="w-1.5 rounded-full bg-[#00a884] animate-pulse"
              />
            ))}
          </div>
        )}

        {callState === 'RINGING' && (
          <p className="text-[11px] text-slate-300 max-w-xs">
            Waiting for <strong className="text-white">{callSession.peerName}</strong> to answer on Hostel Ease...
          </p>
        )}

        {mediaPermissionNote && (
          <p className="text-[11px] text-amber-200 bg-amber-950/70 border border-amber-500/30 px-3.5 py-2 rounded-2xl max-w-xs">
            {mediaPermissionNote}
          </p>
        )}

        {/* Carrier Phone Fallback if Agent is currently offline */}
        {effectivePeerPhone && callState !== 'CONNECTED' && (
          <a
            href={`tel:${effectivePeerPhone.replace(/\s+/g, '')}`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold text-emerald-200 transition-colors"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>Call Phone Line ({effectivePeerPhone})</span>
          </a>
        )}
      </div>

      {/* Bottom WhatsApp Call Controls Dock */}
      <div className="relative z-10 w-full max-w-md px-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div
          className={`rounded-[2rem] px-4 py-4 flex items-center justify-around shadow-2xl border backdrop-blur-xl ${
            chatTheme === 'light'
              ? 'bg-slate-900/85 border-white/15'
              : 'bg-[#1f2c34]/95 border-white/10'
          }`}
        >
          <button
            type="button"
            onClick={handleToggleSpeaker}
            className={`p-3.5 rounded-full flex items-center justify-center transition-all cursor-pointer ${
              isSpeakerOn
                ? 'bg-white text-slate-900 shadow-lg'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
            title={isSpeakerOn ? 'Speaker On' : 'Muted Audio Output'}
            aria-label="Toggle Speaker"
          >
            {isSpeakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={handleToggleCamera}
            className={`p-3.5 rounded-full flex items-center justify-center transition-all cursor-pointer ${
              callMode === 'VIDEO' && !isCameraOff
                ? 'bg-white text-slate-900 shadow-lg'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
            title={callMode === 'VIDEO' && !isCameraOff ? 'Turn camera off' : 'Camera off'}
            aria-label="Toggle Video"
          >
            {callMode === 'VIDEO' && !isCameraOff ? (
              <Video className="w-5 h-5" />
            ) : (
              <VideoOff className="w-5 h-5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            className={`p-3.5 rounded-full flex items-center justify-center transition-all cursor-pointer ${
              isMuted
                ? 'bg-white text-rose-600 shadow-lg'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
            title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            aria-label="Toggle Mute"
          >
            {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={handleHangUp}
            className="p-4 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white shadow-xl shadow-rose-950/60 transition-all cursor-pointer"
            title="End Call"
            aria-label="End Call"
          >
            <PhoneOff className="w-6 h-6" />
          </button>
        </div>
      </div>
    </div>
  );
};
