import { mediaDownloadUrl } from "../utils/mediaDownload";
import { uploadFile as uploadMessageFile } from "../utils/uploadFile";
import { currentUploadFileLimit, uploadLimitMessage } from "../utils/uploadLimits";
import ViewportVideo from "./ViewportVideo";
import { useDeletionArray, deleteContent, recordDeletion, liveRows, wasDeleted } from "../utils/contentDeletion";
import UserProfileLink, { MentionText } from "./UserProfileLink";
import { MentionInput, MentionHighlight } from "./Mentions";
import DmEmojiPicker from "./DmEmojiPicker";
import { isDmForeground } from "../utils/dmVisibility";
import { getUploadError } from "../utils/uploadErrors";
import { formatMessageDate } from "../utils/messageDate";
import { useState, useEffect, useRef } from "react";
import { Socket } from "socket.io-client";
import { Friend, Message, MediaModalData } from "../types";
import { Send, Image as ImageIcon, Mic, Users, Plus, X, Reply, Smile, FileText, Download, Paperclip, Maximize2, Trash2, Loader2, Phone, PhoneCall, Check, CheckCheck, Camera, ChevronLeft, Search } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { TRAVEL_PATH } from "../shared/travel";
import { travelRequest } from "./travel/useTravel";
import Avatar from "./Avatar";
import MediaModal from "./MediaModal";
import { getApiUrl, getAuthHeaders } from "../utils/api";
import { compressImage } from "../utils/imageCompressor";
import { useCall } from "../context/CallContext";
import { loadPreferences } from "../utils/preferences";

type Group = {
  id: number;
  name: string;
  creator: number;
  members: number[];
  created_at: string;
};

export default function Chats({ 
  socket, 
  currentUserId, 
  currentUsername, 
  onlineUsers, 
  onUserClick,
  onUnreadDMsChange,
  targetUserId,
  onTargetUserHandled,
  targetGroupId,
  onTargetGroupHandled,
  onActiveChatUserChange,
  onActiveChatChange,
}: { 
  socket: Socket | null, 
  currentUserId: number, 
  currentUsername?: string, 
  onlineUsers: number[], 
  onUserClick?: (id: number) => void,
  onUnreadDMsChange?: (count: number) => void,
  targetUserId?: number | null,
  onTargetUserHandled?: () => void,
  targetGroupId?: number | string | null,
  onTargetGroupHandled?: () => void,
  onActiveChatUserChange?: (userId: number | null) => void,
  onActiveChatChange?: (hasActive: boolean) => void,
}) {
  const navigate = useNavigate();
  const [chatSearchQuery, setChatSearchQuery] = useState("");
  const [showMobileAttach, setShowMobileAttach] = useState(false);
  const [travelPartner, setTravelPartner] = useState<number | null>(null);
  useEffect(() => {
    let disposed = false;
    travelRequest<{ userId: number; members: { id: number }[] }>("/access")
      .then(access => {
        if (!disposed && access.userId === currentUserId) setTravelPartner(access.members.find(m => m.id !== access.userId)?.id ?? null);
      }).catch(() => { if (!disposed) setTravelPartner(null); });
    return () => { disposed = true; };
  }, [currentUserId]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [activeTab, setActiveTab] = useState<"friends" | "groups">("friends");
  const [activeChat, setActiveChat] = useState<Friend | Group | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const { startCall, callState, currentCall, setIsMinimized } = useCall();

  const activeChatRef = useRef<Friend | Group | null>(null);
  const activeTabRef = useRef<"friends" | "groups">("friends");

  useEffect(() => {
    activeChatRef.current = activeChat;
    activeTabRef.current = activeTab;
    onActiveChatChange?.(Boolean(activeChat));
    if (activeTab === "friends" && activeChat && "username" in activeChat) {
      onActiveChatUserChange?.((activeChat as Friend).id);
    } else {
      onActiveChatUserChange?.(null);
    }
  }, [activeChat, activeTab, onActiveChatUserChange, onActiveChatChange]);

  const pushedChatHistoryRef = useRef(false);

  useEffect(() => {
    if (activeChat && typeof window !== "undefined" && window.innerWidth < 1024) {
      if (!window.history.state?.kapsChatOpen) {
        window.history.pushState(
          { ...(window.history.state || {}), kapsChatOpen: true },
          "",
          window.location.href
        );
        pushedChatHistoryRef.current = true;
      }
    } else if (!activeChat) {
      pushedChatHistoryRef.current = false;
    }
  }, [activeChat]);

  // iOS Edge-Swipe Back (popstate) & Android Hardware Back Button integration to exit active DM/Group chat
  useEffect(() => {
    const handlePopState = () => {
      if (activeChatRef.current && !window.history.state?.kapsChatOpen) {
        pushedChatHistoryRef.current = false;
        setActiveChat(null);
      }
    };
    const handleBack = (e: any) => {
      if (activeChatRef.current) {
        pushedChatHistoryRef.current = false;
        setActiveChat(null);
        if (e.detail) {
          e.detail.handled = true;
        }
      }
    };
    window.addEventListener("popstate", handlePopState);
    window.addEventListener("kaps:hardware_back", handleBack);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("kaps:hardware_back", handleBack);
    };
  }, []);

  useEffect(() => {
    if (!targetUserId || !socket) return;
    setActiveTab("friends");
    // Check if target user is in friends
    const existingFriend = friends.find((f) => f.id === targetUserId);
    if (existingFriend) {
      setActiveChat(existingFriend);
      onTargetUserHandled?.();
    } else {
      socket.emit("get_user_profile", targetUserId, (profile: any) => {
        if (profile) {
          const fakeFriend: Friend = {
            id: profile.id,
            username: profile.username,
            avatar: profile.avatar,
            color: profile.color,
            status: 1,
            is_sender: false,
          };
          setActiveChat(fakeFriend);
          onTargetUserHandled?.();
        }
      });
    }
  }, [targetUserId, socket, friends, onTargetUserHandled]);

  // Deep-link Group Chat auto-selection (via notification or /sohbetler?room=...)
  useEffect(() => {
    if (!targetGroupId || !socket) return;
    setActiveTab("groups");
    const numId = Number(targetGroupId);
    const existingGroup = groups.find((g) => g.id === numId);
    if (existingGroup) {
      setActiveChat(existingGroup);
      onTargetGroupHandled?.();
    } else {
      socket.emit("get_groups", (data: Group[]) => {
        if (Array.isArray(data)) {
          setGroups(data);
          const found = data.find((g) => g.id === numId);
          if (found) {
            setActiveChat(found);
          }
        }
        onTargetGroupHandled?.();
      });
    }
  }, [targetGroupId, socket, groups, onTargetGroupHandled]);
  
  const [messages, setMessages] = useDeletionArray<any>(activeTab === "friends" ? "private" : "group", []);
  useEffect(() => {
    if (!socket) return;
    const persisted = (data: any) => { if(data.kind === 'group') setMessages(prev => prev.map(m => String(m.id) === String(data.tempId) ? {...m,id:data.id} : m)); };
    socket.on('mention_message_id', persisted);return () => { socket.off('mention_message_id',persisted); };
  }, [socket]);
  const [text, setText] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const isInitialScrollRef = useRef(true);
  
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const audioChunks = useRef<Blob[]>([]);

  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [selectedFriends, setSelectedFriends] = useState<number[]>([]);
  const [createGroupSearch, setCreateGroupSearch] = useState("");

  const [showManageGroup, setShowManageGroup] = useState(false);
  const [manageGroupMembers, setManageGroupMembers] = useState<number[]>([]);
  const [manageGroupSearch, setManageGroupSearch] = useState("");

  const [replyTo, setReplyTo] = useState<any>(null);
  const [reactionTarget, setReactionTarget] = useState<number | null>(null);
  const composerRef = useRef<HTMLInputElement>(null);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelLongPress = () => { if (longPressRef.current) clearTimeout(longPressRef.current); longPressRef.current = null; };
  useEffect(() => { setReplyTo(null); setReactionTarget(null); return cancelLongPress; }, [activeChat?.id, activeTab]);
  const jumpToOriginal = (id: number) => {
    const scroll = () => {
      const el = chatContainerRef.current?.querySelector<HTMLElement>(`[data-message-id="${id}"]`);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 900 });
    };
    if (messages.some(m => Number(m.id) === id)) return scroll();
    if (activeTab !== 'friends' || !activeChat) return;
    socket?.emit('dm:original', { partnerId: activeChat.id, id }, (message: any) => {
      if (message?.error) { alert(message.error); return; }
      setMessages(prev => prev.some(m => m.id === message.id) ? prev : [...prev, message].sort((a, b) => Number(a.id) - Number(b.id)));
      requestAnimationFrame(() => requestAnimationFrame(scroll));
    });
  };
  const [typingUsers, setTypingUsers] = useState<number[]>([]);
  const typingTimersRef = useRef<Map<number, NodeJS.Timeout>>(new Map());
  const lastTypingSentRef = useRef<number>(0);
  const stopTypingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [readReceipts, setReadReceipts] = useState<{[userId: number]: number}>({});
  const [users, setUsers] = useState<any[]>([]);

  const [activeModalData, setActiveModalData] = useState<MediaModalData | null>(null);

  useEffect(() => {
    if (!socket) {
      if (currentUserId <= 0 || localStorage.getItem("lan_is_demo") === "true") {
        setFriends([
          {
            id: 101,
            username: "Deniz Yılmaz",
            avatar: null,
            color: "#3b82f6",
            status: 1,
            is_sender: false,
            lastMessageText: "Fizik HL Paper 2 soru çözümlerini yükledim!",
            lastMessageTime: new Date(Date.now() - 15 * 60000).toISOString(),
            unreadCount: 1,
          },
          {
            id: 102,
            username: "Zeynep Kaya",
            avatar: null,
            color: "#10b981",
            status: 1,
            is_sender: true,
            lastMessageText: "Matematik deneme analizine saat 14:00'te bakalım mı?",
            lastMessageTime: new Date(Date.now() - 45 * 60000).toISOString(),
            unreadCount: 0,
          },
        ]);
        setGroups([
          {
            id: 201,
            name: "IB M27 Fizik & Matematik Çalışma Grubu",
            creator: 101,
            members: [-1, 101, 102],
            created_at: new Date(Date.now() - 86400000).toISOString(),
          },
        ]);
      }
      return;
    }
    const loadFriends = () => socket.emit("get_friends", (data: Friend[]) => setFriends(data.filter(f => f.status === 1)));
    const loadGroups = () => socket.emit("get_groups", (data: Group[]) => setGroups(data));
    socket.emit("get_all_users", (allUsers: any[]) => setUsers(allUsers));
    
    loadFriends();
    loadGroups();
    
    // Global listener for new_message to dynamically update preview, timestamps, and unread counts
    const onGlobalDMMessage = (msg: any) => {
      let preview = "";
      if (msg.type === "image") preview = "📷 Fotoğraf";
      else if (msg.type === "voice") preview = "🎤 Ses kaydı";
      else if (msg.type === "file") preview = `📎 ${msg.file_name || "Dosya"}`;
      else preview = msg.content || "";

      const otherId = msg.sender === currentUserId ? msg.receiver : msg.sender;

      setFriends(prev => {
        const friendExists = prev.some(f => f.id === otherId);
        if (!friendExists) {
          loadFriends();
          return prev;
        }

        return prev.map(f => {
          if (f.id === otherId) {
            const isCurrentlyChatting = activeChatRef.current?.id === otherId && activeTabRef.current === "friends" && isDmForeground();
            const isFromOther = msg.sender !== currentUserId;
            return {
              ...f,
              lastMessageText: preview,
              lastMessageTime: msg.created_at || new Date().toISOString(),
              lastMessageSender: msg.sender,
              unreadCount: isCurrentlyChatting ? 0 : (isFromOther ? (f.unreadCount || 0) + 1 : f.unreadCount)
            };
          }
          return f;
        });
      });
    };

    const onGroupUpdated = (updatedGroup: Group) => {
      setGroups(prev => prev.map(g => g.id === updatedGroup.id ? updatedGroup : g));
      if (activeChatRef.current?.id === updatedGroup.id && activeTabRef.current === "groups") {
        setActiveChat(updatedGroup);
      }
    };

    const onGroupDeleted = (data: { groupId: number }) => {
      setGroups(prev => prev.filter(g => g.id !== data.groupId));
      if (activeChatRef.current?.id === data.groupId && activeTabRef.current === "groups") {
        setActiveChat(null);
      }
    };

    socket.on("new_message", onGlobalDMMessage);
    socket.on("friends_updated", loadFriends);
    socket.on("groups_updated", loadGroups);
    socket.on("group_updated", onGroupUpdated);
    socket.on("group_deleted", onGroupDeleted);
    
    return () => { 
      socket.off("new_message", onGlobalDMMessage);
      socket.off("friends_updated", loadFriends); 
      socket.off("groups_updated", loadGroups);
      socket.off("group_updated", onGroupUpdated);
      socket.off("group_deleted", onGroupDeleted);
    };
  }, [socket, currentUserId]);

  // Sync total unread DM count with parent App.tsx
  useEffect(() => {
    const totalUnread = friends.reduce((acc, f) => acc + (f.unreadCount || 0), 0);
    onUnreadDMsChange?.(totalUnread);
  }, [friends, onUnreadDMsChange]);

  useEffect(() => {
    if (!activeChat) return;
    if (!socket) {
      if (currentUserId <= 0 || localStorage.getItem("lan_is_demo") === "true") {
        setHasMore(false);
        setIsLoadingOlder(false);
        setMessages([
          {
            id: 5001,
            sender: activeChat.id,
            receiver: currentUserId,
            username: "username" in activeChat ? activeChat.username : "Deniz Yılmaz",
            content: "Merhaba! IB Fizik HL Paper 2 soru çözümlerini ders klasörüne yükledim.",
            type: "text",
            created_at: new Date(Date.now() - 20 * 60000).toISOString(),
          },
          {
            id: 5002,
            sender: currentUserId,
            receiver: activeChat.id,
            username: currentUsername || "Önizleme Kullanıcı",
            content: "Harika, hemen inceliyorum! Teşekkürler 🙌",
            type: "text",
            created_at: new Date(Date.now() - 12 * 60000).toISOString(),
          },
        ]);
      }
      return;
    }
    
    const roomId = activeTab === "friends" ? `dm_${Math.min(currentUserId, activeChat.id)}_${Math.max(currentUserId, activeChat.id)}` : `group_${activeChat.id}`;
    
    setMessages([]);
    setHasMore(true);
    setIsLoadingOlder(false);
    isInitialScrollRef.current = true;

    let pendingHistory: any[] = [];
    let historyLoading = false;
    const loadDmHistory = () => {
      pendingHistory = [];
      historyLoading = true;
      socket.emit("get_messages", { friendId: activeChat.id, limit: 50 }, (data: any[]) => {
        if (activeChatRef.current?.id !== activeChat.id || activeTabRef.current !== 'friends') return;
        if (!Array.isArray(data)) return;
        const byId = new Map([...data, ...pendingHistory].map(message => [message.id, message]));
        setMessages([...byId.values()].sort((a, b) => Number(a.id) - Number(b.id)));
        pendingHistory = [];
        historyLoading = false;
        if (data.length < 50) setHasMore(false);
      });
    };
    const loadGroupHistory = () => socket.emit("get_group_messages", {groupId:activeChat.id,limit:50},(data:any[])=>{
      if(activeChatRef.current?.id!==activeChat.id||activeTabRef.current!=='groups')return;
      const list=Array.isArray(data)?data:[];setMessages(list);if(list.length<50)setHasMore(false);
    });
    if(activeTab==='friends')loadDmHistory();else loadGroupHistory();

    socket.emit("get_chat_read", roomId, (data: [number, number][]) => setReadReceipts(Object.fromEntries(data)));
    
    const handleNewMsg = (msg: any) => {
      // Clear typing indicator for the user who just sent a message
      if (msg.sender) {
        const sId = Number(msg.sender);
        const existingTimer = typingTimersRef.current.get(sId);
        if (existingTimer) {
          clearTimeout(existingTimer);
          typingTimersRef.current.delete(sId);
        }
        setTypingUsers(prev => prev.filter(id => id !== sId));
      }

      if (activeTab === "friends") {
        if ((msg.sender === activeChat.id && msg.receiver === currentUserId) || 
            (msg.sender === currentUserId && msg.receiver === activeChat.id)) {
          if (historyLoading) pendingHistory.push(msg);
          setMessages(prev => {
            const optIdx = prev.findIndex(m => m._tempId && m.sender === msg.sender && (msg.client_id ? m._tempId === msg.client_id : m.content === msg.content));
            if (optIdx !== -1) {
              const updated = [...prev];
              updated[optIdx] = msg;
              return updated;
            }
            if (prev.some(m => m.id === msg.id)) return prev;
            return [...prev, msg];
          });
          // Scroll to bottom on new message if near bottom
          setTimeout(() => {
            chatContainerRef.current?.scrollTo({ top: chatContainerRef.current.scrollHeight, behavior: "smooth" });
          }, 50);
        }
      } else {
        if (msg.group_id === activeChat.id) {
          setMessages(prev => {
            const optIdx = prev.findIndex(m => m._tempId && m.sender === msg.sender && (msg.client_id ? m._tempId === msg.client_id : m.content === msg.content));
            if (optIdx !== -1) {
              const updated = [...prev];
              updated[optIdx] = msg;
              return updated;
            }
            if (prev.some(m => m.id === msg.id)) return prev;
            return [...prev, msg];
          });
          setTimeout(() => {
            chatContainerRef.current?.scrollTo({ top: chatContainerRef.current.scrollHeight, behavior: "smooth" });
          }, 50);
        }
      }
    };

    const onReacted = (data: any) => {
      if ((activeTab === "friends" && data.type === "private") || (activeTab === "groups" && data.type === "group")) {
        setMessages(prev => prev.map(m => m.id === data.message_id ? { ...m, reactions: data.reactions } : m));
      }
    };

    const onMessageDeleted = (data: any) => {
      const kind=activeTab === 'friends'?'private':'group';
      if(data?.type!==kind)return;
      recordDeletion(kind,data);
      const deletedId = String(data?.message_id || data?.id || data?._id || data?.messageId || data);
      setMessages(prev => prev.filter(m => String(m.id) !== deletedId && String((m as any)._id) !== deletedId));
    };

    const onTyping = (data: any) => {
      const isRelevant = 
        (activeTab === "friends" && data.type === "private" && Number(data.sender) === Number(activeChat.id)) || 
        (activeTab === "groups" && data.type === "group" && Number(data.group_id) === Number(activeChat.id));

      if (!isRelevant) return;
      const senderId = Number(data.sender);
      if (!senderId || senderId === currentUserId) return;

      // Clear existing timer if any (prevents flickering)
      const existingTimer = typingTimersRef.current.get(senderId);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }

      // Ensure user is in typing state
      setTypingUsers(prev => {
        if (!prev.includes(senderId)) return [...prev, senderId];
        return prev;
      });

      // Start a smooth 3-second timer
      const timer = setTimeout(() => {
        setTypingUsers(prev => prev.filter(id => id !== senderId));
        typingTimersRef.current.delete(senderId);
      }, 3000);

      typingTimersRef.current.set(senderId, timer);
    };

    const onStopTyping = (data: any) => {
      const senderId = Number(data?.sender);
      if (!senderId) return;
      const existingTimer = typingTimersRef.current.get(senderId);
      if (existingTimer) {
        clearTimeout(existingTimer);
        typingTimersRef.current.delete(senderId);
      }
      setTypingUsers(prev => prev.filter(id => id !== senderId));
    };

    const handleReadUpdate = (rId: string, data: [number, number][]) => {
      if (rId === roomId) {
        setReadReceipts(Object.fromEntries(data));
      }
    };

    const handleDmReceipt = (data: any) => {
      if (activeTab !== 'friends' || data.chatId !== roomId || ![currentUserId, activeChat.id].includes(Number(data.readerId))) return;
      setMessages(prev => prev.map(m => data.messageIds.includes(Number(m.id)) && Number(m.receiver) === Number(data.readerId)
        ? { ...m, status: m.status === 'read' ? 'read' : data.status,
            is_read: m.is_read || (data.status === 'read' ? 1 : 0), read_at: m.read_at || data.readAt } : m));
    };
    socket.on(activeTab === "friends" ? "new_message" : "new_group_message", handleNewMsg);
    socket.on("message_reacted", onReacted);
    socket.on("message_deleted", onMessageDeleted);
    socket.on("message:deleted", onMessageDeleted);
    socket.on("user_typing", onTyping);
    socket.on("user_stop_typing", onStopTyping);
    socket.on("chat_read_update", handleReadUpdate);
    socket.on("dm:receipt", handleDmReceipt);

    // Enter DM chat Presence tracking
    const syncDmPresence = () => {
      if (activeTab !== "friends" || !activeChat || !socket.connected) return;
      if (isDmForeground()) {
        socket.emit("dm:enter_chat", { partnerId: activeChat.id });
      } else {
        socket.emit("dm:leave_chat");
      }
    };
    syncDmPresence();
    document.addEventListener("visibilitychange", syncDmPresence);
    window.addEventListener("focus", syncDmPresence);
    window.addEventListener("blur", syncDmPresence);
    const onReconnect = () => {
      syncDmPresence();
      if (activeTab === 'friends') loadDmHistory();else loadGroupHistory();
    };
    const heartbeat = window.setInterval(syncDmPresence, 15000);
    const hideDm = () => { if (activeTab === 'friends') socket.emit('dm:leave_chat'); };
    window.addEventListener('pagehide', hideDm);
    window.addEventListener('pageshow', syncDmPresence);
    socket.on("connect", onReconnect);

    return () => {
      document.removeEventListener("visibilitychange", syncDmPresence);
      window.removeEventListener("focus", syncDmPresence);
      window.removeEventListener("blur", syncDmPresence);
      clearInterval(heartbeat);
      window.removeEventListener('pagehide', hideDm);
      window.removeEventListener('pageshow', syncDmPresence);
      socket.off("connect", onReconnect);
      if (activeTab === "friends") {
        socket.emit("dm:leave_chat");
      }
      socket.off(activeTab === "friends" ? "new_message" : "new_group_message", handleNewMsg); 
      socket.off("message_reacted", onReacted);
      socket.off("message_deleted", onMessageDeleted);
      socket.off("message:deleted", onMessageDeleted);
      socket.off("user_typing", onTyping);
      socket.off("user_stop_typing", onStopTyping);
      socket.off("chat_read_update", handleReadUpdate);
      socket.off("dm:receipt", handleDmReceipt);

      // Clean up all typing timeouts
      typingTimersRef.current.forEach(t => clearTimeout(t));
      typingTimersRef.current.clear();
      setTypingUsers([]);
    };
  }, [socket, activeChat, currentUserId, activeTab]);

  // Handle Initial Scroll & Infinite Scroll Up
  useEffect(() => {
    if (messages.length > 0 && isInitialScrollRef.current) {
      if (chatContainerRef.current) chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
      isInitialScrollRef.current = false;
    }
    if (messages.length > 0 && socket && activeChat && activeTab === "groups" && isDmForeground()) {
      const roomId = `group_${activeChat.id}`;
      socket.emit("mark_chat_read", roomId, messages[messages.length - 1].id);
    }
  }, [messages, socket, activeChat, activeTab, currentUserId]);

  // A receipt describes the exact persisted messages that actually intersect the viewport.
  useEffect(() => {
    if (activeTab !== 'friends' || !socket || !activeChat) return;
    const incoming = messages.filter(m => m.sender === activeChat.id && Number.isSafeInteger(Number(m.id)));
    const undelivered = incoming.filter(m => m.status !== 'read' && m.status !== 'delivered' && !m.is_read);
    if (undelivered.length) socket.emit('dm:delivered', { partnerId: activeChat.id, messageIds: undelivered.map(m => m.id) });
    const check = () => {
      if (!isDmForeground()) return;
      const container = chatContainerRef.current;
      if (!container) return;
      const bounds = container.getBoundingClientRect();
      const ids = incoming.filter(m => !m.is_read && m.status !== 'read').filter(m => {
        const rect = container.querySelector(`[data-message-id="${m.id}"]`)?.getBoundingClientRect();
        return rect && rect.bottom > bounds.top && rect.top < bounds.bottom;
      }).map(m => m.id);
      if (ids.length) socket.emit('dm:mark_read', { partnerId: activeChat.id, messageIds: ids });
    };
    const observer = new IntersectionObserver(check, { root: chatContainerRef.current, threshold: [0, 0.1, 1] });
    chatContainerRef.current?.querySelectorAll('[data-message-id]').forEach(el => observer.observe(el));
    const frame = requestAnimationFrame(check);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  }, [messages, socket, activeChat, activeTab]);

  // Load older messages on scroll near top
  const handleScroll = () => {
    const container = chatContainerRef.current;
    if (!container || !socket || !activeChat || !hasMore || isLoadingOlder) return;

    if (container.scrollTop < 80 && messages.length > 0) {
      const oldestId = messages[0]?.id;
      if (!oldestId) return;

      setIsLoadingOlder(true);
      const prevScrollHeight = container.scrollHeight;
      const prevScrollTop = container.scrollTop;

      const callback = (older: any[]) => {
        setIsLoadingOlder(false);
        if (!Array.isArray(older) || older.length === 0) {
          setHasMore(false);
          return;
        }
        if (older.length < 50) {
          setHasMore(false);
        }

        setMessages(prev => {
          const existingIds = new Set(prev.map(m => m.id));
          const uniqueOlder = older.filter(m => !existingIds.has(m.id));
          if (uniqueOlder.length === 0) {
            setHasMore(false);
            return prev;
          }
          return [...uniqueOlder, ...prev];
        });

        requestAnimationFrame(() => {
          if (chatContainerRef.current) {
            chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight - prevScrollHeight + prevScrollTop;
          }
        });
      };

      if (activeTab === "friends") {
        socket.emit("get_messages", { friendId: activeChat.id, beforeId: oldestId, limit: 50 }, callback);
      } else {
        socket.emit("get_group_messages", { groupId: activeChat.id, beforeId: oldestId, limit: 50 }, callback);
      }
    }
  };

  const emitStopTyping = () => {
    if (stopTypingTimeoutRef.current) {
      clearTimeout(stopTypingTimeoutRef.current);
      stopTypingTimeoutRef.current = null;
    }
    lastTypingSentRef.current = 0;
    if (socket && activeChat) {
      if (activeTab === "friends") {
        socket.emit("stop_typing", { type: 'private', receiver: activeChat.id });
      } else {
        socket.emit("stop_typing", { type: 'group', group_id: activeChat.id });
      }
    }
  };

  const handleTyping = (e: React.ChangeEvent<HTMLInputElement>) => {
    setText(e.target.value);
    if (!socket || !activeChat) return;

    const now = Date.now();
    // Throttled emit: Only emit when user starts typing or after 2.5 seconds have elapsed
    if (now - lastTypingSentRef.current > 2500) {
      lastTypingSentRef.current = now;
      if (activeTab === "friends") {
        socket.emit("typing", { type: 'private', receiver: activeChat.id });
      } else {
        socket.emit("typing", { type: 'group', group_id: activeChat.id });
      }
    }

    // Debounce stop_typing after 3 seconds of typing inactivity
    if (stopTypingTimeoutRef.current) {
      clearTimeout(stopTypingTimeoutRef.current);
    }
    stopTypingTimeoutRef.current = setTimeout(() => {
      emitStopTyping();
    }, 3000);
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || !activeChat || !socket) return;
    
    emitStopTyping();

    const tempId = `opt_${Date.now()}_${Math.random()}`;
    const optimisticMsg: any = {
      id: tempId,
      _tempId: tempId,
      sender: currentUserId,
      receiver: activeTab === "friends" ? activeChat.id : undefined,
      group_id: activeTab === "groups" ? activeChat.id : undefined,
      type: "text",
      content: trimmed,
      created_at: new Date().toISOString(),
      reactions: [],
      reply_to: replyTo?.id,
      reply_message: replyTo ? {
        id: replyTo.id,
        content: replyTo.content,
        sender_name: replyTo.sender_name,
        type: replyTo.type
      } : null,
      status: 'sending'
    };

    setMessages(prev => [...prev, optimisticMsg]);

    if (activeTab === "friends") {
      socket.timeout(15000).emit("send_message", { receiver: activeChat.id, type: "text", content: trimmed, reply_to: replyTo?.id, client_id: tempId }, (error: any, result: any) => {
        if (error || result?.error) setMessages(prev => prev.map(m => m._tempId === tempId ? { ...m, status: "failed" } : m));
      });
    } else {
      socket.emit("send_group_message", { group_id: activeChat.id, type: "text", content: trimmed, reply_to: replyTo?.id });
    }
    setText("");
    setReplyTo(null);
  };

  const formatBytes = (bytes: number, decimals = 1) => {
    if (!bytes || bytes === 0) return "0 B";
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
  };

  const uploadLock = useRef(false);
  const uploadFile = async (rawFile: File) => {
    if (!activeChat || !socket || uploadLock.current) return;
    
    // 1. Önce dosyanın megabayt (MB) cinsinden gerçek değerini hesapla:
    const fileSizeInMB = (rawFile.size || 0) / (1024 * 1024);
    console.log(`[Upload Debug] Dosya adı: ${rawFile.name}, Tip: ${rawFile.type}, Ham Boyut (Bytes): ${rawFile.size || 0}, MB Karşılığı: ${fileSizeInMB.toFixed(2)} MB`);
    
    // Hesaba özel dosya sınırı; sunucu kimliği ayrıca doğrular.
    if (rawFile.size > currentUploadFileLimit()) {
      console.error('[HATA NEREDE - Chats.tsx:handleFileUpload] Dosya engellendi! Dosya:', rawFile.name, 'MB:', fileSizeInMB.toFixed(2));
      alert(`Dosya boyutu çok büyük (${uploadLimitMessage(currentUploadFileLimit())}). Seçilen Dosya: ${rawFile.name}\nTip: ${rawFile.type || 'Bilinmiyor'}\nBoyut: ${fileSizeInMB.toFixed(2)} MB`);

      return;
    }
    uploadLock.current = true;
    setUploadProgress(0);
    setIsUploading(true);
    try {
      let fileToUpload = rawFile;
      if (rawFile.size <= 20 * 1024 * 1024 && rawFile.type && rawFile.type.startsWith("image/")) {
        const compressed = await compressImage(rawFile, { maxWidth: 1920, maxHeight: 1080, quality: 0.85 });
        fileToUpload = compressed.file || rawFile;
      }
      const formData = new FormData();
      formData.append("file", fileToUpload);
      const data = await uploadMessageFile("/api/upload", formData, getAuthHeaders(), setUploadProgress);
      if (data.url) {
        const payload = {
          type: data.media_type,
          content: data.url,
          file_name: data.original_name,
          file_size: formatBytes(data.size),
          reply_to: replyTo?.id
        };
        if (activeTab === "friends") {
          socket.emit("send_message", { receiver: activeChat.id, ...payload });
        } else {
          socket.emit("send_group_message", { group_id: activeChat.id, ...payload });
        }
        setReplyTo(null);
      }
    } catch (err: any) { 
      console.error("File upload error:", err); 
      alert(err.message || "Dosya yüklenirken bir hata oluştu.");
    } finally {
      uploadLock.current = false;
      setIsUploading(false);

    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (file) void uploadFile(file);
  };

  const imageTransfer = {
    onPaste: (event: React.ClipboardEvent) => {
      if (!activeChat || !socket) return;
      const image = Array.from(event.clipboardData.files).find(file => file.type.startsWith("image/")) ??
        Array.from(event.clipboardData.items).find(item => item.kind === "file" && item.type.startsWith("image/"))?.getAsFile();
      if (!image) return;
      event.preventDefault();
      void uploadFile(image);
    },
    onDragOver: (event: React.DragEvent) => {
      if (event.dataTransfer.types.includes("Files")) event.preventDefault();
    },
    onDrop: (event: React.DragEvent) => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      const image = Array.from(event.dataTransfer.files).find(file => file.type.startsWith("image/"));
      if (image) void uploadFile(image);
    },
  };

  const openMediaModal = (msg: any) => {
    const isMine = msg.sender === currentUserId;
    let senderName = msg.sender_name;
    let senderAvatar = msg.sender_avatar;
    let senderColor = msg.sender_color;
    if (isMine) {
      senderName = "Sen";
    } else if (activeTab === "friends") {
      senderName = (activeChat as Friend).username;
      senderAvatar = (activeChat as Friend).avatar;
      senderColor = (activeChat as Friend).color;
    }
    setActiveModalData({
      sourceMessageId: msg.id,
      sourceMessageKind: activeTab === 'friends' ? 'private' : 'group',
      url: msg.content,
      type: msg.type === "video" ? "video" : "image",
      authorName: senderName || "Kullanıcı",
      authorAvatar: senderAvatar,
      authorColor: senderColor,
      authorId: msg.sender,
      caption: msg.file_name || undefined,
      timestamp: msg.created_at,
    });
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorder.current = recorder;
      audioChunks.current = [];
      
      recorder.ondataavailable = e => { if (e.data.size > 0) audioChunks.current.push(e.data); };
      recorder.onstop = async () => {
        const audioBlob = new Blob(audioChunks.current, { type: 'audio/webm' });
        const formData = new FormData();
        formData.append("file", audioBlob, "voice.webm");
        try {
          const res = await fetch(getApiUrl("/api/upload"), { method: "POST", body: formData, credentials: "include", headers: getAuthHeaders() });
          const data = await res.json();
          if (res.ok && socket && activeChat) {
            if (activeTab === "friends") {
              socket.emit("send_message", { receiver: activeChat.id, type: "voice", content: data.url, reply_to: replyTo?.id });
            } else {
              socket.emit("send_group_message", { group_id: activeChat.id, type: "voice", content: data.url, reply_to: replyTo?.id });
            }
            setReplyTo(null);
          }
        } catch (err) { console.error(err); }
      };
      
      recorder.start();
      setIsRecording(true);
    } catch (err) { console.error("Mic access denied"); }
  };

  const stopRecording = () => {
    if (mediaRecorder.current && isRecording) {
      mediaRecorder.current.stop();
      mediaRecorder.current.stream.getTracks().forEach(t => t.stop());
      setIsRecording(false);
    }
  };

  const handleReact = (messageId: number, emoji: string) => {
    if (socket) {
      socket.emit("react_message", { type: activeTab === "friends" ? 'private' : 'group', message_id: messageId, emoji });
    }
  };

  useEffect(()=>{
    const deleted=(event:Event)=>{const data=(event as CustomEvent).detail;
      setActiveModalData(previous=>previous?.sourceMessageKind===data?.kind&&String(previous?.sourceMessageId)===String(data.id)?null:previous);
      setReplyTo((previous:any)=>previous&&String(previous.id)===String(data.id)&&data.kind===(activeTab === 'friends' ? 'private' : 'group')?null:previous);
    };
    window.addEventListener('content-deleted',deleted);return()=>window.removeEventListener('content-deleted',deleted);
  },[activeTab]);

  const handleDeleteMessage = async (messageId:number|string) => {
    const kind=activeTab === 'friends' ? 'private' : 'group';
    try{await deleteContent(kind,messageId);setMessages(previous=>liveRows(kind,previous));}
    catch(error:any){alert(error.message||'Mesaj silinemedi.');}
  };

  const handleCreateGroup = () => {
    if (!newGroupName.trim() || selectedFriends.length === 0 || !socket) return;
    socket.emit("create_group", { name: newGroupName.trim(), members: selectedFriends }, (group: Group) => {
      setShowCreateGroup(false);
      setNewGroupName("");
      setSelectedFriends([]);
      setActiveTab("groups");
      setActiveChat(group);
    });
  };

  // Format message preview timestamp
  const formatChatTime = (dateStr?: string | null) => {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "";
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday = d.toDateString() === yesterday.toDateString();

    if (isToday) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    if (isYesterday) {
      return "Dün";
    }
    return d.toLocaleDateString([], { month: 'numeric', day: 'numeric' });
  };

  // Dynamic sorting & search filtering
  const normalizedChatSearch = chatSearchQuery.trim().toLowerCase();
  const sortedFriends = [...friends]
    .filter((f) => !normalizedChatSearch || (f.username || "").toLowerCase().includes(normalizedChatSearch))
    .sort((a, b) => {
      const timeA = a.lastMessageTime ? new Date(a.lastMessageTime).getTime() : 0;
      const timeB = b.lastMessageTime ? new Date(b.lastMessageTime).getTime() : 0;
      return timeB - timeA;
    });
  const filteredGroups = groups.filter(
    (g) => !normalizedChatSearch || (g.name || "").toLowerCase().includes(normalizedChatSearch)
  );

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden bg-white dark:bg-slate-950 transition-colors duration-200">
      {reactionTarget !== null && <DmEmojiPicker onClose={() => setReactionTarget(null)} onSelect={emoji => { handleReact(reactionTarget, emoji); setReactionTarget(null); }} />}
      {/* Sidebar / Conversation List */}
      <div className={`w-full lg:w-80 border-r border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50 dark:bg-slate-900 transition-colors duration-200 ${activeChat ? 'hidden lg:flex' : 'flex'}`}>
        <div className="p-3 lg:p-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs z-10 flex flex-col gap-2.5 transition-colors duration-200">
          <h2 className="hidden lg:block text-xl font-bold text-slate-800 dark:text-slate-100">Sohbetler</h2>
          
          <div className="flex gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl transition-colors">
            <button 
              type="button"
              onClick={() => { setActiveTab("friends"); setActiveChat(null); }} 
              className={`flex-1 min-h-[38px] py-1.5 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${activeTab === 'friends' ? 'bg-white dark:bg-slate-700 shadow-xs text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'}`}
            >
              Kişiler
            </button>
            <button 
              type="button"
              onClick={() => { setActiveTab("groups"); setActiveChat(null); }} 
              className={`flex-1 min-h-[38px] py-1.5 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${activeTab === 'groups' ? 'bg-white dark:bg-slate-700 shadow-xs text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'}`}
            >
              Gruplar
            </button>
          </div>

          <div className="relative flex items-center">
            <Search size={15} className="absolute left-3 text-slate-400 pointer-events-none" />
            <input
              type="search"
              value={chatSearchQuery}
              onChange={(e) => setChatSearchQuery(e.target.value)}
              placeholder={activeTab === "friends" ? "Kişi ara..." : "Grup ara..."}
              aria-label="Sohbetlerde ara"
              className="w-full min-h-[40px] pl-9 pr-8 py-1.5 rounded-xl bg-slate-100/90 dark:bg-slate-800/90 border border-transparent focus:border-blue-500/40 focus:bg-white dark:focus:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none transition-colors"
            />
            {chatSearchQuery && (
              <button
                type="button"
                onClick={() => setChatSearchQuery("")}
                aria-label="Aramayı temizle"
                className="absolute right-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 relative transition-colors duration-200 touch-pan-y overscroll-y-contain">
          {activeTab === "friends" ? (
            sortedFriends.length === 0 ? (
              <div className="p-8 text-center text-slate-400 dark:text-slate-500 text-sm">
                {normalizedChatSearch ? "Eşleşen kişi bulunamadı." : "Arkadaş ekleyerek sohbete başlayın."}
              </div>
            ) : (
              sortedFriends.map(f => {
                const isOnline = onlineUsers.includes(f.id);
                const unread = f.unreadCount || 0;
                const timeFormatted = formatChatTime(f.lastMessageTime);

                return (
                  <button 
                    key={f.id} 
                    type="button"
                    onClick={() => {
                      setActiveChat(f);
                      setShowMobileAttach(false);
                      setFriends(prev => prev.map(item => item.id === f.id ? { ...item, unreadCount: 0 } : item));
                    }}
                    className={`w-full min-h-[68px] flex items-center gap-3 px-3.5 py-3 hover:bg-slate-100 dark:hover:bg-slate-800/50 active:bg-slate-100 dark:active:bg-slate-800 transition-colors cursor-pointer ${activeChat?.id === f.id ? 'bg-blue-50/50 dark:bg-blue-900/20' : ''}`}
                  >
                    <div className="relative flex-shrink-0">
                      <Avatar url={f.avatar} name={f.username} color={f.color} size={12} />
                      {isOnline && <div className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-white dark:border-slate-900 rounded-full transition-colors"></div>}
                    </div>
                    <div className="text-left overflow-hidden flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <h3 className="font-semibold text-slate-800 dark:text-slate-100 truncate text-sm"><UserProfileLink username={f.username} user={f} embedded /></h3>
                        {timeFormatted && (
                          <span className={`text-[11px] shrink-0 font-medium ${unread > 0 ? 'text-blue-600 dark:text-blue-400 font-bold' : 'text-slate-400 dark:text-slate-500'}`}>
                            {timeFormatted}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p className={`text-xs truncate flex-1 ${unread > 0 ? 'text-slate-900 dark:text-slate-100 font-semibold' : 'text-slate-500 dark:text-slate-400'}`}>
                          {f.lastMessageText ? (
                            <span>
                              {f.lastMessageSender === currentUserId && <span className="text-slate-400 dark:text-slate-500 font-normal">Sen: </span>}
                              {f.lastMessageText}
                            </span>
                          ) : (
                            <span className="opacity-80">{isOnline ? 'Çevrimiçi' : 'Çevrimdışı'}</span>
                          )}
                        </p>
                        {unread > 0 && (
                          <span className="px-1.5 py-0.5 min-w-[20px] h-[20px] text-center bg-blue-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center shrink-0">
                            {unread > 99 ? '99+' : unread}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )
          ) : (
            <>
              {filteredGroups.length === 0 ? (
                <div className="p-8 text-center text-slate-400 dark:text-slate-500 text-sm">
                  {normalizedChatSearch ? "Eşleşen grup bulunamadı." : "Henüz hiçbir gruba katılmadınız."}
                </div>
              ) : (
                filteredGroups.map(g => (
                  <button 
                    key={g.id} 
                    type="button"
                    onClick={() => {
                      setActiveChat(g);
                      setShowMobileAttach(false);
                    }}
                    className={`w-full min-h-[68px] flex items-center gap-3 px-3.5 py-3 hover:bg-slate-100 dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${activeChat?.id === g.id ? 'bg-blue-50/50 dark:bg-blue-900/20' : ''}`}
                  >
                    <div className="relative flex-shrink-0">
                      <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/40 rounded-full flex items-center justify-center text-blue-600 dark:text-blue-400 transition-colors"><Users size={22} /></div>
                    </div>
                    <div className="text-left overflow-hidden flex-1 min-w-0">
                      <h3 className="font-semibold text-slate-800 dark:text-slate-100 truncate text-sm">{g.name}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{g.members.length} Üye</p>
                    </div>
                  </button>
                ))
              )}
            </>
          )}
          
          {activeTab === "groups" && (
            <button 
              type="button"
              onClick={() => setShowCreateGroup(true)}
              aria-label="Yeni Grup Oluştur"
              className="fixed lg:absolute bottom-[calc(72px+env(safe-area-inset-bottom,0px))] lg:bottom-6 right-5 w-13 h-13 bg-blue-600 text-white rounded-2xl shadow-lg flex items-center justify-center hover:bg-blue-700 active:scale-95 transition-all cursor-pointer z-20"
            >
              <Plus size={24} />
            </button>
          )}
        </div>
      </div>

      {/* Chat Area */}
      <div {...imageTransfer} className={`flex-1 flex flex-col min-h-0 min-w-0 bg-[#F0F2F5] dark:bg-slate-950 relative transition-colors duration-200 ${!activeChat ? 'hidden lg:flex' : 'flex'}`}>
        {!activeChat ? (
          <div className="flex-1 flex items-center justify-center text-slate-400 flex-col gap-4">
            <div className="w-20 h-20 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center transition-colors">
              <Send size={32} className="text-slate-300 dark:text-slate-600 ml-1" />
            </div>
            <p>Sohbet etmek için bir {activeTab === "friends" ? "arkadaş" : "grup"} seçin</p>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl px-2.5 sm:px-6 h-[56px] sm:h-auto sm:py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 sm:gap-3 shadow-2xs z-10 shrink-0 transition-colors duration-200">
              <button 
                type="button"
                className="lg:hidden min-w-[44px] min-h-[44px] -ml-1 text-slate-700 dark:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-center cursor-pointer shrink-0 active:scale-95" 
                onClick={() => {
                  setShowMobileAttach(false);
                  if (pushedChatHistoryRef.current && window.history.state?.kapsChatOpen) {
                    pushedChatHistoryRef.current = false;
                    window.history.back();
                  } else {
                    setActiveChat(null);
                  }
                }}
                aria-label="Sohbet listesine geri dön"
              >
                <ChevronLeft size={23} />
              </button>
              
              {activeTab === "friends" ? (
                <div className="relative shrink-0">
                  <Avatar url={(activeChat as Friend).avatar} name={(activeChat as Friend).username} color={(activeChat as Friend).color} size={9} />
                  {onlineUsers.includes(activeChat.id) && <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 border-2 border-white dark:border-slate-900 rounded-full"></div>}
                </div>
              ) : (
                <div className="w-9 h-9 bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 rounded-full flex items-center justify-center shrink-0"><Users size={18} /></div>
              )}
              
              <div className="min-w-0 flex-1">
                <h3 className="font-bold text-sm sm:text-base text-slate-800 dark:text-slate-100 leading-tight truncate">{activeTab === "friends" ? <UserProfileLink username={(activeChat as Friend).username} userId={activeChat.id} /> : (activeChat as Group).name}</h3>
                {activeTab === "friends" ? (
                  <span className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 block truncate">{onlineUsers.includes(activeChat.id) ? 'Çevrimiçi' : 'Çevrimdışı'}</span>
                ) : (
                  <span className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 block truncate">{(activeChat as Group).members.length} Üye</span>
                )}
              </div>

              {/* Sesli Arama (1-on-1 Call) Button in DM */}
              {activeTab === "friends" && (
                <div className="ml-auto flex items-center gap-1.5 shrink-0">
                  {travelPartner === activeChat.id && (
                    <button type="button" className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-800 cursor-pointer" onClick={() => navigate(TRAVEL_PATH)}>Gezi</button>
                  )}
                  {currentCall && currentCall.peer.peerId === activeChat.id ? (
                    <button
                      type="button"
                      onClick={() => setIsMinimized(false)}
                      className="min-h-[40px] flex items-center gap-1.5 bg-emerald-600/15 hover:bg-emerald-600/20 text-emerald-600 dark:text-emerald-400 font-bold px-3 py-2 rounded-xl border border-emerald-500/30 transition-all duration-150 active:scale-95 cursor-pointer"
                    >
                      <PhoneCall size={17} />
                      <span className="font-semibold text-xs hidden sm:inline">Aramayı Aç</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startCall(activeChat.id)}
                      disabled={callState !== 'idle'}
                      aria-label="Sesli Ara"
                      className={`min-w-[42px] min-h-[42px] sm:min-w-0 flex items-center justify-center gap-2 px-3 sm:px-4 py-2 rounded-xl font-bold transition-all duration-150 active:scale-95 cursor-pointer ${
                        callState !== 'idle'
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm'
                      }`}
                    >
                      <Phone size={17} />
                      <span className="font-semibold text-xs hidden sm:inline">Ara</span>
                    </button>
                  )}
                </div>
              )}

              {/* Group Management Button in Group Chat */}
              {activeTab === "groups" && activeChat && (
                <div className="ml-auto flex items-center gap-2 shrink-0">
                  {((activeChat as Group).creator === currentUserId || currentUsername?.trim().toLowerCase() === "emirgan") ? (
                    <button
                      type="button"
                      onClick={() => {
                        setManageGroupMembers([...((activeChat as Group).members || [])]);
                        setManageGroupSearch("");
                        setShowManageGroup(true);
                        if (socket) socket.emit("get_all_users", (allUsers: any[]) => setUsers(allUsers));
                      }}
                      className="min-w-[42px] min-h-[42px] sm:min-w-0 flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all active:scale-95 cursor-pointer shrink-0"
                      title="Grup üyelerini ve yetkileri yönet"
                      aria-label="Üyeleri Yönet"
                    >
                      <Users size={16} />
                      <span className="hidden sm:inline">Üyeleri Yönet</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setManageGroupMembers([...((activeChat as Group).members || [])]);
                        setManageGroupSearch("");
                        setShowManageGroup(true);
                      }}
                      className="min-w-[42px] min-h-[42px] sm:min-w-0 flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium text-xs rounded-xl transition-all cursor-pointer shrink-0"
                      title="Grup üyelerini görüntüle"
                      aria-label="Grup Bilgisi"
                    >
                      <Users size={16} />
                      <span className="hidden sm:inline">Grup Bilgisi</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Messages */}
            <div 
              ref={chatContainerRef}
              onScroll={handleScroll}
              className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 py-3 sm:p-4 space-y-3 sm:space-y-4 min-w-0 overscroll-y-contain touch-pan-y"
            >
              {isLoadingOlder && (
                <div className="flex justify-center items-center py-2 text-slate-400 gap-2 text-xs">
                  <Loader2 size={16} className="animate-spin text-blue-500" />
                  <span>Geçmiş mesajlar yükleniyor...</span>
                </div>
              )}
              {messages.map((msg, idx) => {
                const isMine = msg.sender === currentUserId;
                const isEmirgan = currentUsername?.trim().toLowerCase() === 'emirgan';
                const canDelete = isMine || isEmirgan;
                const isLast = idx === messages.length - 1;
                const readers = isLast ? Object.entries(readReceipts).filter(([uid, mid]) => Number(uid) !== currentUserId && mid === msg.id).map(([uid]) => users.find(u => u.id === Number(uid))).filter(Boolean) : [];
                return (
                  <div key={msg.id || idx} data-message-id={msg.id}
                    onPointerDown={e => { if (activeTab === 'friends' && e.pointerType === 'touch' && !(e.target as HTMLElement).closest('button,input,a,audio,video')) longPressRef.current = setTimeout(() => { if (Number.isSafeInteger(Number(msg.id))) setReactionTarget(Number(msg.id)); }, 550); }}
                    onPointerUp={cancelLongPress} onPointerMove={cancelLongPress} onPointerCancel={cancelLongPress}
                    onContextMenu={e => { if (activeTab === 'friends' && longPressRef.current) e.preventDefault(); }}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} mb-1 w-full min-w-0`}>
                    <div className={`flex items-center gap-1.5 sm:gap-2 ${isMine ? 'flex-row-reverse' : 'flex-row'} w-full min-w-0 relative`}>
                      {/* Desktop side delete button (mobile uses the clean inside-bubble Sil action to maximize bubble width) */}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteMessage(msg.id);
                          }}
                          className="hidden md:flex shrink-0 p-2 text-red-500 hover:text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-full transition-all cursor-pointer border border-red-200 dark:border-red-900/40 bg-white dark:bg-slate-900 shadow-sm self-center active:scale-95"
                          title={isEmirgan && !isMine ? "Yönetici Olarak Sil (emirgan)" : "Mesajı Sil"}
                        >
                          <Trash2 size={16} className="shrink-0" />
                        </button>
                      )}

                      <div className={`max-w-[90%] sm:max-w-[80%] md:max-w-[75%] min-w-0 rounded-2xl p-2.5 px-3.5 shadow-xs relative overflow-hidden [overflow-wrap:anywhere] break-words ${isMine ? 'bg-[#DCF8C6] dark:bg-[#005C4B] rounded-tr-sm text-slate-900 dark:text-slate-100' : 'bg-white dark:bg-slate-800 rounded-tl-sm border border-slate-100 dark:border-slate-700 text-slate-800 dark:text-slate-100'}`}>
                        
                        {activeTab === "groups" && !isMine && (
                          <div className="flex items-center gap-2 mb-1 cursor-pointer" onClick={() => onUserClick && onUserClick(msg.sender)}>
                            <Avatar url={msg.sender_avatar} name={msg.sender_name} color={msg.sender_color} size={4} />
                            <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline truncate">{msg.sender_name}</span>
                          </div>
                        )}
                        
                        {/* Reply Context */}
                        {msg.reply_message && (
                          <div role="button" tabIndex={0} onClick={() => jumpToOriginal(Number(msg.reply_to))} onKeyDown={e => { if (e.key === "Enter") jumpToOriginal(Number(msg.reply_to)); }} className={`cursor-pointer mb-2 p-2 rounded-lg text-sm border-l-4 min-w-0 max-w-full overflow-hidden ${isMine ? 'bg-green-700/20 border-green-600 text-green-900 dark:text-green-100' : 'bg-slate-100 dark:bg-slate-700 border-blue-500 text-slate-600 dark:text-slate-300'}`}>
                            <div className="font-semibold text-xs mb-1 truncate"><UserProfileLink username={msg.reply_message.sender_name} user={msg.reply_message} /></div>
                            {msg.reply_message.type === 'text' ? <p className="truncate text-xs">{msg.reply_message.content}</p> : <span className="italic text-xs">{msg.reply_message.file_name || (msg.reply_message.type === "image" ? "📷 Fotoğraf" : msg.reply_message.type === "voice" ? "🎤 Ses kaydı" : msg.reply_message.type === "video" ? "🎬 Video" : "📎 Ek")}</span>}
                          </div>
                        )}

                        {msg.type === 'text' && <div className="privacy-sensitive text-[15px] text-slate-800 dark:text-slate-100 leading-relaxed break-words break-all [overflow-wrap:anywhere] whitespace-pre-wrap select-text"><MentionHighlight kind={activeTab === "friends" ? "dm" : "group"} target={msg.id}><p><MentionText text={msg.content}/></p></MentionHighlight></div>}
                        {msg.type === 'image' && (
                          <div className="relative group cursor-pointer overflow-hidden rounded-xl max-w-xs md:max-w-sm" onClick={() => openMediaModal(msg)}>
                            <img src={msg.content} referrerPolicy="no-referrer" alt="Fotoğraf" className="w-full object-cover rounded-xl hover:opacity-95 transition-opacity" />
                            <button className="absolute top-2 right-2 bg-black/60 hover:bg-black/80 text-white p-1.5 rounded-full opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                              <Maximize2 size={14} />
                            </button>
                          </div>
                        )}
                        {msg.type === 'video' && (
                          <div className="relative group overflow-hidden rounded-xl max-w-xs md:max-w-sm bg-black" onClick={() => openMediaModal(msg)}>
                            <ViewportVideo src={msg.content} autoPlay muted loop playsInline className="w-full rounded-xl pointer-events-none" />
                            <div 
                              className="absolute top-2 right-2 bg-black/70 hover:bg-black text-white p-1.5 rounded-full opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity z-10 flex items-center gap-1 cursor-pointer"
                              title="Büyüt ve Bilgileri Gör"
                            >
                              <Maximize2 size={14} />
                              <span className="text-xs pr-1 font-medium">Sesli İzle</span>
                            </div>
                          </div>
                        )}
                        {msg.type === 'file' && (
                          <a 
                            href={mediaDownloadUrl(msg.content, msg.file_name || "dosya")}
                            download={msg.file_name || "dosya"} 
                            target="_blank" 
                            rel="noreferrer"
                            className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${
                              isMine 
                                ? 'bg-green-700/10 hover:bg-green-700/20 border-green-300 dark:border-green-700 text-green-950 dark:text-green-100' 
                                : 'bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
                            }`}
                          >
                            <div className="p-2.5 bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 rounded-lg shrink-0">
                              <FileText size={22} />
                            </div>
                            <div className="flex-1 min-w-0 pr-2">
                              <p className="font-semibold text-sm truncate">{msg.file_name || "Belge / Dosya"}</p>
                              {msg.file_size && <p className="text-xs opacity-70">{msg.file_size}</p>}
                            </div>
                            <div className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400 shrink-0">
                              <Download size={18} />
                            </div>
                          </a>
                        )}
                        {msg.type === 'voice' && <audio src={msg.content} controls className="h-10 max-w-[200px]" />}
                        
                        {/* Reactions */}
                        {msg.reactions && msg.reactions.length > 0 && (
                          <div className="flex gap-1 mt-1">
                            {Object.entries(msg.reactions.reduce((acc: any, r: any) => {
                               acc[r.emoji] = (acc[r.emoji] || 0) + 1;
                               return acc;
                            }, {})).map(([emoji, count]: any) => (
                              <button type="button" aria-pressed={msg.reactions.some((r: any) => r.user_id === currentUserId && r.emoji === emoji)} key={emoji} className={`border text-[10px] ${msg.reactions.some((r: any) => r.user_id === currentUserId && r.emoji === emoji) ? "ring-1 ring-blue-500" : ""} rounded-full px-1.5 py-0.5 shadow-sm cursor-pointer ${isMine ? 'bg-[#DCF8C6] dark:bg-[#005C4B] border-green-300 dark:border-green-700 text-green-800 dark:text-green-100' : 'bg-slate-50 dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200'}`} onClick={() => handleReact(msg.id, emoji)}>
                                {emoji} {count > 1 && count}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Action Bar (Always visible on all screens: mobile, tablet, desktop - No hover/hidden) */}
                        <div className={`flex items-center gap-1 mt-2 pt-1.5 border-t select-none ${
                          isMine ? "border-green-600/30 justify-end" : "border-slate-200 dark:border-slate-700/60 justify-start"
                        }`}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (activeTab === 'friends' && (!Number.isSafeInteger(Number(msg.id)) || msg.status === 'sending' || msg.status === 'failed')) return;
                              setReplyTo(msg);
                              composerRef.current?.focus();
                            }}
                            className={`px-2 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                              isMine 
                                ? "text-green-950 dark:text-green-100 hover:bg-green-700/20 active:bg-green-700/30" 
                                : "text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-700/50 active:bg-slate-200"
                            }`}
                            disabled={activeTab === "friends" && (!Number.isSafeInteger(Number(msg.id)) || msg.status === "sending" || msg.status === "failed")} title="Yanıtla"
                          >
                            <Reply size={13} className="shrink-0" />
                            <span>Yanıtla</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (activeTab === "groups") handleReact(msg.id, "❤️");
                              else if (Number.isSafeInteger(Number(msg.id))) setReactionTarget(Number(msg.id));
                            }}
                            className={`px-2 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                              isMine 
                                ? "text-green-950 dark:text-green-100 hover:bg-green-700/20 active:bg-green-700/30" 
                                : "text-slate-500 hover:text-red-500 dark:text-slate-400 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-700/50 active:bg-slate-200"
                            }`}
                            title="Tepki ekle"
                          >
                            <Smile size={13} className="shrink-0" />
                            <span>Tepki</span>
                          </button>

                          {canDelete && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteMessage(msg.id);
                              }}
                              className={`px-2 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                                isMine 
                                  ? "text-red-800 dark:text-red-200 hover:bg-red-700/20 active:bg-red-700/30" 
                                  : "text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 active:bg-red-100"
                              }`}
                              title={isEmirgan && !isMine ? "Yönetici Olarak Sil (emirgan)" : "Sil"}
                            >
                              <Trash2 size={13} className="shrink-0" />
                              <span>Sil</span>
                            </button>
                          )}
                        </div>

                        <div className={`text-[10px] mt-1 flex items-center justify-end gap-1 ${isMine ? 'text-green-800/80 dark:text-green-200/80' : 'text-slate-400 dark:text-slate-500'}`}>
                          <span>{formatMessageDate(msg.created_at)}</span>
                          {isMine && activeTab === "friends" && (() => {
                            const partnerId = (activeChat as Friend)?.id;
                            const isRead = 
                              msg.status === 'read' || 
                              msg.is_read === 1 || 
                              !!msg.read_at;
                            const isDelivered = msg.status === 'delivered' || isRead;
                            if (msg.status === 'sending' || msg.status === 'failed') return <span title={msg.status === 'failed' ? 'Gönderilemedi' : 'Gönderiliyor'}>{msg.status === 'failed' ? '⚠' : '◷'}</span>;

                            if (isRead) {
                              return (
                                <span className="inline-flex items-center text-blue-500 dark:text-blue-400 font-bold ml-0.5" title="Görüldü (Okundu)">
                                  <CheckCheck size={14} className="stroke-[2.5]" />
                                </span>
                              );
                            }
                            if (isDelivered) {
                              return (
                                <span className="inline-flex items-center text-slate-400 dark:text-slate-400 ml-0.5" title="İletildi">
                                  <CheckCheck size={14} className="stroke-[2]" />
                                </span>
                              );
                            }
                            return (
                              <span className="inline-flex items-center text-slate-400 dark:text-slate-400 ml-0.5" title="Gönderildi">
                                <Check size={14} className="stroke-[2]" />
                              </span>
                            );
                          })()}
                        </div>
                      </div>
                    </div>
                    {activeTab === "groups" && isLast && readers.length > 0 && (
                      <div className={`flex gap-1 mt-1 items-center px-1 ${isMine ? 'justify-end w-full' : ''}`}>
                        {readers.slice(0, 5).map((r: any) => (
                          <div key={r.id} title={r.username} className="cursor-pointer" onClick={() => onUserClick && onUserClick(r.id)}>
                            <Avatar url={r.avatar} name={r.username} color={r.color} size={3.5} />
                          </div>
                        ))}
                        {readers.length > 5 && <span className="text-[10px] text-slate-400">+{readers.length - 5}</span>}
                      </div>
                    )}
                  </div>
                )
              })}
              
              {typingUsers.filter(id => id !== currentUserId).map(id => {
                let name = "Biri";
                if (activeTab === "friends") name = (activeChat as Friend).username;
                else {
                  const fm = friends.find(f => f.id === id);
                  if (fm) name = fm.username;
                }
                return (
                  <div key={`typing-${id}`} className="flex justify-start">
                    <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-2xl rounded-bl-none shadow-sm p-3 flex items-center gap-2 text-xs font-medium">
                       <span>{name} yazıyor</span>
                       <div className="flex gap-1 ml-1">
                         <span className="w-1.5 h-1.5 bg-slate-400 dark:bg-slate-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                         <span className="w-1.5 h-1.5 bg-slate-400 dark:bg-slate-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                         <span className="w-1.5 h-1.5 bg-slate-400 dark:bg-slate-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                       </div>
                    </div>
                  </div>
                );
              })}

              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="bg-[#f0f2f5] dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 kaps-chat-composer relative pb-safe shrink-0 z-10">
              {showMobileAttach && (
                <div className="sm:hidden px-3 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-around gap-2">
                  <label className="flex-1 min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95">
                    <ImageIcon size={17} className="text-blue-500" />
                    <span>Galeri</span>
                    <input type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { setShowMobileAttach(false); handleFileUpload(e); }} />
                  </label>
                  <label className="flex-1 min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95">
                    <Camera size={17} className="text-emerald-500" />
                    <span>Kamera</span>
                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { setShowMobileAttach(false); handleFileUpload(e); }} />
                  </label>
                  <label className="flex-1 min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95">
                    <Paperclip size={17} className="text-amber-500" />
                    <span>Dosya</span>
                    <input type="file" accept="*/*" className="hidden" onChange={(e) => { setShowMobileAttach(false); handleFileUpload(e); }} />
                  </label>
                </div>
              )}
              {replyTo && (
                <div className="absolute bottom-full left-0 w-full bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 p-2 px-3 sm:px-4 flex justify-between items-center text-xs sm:text-sm shadow-md">
                   <div className="truncate pr-2"><span className="font-semibold text-blue-600 dark:text-blue-400"><UserProfileLink username={replyTo.sender_name || (replyTo.sender === currentUserId ? currentUsername : activeTab === 'friends' ? (activeChat as Friend).username : 'Biri')} user={replyTo} /></span> kişisine yanıtlanıyor: <span className="text-slate-500 dark:text-slate-400 truncate max-w-[150px] sm:max-w-xs inline-block align-bottom">{replyTo.type === 'text' ? replyTo.content : replyTo.file_name || (replyTo.type === 'image' ? '📷 Fotoğraf' : replyTo.type === 'voice' ? '🎤 Ses kaydı' : '📎 Ek')}</span></div>
                   <button type="button" aria-label="Yanıtı iptal et" onClick={() => setReplyTo(null)} className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-red-500 font-bold text-base shrink-0 cursor-pointer">&times;</button>
                </div>
              )}
              <div className="p-2 sm:p-3 flex items-center gap-1.5 max-w-4xl mx-auto">
                {/* Mobile 1-tap attachment toggle to keep text input roomy on 360px screens */}
                <button
                  type="button"
                  onClick={() => setShowMobileAttach((v) => !v)}
                  aria-label="Ek dosya menüsü"
                  aria-expanded={showMobileAttach}
                  className={`sm:hidden min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-all shrink-0 cursor-pointer active:scale-95 ${
                    showMobileAttach
                      ? "bg-blue-600 text-white rotate-45"
                      : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                  }`}
                >
                  <Plus size={20} />
                </button>

                {/* Desktop / Tablet inline attachment icons */}
                <label className="hidden sm:flex p-2.5 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-full cursor-pointer transition-colors shrink-0" title="Fotoğraf veya Video Gönder">
                  <ImageIcon size={22} />
                  <input type="file" accept="image/*,video/*" className="hidden" onChange={handleFileUpload} />
                </label>
                <label className="hidden sm:flex p-2.5 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-full cursor-pointer transition-colors shrink-0" title="Kamera ile Çek / Gönder">
                  <Camera size={22} />
                  <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileUpload} />
                </label>
                <label className="hidden sm:flex p-2.5 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-full cursor-pointer transition-colors shrink-0" title="Belge / Dosya Gönder">
                  <Paperclip size={22} />
                  <input type="file" accept="*/*" className="hidden" onChange={handleFileUpload} />
                </label>

                <div className="flex-1 relative min-w-0">
                  {isUploading ? (
                    <div className="w-full min-h-[44px] bg-white dark:bg-slate-800 border border-blue-400 dark:border-blue-500 py-2 px-3.5 rounded-2xl shadow-2xs text-sm text-blue-600 dark:text-blue-400 font-medium flex items-center gap-2">
                      <Loader2 size={16} className="animate-spin shrink-0" />
                      <span className="truncate" role="progressbar" aria-label="Dosya yükleniyor" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgress}>Yükleniyor… %{uploadProgress}</span>
                    </div>
                  ) : (
                    <form onSubmit={handleSendText}>
                      <MentionInput kind={activeTab === "friends" ? "dm" : "group"} scope={activeTab === "friends" ? `${currentUserId}:${activeChat?.id}` : activeChat?.id}
                        ref={composerRef} type="text" data-chat-composer enterKeyHint="send"
                        placeholder="Mesaj yazın..." 
                        maxLength={1000}
                        className="w-full min-h-[44px] bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 focus:ring-2 focus:ring-blue-500 focus:outline-none py-2 px-3.5 rounded-2xl shadow-2xs text-base sm:text-[15px]"
                        value={text}
                        onChange={handleTyping}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && e.nativeEvent.isComposing) { e.preventDefault(); return; }
                          if (e.key === "Enter" && !e.shiftKey) {
                            const prefs = loadPreferences();
                            if (!prefs.chatSendOnEnter && !matchMedia("(pointer: coarse)").matches) {
                              e.preventDefault();
                            }
                          }
                        }}
                      />
                    </form>
                  )}
                </div>
                {text.trim() ? (
                  <button type="button" onClick={handleSendText} aria-label="Gönder" className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-blue-600 hover:bg-blue-700 text-white rounded-full transition-colors shadow-md shrink-0 cursor-pointer active:scale-95">
                    <Send size={19} />
                  </button>
                ) : (
                  <button 
                    type="button"
                    aria-label="Ses kaydı gönder"
                    onMouseDown={startRecording} 
                    onMouseUp={stopRecording}
                    onMouseLeave={stopRecording}
                    onTouchStart={startRecording}
                    onTouchEnd={stopRecording}
                    className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors shadow-md shrink-0 cursor-pointer ${isRecording ? 'bg-red-500 text-white animate-pulse scale-110' : 'bg-blue-600 hover:bg-blue-700 text-white'}`}
                  >
                    <Mic size={19} />
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
      
      {/* Create Group Modal */}
      {showCreateGroup && (
        <div className="mobile-window fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-sm overflow-hidden flex flex-col max-h-[85vh] shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900 dark:text-slate-100">Yeni Grup Oluştur</h3>
              <button onClick={() => setShowCreateGroup(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer">
                <X size={20} />
              </button>
            </div>
            
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
              <input 
                type="text" 
                placeholder="Grup Adı" 
                value={newGroupName}
                onChange={e => setNewGroupName(e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-slate-400 dark:placeholder-slate-500 text-sm"
              />
              <input 
                type="text" 
                placeholder="Kullanıcı Ara (Tüm Kullanıcılar)..." 
                value={createGroupSearch}
                onChange={e => setCreateGroupSearch(e.target.value)}
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-slate-400 dark:placeholder-slate-500"
              />
            </div>
            
            <div className="p-4 flex-1 overflow-y-auto">
              <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3 uppercase tracking-wider">Üye Seçimi (Tüm Kullanıcılar)</h4>
              <div className="space-y-2">
                {(() => {
                  const availableUsers = users.filter(u => 
                    u.id !== currentUserId && 
                    (u.username || "").toLowerCase().includes(createGroupSearch.toLowerCase().trim())
                  );
                  if (availableUsers.length === 0) {
                    return <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-4">Kullanıcı bulunamadı.</p>;
                  }
                  return availableUsers.map(u => (
                    <label key={u.id} className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors">
                      <input 
                        type="checkbox" 
                        checked={selectedFriends.includes(u.id)}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedFriends([...selectedFriends, u.id]);
                          else setSelectedFriends(selectedFriends.filter(id => id !== u.id));
                        }}
                        className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500 cursor-pointer"
                      />
                      <Avatar url={u.avatar} name={u.username} color={u.color} size={8} />
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate"><UserProfileLink username={u.username} user={u} /></span>
                    </label>
                  ));
                })()}
              </div>
            </div>
            
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <button 
                onClick={handleCreateGroup}
                disabled={!newGroupName.trim() || selectedFriends.length === 0}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold transition-all shadow-md shadow-blue-500/20 active:scale-98 cursor-pointer"
              >
                Grubu Oluştur ({selectedFriends.length} Kişi)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manage Group Members Modal */}
      {showManageGroup && activeChat && "creator" in activeChat && (
        <div className="mobile-window fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-md overflow-hidden flex flex-col max-h-[85vh] shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-lg text-slate-900 dark:text-slate-100 leading-tight">
                  {(activeChat as Group).creator === currentUserId || currentUsername?.trim().toLowerCase() === "emirgan" 
                    ? "Grup Üyelerini Yönet" 
                    : "Grup Bilgisi & Üyeler"}
                </h3>
                <p className="text-xs text-blue-600 dark:text-blue-400 font-semibold">{(activeChat as Group).name}</p>
              </div>
              <button onClick={() => setShowManageGroup(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer">
                <X size={20} />
              </button>
            </div>
            
            <div className="p-4 flex-1 overflow-y-auto space-y-4">
              {/* Current Members */}
              <div>
                <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 uppercase tracking-wider">
                  Mevcut Üyeler ({manageGroupMembers.length})
                </h4>
                <div className="space-y-2">
                  {manageGroupMembers.map(mId => {
                    const u = users.find(user => user.id === mId) || { id: mId, username: `Kullanıcı #${mId}`, avatar: null, color: "#3b82f6" };
                    const isCreatorOfGroup = mId === (activeChat as Group).creator;
                    const canManage = (activeChat as Group).creator === currentUserId || currentUsername?.trim().toLowerCase() === "emirgan";
                    return (
                      <div key={mId} className="flex items-center justify-between p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar url={u.avatar} name={u.username} color={u.color} size={8} />
                          <div className="truncate">
                            <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate block"><UserProfileLink username={u.username} user={u} /></span>
                            {isCreatorOfGroup ? (
                              <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-100 dark:bg-amber-950/60 px-1.5 py-0.5 rounded-md">Kurucu</span>
                            ) : (
                              <span className="text-[10px] text-slate-400">Üye</span>
                            )}
                          </div>
                        </div>
                        {canManage && !isCreatorOfGroup && (
                          <button
                            type="button"
                            onClick={() => setManageGroupMembers(prev => prev.filter(id => id !== mId))}
                            className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0"
                            title="Üyeyi gruptan çıkar"
                          >
                            Çıkar
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Add New Members (Only if Owner / Admin) */}
              {((activeChat as Group).creator === currentUserId || currentUsername?.trim().toLowerCase() === "emirgan") && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 uppercase tracking-wider">
                    Yeni Üye Ekle
                  </h4>
                  <input 
                    type="text" 
                    placeholder="Kullanıcı Ara (Tüm Kullanıcılar)..." 
                    value={manageGroupSearch}
                    onChange={e => setManageGroupSearch(e.target.value)}
                    className="w-full px-3.5 py-2 mb-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-slate-400"
                  />
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {users
                      .filter(u => !manageGroupMembers.includes(u.id) && (u.username || "").toLowerCase().includes(manageGroupSearch.toLowerCase().trim()))
                      .slice(0, 20)
                      .map(u => (
                        <div key={u.id} className="flex items-center justify-between p-2 hover:bg-slate-50 dark:hover:bg-slate-800/80 rounded-xl transition-colors">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar url={u.avatar} name={u.username} color={u.color} size={7} />
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate"><UserProfileLink username={u.username} user={u} /></span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setManageGroupMembers(prev => [...prev, u.id])}
                            className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer shrink-0"
                          >
                            + Ekle
                          </button>
                        </div>
                      ))}
                    {users.filter(u => !manageGroupMembers.includes(u.id) && (u.username || "").toLowerCase().includes(manageGroupSearch.toLowerCase().trim())).length === 0 && (
                      <p className="text-xs text-slate-400 text-center py-2">Eklenecek kullanıcı bulunamadı.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
            
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex flex-col gap-2">
              {((activeChat as Group).creator === currentUserId || currentUsername?.trim().toLowerCase() === "emirgan") && (
                <>
                  <button 
                    onClick={() => {
                      if (!socket) return;
                      socket.emit("update_group_members", { groupId: activeChat.id, members: manageGroupMembers }, (res: any) => {
                        if (res?.success && res?.group) {
                          setGroups(prev => prev.map(g => g.id === res.group.id ? res.group : g));
                          setActiveChat(res.group);
                          setShowManageGroup(false);
                        } else if (res?.error) {
                          alert(res.error);
                        }
                      });
                    }}
                    className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold transition-all shadow-md active:scale-98 cursor-pointer"
                  >
                    Değişiklikleri Kaydet
                  </button>
                  <button 
                    onClick={() => {
                      if (!socket) return;
                      if (confirm(`"${(activeChat as Group).name}" grubunu silmek istediğinize emin misiniz? Tüm mesajlar silinecektir.`)) {
                        socket.emit("delete_group", { groupId: activeChat.id }, (res: any) => {
                          if (res?.success) {
                            setGroups(prev => prev.filter(g => g.id !== activeChat.id));
                            setActiveChat(null);
                            setShowManageGroup(false);
                          } else if (res?.error) {
                            alert(res.error);
                          }
                        });
                      }
                    }}
                    className="w-full py-2 bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400 rounded-xl font-semibold text-xs transition-all cursor-pointer"
                  >
                    Grubu Sil
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Instagram-style Media Modal */}
      {activeModalData && (
        <MediaModal
          data={activeModalData}
          onClose={() => setActiveModalData(null)}
          onUserClick={onUserClick}
        />
      )}
    </div>
  );
}

