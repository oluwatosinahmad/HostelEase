import React, { useState } from 'react';
import {
  X,
  Phone,
  Video,
  Search,
  Calendar,
  ShieldCheck,
  MapPin,
  Star,
  Bell,
  BellOff,
  Pin,
  Trash2,
  Flag,
  Sun,
  Moon,
  Image as ImageIcon,
  FileText,
  Mic,
  Key,
  Palette,
  Building2,
  Eye,
  Lock
} from 'lucide-react';
import { ConversationDetail, MessageItem } from '../types/hostelEase';
import { getMediaUrl } from '../services/api';
import { formatNaira, formatDistance } from '../utils/formatters';

export type ChatWallpaperStyle = 'doodle' | 'emerald' | 'minimal' | 'midnight';

interface ChatInfoDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  detail: ConversationDetail;
  isStudent: boolean;
  otherName: string;
  otherAvatar: string;
  otherPhone?: string;
  isOnline: boolean;
  presenceText: string;
  chatTheme: 'dark' | 'light';
  onToggleChatTheme: () => void;
  wallpaper: ChatWallpaperStyle;
  onChangeWallpaper: (wp: ChatWallpaperStyle) => void;
  isPinned: boolean;
  onTogglePin: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  starredMessageIds: string[];
  onToggleStarMessage: (msgId: string) => void;
  onStartVoiceCall: () => void;
  onStartVideoCall: () => void;
  onOpenSearch: () => void;
  onOpenBookTour: () => void;
  onOpenInspectionAudit: () => void;
  onPreviewImage: (url: string, caption?: string) => void;
  onViewOnMap?: (address: string) => void;
  onSelectProperty?: (propertyId: string) => void;
  onClearChat: () => void;
  onDeleteConversation: () => void;
  onReportUser: () => void;
}

export const ChatInfoDrawer: React.FC<ChatInfoDrawerProps> = ({
  isOpen,
  onClose,
  detail,
  isStudent,
  otherName,
  otherAvatar,
  otherPhone,
  isOnline,
  presenceText,
  chatTheme,
  onToggleChatTheme,
  wallpaper,
  onChangeWallpaper,
  isPinned,
  onTogglePin,
  isMuted,
  onToggleMute,
  starredMessageIds,
  onToggleStarMessage,
  onStartVoiceCall,
  onStartVideoCall,
  onOpenSearch,
  onOpenBookTour,
  onOpenInspectionAudit,
  onPreviewImage,
  onViewOnMap,
  onSelectProperty,
  onClearChat,
  onDeleteConversation,
  onReportUser
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'media' | 'starred'>('overview');

  if (!isOpen) return null;

  const isDark = chatTheme === 'dark';
  const property = detail.conversation?.property;
  const messages: MessageItem[] = detail.messages || [];

  const mediaImages = messages.filter(
    (m) => m.messageType === 'IMAGE' || Boolean(m.metadata?.imageUrl)
  );
  const voiceNotes = messages.filter(
    (m) => m.messageType === 'AUDIO' || Boolean(m.metadata?.audioDuration)
  );
  const docsAndPasses = messages.filter(
    (m) =>
      m.messageType === 'DOCUMENT' ||
      m.messageType === 'SNAP_PASSCODE' ||
      Boolean(m.metadata?.passcode) ||
      Boolean(m.metadata?.documentName)
  );
  const starredMessages = messages.filter((m) => starredMessageIds.includes(m.id));

  const surfaceBg = isDark ? 'bg-[#111b21] text-[#e9edef]' : 'bg-[#f0f2f5] text-[#111b21]';
  const cardBg = isDark
    ? 'bg-[#202c33] border-[#2a3942]'
    : 'bg-white border-slate-200/90 shadow-xs';
  const mutedText = isDark ? 'text-[#8696a0]' : 'text-slate-500';

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/60 backdrop-blur-xs flex justify-end animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:w-[400px] max-w-full h-full flex flex-col border-l shadow-2xl overflow-hidden animate-in slide-in-from-right duration-200 ${surfaceBg} ${
          isDark ? 'border-[#2a3942]' : 'border-slate-200'
        }`}
      >
        {/* Top Sticky Header */}
        <div
          className={`px-4 py-3.5 flex items-center justify-between border-b shrink-0 ${
            isDark ? 'bg-[#202c33] border-[#2a3942]' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className={`p-2 rounded-full transition-colors cursor-pointer ${
                isDark ? 'hover:bg-[#2a3942] text-[#aebac1]' : 'hover:bg-slate-100 text-slate-600'
              }`}
              aria-label="Close contact info"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-sm font-black tracking-tight">Contact & Hostel Info</h3>
          </div>

          <button
            type="button"
            onClick={onToggleChatTheme}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
              isDark
                ? 'bg-[#2a3942] border-[#374650] text-amber-300 hover:bg-[#374650]'
                : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
            }`}
            title="Switch Chat Light / Dark Mode"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{isDark ? 'Light' : 'Dark'}</span>
          </button>
        </div>

        {/* Sub-Navigation Pills */}
        <div
          className={`px-3 py-2 flex items-center gap-1.5 border-b shrink-0 ${
            isDark ? 'bg-[#111b21] border-[#2a3942]' : 'bg-white/90 border-slate-200'
          }`}
        >
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'media', label: `Media (${mediaImages.length + docsAndPasses.length + voiceNotes.length})` },
            { id: 'starred', label: `Starred (${starredMessages.length})` }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex-1 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : isDark
                    ? 'bg-[#202c33] text-[#8696a0] hover:text-white'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {activeTab === 'overview' && (
            <>
              {/* Profile Hero Card */}
              <div className={`rounded-3xl p-5 border text-center space-y-3 ${cardBg}`}>
                <div className="relative w-24 h-24 mx-auto">
                  {otherAvatar ? (
                    <img
                      src={otherAvatar}
                      alt={otherName}
                      onClick={() => onPreviewImage(otherAvatar, otherName)}
                      className="w-full h-full rounded-full object-cover border-4 border-emerald-500/40 shadow-lg cursor-pointer hover:scale-105 transition-transform"
                    />
                  ) : (
                    <div className="w-full h-full rounded-full bg-gradient-to-br from-emerald-500 to-teal-700 text-white flex items-center justify-center text-3xl font-black shadow-lg">
                      {otherName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span
                    className={`absolute bottom-1 right-1 w-4 h-4 rounded-full border-2 ${
                      isDark ? 'border-[#202c33]' : 'border-white'
                    } ${isOnline ? 'bg-emerald-400' : 'bg-slate-400'}`}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-center gap-1.5">
                    <h4 className="text-base font-black">{otherName}</h4>
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  </div>
                  <p className={`text-xs font-semibold ${isOnline ? 'text-emerald-500' : mutedText}`}>
                    {presenceText}
                  </p>
                  {otherPhone && (
                    <p className={`text-xs font-mono mt-1 ${mutedText}`}>{otherPhone}</p>
                  )}
                </div>

                {/* WhatsApp 4-Button Quick Action Row */}
                <div className="grid grid-cols-4 gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onStartVoiceCall();
                    }}
                    className={`p-2.5 rounded-2xl flex flex-col items-center gap-1 transition-all cursor-pointer border ${
                      isDark
                        ? 'bg-[#111b21] border-[#2a3942] hover:border-emerald-500/50 text-emerald-400'
                        : 'bg-emerald-50/70 border-emerald-200/70 hover:bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    <Phone className="w-4 h-4" />
                    <span className="text-[10px] font-black">Audio</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onStartVideoCall();
                    }}
                    className={`p-2.5 rounded-2xl flex flex-col items-center gap-1 transition-all cursor-pointer border ${
                      isDark
                        ? 'bg-[#111b21] border-[#2a3942] hover:border-emerald-500/50 text-emerald-400'
                        : 'bg-emerald-50/70 border-emerald-200/70 hover:bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    <Video className="w-4 h-4" />
                    <span className="text-[10px] font-black">Video</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBookTour();
                    }}
                    className={`p-2.5 rounded-2xl flex flex-col items-center gap-1 transition-all cursor-pointer border ${
                      isDark
                        ? 'bg-[#111b21] border-[#2a3942] hover:border-emerald-500/50 text-emerald-400'
                        : 'bg-emerald-50/70 border-emerald-200/70 hover:bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    <Calendar className="w-4 h-4" />
                    <span className="text-[10px] font-black">Tour</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSearch();
                    }}
                    className={`p-2.5 rounded-2xl flex flex-col items-center gap-1 transition-all cursor-pointer border ${
                      isDark
                        ? 'bg-[#111b21] border-[#2a3942] hover:border-emerald-500/50 text-emerald-400'
                        : 'bg-emerald-50/70 border-emerald-200/70 hover:bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    <Search className="w-4 h-4" />
                    <span className="text-[10px] font-black">Search</span>
                  </button>
                </div>
              </div>

              {/* Linked Hostel Card */}
              {property && (
                <div className={`rounded-3xl p-4 border space-y-3 ${cardBg}`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${mutedText}`}>
                      <Building2 className="w-3.5 h-3.5 text-emerald-500" />
                      Linked Hostel Property
                    </span>
                    <span className="text-xs font-black text-emerald-500">
                      {formatNaira(property.rentAmount || 0)}/yr
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <img
                      src={getMediaUrl(property.coverImage)}
                      alt={property.title}
                      className="w-14 h-14 rounded-2xl object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-black truncate">{property.title}</p>
                      <p className={`text-[11px] truncate ${mutedText}`}>
                        📍 {property.areaName} ({formatDistance(property.distanceFromCampusKm || 0.5)})
                      </p>
                      <p className={`text-[10px] truncate ${mutedText}`}>{property.address}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenInspectionAudit();
                      }}
                      className="py-2 px-2 rounded-xl bg-emerald-600/15 text-emerald-500 hover:bg-emerald-600/25 text-[10px] font-black flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Audit
                    </button>
                    {onViewOnMap && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onViewOnMap(property.address || property.areaName || '');
                        }}
                        className="py-2 px-2 rounded-xl bg-sky-500/15 text-sky-500 hover:bg-sky-500/25 text-[10px] font-black flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Map
                      </button>
                    )}
                    {onSelectProperty && property.id && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectProperty(property.id);
                        }}
                        className={`py-2 px-2 rounded-xl text-[10px] font-black flex items-center justify-center gap-1 cursor-pointer ${
                          isDark ? 'bg-[#2a3942] text-slate-200 hover:bg-[#374650]' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Listing
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Chat Wallpaper & Theme Personalization */}
              <div className={`rounded-3xl p-4 border space-y-3 ${cardBg}`}>
                <div className="flex items-center justify-between">
                  <span className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${mutedText}`}>
                    <Palette className="w-3.5 h-3.5 text-emerald-500" />
                    Chat Wallpaper & Appearance
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'doodle', label: 'WhatsApp Doodle' },
                      { id: 'emerald', label: 'Emerald Mist' },
                      { id: 'minimal', label: 'Minimal Clean' },
                      { id: 'midnight', label: 'Campus Dusk' }
                    ] as const
                  ).map((wp) => (
                    <button
                      key={wp.id}
                      type="button"
                      onClick={() => onChangeWallpaper(wp.id)}
                      className={`px-3 py-2 rounded-xl text-[11px] font-bold border text-left transition-all cursor-pointer ${
                        wallpaper === wp.id
                          ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                          : isDark
                            ? 'bg-[#111b21] border-[#2a3942] text-slate-300 hover:border-emerald-500/40'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-400'
                      }`}
                    >
                      {wp.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Chat Controls & Encryption */}
              <div className={`rounded-3xl p-2 border divide-y ${cardBg} ${isDark ? 'divide-[#2a3942]' : 'divide-slate-100'}`}>
                <button
                  type="button"
                  onClick={onTogglePin}
                  className="w-full px-3 py-2.5 flex items-center justify-between text-xs font-bold hover:opacity-85 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Pin className={`w-4 h-4 ${isPinned ? 'text-emerald-500' : mutedText}`} />
                    {isPinned ? 'Unpin Conversation' : 'Pin Conversation'}
                  </span>
                  <span className={`text-[10px] font-black ${isPinned ? 'text-emerald-500' : mutedText}`}>
                    {isPinned ? 'Pinned' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onToggleMute}
                  className="w-full px-3 py-2.5 flex items-center justify-between text-xs font-bold hover:opacity-85 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    {isMuted ? (
                      <BellOff className="w-4 h-4 text-amber-500" />
                    ) : (
                      <Bell className={`w-4 h-4 ${mutedText}`} />
                    )}
                    Mute Notifications
                  </span>
                  <span className={`text-[10px] font-black ${isMuted ? 'text-amber-500' : mutedText}`}>
                    {isMuted ? 'Muted' : 'On'}
                  </span>
                </button>

                <div className="px-3 py-2.5 flex items-start gap-2.5 text-[11px]">
                  <Lock className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Escrow & Privacy Protected</p>
                    <p className={`text-[10px] ${mutedText}`}>
                      Messages in this thread are private between verified participants only.
                    </p>
                  </div>
                </div>
              </div>

              {/* Danger Zone */}
              <div className={`rounded-3xl p-2 border divide-y ${cardBg} ${isDark ? 'divide-[#2a3942]' : 'divide-slate-100'}`}>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onClearChat();
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-2.5 text-xs font-bold text-amber-500 hover:opacity-80 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Clear Chat Messages
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onReportUser();
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-2.5 text-xs font-bold text-rose-500 hover:opacity-80 cursor-pointer"
                >
                  <Flag className="w-4 h-4" />
                  Report {isStudent ? 'Agent' : 'Student'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onDeleteConversation();
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-2.5 text-xs font-bold text-rose-500 hover:opacity-80 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete Conversation
                </button>
              </div>
            </>
          )}

          {activeTab === 'media' && (
            <div className="space-y-4">
              {/* Shared Photos */}
              <div className={`rounded-3xl p-4 border space-y-3 ${cardBg}`}>
                <h5 className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${mutedText}`}>
                  <ImageIcon className="w-3.5 h-3.5 text-emerald-500" />
                  Photos ({mediaImages.length})
                </h5>
                {mediaImages.length === 0 ? (
                  <p className={`text-xs ${mutedText}`}>No photos shared in this chat yet.</p>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {mediaImages.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          onPreviewImage(getMediaUrl(m.metadata?.imageUrl), m.metadata?.imageCaption)
                        }
                        className="aspect-square rounded-2xl overflow-hidden border border-emerald-500/20 cursor-pointer hover:opacity-90"
                      >
                        <img
                          src={getMediaUrl(m.metadata?.imageUrl)}
                          alt={m.metadata?.imageCaption || 'Shared photo'}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Shared Docs & Passcodes */}
              <div className={`rounded-3xl p-4 border space-y-2.5 ${cardBg}`}>
                <h5 className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${mutedText}`}>
                  <FileText className="w-3.5 h-3.5 text-sky-500" />
                  Documents & Gate Passcodes ({docsAndPasses.length})
                </h5>
                {docsAndPasses.length === 0 ? (
                  <p className={`text-xs ${mutedText}`}>No documents or passcodes shared yet.</p>
                ) : (
                  <div className="space-y-2">
                    {docsAndPasses.map((m) => (
                      <div
                        key={m.id}
                        className={`p-2.5 rounded-2xl border flex items-center gap-2.5 ${
                          isDark ? 'bg-[#111b21] border-[#2a3942]' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        {m.metadata?.passcode ? (
                          <Key className="w-4 h-4 text-amber-500 shrink-0" />
                        ) : (
                          <FileText className="w-4 h-4 text-sky-500 shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold truncate">
                            {m.metadata?.passcode || m.metadata?.documentName || m.content}
                          </p>
                          <p className={`text-[10px] ${mutedText}`}>
                            {new Date(m.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Voice Notes Count */}
              <div className={`rounded-3xl p-4 border flex items-center justify-between ${cardBg}`}>
                <span className="text-xs font-bold flex items-center gap-2">
                  <Mic className="w-4 h-4 text-purple-500" />
                  Voice Notes Shared
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-purple-500/15 text-purple-500 text-xs font-black">
                  {voiceNotes.length}
                </span>
              </div>
            </div>
          )}

          {activeTab === 'starred' && (
            <div className="space-y-2.5">
              {starredMessages.length === 0 ? (
                <div className={`rounded-3xl p-8 border text-center space-y-2 ${cardBg}`}>
                  <Star className={`w-8 h-8 mx-auto ${mutedText}`} />
                  <p className="text-xs font-black">No Starred Messages</p>
                  <p className={`text-[11px] ${mutedText}`}>
                    Tap any message in the chat and press the Star icon to bookmark important passcodes, prices, or promises.
                  </p>
                </div>
              ) : (
                starredMessages.map((m) => (
                  <div key={m.id} className={`rounded-2xl p-3.5 border space-y-1.5 ${cardBg}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black text-emerald-500">
                        {m.senderRole === 'PROVIDER' ? 'Agent' : 'Student'} •{' '}
                        {new Date(m.createdAt).toLocaleDateString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => onToggleStarMessage(m.id)}
                        className="text-amber-400 hover:text-amber-300 cursor-pointer"
                        title="Remove star"
                      >
                        <Star className="w-3.5 h-3.5 fill-current" />
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed whitespace-pre-wrap">{m.content}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
