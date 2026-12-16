import React, { useState, useEffect, useRef, useMemo, useCallback, startTransition } from 'react';
import { useSocket } from '../../context/SocketContext';
import { useAuth } from '../../context/AuthContext';
import { useAlert } from '../../context/AlertContext';
import { useNavigate, useLocation } from 'react-router-dom';
import PageHeader from '../../components/PageHeader/PageHeader';
import * as chatApi from '../../api/chatApi';
import api from '../../api/axios';
import { canContact } from '../../config/contact';
import type { ChatRoom, ChatMessage, ChatParticipant, ChatMember, RegisteredContact } from '../../api/chatApi';
import type { OnlineUser, Department, Ticket } from './types';
import { formatMessageDateGroup, parseMeetingMessage, getMeetingEventStatus } from './types';

import { ChatSidebar } from './components/ChatSidebar';
import { ChatHeader } from './components/ChatHeader';
import { ChatMessagesArea } from './components/ChatMessagesArea';
import { ChatInputArea } from './components/ChatInputArea';
import { InAppVideoConference } from './components/InAppVideoConference';
import { ChatMembersPanel } from './components/ChatMembersPanel';
import { NewChatModal } from './components/NewChatModal';
import { MeetingInviteModal } from './components/MeetingInviteModal';
import { DeleteMessageModal } from './components/DeleteMessageModal';
import {
  VideoCameraIcon,
  ChatBubbleLeftRightIcon,
  UserGroupIcon,
  BuildingOffice2Icon,
  TicketIcon,
  PlusIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/solid';

import styles from './ChatPage.module.css';

export default function ChatPage() {
  const { socket, connected } = useSocket();
  const { showSuccess, showInfo, showError } = useAlert();
  const navigate = useNavigate();
  const location = useLocation();

  // In-Page Chat Deletion Notification State
  const [deletedNotice, setDeletedNotice] = useState<{ text: string; timestamp: string } | null>(null);

  useEffect(() => {
    if (deletedNotice) {
      const timer = setTimeout(() => {
        setDeletedNotice(null);
      }, 6000);
      return () => clearTimeout(timer);
    }
  }, [deletedNotice]);

  // Primary Conversation State
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [selectedRoom, setSelectedRoom] = useState<ChatRoom | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [participants, setParticipants] = useState<ChatParticipant[]>([]);
  const [messageText, setMessageText] = useState('');
  const [typingUsers, setTypingUsers] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'direct' | 'department' | 'ticket' | 'video'>('all');
  const [unreadCount, setUnreadCount] = useState(0);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showMembersPanel, setShowMembersPanel] = useState(false);

  // Message Deletion State
  const [messageToDelete, setMessageToDelete] = useState<ChatMessage | null>(null);
  const [deletingMessage, setDeletingMessage] = useState(false);

  // ===================== VIEW MODE STATE =====================
  // 'chat': Pure text chat
  // 'video': 100% in-app native WebRTC video conference
  // 'split': Side-by-side view with both Video & Text Chat
  const [activeViewMode, setActiveViewMode] = useState<'chat' | 'video' | 'split'>('chat');
  const [isVideoActive, setIsVideoActive] = useState(false);

  // New Chat Modal State
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [allUsers, setAllUsers] = useState<OnlineUser[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [modalUserTab, setModalUserTab] = useState<'all' | 'online' | 'admin'>('all');
  const [chatType, setChatType] = useState<'direct' | 'department' | 'ticket' | 'video_conference'>('direct');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState('');
  const [newChatName, setNewChatName] = useState('');
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [modalMembers, setModalMembers] = useState<ChatMember[]>([]);
  const [loadingModalMembers, setLoadingModalMembers] = useState(false);

  // Video Conference Creation in New Chat Modal
  const [videoConferenceTarget, setVideoConferenceTarget] = useState<'user' | 'department' | 'ticket'>('user');
  const [conferenceTitle, setConferenceTitle] = useState('');
  const [conferenceScheduleMode, setConferenceScheduleMode] = useState<'now' | 'scheduled'>('now');
  const [conferenceScheduledTime, setConferenceScheduledTime] = useState<string>('');
  const [conferenceDurationMinutes, setConferenceDurationMinutes] = useState<number>(30);
  const [conferenceScreenShare, setConferenceScreenShare] = useState<boolean>(true);
  const [conferenceStartAudioMuted, setConferenceStartAudioMuted] = useState<boolean>(false);
  const [conferenceStartVideoMuted, setConferenceStartVideoMuted] = useState<boolean>(false);

  // Customizable Meeting Invitation State
  const [showMeetModal, setShowMeetModal] = useState(false);
  const [meetingPlatform, setMeetingPlatform] = useState<'dms_conference' | 'google_meet' | 'custom'>('dms_conference');
  const [meetUrl, setMeetUrl] = useState('');
  const [selectedRecipientEmails, setSelectedRecipientEmails] = useState<string[]>([]);
  const [selectedRoleFilter, setSelectedRoleFilter] = useState<string>('all');
  const [meetTitle, setMeetTitle] = useState('');
  const [meetNotes, setMeetNotes] = useState('');
  const [meetingScreenShare, setMeetingScreenShare] = useState(true);
  const [meetingStartAudioMuted, setMeetingStartAudioMuted] = useState(false);
  const [meetingStartVideoMuted, setMeetingStartVideoMuted] = useState(false);
  const [meetingRequireRegisteredOnly, setMeetingRequireRegisteredOnly] = useState(true);
  const [meetingPasscode, setMeetingPasscode] = useState('');
  const [meetingScheduleMode, setMeetingScheduleMode] = useState<'now' | 'scheduled'>('now');
  const [meetingScheduledTime, setMeetingScheduledTime] = useState<string>('');
  const [meetingDurationMinutes, setMeetingDurationMinutes] = useState<number>(30);
  const [sendingMeetInvite, setSendingMeetInvite] = useState(false);
  const [meetSuccessMsg, setMeetSuccessMsg] = useState('');
  const [registeredContacts, setRegisteredContacts] = useState<RegisteredContact[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [contactSearchQuery, setContactSearchQuery] = useState('');
  const [incomingMeetingInvite, setIncomingMeetingInvite] = useState<any | null>(null);

  // Whole Page View & Sidebar Collapse State
  const [isWholePageMode, setIsWholePageMode] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingEmitRef = useRef<number>(0);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const refreshRoomsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const meetSuccessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { user: authUser } = useAuth();
  const currentUser = useMemo(() => {
    if (authUser) return authUser;
    try {
      return JSON.parse(localStorage.getItem('user') || '{}');
    } catch {
      return {};
    }
  }, [authUser]);

  // Reset layout scroll on mount and clean up all chat timers on unmount
  useEffect(() => {
    const mountScrollRafId = requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      const content = document.querySelector('main');
      if (content && content.scrollTop !== 0) {
        content.scrollTop = 0;
      }
    });

    return () => {
      cancelAnimationFrame(mountScrollRafId);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
      if (refreshRoomsTimerRef.current) clearTimeout(refreshRoomsTimerRef.current);
      if (meetSuccessTimerRef.current) clearTimeout(meetSuccessTimerRef.current);
    };
  }, []);

  // Auto-scroll ONLY the chat messages container to bottom cleanly in rAF without overlapping timers
  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    if (scrollTimerRef.current) {
      clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = null;
    }
    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
    scrollTimerRef.current = setTimeout(() => {
      scrollTimerRef.current = null;
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = null;
        const container = messagesEndRef.current?.parentElement;
        if (!container) return;
        if (behavior === 'smooth' && typeof container.scrollTo === 'function') {
          container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
        } else {
          container.scrollTop = container.scrollHeight;
        }
      });
    }, 50);
  }, []);

  const selectedRoomRef = useRef<ChatRoom | null>(null);
  useEffect(() => {
    selectedRoomRef.current = selectedRoom;
  }, [selectedRoom]);

  const hasLoadedRoomsOnce = useRef(false);
  const handledLocationTargetRef = useRef<string | null>(null);
  const recentlyDeletedIdsRef = useRef<Set<string>>(new Set());

  // 1. Initial Rooms and Unread Counts (Stable callback, no infinite loop)
  const loadRooms = useCallback(async () => {
    try {
      if (!hasLoadedRoomsOnce.current) {
        setLoading(true);
      }
      const [roomsRes, unreadRes] = await Promise.all([
        chatApi.fetchUserRooms(),
        chatApi.fetchUnreadCount(),
      ]);

      const fetchedRooms: ChatRoom[] = roomsRes.data.data || [];
      const unreadCountVal = (unreadRes.data.data as any)?.count ?? 0;

      setRooms(fetchedRooms);
      setUnreadCount(unreadCountVal);
      hasLoadedRoomsOnce.current = true;
      return fetchedRooms;
    } catch (err) {
      console.error('Failed to load chat rooms:', err);
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isCancelled = false;

    const initRoomsAndSelection = async () => {
      // Pre-fetch all chat users early so online indicators and presence resolution work accurately
      chatApi.fetchChatUsers().then((res) => {
        if (!isCancelled && res.data?.data) {
          setAllUsers(res.data.data);
        }
      }).catch(() => {});

      const fetchedRooms = await loadRooms();
      if (isCancelled) return;

      const searchParams = new URLSearchParams(location.search);
      const queryRoomId = searchParams.get('roomId') || searchParams.get('room');
      const queryAutoVideo = searchParams.get('video') === 'true' || searchParams.get('mode') === 'video';

      const targetRoomId = (location.state as any)?.selectedRoomId || queryRoomId;
      const shouldAutoVideo = (location.state as any)?.autoJoinVideo || queryAutoVideo;

      if (targetRoomId && handledLocationTargetRef.current !== targetRoomId) {
        handledLocationTargetRef.current = targetRoomId;
        const found = fetchedRooms.find((r) => r.id === targetRoomId);
        if (found) {
          setSelectedRoom(found);
        } else {
          try {
            const res = await chatApi.fetchRoomById(targetRoomId);
            if (!isCancelled && res.data?.data) {
              const directRoom = res.data.data;
              setSelectedRoom(directRoom);
              setRooms((prev) => (prev.some((r) => r.id === directRoom.id) ? prev : [directRoom, ...prev]));
            }
          } catch (err) {
            console.error('Failed to load room by target ID:', err);
          }
        }
        if (shouldAutoVideo) {
          setIsVideoActive(true);
          setActiveViewMode('video');
        }
      } else if (!selectedRoomRef.current && fetchedRooms.length > 0) {
        setSelectedRoom(fetchedRooms[0]);
      }
    };

    initRoomsAndSelection();

    return () => {
      isCancelled = true;
    };
  }, [loadRooms, location.state, location.search]);

  // 2. Load Messages and Participants when Selected Room Changes
  useEffect(() => {
    setTypingUsers(new Set());
    if (!selectedRoom) {
      setMessages([]);
      setParticipants([]);
      return;
    }

    let isCancelled = false;

    const loadRoomData = async () => {
      try {
        const [msgRes, partRes] = await Promise.all([
          chatApi.fetchRoomMessages(selectedRoom.id),
          chatApi.fetchRoomParticipants(selectedRoom.id),
        ]);

        if (!isCancelled) {
          setMessages(msgRes.data.data || []);
          setParticipants(partRes.data.data || []);
          scrollToBottom('auto');
        }

        // Mark as read
        if (selectedRoom.unread_count && selectedRoom.unread_count > 0) {
          await chatApi.markMessagesAsRead(selectedRoom.id);
          if (!isCancelled) {
            setRooms((prev) =>
              prev.map((r) => (r.id === selectedRoom.id ? { ...r, unread_count: 0 } : r))
            );
            setUnreadCount((prev) => Math.max(0, prev - (selectedRoom.unread_count || 0)));
          }
        }
      } catch (err) {
        console.error('Failed to load messages or participants:', err);
      }
    };

    loadRoomData();

    return () => {
      isCancelled = true;
    };
  }, [selectedRoom?.id, scrollToBottom]);

  // Keep Socket room membership synchronized cleanly without re-fetching room messages
  useEffect(() => {
    if (!selectedRoom?.id || !socket || !connected) return;
    const roomId = selectedRoom.id;
    socket.emit('join-room', roomId);
    return () => {
      if (socket.connected) {
        socket.emit('leave-room', roomId);
      }
    };
  }, [selectedRoom?.id, socket, connected]);

  const loadRoomsRef = useRef(loadRooms);
  loadRoomsRef.current = loadRooms;
  const showInfoRef = useRef(showInfo);
  showInfoRef.current = showInfo;
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;

  const scheduleRefreshRooms = useCallback(() => {
    if (refreshRoomsTimerRef.current) clearTimeout(refreshRoomsTimerRef.current);
    refreshRoomsTimerRef.current = setTimeout(() => {
      refreshRoomsTimerRef.current = null;
      loadRoomsRef.current();
    }, 250);
  }, []);

  // 3. Socket.IO Listeners registered once per socket instance (uses refs so switching rooms doesn't teardown listeners)
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (msg: ChatMessage) => {
      const activeRoom = selectedRoomRef.current;
      if (activeRoom && msg.room_id === activeRoom.id) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        scrollToBottom('smooth');
      } else {
        setRooms((prev) =>
          prev.map((r) =>
            r.id === msg.room_id
              ? {
                  ...r,
                  last_message: msg.message,
                  last_message_at: msg.created_at,
                  unread_count: (r.unread_count || 0) + 1,
                }
              : r
          )
        );
        setUnreadCount((prev) => prev + 1);
      }
    };

    const handleMeetingInvite = (data: any) => {
      setIncomingMeetingInvite(data);
      showInfoRef.current(
        `${data.senderName} (${data.senderRole}) invited you to: ${data.meetingTitle}`,
        'Video Conference Invite'
      );
      scheduleRefreshRooms();
    };

    const handleRoomCreated = (newRoom: any) => {
      setRooms((prev) => {
        if (prev.some((r) => r.id === newRoom.id)) return prev;
        return [newRoom, ...prev];
      });
      showInfoRef.current(`New chat room opened: ${newRoom.name || 'Conversation'}`, 'Chat Created');
    };

    const handleRealtimeNotification = (notif: any) => {
      if (notif?.type === 'chat' || notif?.roomId) {
        showInfoRef.current(notif.message || notif.title, notif.title || 'Chat Notification');
        scheduleRefreshRooms();
      }
    };

    const handleUserTyping = ({ roomId, firstName, lastName }: any) => {
      if (selectedRoomRef.current && roomId === selectedRoomRef.current.id) {
        const name = `${firstName} ${lastName}`.trim();
        setTypingUsers((prev) => {
          if (prev.has(name)) return prev;
          return new Set(prev).add(name);
        });
      }
    };

    const handleUserStoppedTyping = ({ roomId, firstName, lastName }: any) => {
      if (selectedRoomRef.current && roomId === selectedRoomRef.current.id) {
        const name = `${firstName} ${lastName}`.trim();
        setTypingUsers((prev) => {
          if (!prev.has(name)) return prev;
          const next = new Set(prev);
          next.delete(name);
          return next;
        });
      }
    };

    const handleDirectRoomCreated = (newRoom: any) => {
      setRooms((prev) => {
        if (prev.some((r) => r.id === newRoom.id)) return prev;
        return [newRoom, ...prev];
      });
      showInfoRef.current(`New direct chat started: ${newRoom.name || 'Direct Conversation'}`, 'Chat Created');
    };

    const handleMessageDeleted = ({
      messageId,
      deletedBy,
      senderId,
    }: {
      messageId: string;
      roomId?: string;
      deletedBy?: string;
      senderId?: string;
    }) => {
      if (recentlyDeletedIdsRef.current.has(messageId)) {
        recentlyDeletedIdsRef.current.delete(messageId);
        return;
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, is_deleted: true, message: '', attachment_path: undefined }
            : m
        )
      );
      const userNow = currentUserRef.current;
      const isCreator = Boolean(
        (deletedBy && userNow?.id && String(deletedBy).trim() === String(userNow.id).trim()) ||
        (senderId && userNow?.id && String(senderId).trim() === String(userNow.id).trim())
      );
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const noticeText = isCreator ? 'you deleted chat' : 'the creator deleted the chat created';
      setDeletedNotice({
        text: noticeText,
        timestamp: timeStr,
      });
      if (!isCreator) {
        showInfoRef.current(noticeText, 'Chat Deleted');
      }
    };

    const handleUserOnline = ({ userId }: { userId: string }) => {
      setParticipants((prev) =>
        prev.some((p) => p.user_id === userId && !p.is_online)
          ? prev.map((p) => (p.user_id === userId ? { ...p, is_online: true } : p))
          : prev
      );
      setAllUsers((prev) =>
        prev.some((u) => u.id === userId && !u.is_online)
          ? prev.map((u) => (u.id === userId ? { ...u, is_online: true } : u))
          : prev
      );
      setRooms((prev) =>
        prev.some((r) => r.room_type === 'direct' && r.other_user_id === userId && !r.other_user_online)
          ? prev.map((r) =>
              r.room_type === 'direct' && r.other_user_id === userId
                ? { ...r, other_user_online: true }
                : r
            )
          : prev
      );
    };

    const handleUserOffline = ({ userId }: { userId: string }) => {
      setParticipants((prev) =>
        prev.some((p) => p.user_id === userId && p.is_online)
          ? prev.map((p) => (p.user_id === userId ? { ...p, is_online: false } : p))
          : prev
      );
      setAllUsers((prev) =>
        prev.some((u) => u.id === userId && u.is_online)
          ? prev.map((u) => (u.id === userId ? { ...u, is_online: false } : u))
          : prev
      );
      setRooms((prev) =>
        prev.some((r) => r.room_type === 'direct' && r.other_user_id === userId && r.other_user_online)
          ? prev.map((r) =>
              r.room_type === 'direct' && r.other_user_id === userId
                ? { ...r, other_user_online: false }
                : r
            )
          : prev
      );
    };

    socket.on('new-message', handleNewMessage);
    socket.on('message-deleted', handleMessageDeleted);
    socket.on('meeting-invite-received', handleMeetingInvite);
    socket.on('direct-room-created', handleDirectRoomCreated);
    socket.on('ticket-room-created', handleRoomCreated);
    socket.on('department-room-created', handleRoomCreated);
    socket.on('room-created', handleRoomCreated);
    socket.on('notification', handleRealtimeNotification);
    socket.on('user-typing', handleUserTyping);
    socket.on('user-stopped-typing', handleUserStoppedTyping);
    socket.on('user-online', handleUserOnline);
    socket.on('user-offline', handleUserOffline);

    return () => {
      socket.off('new-message', handleNewMessage);
      socket.off('message-deleted', handleMessageDeleted);
      socket.off('meeting-invite-received', handleMeetingInvite);
      socket.off('direct-room-created', handleDirectRoomCreated);
      socket.off('ticket-room-created', handleRoomCreated);
      socket.off('department-room-created', handleRoomCreated);
      socket.off('room-created', handleRoomCreated);
      socket.off('notification', handleRealtimeNotification);
      socket.off('user-typing', handleUserTyping);
      socket.off('user-stopped-typing', handleUserStoppedTyping);
      socket.off('user-online', handleUserOnline);
      socket.off('user-offline', handleUserOffline);
    };
  }, [socket, scrollToBottom, scheduleRefreshRooms]);

  const messageTextRef = useRef(messageText);
  messageTextRef.current = messageText;

  // 4. Send Chat Message
  const handleSendMessage = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    const activeRoom = selectedRoomRef.current;
    const raw = messageTextRef.current;
    if (!activeRoom || !raw.trim() || sending) return;

    const text = raw.trim();
    setMessageText('');
    setSending(true);

    try {
      const res = await chatApi.sendMessage({
        roomId: activeRoom.id,
        message: text,
        messageType: 'text',
      });

      if (res.data?.data) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === res.data.data.id)) return prev;
          return [...prev, res.data.data];
        });
        scrollToBottom('smooth');
      }
    } catch (err) {
      console.error('Failed to send message:', err);
      setMessageText(text);
    } finally {
      setSending(false);
    }
  }, [sending, scrollToBottom]);

  // 5. Send File Attachment
  const handleFileSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const activeRoom = selectedRoomRef.current;
    if (!file || !activeRoom) return;

    const formData = new FormData();
    formData.append('attachment', file);
    formData.append('file', file);
    formData.append('roomId', activeRoom.id);
    formData.append('message', `Shared file: ${file.name}`);
    formData.append('messageType', file.type.startsWith('image/') ? 'image' : 'file');

    try {
      setSending(true);
      const res = await api.post('/chat/attachment', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.data) {
        setMessages((prev) => [...prev, res.data.data]);
        scrollToBottom('smooth');
      }
    } catch (err) {
      console.error('Failed to upload attachment:', err);
      alert('Failed to upload file. Please ensure it is an approved format under 10MB.');
    } finally {
      setSending(false);
      e.target.value = '';
    }
  }, [scrollToBottom]);

  // 6. Throttled typing notifications (avoid socket emit on every keystroke)
  const handleTyping = useCallback(() => {
    const activeRoom = selectedRoomRef.current;
    if (!socket?.connected || !activeRoom) return;
    const now = Date.now();
    if (now - lastTypingEmitRef.current > 1500) {
      lastTypingEmitRef.current = now;
      socket.emit('typing-start', activeRoom.id);
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    const roomId = activeRoom.id;
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit('typing-stop', roomId);
    }, 2000);
  }, [socket]);

  // 6b. Message Deletion
  const handleRequestDeleteMessage = useCallback((msg: ChatMessage) => {
    setMessageToDelete(msg);
  }, []);

  const handleConfirmDeleteMessage = async (deleteType: 'everyone' | 'for_me' = 'everyone') => {
    if (!messageToDelete) return;
    const msgId = messageToDelete.id;
    recentlyDeletedIdsRef.current.add(msgId);
    setDeletingMessage(true);
    try {
      await chatApi.deleteMessage(msgId, deleteType);

      if (deleteType === 'for_me') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  is_deleted: true,
                  is_deleted_for_me: true,
                  message: '',
                  attachment_path: undefined,
                }
              : m
          )
        );
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? { ...m, is_deleted: true, message: '', attachment_path: undefined }
              : m
          )
        );
      }

      const noticeText =
        deleteType === 'everyone'
          ? 'you deleted chat'
          : 'the chat deleted for you';
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setDeletedNotice({
        text: noticeText,
        timestamp: timeStr,
      });
      showSuccess(noticeText, 'Chat Deleted');
      setMessageToDelete(null);
    } catch (err: any) {
      recentlyDeletedIdsRef.current.delete(msgId);
      console.error('Failed to delete message:', err);
      showError(err.response?.data?.message || 'Failed to delete message. Please try again.', 'Delete Failed');
    } finally {
      setDeletingMessage(false);
    }
  };

  // 7. Filtering and Derived State
  const roomTypeCounts = useMemo(() => {
    return {
      all: rooms.length,
      direct: rooms.filter((r) => r.room_type === 'direct').length,
      department: rooms.filter((r) => r.room_type === 'department').length,
      ticket: rooms.filter((r) => r.room_type === 'ticket').length,
      video: rooms.filter((r) =>
        Boolean(
          r.last_message?.includes('[VIDEO_CONFERENCE]') ||
          r.last_message?.includes('[GOOGLE_MEET_CALL]') ||
          r.last_message?.toLowerCase().includes('video conference') ||
          r.name?.toLowerCase().includes('conference')
        )
      ).length,
    };
  }, [rooms]);

  const displayRooms = useMemo(() => {
    let list = rooms;
    if (activeFilter === 'video') {
      list = list.filter((r) =>
        Boolean(
          r.last_message?.includes('[VIDEO_CONFERENCE]') ||
          r.last_message?.includes('[GOOGLE_MEET_CALL]') ||
          r.last_message?.toLowerCase().includes('video conference') ||
          r.name?.toLowerCase().includes('conference')
        )
      );
    } else if (activeFilter !== 'all') {
      list = list.filter((r) => r.room_type === activeFilter);
    }
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      list = list.filter((r) => r.name?.toLowerCase().includes(q));
    }
    return list;
  }, [rooms, activeFilter, searchTerm]);

  const messageGroups = useMemo(() => {
    const groups: { date: string; items: ChatMessage[] }[] = [];
    let currentDate = '';
    let currentGroup: ChatMessage[] = [];

    messages.forEach((msg) => {
      const msgDate = formatMessageDateGroup(msg.created_at);
      if (msgDate !== currentDate) {
        if (currentGroup.length > 0) {
          groups.push({ date: currentDate, items: currentGroup });
        }
        currentDate = msgDate;
        currentGroup = [msg];
      } else {
        currentGroup.push(msg);
      }
    });

    if (currentGroup.length > 0) {
      groups.push({ date: currentDate, items: currentGroup });
    }

    return groups;
  }, [messages]);

  const onlineParticipants = useMemo(() => participants.filter((p) => p.is_online), [participants]);

  const directPartner = useMemo(() => {
    if (selectedRoom?.room_type !== 'direct') return null;
    return participants.find((p) => p.user_id !== currentUser.id) || null;
  }, [selectedRoom, participants, currentUser.id]);

  const isDirectPartnerOnline = useMemo(() => {
    if (directPartner) return Boolean(directPartner.is_online);
    if (selectedRoom?.room_type === 'direct') return Boolean(selectedRoom.other_user_online);
    return false;
  }, [directPartner, selectedRoom]);

  const isUserOnline = useCallback(
    (userId?: string, userEmail?: string) => {
      if (!userId && !userEmail) return false;
      if (userId === currentUser.id) return true;
      if (currentUser.email && userEmail && currentUser.email.toLowerCase() === userEmail.toLowerCase()) {
        return true;
      }

      if (userId) {
        const part = participants.find((p) => p.user_id === userId);
        if (part && part.is_online !== undefined) return Boolean(part.is_online);

        const u = allUsers.find((user) => user.id === userId);
        if (u && u.is_online !== undefined) return Boolean(u.is_online);
      }

      if (userEmail) {
        const lowerEmail = userEmail.toLowerCase();
        const partByEmail = participants.find((p) => p.email?.toLowerCase() === lowerEmail);
        if (partByEmail && partByEmail.is_online !== undefined) return Boolean(partByEmail.is_online);

        const uByEmail = allUsers.find((user) => user.email?.toLowerCase() === lowerEmail);
        if (uByEmail && uByEmail.is_online !== undefined) return Boolean(uByEmail.is_online);
      }

      if (selectedRoom?.room_type === 'direct') {
        if (
          directPartner &&
          (directPartner.user_id === userId ||
            (directPartner.email && userEmail && directPartner.email.toLowerCase() === userEmail.toLowerCase()))
        ) {
          return Boolean(directPartner.is_online);
        }
        return Boolean(selectedRoom.other_user_online);
      }

      return false;
    },
    [currentUser.id, currentUser.email, participants, allUsers, selectedRoom, directPartner]
  );

  // ===================== MEETING INVITATION MODAL LOGIC =====================
  const openMeetModal = async () => {
    setMeetingPlatform('dms_conference');
    setMeetTitle(
      selectedRoom
        ? `${selectedRoom.name} - Support Video Call`
        : 'Help Desk In-App Video Conference & Screen Sharing'
    );
    setMeetNotes('');
    setMeetSuccessMsg('');
    setSelectedRoleFilter('all');
    setMeetingScheduleMode('now');
    setMeetingScheduledTime('');
    setMeetingDurationMinutes(30);

    const roomUrl = `https://meet.dms.gov/room/${selectedRoom?.id || 'general'}`;
    setMeetUrl(roomUrl);

    if (selectedRoom?.room_type === 'direct' && directPartner?.email) {
      setSelectedRecipientEmails([directPartner.email.toLowerCase()]);
    } else {
      setSelectedRecipientEmails([]);
    }
    setShowMeetModal(true);

    // Fetch registered contacts
    setLoadingContacts(true);
    try {
      const res = await chatApi.fetchRegisteredContacts();
      if (res.data?.data) {
        setRegisteredContacts(res.data.data);
      }
    } catch (err) {
      console.error('Failed to load registered contacts:', err);
    } finally {
      setLoadingContacts(false);
    }
  };

  const handleSendMeetInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedRecipientEmails.length === 0) {
      alert('Please select at least one registered user to invite.');
      return;
    }

    setSendingMeetInvite(true);
    try {
      const res = await chatApi.sendMeetingInvite({
        recipientEmails: selectedRecipientEmails,
        meetingUrl: meetUrl.trim() || `https://meet.dms.gov/room/${selectedRoom?.id || 'general'}`,
        roomId: selectedRoom?.id,
        title: meetTitle.trim() || 'DMS Video Conference & Screen Sharing',
        notes: meetNotes.trim(),
        meetingType: meetingPlatform,
        scheduledTime: meetingScheduleMode === 'scheduled' && meetingScheduledTime ? meetingScheduledTime : undefined,
        durationMinutes: meetingDurationMinutes,
        customSettings: {
          screenShareEnabled: meetingScreenShare,
          startAudioMuted: meetingStartAudioMuted,
          startVideoMuted: meetingStartVideoMuted,
          requireRegisteredOnly: meetingRequireRegisteredOnly,
          passcode: meetingPasscode.trim() || undefined,
        },
      });

      if (res.data?.data?.message) {
        if (selectedRoom && selectedRoom.id === res.data.data.roomId) {
          setMessages((prev) => {
            if (prev.some((m) => m.id === res.data.data.message.id)) return prev;
            return [...prev, res.data.data.message];
          });
          scrollToBottom('smooth');
        } else if (!selectedRoom) {
          loadRooms();
        }
      }

      setMeetSuccessMsg(
        meetingScheduleMode === 'scheduled'
          ? '✅ Event scheduled! Notification and email dispatched with event time.'
          : '✅ Invitation dispatched with notifications and emails!'
      );
      if (meetSuccessTimerRef.current) clearTimeout(meetSuccessTimerRef.current);
      meetSuccessTimerRef.current = setTimeout(() => {
        meetSuccessTimerRef.current = null;
        setShowMeetModal(false);
        setMeetSuccessMsg('');
      }, 1500);
    } catch (err: any) {
      console.error('Failed to send meet invite:', err);
      const validationDetails = err?.response?.data?.errors
        ?.map((e: any) => e.msg || e.message)
        .filter(Boolean)
        .join('\n• ');
      const errMsg = validationDetails
        ? `Validation error:\n• ${validationDetails}`
        : err?.response?.data?.message || err?.message || 'Failed to dispatch meeting invitation';
      alert(`Error: ${errMsg}`);
    } finally {
      setSendingMeetInvite(false);
    }
  };

  const availableRoles = useMemo(() => {
    const set = new Set<string>();
    registeredContacts.forEach((c) => {
      if (c.role) set.add(c.role.toLowerCase());
    });
    return Array.from(set).sort();
  }, [registeredContacts]);

  const filteredRegisteredContacts = useMemo(() => {
    let list = registeredContacts;
    if (selectedRoleFilter !== 'all') {
      list = list.filter((c) => c.role?.toLowerCase() === selectedRoleFilter.toLowerCase());
    }
    if (contactSearchQuery.trim()) {
      const q = contactSearchQuery.toLowerCase().trim();
      list = list.filter(
        (c) =>
          c.first_name.toLowerCase().includes(q) ||
          c.last_name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.role.toLowerCase().includes(q)
      );
    }
    return list;
  }, [registeredContacts, selectedRoleFilter, contactSearchQuery]);

  const toggleRecipientSelection = (email: string) => {
    const em = email.toLowerCase();
    setSelectedRecipientEmails((prev) =>
      prev.includes(em) ? prev.filter((e) => e !== em) : [...prev, em]
    );
  };

  const selectAllInRole = (role: string) => {
    const targetContacts =
      role === 'all'
        ? filteredRegisteredContacts
        : registeredContacts.filter((c) => c.role?.toLowerCase() === role.toLowerCase());
    const targetEmails = targetContacts.map((c) => c.email.toLowerCase());
    const allAlreadySelected = targetEmails.every((em) => selectedRecipientEmails.includes(em));

    if (allAlreadySelected) {
      setSelectedRecipientEmails((prev) => prev.filter((em) => !targetEmails.includes(em)));
    } else {
      setSelectedRecipientEmails((prev) => Array.from(new Set([...prev, ...targetEmails])));
    }
  };

  // ===================== NEW CHAT MODAL LOGIC =====================
  const handleToggleSelectUserId = (userId: string) => {
    setSelectedUserIds((prev) => {
      const exists = prev.includes(userId);
      const next = exists ? prev.filter((id) => id !== userId) : [...prev, userId];
      setSelectedUserId(next[0] || '');
      return next;
    });
  };

  const handleSelectAllUsers = (userIds: string[]) => {
    setSelectedUserIds(userIds);
    setSelectedUserId(userIds[0] || '');
  };

  const handleClearSelectedUsers = () => {
    setSelectedUserIds([]);
    setSelectedUserId('');
  };

  // Automatically fetch department members when selectedDepartmentId changes
  useEffect(() => {
    if (selectedDepartmentId) {
      setLoadingModalMembers(true);
      chatApi
        .fetchDepartmentChatMembers(selectedDepartmentId)
        .then((res) => {
          setModalMembers(res.data.data || []);
        })
        .catch((err) => {
          console.warn('Could not fetch department chat members:', err);
          setModalMembers([]);
        })
        .finally(() => {
          setLoadingModalMembers(false);
        });
    } else {
      setModalMembers([]);
    }
  }, [selectedDepartmentId]);

  // Resolve the department manager for the selected department
  const selectedDeptManager = useMemo(() => {
    if (!selectedDepartmentId) return null;
    const mgrInModal = modalMembers.find(
      (m) => m.role?.toLowerCase().includes('manager') || m.role?.toLowerCase().includes('dept_head')
    );
    if (mgrInModal) return mgrInModal;
    const mgrInUsers = allUsers.find(
      (u) =>
        (u as any).department_id === selectedDepartmentId &&
        (u.role?.toLowerCase().includes('manager') || u.role?.toLowerCase().includes('dept_head'))
    );
    if (mgrInUsers) return mgrInUsers;
    return allUsers.find((u) => u.role?.toLowerCase() === 'manager') || null;
  }, [selectedDepartmentId, modalMembers, allUsers]);

  const handleStartNewChat = async () => {
    setShowNewChatModal(true);
    setLoadingUsers(true);
    setSelectedUserIds([]);
    setSelectedUserId('');
    try {
      const [usersRes, deptsRes, ticketsRes] = await Promise.all([
        chatApi.fetchChatUsers(),
        chatApi.fetchChatDepartments(),
        api.get('/tickets'),
      ]);
      setAllUsers(usersRes.data.data || []);
      setDepartments(deptsRes.data.data || []);
      setTickets(ticketsRes.data.data || []);
    } catch (err) {
      console.error('Failed to load new chat data:', err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleOpenVideoConferenceModal = async () => {
    setChatType('video_conference');
    setVideoConferenceTarget('user');
    setConferenceTitle('');
    setConferenceScheduleMode('now');
    setSelectedUserIds([]);
    setSelectedUserId('');
    const defaultDate = new Date(Date.now() + 15 * 60 * 1000);
    const isoLocal = new Date(defaultDate.getTime() - defaultDate.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setConferenceScheduledTime(isoLocal);
    setConferenceDurationMinutes(30);
    setConferenceScreenShare(true);
    setConferenceStartAudioMuted(false);
    setConferenceStartVideoMuted(false);

    setShowNewChatModal(true);
    setLoadingUsers(true);
    try {
      const [usersRes, deptsRes, ticketsRes] = await Promise.all([
        chatApi.fetchChatUsers(),
        chatApi.fetchChatDepartments(),
        api.get('/tickets'),
      ]);
      setAllUsers(usersRes.data.data || []);
      setDepartments(deptsRes.data.data || []);
      setTickets(ticketsRes.data.data || []);
    } catch (err) {
      console.error('Failed to load new chat data:', err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleCreateVideoConference = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingRoom(true);

    try {
      let targetEmails: string[] = [];
      let targetRoomId: string | undefined = undefined;

      if (videoConferenceTarget === 'user') {
        const effectiveUserIds =
          selectedUserIds.length > 0 ? selectedUserIds : selectedUserId ? [selectedUserId] : [];
        const targetUsers = allUsers.filter((u) => effectiveUserIds.includes(u.id));
        if (targetUsers.length === 0) {
          alert('Please select at least one registered user to invite to the video conference.');
          setCreatingRoom(false);
          return;
        }
        targetEmails = Array.from(new Set(targetUsers.map((u) => u.email?.toLowerCase()).filter(Boolean)));
      } else if (videoConferenceTarget === 'department') {
        if (!selectedDepartmentId) {
          alert('Please select a department channel.');
          setCreatingRoom(false);
          return;
        }
        const existingDeptRoom = rooms.find(
          (r) => r.room_type === 'department' && r.department_id === selectedDepartmentId
        );
        if (existingDeptRoom) {
          targetRoomId = existingDeptRoom.id;
        } else {
          const deptRoomRes = await chatApi.createDepartmentRoom({ departmentId: selectedDepartmentId });
          targetRoomId = deptRoomRes.data.data.id;
        }
        try {
          const membersRes = await chatApi.fetchDepartmentChatMembers(selectedDepartmentId);
          const members = membersRes.data.data || [];
          
          // Explicitly route to Department Manager(s) of this department
          const deptManagers = members.filter((m: any) => m.role?.toLowerCase().includes('manager'));
          const managerEmails = deptManagers.map((m: any) => m.email?.toLowerCase()).filter(Boolean);
          const otherMemberEmails = members
            .filter((m: any) => !m.role?.toLowerCase().includes('manager'))
            .map((m: any) => m.email?.toLowerCase())
            .filter(Boolean);
          
          // Department Manager is prioritized first in the target recipient routing list
          targetEmails = Array.from(new Set([...managerEmails, ...otherMemberEmails]));
        } catch {}
        if (targetEmails.length === 0 && currentUser.email) {
          targetEmails = [currentUser.email];
        }
      } else if (videoConferenceTarget === 'ticket') {
        if (!selectedTicketId) {
          alert('Please select a support ticket.');
          setCreatingRoom(false);
          return;
        }
        const existingTicketRoom = rooms.find(
          (r) => r.room_type === 'ticket' && r.ticket_id === selectedTicketId
        );
        if (existingTicketRoom) {
          targetRoomId = existingTicketRoom.id;
        } else {
          const ticketRoomRes = await chatApi.createTicketRoom({ ticketId: selectedTicketId });
          targetRoomId = ticketRoomRes.data.data.id;
        }
        try {
          const membersRes = await chatApi.fetchTicketChatMembers(selectedTicketId);
          const members = membersRes.data.data || [];
          const ticketEmails = members.map((m: any) => m.email?.toLowerCase()).filter(Boolean);

          let roomEmails: string[] = [];
          if (targetRoomId) {
            try {
              const partRes = await chatApi.fetchRoomParticipants(targetRoomId);
              const parts = partRes.data?.data || [];
              roomEmails = parts.map((p: any) => p.email?.toLowerCase()).filter(Boolean);
            } catch (_) {}
          }
          targetEmails = Array.from(new Set([...ticketEmails, ...roomEmails]));
        } catch {}
        if (targetEmails.length === 0 && currentUser.email) {
          targetEmails = [currentUser.email];
        }
      }

      const effectiveDate =
        conferenceScheduleMode === 'scheduled' && conferenceScheduledTime
          ? conferenceScheduledTime
          : new Date().toISOString();

      const inviteRes = await chatApi.sendMeetingInvite({
        recipientEmails: targetEmails,
        meetingUrl: `https://meet.dms.gov/room/${targetRoomId || 'general'}`,
        roomId: targetRoomId,
        title: conferenceTitle.trim() || 'Help Desk Video Conference & Screen Walkthrough',
        notes: `Conference initiated ${
          conferenceScheduleMode === 'now' ? 'Today' : `for ${new Date(effectiveDate).toLocaleString()}`
        }`,
        meetingType: 'dms_conference',
        scheduledTime: effectiveDate,
        durationMinutes: conferenceDurationMinutes,
        customSettings: {
          screenShareEnabled: conferenceScreenShare,
          startAudioMuted: conferenceStartAudioMuted,
          startVideoMuted: conferenceStartVideoMuted,
          requireRegisteredOnly: true,
        },
      });

      const returnedRoomId = inviteRes.data?.data?.roomId || targetRoomId;
      setShowNewChatModal(false);

      const refreshedRooms = await loadRooms();
      let foundRoom = refreshedRooms.find((r) => r.id === returnedRoomId);
      if (!foundRoom && returnedRoomId) {
        try {
          const rRes = await chatApi.fetchRoomById(returnedRoomId);
          foundRoom = rRes.data.data;
          if (foundRoom) {
            setRooms((prev) => [foundRoom!, ...prev.filter((r) => r.id !== foundRoom!.id)]);
          }
        } catch {}
      }

      if (foundRoom) {
        setSelectedRoom(foundRoom);
      }

      if (conferenceScheduleMode === 'now') {
        setIsVideoActive(true);
        setActiveViewMode('video');
      } else {
        setActiveViewMode('chat');
      }
    } catch (err: any) {
      console.error('Failed to create video conference:', err);
      alert(err.response?.data?.message || 'Failed to start video conference');
    } finally {
      setCreatingRoom(false);
    }
  };

  const filteredUsers = useMemo(() => {
    let list = allUsers.filter((u) => u.id !== currentUser.id && canContact(currentUser.role, u.role));
    if (modalUserTab === 'online') {
      list = list.filter((u) => u.is_online);
    } else if (modalUserTab === 'admin') {
      list = list.filter((u) => u.role?.toLowerCase() === 'admin');
    }
    if (userSearchQuery.trim()) {
      const q = userSearchQuery.toLowerCase().trim();
      list = list.filter(
        (u) =>
          u.first_name.toLowerCase().includes(q) ||
          u.last_name.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.role.toLowerCase().includes(q)
      );
    }
    return list;
  }, [allUsers, currentUser, modalUserTab, userSearchQuery]);

  // 1-Click Auto-Accept Direct Chat with a registered user or Admin (Text or Video)
  const handleStartDirectUserChat = async (userId: string, initialMode: 'chat' | 'video' = 'chat') => {
    setCreatingRoom(true);
    try {
      const payload: { userId?: string; targetRole?: string; initialMode?: 'chat' | 'video' } = { initialMode };
      if (userId === 'admin') {
        payload.targetRole = 'admin';
      } else {
        payload.userId = userId;
      }
      const res = await chatApi.createDirectRoom(payload);
      const createdRoom = res.data.data;
      if (createdRoom) {
        setSelectedRoom(createdRoom);
        loadRooms();
        setShowNewChatModal(false);
        if (initialMode === 'video') {
          setIsVideoActive(true);
          setActiveViewMode('video');
        } else {
          setIsVideoActive(false);
          setActiveViewMode('chat');
        }
      }
    } catch (err: any) {
      console.error('Failed to start direct chat:', err);
      alert(err.response?.data?.message || 'Failed to start direct conversation');
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleCreateRoom = async (e: React.FormEvent, initialMode: 'chat' | 'video' = 'chat') => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    setCreatingRoom(true);

    try {
      let createdRoom: ChatRoom | null = null;
      if (chatType === 'direct') {
        const payload: { userId?: string; targetRole?: string; initialMode?: 'chat' | 'video' } = { initialMode };
        if (selectedUserId === 'admin') {
          payload.targetRole = 'admin';
        } else {
          payload.userId = selectedUserId;
        }
        const res = await chatApi.createDirectRoom(payload);
        createdRoom = res.data.data;
      } else if (chatType === 'department') {
        const res = await chatApi.createDepartmentRoom({
          departmentId: selectedDepartmentId,
          name: newChatName.trim() || undefined,
        });
        createdRoom = res.data.data;
      } else if (chatType === 'ticket') {
        const res = await chatApi.createTicketRoom({
          ticketId: selectedTicketId,
          name: newChatName.trim() || undefined,
          timing: 'now',
        });
        createdRoom = res.data.data;
      }

      if (createdRoom) {
        setSelectedRoom(createdRoom);
        loadRooms();
        setShowNewChatModal(false);
        if (initialMode === 'video') {
          handleDirectStartVideo(createdRoom);
        } else {
          setIsVideoActive(false);
          setActiveViewMode('chat');
        }
      }
    } catch (err: any) {
      console.error('Failed to create chat room:', err);
      alert(err.response?.data?.message || 'Failed to create conversation');
    } finally {
      setCreatingRoom(false);
    }
  };

  // Directly start video conference in any target room (created before or selected)
  const handleDirectStartVideo = useCallback(async (targetRoom?: ChatRoom | null) => {
    const roomToUse = targetRoom || selectedRoom;
    if (!roomToUse) return;

    startTransition(() => {
      if (!selectedRoom || selectedRoom.id !== roomToUse.id) {
        setSelectedRoom(roomToUse);
      }
      setIsVideoActive(true);
      setActiveViewMode('video');
      setMobileSidebarOpen(false);
    });

    try {
      let targetEmails: string[] = [];
      if (roomToUse.room_type === 'direct') {
        const partner = participants.find((p) => p.id !== currentUser.id);
        if (partner?.email) {
          targetEmails = [partner.email];
        } else {
          try {
            const partRes = await chatApi.fetchRoomParticipants(roomToUse.id);
            const list = partRes.data.data || [];
            const other = list.find((p: any) => p.id !== currentUser.id);
            if (other?.email) targetEmails = [other.email];
          } catch {}
        }
      } else if (roomToUse.room_type === 'department' && roomToUse.department_id) {
        try {
          const membersRes = await chatApi.fetchDepartmentChatMembers(roomToUse.department_id);
          const members = membersRes.data.data || [];
          targetEmails = members
            .filter((m: any) => m.id !== currentUser.id)
            .map((m: any) => m.email)
            .filter(Boolean);
        } catch {}
      } else if (roomToUse.room_type === 'ticket' && roomToUse.ticket_id) {
        try {
          const membersRes = await chatApi.fetchTicketChatMembers(roomToUse.ticket_id);
          const members = membersRes.data.data || [];
          targetEmails = members
            .filter((m: any) => m.id !== currentUser.id)
            .map((m: any) => m.email)
            .filter(Boolean);
        } catch {}
      }

      if (targetEmails.length > 0) {
        const callerName = currentUser.first_name && currentUser.last_name
          ? `${currentUser.first_name} ${currentUser.last_name}`
          : currentUser.username || 'User';

        await chatApi.sendMeetingInvite({
          recipientEmails: targetEmails,
          meetingUrl: `https://meet.dms.gov/room/${roomToUse.id}`,
          roomId: roomToUse.id,
          title: `${roomToUse.name} - Instant Video Conference`,
          notes: `Direct conference started by ${callerName} Today`,
          meetingType: 'dms_conference',
          scheduledTime: new Date().toISOString(),
          durationMinutes: 30,
          customSettings: {
            screenShareEnabled: true,
            startAudioMuted: false,
            startVideoMuted: false,
            requireRegisteredOnly: true,
          },
        });

        // Re-fetch messages for the room
        const msgRes = await chatApi.fetchRoomMessages(roomToUse.id);
        setMessages(msgRes.data.data || []);
        loadRooms();
      }
    } catch (inviteErr) {
      console.warn('Could not dispatch instant call invite:', inviteErr);
    }
  }, [currentUser, participants, selectedRoom, loadRooms]);

  // Directly open pure text chat in any target room
  const handleDirectStartChat = useCallback((targetRoom?: ChatRoom | null) => {
    const roomToUse = targetRoom || selectedRoom;
    if (!roomToUse) return;

    startTransition(() => {
      if (!selectedRoom || selectedRoom.id !== roomToUse.id) {
        setSelectedRoom(roomToUse);
      }
      setIsVideoActive(false);
      setActiveViewMode('chat');
      setMobileSidebarOpen(false);
    });
  }, [selectedRoom]);

  // Switch to In-App Video Mode
  const handleStartInAppVideo = () => {
    startTransition(() => {
      setIsVideoActive(true);
      setActiveViewMode('video');
    });
  };

  const handleLeaveInAppVideo = useCallback(() => {
    startTransition(() => {
      setIsVideoActive(false);
      setActiveViewMode('chat');
    });
  }, []);

  const handleSelectRoom = useCallback((room: ChatRoom) => {
    startTransition(() => {
      setSelectedRoom(room);
    });
  }, []);

  const handleFilterChange = useCallback((filter: 'all' | 'direct' | 'department' | 'ticket' | 'video') => {
    startTransition(() => {
      setActiveFilter(filter);
    });
  }, []);

  const handleCloseMobileSidebar = useCallback(() => setMobileSidebarOpen(false), []);
  const handleSetViewMode = useCallback((mode: 'chat' | 'video' | 'split') => {
    startTransition(() => {
      setActiveViewMode(mode);
      if (mode === 'video' || mode === 'split') {
        setIsVideoActive(true);
      }
    });
  }, []);
  const handleToggleMembersPanel = useCallback(() => {
    startTransition(() => setShowMembersPanel((prev) => !prev));
  }, []);
  const handleToggleMobileSidebar = useCallback(() => setMobileSidebarOpen((prev) => !prev), []);
  const handleToggleWholePageMode = useCallback(() => setIsWholePageMode((prev) => !prev), []);
  const handleToggleSidebarCollapse = useCallback(() => setIsSidebarCollapsed((prev) => !prev), []);
  const handleCloseDeleteModal = useCallback(() => setMessageToDelete(null), []);
  const handleCloseNewChatModal = useCallback(() => setShowNewChatModal(false), []);
  const handleCloseMeetModal = useCallback(() => setShowMeetModal(false), []);
  const handleCloseMembersPanel = useCallback(() => setShowMembersPanel(false), []);

  // Clicked Screen Share Session state - only displayed when clicked and not yet entered
  const [clickedScreenShareSession, setClickedScreenShareSession] = useState<any | null>(null);
  const [consumedMeetingKeys, setConsumedMeetingKeys] = useState<Set<string>>(new Set());

  // Reset clicked screen share session on room change
  useEffect(() => {
    setClickedScreenShareSession(null);
  }, [selectedRoom?.id]);

  const handleJoinScreenShare = async (sessionInfo?: any) => {
    const targetSession = sessionInfo || clickedScreenShareSession;
    if (targetSession) {
      const key = targetSession.meetingUrl || targetSession.title || targetSession.scheduledTime;
      if (key) {
        setConsumedMeetingKeys((prev) => new Set(prev).add(key));
      }

      // Check if target session points to another room
      const targetRoomId =
        targetSession.roomId ||
        targetSession.meetingUrl?.match(/\/room\/([a-zA-Z0-9_-]+)/i)?.[1];

      if (targetRoomId && targetRoomId !== selectedRoom?.id) {
        let found = rooms.find((r) => r.id === targetRoomId);
        if (!found) {
          try {
            const res = await chatApi.fetchRoomById(targetRoomId);
            if (res.data?.data) {
              found = res.data.data;
              setRooms((prev) => (prev.some((r) => r.id === found!.id) ? prev : [found!, ...prev]));
            }
          } catch (err) {
            console.warn('Could not switch to target meeting room:', err);
          }
        }
        if (found) {
          setSelectedRoom(found);
        }
      }
    }
    // Remove the screen share banner immediately
    setClickedScreenShareSession(null);
    handleStartInAppVideo();
  };

  const handleSelectScreenShare = useCallback((sessionInfo: any) => {
    const key = sessionInfo.meetingUrl || sessionInfo.title || sessionInfo.scheduledTime;
    if (!consumedMeetingKeys.has(key) && activeViewMode !== 'video' && !isVideoActive) {
      setClickedScreenShareSession(sessionInfo);
    }
  }, [consumedMeetingKeys, activeViewMode, isVideoActive]);

  const handleJoinInAppVideoFromMsg = useCallback((_url?: string, sessionInfo?: any) => {
    handleJoinScreenShare(sessionInfo);
  }, []);

  return (
    <div
      className={`${styles.chatPageWrapper} ${
        isWholePageMode ? styles.chatPageWrapperWholePage : ''
      }`}
    >
      {/* Incoming Real-Time Meeting Alert Banner */}
      {incomingMeetingInvite && (
        <div className={styles.incomingInviteBanner}>
          <div className={styles.incomingInviteLeft}>
            <span className={styles.incomingInvitePulse} />
            <div>
              <strong>{incomingMeetingInvite.senderName}</strong> ({incomingMeetingInvite.senderRole})
              {incomingMeetingInvite.scheduledTime ? (
                <>
                  {' '}scheduled an in-app video & screen share event: "{incomingMeetingInvite.meetingTitle}" for{' '}
                  <strong style={{ color: '#0f172a' }}>
                    {incomingMeetingInvite.formattedScheduledTime ||
                      new Date(incomingMeetingInvite.scheduledTime).toLocaleString([], {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                  </strong>{' '}
                  ({incomingMeetingInvite.durationMinutes || 30} mins)
                </>
              ) : (
                <> invited you to an in-app video conference: "{incomingMeetingInvite.meetingTitle}"</>
              )}
            </div>
          </div>
          <div className={styles.incomingInviteActions}>
            <button
              type="button"
              className={styles.incomingJoinBtn}
              onClick={async () => {
                let targetRoom = rooms.find((r) => r.id === incomingMeetingInvite.roomId);
                if (!targetRoom) {
                  try {
                    const res = await chatApi.fetchRoomById(incomingMeetingInvite.roomId);
                    targetRoom = res.data.data;
                  } catch (e) {
                    console.warn('Could not fetch target room by id', e);
                  }
                }
                if (targetRoom) setSelectedRoom(targetRoom);
                handleStartInAppVideo();
                setIncomingMeetingInvite(null);
                loadRooms();
              }}
            >
              {incomingMeetingInvite.customSettings?.screenShareEnabled ? '🖥️ Accept & Join Screen Share' : '📹 Accept Video Call'}
            </button>
            <button
              type="button"
              className={styles.incomingDismissBtn}
              style={{ padding: '6px 12px', fontSize: '0.8rem' }}
              onClick={async () => {
                let targetRoom = rooms.find((r) => r.id === incomingMeetingInvite.roomId);
                if (!targetRoom) {
                  try {
                    const res = await chatApi.fetchRoomById(incomingMeetingInvite.roomId);
                    targetRoom = res.data.data;
                  } catch (e) {}
                }
                if (targetRoom) setSelectedRoom(targetRoom);
                setActiveViewMode('chat');
                setIsVideoActive(false);
                setIncomingMeetingInvite(null);
                loadRooms();
              }}
            >
              💬 Open Chat
            </button>
            <button
              type="button"
              className={styles.incomingDismissBtn}
              onClick={() => setIncomingMeetingInvite(null)}
              title="Dismiss notification"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <div
        className={`${styles.chatMainContainer} ${
          isWholePageMode ? styles.chatMainContainerWholePage : ''
        } ${!selectedRoom ? styles.chatMainContainerNoSelection : ''}`}
      >
        {/* Mobile Backdrop when sidebar drawer is open */}
        {mobileSidebarOpen && (
          <div
            className={styles.mobileSidebarBackdrop}
            onClick={handleCloseMobileSidebar}
            aria-hidden="true"
          />
        )}

        {/* Left Sidebar: Conversations & Channels */}
        <ChatSidebar
          rooms={rooms}
          displayRooms={displayRooms}
          selectedRoom={selectedRoom}
          loading={loading}
          searchTerm={searchTerm}
          activeFilter={activeFilter}
          unreadCount={unreadCount}
          mobileSidebarOpen={mobileSidebarOpen}
          isSidebarCollapsed={isSidebarCollapsed}
          activeViewMode={activeViewMode}
          isVideoActive={isVideoActive}
          roomTypeCounts={roomTypeCounts}
          onSelectRoom={handleSelectRoom}
          onSearchChange={setSearchTerm}
          onFilterChange={handleFilterChange}
          onStartNewChat={handleStartNewChat}
          onStartVideoConference={handleOpenVideoConferenceModal}
          onCloseMobileSidebar={handleCloseMobileSidebar}
          onDirectStartVideo={handleDirectStartVideo}
          onDirectStartChat={handleDirectStartChat}
        />

        {/* Center Active Workspace */}
        <main className={styles.chatConversationArea}>
          {selectedRoom ? (
            <>
              {/* Header with Mode Switcher Buttons */}
              <ChatHeader
                selectedRoom={selectedRoom}
                participants={participants}
                onlineParticipants={onlineParticipants}
                isDirectPartnerOnline={isDirectPartnerOnline}
                directPartner={directPartner}
                activeViewMode={activeViewMode}
                isVideoActive={isVideoActive}
                connected={connected}
                showMembersPanel={showMembersPanel}
                isWholePageMode={isWholePageMode}
                isSidebarCollapsed={isSidebarCollapsed}
                onSetViewMode={handleSetViewMode}
                onOpenMeetModal={openMeetModal}
                onToggleMembersPanel={handleToggleMembersPanel}
                onToggleMobileSidebar={handleToggleMobileSidebar}
                onToggleWholePageMode={handleToggleWholePageMode}
                onToggleSidebarCollapse={handleToggleSidebarCollapse}
                onDirectStartVideo={handleDirectStartVideo}
                onDirectStartChat={handleDirectStartChat}
              />

              {/* Event Timing Banner for Scheduled Video & Screen Share Session - Shown ONLY when clicked and not yet in video conference */}
              {clickedScreenShareSession &&
                !consumedMeetingKeys.has(
                  clickedScreenShareSession.meetingUrl ||
                    clickedScreenShareSession.title ||
                    clickedScreenShareSession.scheduledTime
                ) &&
                activeViewMode !== 'video' &&
                !isVideoActive && (
                  <div
                    style={{
                      background:
                        clickedScreenShareSession.statusObj?.status === 'live'
                          ? 'rgba(16, 185, 129, 0.12)'
                          : 'var(--bg-hover)',
                      borderBottom: `1px solid ${
                        clickedScreenShareSession.statusObj?.status === 'live' ? 'rgba(16, 185, 129, 0.35)' : 'var(--border-light)'
                      }`,
                      padding: '10px 16px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: '1 1 260px' }}>
                      <span style={{ fontSize: '1.25rem', flexShrink: 0 }}>
                        {clickedScreenShareSession.screenShareEnabled ? '🖥️' : '📹'}
                      </span>
                      <div style={{ minWidth: 0, flex: '1 1 auto' }}>
                        <div
                          style={{
                            fontSize: '0.84rem',
                            fontWeight: 700,
                            color: 'var(--text-main)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            flexWrap: 'wrap',
                            wordBreak: 'break-word',
                          }}
                        >
                          <span style={{ wordBreak: 'break-word' }}>{clickedScreenShareSession.title}</span>
                          <span
                            style={{
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: '10px',
                              background:
                                clickedScreenShareSession.statusObj?.status === 'live'
                                  ? 'rgba(16, 185, 129, 0.2)'
                                  : clickedScreenShareSession.statusObj?.status === 'ended'
                                  ? 'rgba(225, 29, 72, 0.15)'
                                  : 'rgba(37, 99, 235, 0.15)',
                              color: clickedScreenShareSession.statusObj?.badgeColor,
                              border: `1px solid ${clickedScreenShareSession.statusObj?.badgeColor}40`,
                              whiteSpace: 'normal',
                              wordBreak: 'break-word',
                            }}
                          >
                            {clickedScreenShareSession.statusObj?.label}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px', wordBreak: 'break-word' }}>
                          Scheduled Event Time:{' '}
                          <strong style={{ color: 'var(--text-main)' }}>
                            {clickedScreenShareSession.scheduledTime
                              ? new Date(clickedScreenShareSession.scheduledTime).toLocaleString([], {
                                  weekday: 'short',
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : 'Upcoming'}
                          </strong>{' '}
                          • Host: {clickedScreenShareSession.senderName}
                          {clickedScreenShareSession.screenShareEnabled && (
                            <span style={{ color: '#0284c7', marginLeft: '6px', fontWeight: 600 }}>
                              • 🖥️ Screen Sharing Enabled
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      {(() => {
                        const isPast = clickedScreenShareSession.statusObj?.status === 'ended';
                        const canJoinPast = Boolean(
                          clickedScreenShareSession.canJoinPastSession ??
                            clickedScreenShareSession.statusObj?.canJoinNow
                        );

                        if (isPast) {
                          if (canJoinPast) {
                            return (
                              <button
                                type="button"
                                onClick={() => handleJoinScreenShare(clickedScreenShareSession)}
                                style={{
                                  padding: '6px 14px',
                                  borderRadius: '6px',
                                  fontSize: '0.8rem',
                                  fontWeight: 700,
                                  border: 'none',
                                  background: 'linear-gradient(135deg, #0284c7 0%, #059669 100%)',
                                  color: '#ffffff',
                                  cursor: 'pointer',
                                  boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                                }}
                                title="Scheduled time has passed, but host is online. Click to rejoin."
                              >
                                🔄 Rejoin Live Call (Host Online)
                              </button>
                            );
                          } else {
                            return (
                              <button
                                type="button"
                                disabled
                                style={{
                                  padding: '6px 14px',
                                  borderRadius: '6px',
                                  fontSize: '0.8rem',
                                  fontWeight: 700,
                                  border: '1px solid var(--border-light)',
                                  background: 'var(--bg-hover)',
                                  color: 'var(--text-muted)',
                                  cursor: 'not-allowed',
                                  opacity: 0.65,
                                }}
                                title={`Session has ended (${clickedScreenShareSession.statusObj?.timePassedStr}) and the host is offline.`}
                              >
                                ⏹️ Session Ended (Host Offline)
                              </button>
                            );
                          }
                        }

                        return (
                          <button
                            type="button"
                            onClick={() => handleJoinScreenShare(clickedScreenShareSession)}
                            style={{
                              padding: '6px 14px',
                              borderRadius: '6px',
                              fontSize: '0.8rem',
                              fontWeight: 700,
                              border: 'none',
                              background:
                                clickedScreenShareSession.statusObj?.status === 'live'
                                  ? 'linear-gradient(135deg, #16a34a 0%, #059669 100%)'
                                  : 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                              color: '#ffffff',
                              cursor: 'pointer',
                              boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                            }}
                          >
                            {clickedScreenShareSession.statusObj?.status === 'live'
                              ? '🚀 Join Screen Share Call (Live)'
                              : '🗓️ Join / Enter Conference Room'}
                          </button>
                        );
                      })()}

                      <button
                        type="button"
                        onClick={() => {
                          const key =
                            clickedScreenShareSession.meetingUrl ||
                            clickedScreenShareSession.title ||
                            clickedScreenShareSession.scheduledTime;
                          if (key) {
                            setConsumedMeetingKeys((prev) => new Set(prev).add(key));
                          }
                          setClickedScreenShareSession(null);
                        }}
                        style={{
                          background: 'transparent',
                          border: '1px solid var(--border-light)',
                          color: 'var(--text-muted)',
                          borderRadius: '6px',
                          width: '28px',
                          height: '28px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          fontSize: '0.85rem',
                        }}
                        title="Remove screen share banner"
                        aria-label="Remove screen share banner"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
              )}

              {/* VIEW 1: Pure Text Chat Mode */}
              {activeViewMode === 'chat' && (
                <div className={styles.chatMessagesWrapper}>
                  {deletedNotice && (
                    <div className={styles.chatDeletedAlertBanner}>
                      <div className={styles.chatDeletedAlertLeft}>
                        <span className={styles.chatDeletedAlertIcon}>🗑️</span>
                        <div className={styles.chatDeletedAlertDetails}>
                          <span className={styles.chatDeletedAlertTitle}>Chat Deleted</span>
                          <span className={styles.chatDeletedAlertMsg}>{deletedNotice.text}</span>
                        </div>
                      </div>
                      <div className={styles.chatDeletedAlertRight}>
                        <span className={styles.chatDeletedAlertTime}>{deletedNotice.timestamp}</span>
                        <button
                          type="button"
                          className={styles.chatDeletedAlertClose}
                          onClick={() => setDeletedNotice(null)}
                          title="Dismiss notice"
                          aria-label="Dismiss notice"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  )}

                  <ChatMessagesArea
                    selectedRoom={selectedRoom}
                    currentUser={currentUser}
                    messageGroups={messageGroups}
                    typingUsers={typingUsers}
                    messagesEndRef={messagesEndRef}
                    isUserOnline={isUserOnline}
                    participants={participants}
                    onJoinInAppVideo={handleJoinInAppVideoFromMsg}
                    onSelectScreenShare={handleSelectScreenShare}
                    onDeleteMessage={handleRequestDeleteMessage}
                  />
                  <ChatInputArea
                    messageText={messageText}
                    sending={sending}
                    onMessageTextChange={setMessageText}
                    onSendMessage={handleSendMessage}
                    onFileSelect={handleFileSelect}
                    onTyping={handleTyping}
                  />
                </div>
              )}

              {/* VIEW 2: 100% In-App Video Conference Mode */}
              {activeViewMode === 'video' && (
                <InAppVideoConference
                  room={selectedRoom}
                  currentUser={currentUser}
                  socket={socket}
                  onLeave={handleLeaveInAppVideo}
                  onSwitchToChat={() => setActiveViewMode('chat')}
                  onOpenInviteModal={openMeetModal}
                  onStartNewVideoConference={handleOpenVideoConferenceModal}
                  isWholePageMode={isWholePageMode}
                  onToggleWholePageMode={() => setIsWholePageMode(!isWholePageMode)}
                />
              )}

              {/* VIEW 3: Split View (Side-by-side Video + Text Chat) */}
              {activeViewMode === 'split' && (
                <div className={styles.chatSplitArea}>
                  <div className={styles.splitVideoPane}>
                    <InAppVideoConference
                      room={selectedRoom}
                      currentUser={currentUser}
                      socket={socket}
                      onLeave={handleLeaveInAppVideo}
                      onSwitchToChat={() => setActiveViewMode('chat')}
                      onOpenInviteModal={openMeetModal}
                      onStartNewVideoConference={handleOpenVideoConferenceModal}
                      isWholePageMode={isWholePageMode}
                      onToggleWholePageMode={() => setIsWholePageMode(!isWholePageMode)}
                    />
                  </div>
                  <div className={styles.splitChatPane}>
                    {deletedNotice && (
                      <div className={styles.chatDeletedAlertBanner}>
                        <div className={styles.chatDeletedAlertLeft}>
                          <span className={styles.chatDeletedAlertIcon}>🗑️</span>
                          <div className={styles.chatDeletedAlertDetails}>
                            <span className={styles.chatDeletedAlertTitle}>Chat Deleted</span>
                            <span className={styles.chatDeletedAlertMsg}>{deletedNotice.text}</span>
                          </div>
                        </div>
                        <div className={styles.chatDeletedAlertRight}>
                          <span className={styles.chatDeletedAlertTime}>{deletedNotice.timestamp}</span>
                          <button
                            type="button"
                            className={styles.chatDeletedAlertClose}
                            onClick={() => setDeletedNotice(null)}
                            title="Dismiss notice"
                            aria-label="Dismiss notice"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    )}

                    <ChatMessagesArea
                      selectedRoom={selectedRoom}
                      currentUser={currentUser}
                      messageGroups={messageGroups}
                      typingUsers={typingUsers}
                      messagesEndRef={messagesEndRef}
                      isUserOnline={isUserOnline}
                      participants={participants}
                      onJoinInAppVideo={handleJoinInAppVideoFromMsg}
                      onSelectScreenShare={handleSelectScreenShare}
                      onDeleteMessage={handleRequestDeleteMessage}
                    />
                    <ChatInputArea
                      messageText={messageText}
                      sending={sending}
                      onMessageTextChange={setMessageText}
                      onSendMessage={handleSendMessage}
                      onFileSelect={handleFileSelect}
                      onTyping={handleTyping}
                    />
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className={styles.noRoomSelected}>
              <div className={styles.heroWelcomeCard}>
                <div className={styles.heroBadgeWrapper}>
                  <div className={styles.heroBadgeGlow} />
                  <div className={styles.heroBadgeIcon}>
                    <ChatBubbleLeftRightIcon className={styles.heroMainSvg} />
                  </div>
                </div>

                <div className={styles.heroHeaderSection}>
                  <div className={styles.heroTagline}>
                    <span className={styles.heroTagDot} />
                    <span>Real-Time Workspace</span>
                  </div>
                  <h2 className={styles.heroTitle}>Help Desk Communications</h2>
                  <p className={styles.heroSubtitle}>
                    Select an ongoing conversation from the sidebar or start collaborating instantly with HD video
                    conferencing, direct chats, and department channels.
                  </p>
                </div>

                <div className={styles.heroActionButtons}>
                  <button
                    type="button"
                    className={styles.heroPrimaryBtn}
                    onClick={handleOpenVideoConferenceModal}
                  >
                    <VideoCameraIcon className={styles.btnIcon} />
                    <span>Start Video Conference</span>
                  </button>
                  <button
                    type="button"
                    className={styles.heroSecondaryBtn}
                    onClick={() => {
                      setChatType('direct');
                      handleStartNewChat();
                    }}
                  >
                    <PlusIcon className={styles.btnIcon} />
                    <span>New Conversation</span>
                  </button>
                </div>

                <div className={styles.heroFeaturesGrid}>
                  <div
                    className={styles.heroFeatureCard}
                    onClick={handleOpenVideoConferenceModal}
                    role="button"
                    tabIndex={0}
                  >
                    <div className={`${styles.featureIconBadge} ${styles.featureVideo}`}>
                      <VideoCameraIcon />
                    </div>
                    <div className={styles.featureInfo}>
                      <h4>HD Video Meetings</h4>
                      <p>In-app native WebRTC calls with live screen sharing.</p>
                    </div>
                    <span className={styles.featureArrow}>→</span>
                  </div>

                  <div
                    className={styles.heroFeatureCard}
                    onClick={() => {
                      setChatType('direct');
                      handleStartNewChat();
                    }}
                    role="button"
                    tabIndex={0}
                  >
                    <div className={`${styles.featureIconBadge} ${styles.featureDirect}`}>
                      <UserGroupIcon />
                    </div>
                    <div className={styles.featureInfo}>
                      <h4>Direct Messaging</h4>
                      <p>1-on-1 private messaging with live presence & typing indicators.</p>
                    </div>
                    <span className={styles.featureArrow}>→</span>
                  </div>

                  <div
                    className={styles.heroFeatureCard}
                    onClick={() => {
                      setChatType('department');
                      handleStartNewChat();
                    }}
                    role="button"
                    tabIndex={0}
                  >
                    <div className={`${styles.featureIconBadge} ${styles.featureDept}`}>
                      <BuildingOffice2Icon />
                    </div>
                    <div className={styles.featureInfo}>
                      <h4>Department Channels</h4>
                      <p>Team collaboration rooms for IT, Operations, and Management.</p>
                    </div>
                    <span className={styles.featureArrow}>→</span>
                  </div>

                  <div
                    className={styles.heroFeatureCard}
                    onClick={() => {
                      setChatType('ticket');
                      handleStartNewChat();
                    }}
                    role="button"
                    tabIndex={0}
                  >
                    <div className={`${styles.featureIconBadge} ${styles.featureTicket}`}>
                      <TicketIcon />
                    </div>
                    <div className={styles.featureInfo}>
                      <h4>Ticket Discussions</h4>
                      <p>Contextual resolution chat linked directly to active tickets.</p>
                    </div>
                    <span className={styles.featureArrow}>→</span>
                  </div>
                </div>

                <div className={styles.heroFooter}>
                  <div className={styles.engineStatus}>
                    <span className={styles.statusPulseLive} />
                    <span>Communications Engine Online</span>
                  </div>
                  <div className={styles.securityBadge}>
                    <ShieldCheckIcon className={styles.securityIcon} />
                    <span>Role-Based Access Protected</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>

        {/* Right Sidebar: Members & Online Status */}
        {selectedRoom && showMembersPanel && (
          <ChatMembersPanel
            participants={participants}
            onlineParticipants={onlineParticipants}
            onClose={handleCloseMembersPanel}
          />
        )}
      </div>

      {/* New Conversation Modal (Text Chat & Video Conference) */}
      <NewChatModal
        show={showNewChatModal}
        chatType={chatType}
        modalUserTab={modalUserTab}
        userSearchQuery={userSearchQuery}
        selectedUserId={selectedUserId}
        selectedUserIds={selectedUserIds}
        selectedDepartmentId={selectedDepartmentId}
        selectedTicketId={selectedTicketId}
        selectedDeptManager={selectedDeptManager}
        newChatName={newChatName}
        creatingRoom={creatingRoom}
        loadingUsers={loadingUsers}
        loadingModalMembers={loadingModalMembers}
        filteredUsers={filteredUsers}
        departments={departments}
        tickets={tickets}
        modalMembers={modalMembers}
        videoConferenceTarget={videoConferenceTarget}
        conferenceTitle={conferenceTitle}
        conferenceScheduleMode={conferenceScheduleMode}
        conferenceScheduledTime={conferenceScheduledTime}
        conferenceDurationMinutes={conferenceDurationMinutes}
        conferenceScreenShare={conferenceScreenShare}
        conferenceStartAudioMuted={conferenceStartAudioMuted}
        conferenceStartVideoMuted={conferenceStartVideoMuted}
        onSetVideoConferenceTarget={setVideoConferenceTarget}
        onSetConferenceTitle={setConferenceTitle}
        onSetConferenceScheduleMode={setConferenceScheduleMode}
        onSetConferenceScheduledTime={setConferenceScheduledTime}
        onSetConferenceDurationMinutes={setConferenceDurationMinutes}
        onSetConferenceScreenShare={setConferenceScreenShare}
        onSetConferenceStartAudioMuted={setConferenceStartAudioMuted}
        onSetConferenceStartVideoMuted={setConferenceStartVideoMuted}
        onCreateVideoConference={handleCreateVideoConference}
        onClose={handleCloseNewChatModal}
        onSetChatType={setChatType}
        onSetModalUserTab={setModalUserTab}
        onSetUserSearchQuery={setUserSearchQuery}
        onSelectUserId={setSelectedUserId}
        onToggleSelectUserId={handleToggleSelectUserId}
        onSelectAllUsers={handleSelectAllUsers}
        onClearSelectedUsers={handleClearSelectedUsers}
        onSelectDepartmentId={setSelectedDepartmentId}
        onSelectTicketId={setSelectedTicketId}
        onSetNewChatName={setNewChatName}
        onCreateRoom={handleCreateRoom}
        onStartDirectChat={handleStartDirectUserChat}
      />

      {/* Meeting Customization & Role-Based Invitation Modal */}
      <MeetingInviteModal
        show={showMeetModal}
        meetTitle={meetTitle}
        meetNotes={meetNotes}
        meetUrl={meetUrl}
        meetingPlatform={meetingPlatform}
        meetingScreenShare={meetingScreenShare}
        meetingStartAudioMuted={meetingStartAudioMuted}
        meetingStartVideoMuted={meetingStartVideoMuted}
        meetingRequireRegisteredOnly={meetingRequireRegisteredOnly}
        meetingPasscode={meetingPasscode}
        meetingScheduleMode={meetingScheduleMode}
        meetingScheduledTime={meetingScheduledTime}
        meetingDurationMinutes={meetingDurationMinutes}
        sendingMeetInvite={sendingMeetInvite}
        meetSuccessMsg={meetSuccessMsg}
        loadingContacts={loadingContacts}
        contactSearchQuery={contactSearchQuery}
        selectedRoleFilter={selectedRoleFilter}
        selectedRecipientEmails={selectedRecipientEmails}
        registeredContacts={registeredContacts}
        availableRoles={availableRoles}
        filteredRegisteredContacts={filteredRegisteredContacts}
        onClose={handleCloseMeetModal}
        onSetMeetTitle={setMeetTitle}
        onSetMeetNotes={setMeetNotes}
        onSetMeetUrl={setMeetUrl}
        onSetMeetingPlatform={setMeetingPlatform}
        onSetMeetingScreenShare={setMeetingScreenShare}
        onSetMeetingStartAudioMuted={setMeetingStartAudioMuted}
        onSetMeetingStartVideoMuted={setMeetingStartVideoMuted}
        onSetMeetingRequireRegisteredOnly={setMeetingRequireRegisteredOnly}
        onSetMeetingPasscode={setMeetingPasscode}
        onSetMeetingScheduleMode={setMeetingScheduleMode}
        onSetMeetingScheduledTime={setMeetingScheduledTime}
        onSetMeetingDurationMinutes={setMeetingDurationMinutes}
        onSetContactSearchQuery={setContactSearchQuery}
        onSetSelectedRoleFilter={setSelectedRoleFilter}
        onToggleRecipientSelection={toggleRecipientSelection}
        onSelectAllInRole={selectAllInRole}
        onClearSelection={() => setSelectedRecipientEmails([])}
        onSendMeetInvite={handleSendMeetInvite}
        onStartInAppVideo={() => {
          setShowMeetModal(false);
          handleStartInAppVideo();
        }}
      />

      {/* Delete Message Confirmation Modal (Delete for Everyone & Delete Only for Me) */}
      <DeleteMessageModal
        show={Boolean(messageToDelete)}
        message={messageToDelete}
        currentUserId={currentUser.id}
        deleting={deletingMessage}
        onClose={handleCloseDeleteModal}
        onConfirmDelete={handleConfirmDeleteMessage}
      />
    </div>
  );
}
