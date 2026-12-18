import React, { useState, useEffect, useRef } from 'react';
import { Phone, PhoneOff, Video, ShieldCheck, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, getMediaUrl } from '../services/api';
import { ChatCallModal, ActiveCallSession } from './ChatCallModal';
import { startCallRingtone, stopCallRingtone, playCallEndedTone } from '../utils/sound';
import { safeStorage } from '../utils/safeStorage';

interface IncomingCallManagerProps {
  onShowToast?: (message: string, type?: 'success' | 'info' | 'error') => void;
}

export const IncomingCallManager: React.FC<IncomingCallManagerProps> = ({ onShowToast }) => {
  const { user, isAuthenticated } = useAuth();
  const [ringingCall, setRingingCall] = useState<any | null>(null);
  const [answeredCall, setAnsweredCall] = useState<ActiveCallSession | null>(null);
  const declinedCallIdsRef = useRef<Set<string>>(new Set());

  const chatTheme: 'dark' | 'light' =
    safeStorage.getItem('hostel_ease_chat_theme') === 'light' ? 'light' : 'dark';

  // Global Incoming Call Listener (works on ANY page: Dashboard, Listings, Bookings, Messages!)
  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      setRingingCall(null);
      setAnsweredCall(null);
      stopCallRingtone();
      return;
    }

    let cancelled = false;

    const checkIncoming = async () => {
      if (cancelled || answeredCall) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

      try {
        const res = await api.messages.getIncomingCall();
        const incoming = res?.call || null;
        if (cancelled) return;

        if (incoming && !declinedCallIdsRef.current.has(incoming.id)) {
          setRingingCall((prev: any) => (prev?.id === incoming.id ? prev : incoming));
        } else {
          setRingingCall(null);
        }
      } catch {
        // Ignore transient network errors
      }
    };

    checkIncoming();
    const interval = setInterval(checkIncoming, 2000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isAuthenticated, user?.id, answeredCall]);

  // Play incoming ringtone & vibrate phone while ringingCall is visible
  useEffect(() => {
    if (!ringingCall) {
      stopCallRingtone();
      return;
    }

    startCallRingtone();
    let vibrateInterval: ReturnType<typeof setInterval> | null = null;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([400, 200, 400]);
        vibrateInterval = setInterval(() => {
          try {
            navigator.vibrate([400, 200, 400]);
          } catch {}
        }, 2400);
      } catch {}
    }

    return () => {
      stopCallRingtone();
      if (vibrateInterval) clearInterval(vibrateInterval);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(0);
        } catch {}
      }
    };
  }, [ringingCall?.id]);

  const handleDecline = async () => {
    if (!ringingCall) return;
    const callToDecline = ringingCall;
    declinedCallIdsRef.current.add(callToDecline.id);
    setRingingCall(null);
    stopCallRingtone();
    playCallEndedTone();
    try {
      await api.messages.endCall(callToDecline.id, 'DECLINED');
    } catch {}
  };

  const handleAnswer = () => {
    if (!ringingCall) return;
    const incoming = ringingCall;
    declinedCallIdsRef.current.add(incoming.id);
    setRingingCall(null);
    stopCallRingtone();

    setAnsweredCall({
      conversationId: incoming.conversationId,
      peerName: incoming.callerName || 'Hostel Ease User',
      peerAvatar: incoming.callerAvatar ? getMediaUrl(incoming.callerAvatar) : undefined,
      propertyTitle: incoming.propertyTitle || 'Hostel Accommodation',
      callType: incoming.callType === 'VIDEO' ? 'VIDEO' : 'VOICE',
      isOnline: true,
      direction: 'INCOMING',
      callId: incoming.id,
      remoteOffer: incoming.offer
    });
  };

  return (
    <>
      {/* Full-Screen WhatsApp Incoming Call Overlay for Real Agent / Student */}
      {ringingCall && !answeredCall && (
        <div
          data-testid="incoming-call-overlay"
          className="fixed inset-0 z-[95] bg-[#0b141a]/95 backdrop-blur-2xl flex flex-col items-center justify-between text-white px-6 py-10 animate-in fade-in duration-200"
        >
          <div className="text-center space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#00a884]/20 border border-[#00a884]/40 text-[11px] font-bold text-emerald-300">
              <Lock className="w-3 h-3" />
              Incoming Hostel Ease {ringingCall.callType === 'VIDEO' ? 'HD Video Call' : 'Voice Call'}
            </span>
          </div>

          <div className="flex flex-col items-center text-center space-y-5">
            <div className="relative">
              <span className="absolute -inset-5 rounded-full border-2 border-[#00a884]/50 animate-ping" />
              <span className="absolute -inset-9 rounded-full border border-[#00a884]/25 animate-pulse" />
              <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden border-4 border-[#00a884] shadow-2xl bg-gradient-to-br from-[#00a884] to-teal-700 flex items-center justify-center">
                {ringingCall.callerAvatar ? (
                  <img
                    src={getMediaUrl(ringingCall.callerAvatar)}
                    alt={ringingCall.callerName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-4xl font-black text-white">
                    {(ringingCall.callerName || 'H').charAt(0).toUpperCase()}
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-center gap-1.5">
                <h2 className="text-2xl font-black tracking-tight">{ringingCall.callerName}</h2>
                <ShieldCheck className="w-5 h-5 text-[#00a884]" />
              </div>
              {ringingCall.propertyTitle && (
                <p className="text-xs font-bold text-emerald-300">
                  🏢 {ringingCall.propertyTitle}
                </p>
              )}
              <p className="text-xs text-slate-300 animate-pulse pt-1">
                Hostel Ease {ringingCall.callType === 'VIDEO' ? 'Video' : 'Voice'} Call ringing...
              </p>
            </div>
          </div>

          {/* WhatsApp Decline & Answer Buttons */}
          <div className="w-full max-w-xs flex items-center justify-around pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={handleDecline}
                aria-label="Decline Call"
                className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white flex items-center justify-center shadow-2xl shadow-rose-950/60 transition-all cursor-pointer"
              >
                <PhoneOff className="w-7 h-7" />
              </button>
              <span className="text-xs font-bold text-rose-300">Decline</span>
            </div>

            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={handleAnswer}
                aria-label="Answer Call"
                className="w-16 h-16 rounded-full bg-[#00a884] hover:bg-emerald-400 active:scale-95 text-white flex items-center justify-center shadow-2xl shadow-emerald-950/60 animate-bounce transition-all cursor-pointer"
              >
                {ringingCall.callType === 'VIDEO' ? (
                  <Video className="w-7 h-7" />
                ) : (
                  <Phone className="w-7 h-7" />
                )}
              </button>
              <span className="text-xs font-bold text-emerald-300">Answer</span>
            </div>
          </div>
        </div>
      )}

      {/* Active Answered WebRTC Call Session */}
      <ChatCallModal
        callSession={answeredCall}
        chatTheme={chatTheme}
        onEndCall={() => setAnsweredCall(null)}
        onShowToast={onShowToast}
      />
    </>
  );
};
