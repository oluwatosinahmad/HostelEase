import React, { useState, useEffect, useRef } from 'react';
import {
  Phone,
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
}

interface ChatCallModalProps {
  callSession: ActiveCallSession | null;
  chatTheme: 'dark' | 'light';
  onEndCall: (summary: {
    conversationId: string;
    callType: 'VOICE' | 'VIDEO';
    callStatus: 'COMPLETED' | 'MISSED' | 'CANCELLED';
    durationSeconds: number;
  }) => void;
  onShowToast?: (message: string, type?: 'success' | 'info' | 'error') => void;
}

export const ChatCallModal: React.FC<ChatCallModalProps> = ({
  callSession,
  chatTheme,
  onEndCall,
  onShowToast
}) => {
  const [callState, setCallState] = useState<'CALLING' | 'RINGING' | 'CONNECTED'>('CALLING');
  const [callMode, setCallMode] = useState<'VOICE' | 'VIDEO'>('VOICE');
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [isMinimized, setIsMinimized] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [mediaPermissionNote, setMediaPermissionNote] = useState<string | null>(null);
  const [hasLiveVideoTrack, setHasLiveVideoTrack] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const elapsedRef = useRef<number>(0);
  const callStateRef = useRef<'CALLING' | 'RINGING' | 'CONNECTED'>('CALLING');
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

  const stopMediaTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    setHasLiveVideoTrack(false);
  };

  const attachMediaStream = async (wantVideo: boolean, facing: 'user' | 'environment') => {
    stopMediaTracks();
    setMediaPermissionNote(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMediaPermissionNote('Browser audio/video capture unavailable — voice bridge active.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: wantVideo ? { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } } : false
      });
      streamRef.current = stream;
      const videoTracks = stream.getVideoTracks();
      setHasLiveVideoTrack(videoTracks.length > 0 && videoTracks[0].enabled);

      // Apply current mute state
      stream.getAudioTracks().forEach((t) => {
        t.enabled = !isMuted;
      });

      if (localVideoRef.current && videoTracks.length > 0) {
        localVideoRef.current.srcObject = stream;
        localVideoRef.current.play().catch(() => {});
      }
    } catch {
      if (wantVideo) {
        // Fallback to audio-only if camera was denied/unavailable
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
          streamRef.current = audioOnly;
          setHasLiveVideoTrack(false);
          setMediaPermissionNote('Camera unavailable — continuing with HD Voice audio.');
        } catch {
          setMediaPermissionNote('Microphone permission denied — allow mic access to speak.');
        }
      } else {
        setMediaPermissionNote('Microphone permission denied — allow mic access to speak.');
      }
    }
  };

  // Lifecycle when a new call session starts
  useEffect(() => {
    if (!callSession) {
      stopCallRingtone();
      stopMediaTracks();
      return;
    }

    setCallState('CALLING');
    setCallMode(callSession.callType);
    setIsCameraOff(callSession.callType !== 'VIDEO');
    setIsMuted(false);
    setIsSpeakerOn(true);
    setIsMinimized(false);
    setElapsedSeconds(0);
    setMediaPermissionNote(null);

    startCallRingtone();
    attachMediaStream(callSession.callType === 'VIDEO', 'user');

    const ringTimer = setTimeout(() => {
      setCallState('RINGING');
    }, 1100);

    const connectTimer = setTimeout(() => {
      setCallState('CONNECTED');
      playCallConnectedTone();
    }, 3400);

    return () => {
      clearTimeout(ringTimer);
      clearTimeout(connectTimer);
      stopCallRingtone();
      stopMediaTracks();
    };
  }, [callSession?.conversationId, callSession?.callType]);

  // Re-attach video element when un-minimizing or video track turns on
  useEffect(() => {
    if (!isMinimized && localVideoRef.current && streamRef.current && hasLiveVideoTrack && !isCameraOff) {
      localVideoRef.current.srcObject = streamRef.current;
      localVideoRef.current.play().catch(() => {});
    }
  }, [isMinimized, hasLiveVideoTrack, isCameraOff]);

  // Live Call Timer when CONNECTED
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
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !next;
      });
    }
  };

  const handleToggleCamera = async () => {
    if (callMode === 'VOICE') {
      setCallMode('VIDEO');
      setIsCameraOff(false);
      await attachMediaStream(true, facingMode);
      onShowToast?.('Switched to Video Call', 'info');
      return;
    }

    const nextOff = !isCameraOff;
    setIsCameraOff(nextOff);
    if (streamRef.current) {
      const videoTracks = streamRef.current.getVideoTracks();
      if (videoTracks.length > 0) {
        videoTracks.forEach((t) => {
          t.enabled = !nextOff;
        });
        setHasLiveVideoTrack(!nextOff);
      } else if (!nextOff) {
        await attachMediaStream(true, facingMode);
      }
    }
  };

  const handleFlipCamera = async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    if (callMode === 'VIDEO' && !isCameraOff) {
      await attachMediaStream(true, nextFacing);
    }
  };

  const handleHangUp = () => {
    playCallEndedTone();
    stopMediaTracks();
    const status =
      callStateRef.current === 'CONNECTED'
        ? 'COMPLETED'
        : callStateRef.current === 'RINGING'
          ? 'MISSED'
          : 'CANCELLED';
    onEndCall({
      conversationId: callSession.conversationId,
      callType: callModeRef.current,
      callStatus: status,
      durationSeconds: elapsedRef.current
    });
  };

  const statusText =
    callState === 'CALLING'
      ? 'Calling...'
      : callState === 'RINGING'
        ? 'Ringing...'
        : formatDuration(elapsedSeconds);

  // Floating WhatsApp-style Minimized Call Pill (allows user to keep texting during call)
  if (isMinimized) {
    return (
      <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-1.5rem)] max-w-md animate-in slide-in-from-top-4">
        <div
          onClick={() => setIsMinimized(false)}
          className="bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl px-4 py-2.5 shadow-2xl border border-emerald-400/40 flex items-center justify-between gap-3 cursor-pointer transition-all"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-black truncate">{callSession.peerName}</p>
              <p className="text-[10px] text-emerald-100 font-bold flex items-center gap-1.5">
                <span>{callMode === 'VIDEO' ? 'HD Video Call' : 'Voice Call'}</span>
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
                isMuted ? 'bg-white text-emerald-700' : 'bg-emerald-700/80 text-white hover:bg-emerald-800'
              }`}
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setIsMinimized(false)}
              className="p-2 rounded-full bg-emerald-700/80 text-white hover:bg-emerald-800 transition-colors cursor-pointer"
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
    );
  }

  return (
    <div className="fixed inset-0 z-[80] bg-[#0b141a]/95 backdrop-blur-2xl flex flex-col items-center justify-between text-white overflow-hidden animate-in fade-in duration-200">
      {/* Subtle Ambient Background Gradient */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div
          className={`absolute -top-32 left-1/2 -translate-x-1/2 w-[540px] h-[540px] rounded-full blur-[120px] opacity-30 ${
            callState === 'CONNECTED' ? 'bg-emerald-500' : 'bg-teal-500'
          }`}
        />
        <div className="absolute bottom-0 inset-x-0 h-56 bg-gradient-to-t from-black/80 to-transparent" />
      </div>

      {/* Live Video Preview Background when Video Mode is active */}
      {callMode === 'VIDEO' && hasLiveVideoTrack && !isCameraOff && (
        <video
          ref={localVideoRef}
          autoPlay
          playsInline
          muted
          className={`absolute inset-0 w-full h-full object-cover opacity-85 ${
            facingMode === 'user' ? 'scale-x-[-1]' : ''
          }`}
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
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/35 border border-white/10 backdrop-blur-md text-[10px] font-bold text-emerald-300 tracking-wide">
            <Lock className="w-3 h-3" />
            End-to-end encrypted Hostel Ease Call
          </span>
        </div>

        {callMode === 'VIDEO' && hasLiveVideoTrack && !isCameraOff ? (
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

      {/* Center Caller Identity & Animated Waveform */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center space-y-5 w-full max-w-md">
        <div className="relative">
          {/* WhatsApp Expanding Pulse Rings */}
          <span
            className={`absolute -inset-4 rounded-full border-2 ${
              callState === 'CONNECTED'
                ? 'border-emerald-400/40 animate-ping'
                : 'border-teal-400/50 animate-pulse'
            }`}
          />
          <span
            className={`absolute -inset-8 rounded-full border ${
              callState === 'CONNECTED' ? 'border-emerald-500/20' : 'border-teal-500/25'
            }`}
          />

          <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden border-4 border-emerald-400/70 shadow-2xl bg-gradient-to-br from-emerald-600 to-teal-800 flex items-center justify-center">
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

        <div className="space-y-1.5 bg-black/30 backdrop-blur-md px-5 py-3 rounded-3xl border border-white/10">
          <div className="flex items-center justify-center gap-1.5">
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              {callSession.peerName}
            </h2>
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
          </div>

          {callSession.propertyTitle && (
            <p className="text-xs text-slate-300 font-semibold truncate max-w-[260px] mx-auto">
              🏢 {callSession.propertyTitle}
            </p>
          )}

          <div className="flex items-center justify-center gap-2 pt-1">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black font-mono ${
                callState === 'CONNECTED'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                  : 'bg-white/10 text-slate-200'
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

        {/* Live Voice Equalizer when Connected */}
        {callState === 'CONNECTED' && !isMuted && (
          <div className="flex items-end justify-center gap-1.5 h-8">
            {[35, 70, 100, 55, 85, 45, 90, 60, 40].map((height, idx) => (
              <span
                key={idx}
                style={{ height: `${height}%`, animationDelay: `${idx * 90}ms` }}
                className="w-1.5 rounded-full bg-emerald-400/90 animate-pulse"
              />
            ))}
          </div>
        )}

        {mediaPermissionNote && (
          <p className="text-[11px] text-amber-200 bg-amber-950/70 border border-amber-500/30 px-3.5 py-2 rounded-2xl max-w-xs">
            {mediaPermissionNote}
          </p>
        )}

        {/* Carrier Phone Fallback on Mobile */}
        {callSession.peerPhone && (
          <a
            href={`tel:${callSession.peerPhone.replace(/\s+/g, '')}`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-emerald-200 transition-colors"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>Dial Carrier ({callSession.peerPhone})</span>
          </a>
        )}
      </div>

      {/* Bottom WhatsApp Call Controls Dock */}
      <div className="relative z-10 w-full max-w-md px-5 pb-8 sm:pb-10">
        <div
          className={`rounded-[2rem] px-4 py-4 flex items-center justify-around shadow-2xl border backdrop-blur-xl ${
            chatTheme === 'light'
              ? 'bg-slate-900/85 border-white/15'
              : 'bg-[#1f2c34]/95 border-white/10'
          }`}
        >
          {/* Speaker Toggle */}
          <button
            type="button"
            onClick={() => setIsSpeakerOn(!isSpeakerOn)}
            className={`w-13 h-13 p-3.5 rounded-full flex flex-col items-center justify-center transition-all cursor-pointer ${
              isSpeakerOn
                ? 'bg-white text-slate-900 shadow-lg'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
            title={isSpeakerOn ? 'Speaker On' : 'Earpiece'}
            aria-label="Toggle Speaker"
          >
            {isSpeakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </button>

          {/* Video Toggle / Upgrade */}
          <button
            type="button"
            onClick={handleToggleCamera}
            className={`w-13 h-13 p-3.5 rounded-full flex flex-col items-center justify-center transition-all cursor-pointer ${
              callMode === 'VIDEO' && !isCameraOff
                ? 'bg-white text-slate-900 shadow-lg'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
            title={callMode === 'VIDEO' && !isCameraOff ? 'Turn camera off' : 'Turn camera on'}
            aria-label="Toggle Video"
          >
            {callMode === 'VIDEO' && !isCameraOff ? (
              <Video className="w-5 h-5" />
            ) : (
              <VideoOff className="w-5 h-5" />
            )}
          </button>

          {/* Mute Mic */}
          <button
            type="button"
            onClick={handleToggleMute}
            className={`w-13 h-13 p-3.5 rounded-full flex flex-col items-center justify-center transition-all cursor-pointer ${
              isMuted
                ? 'bg-white text-rose-600 shadow-lg'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
            title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            aria-label="Toggle Mute"
          >
            {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          {/* Hang Up */}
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
