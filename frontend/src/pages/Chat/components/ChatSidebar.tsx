import React from 'react';
import {
  VideoCameraIcon,
  ChatBubbleLeftRightIcon,
  PlusIcon,
  CalendarDaysIcon,
} from '@heroicons/react/24/solid';
import {
  MagnifyingGlassIcon,
  XMarkIcon,
  UsersIcon,
  BuildingOffice2Icon,
  TicketIcon,
} from '@heroicons/react/24/outline';
import type { ChatRoom } from '../../../api/chatApi';
import { getAvatarGradient, formatTimeOnly } from '../types';
import styles from '../ChatPage.module.css';

interface ChatSidebarProps {
  rooms: ChatRoom[];
  displayRooms: ChatRoom[];
  selectedRoom: ChatRoom | null;
  loading: boolean;
  searchTerm: string;
  activeFilter: 'all' | 'direct' | 'department' | 'ticket' | 'video';
  unreadCount: number;
  mobileSidebarOpen: boolean;
  isSidebarCollapsed?: boolean;
  activeViewMode?: 'chat' | 'video' | 'split';
  isVideoActive?: boolean;
  roomTypeCounts: {
    all: number;
    direct: number;
    department: number;
    ticket: number;
    video: number;
  };
  onSelectRoom: (room: ChatRoom) => void;
  onSearchChange: (val: string) => void;
  onFilterChange: (filter: 'all' | 'direct' | 'department' | 'ticket' | 'video') => void;
  onStartNewChat: () => void;
  onStartVideoConference: () => void;
  onCloseMobileSidebar: () => void;
  onDirectStartVideo?: (room: ChatRoom) => void;
  onDirectStartChat?: (room: ChatRoom) => void;
}

export const ChatSidebar: React.FC<ChatSidebarProps> = React.memo(({
  rooms,
  displayRooms,
  selectedRoom,
  loading,
  searchTerm,
  activeFilter,
  unreadCount,
  mobileSidebarOpen,
  isSidebarCollapsed,
  activeViewMode = 'chat',
  isVideoActive = false,
  roomTypeCounts,
  onSelectRoom,
  onSearchChange,
  onFilterChange,
  onStartNewChat,
  onStartVideoConference,
  onCloseMobileSidebar,
  onDirectStartVideo,
  onDirectStartChat,
}) => {
  return (
    <div
      className={`${styles.chatSidebar} ${mobileSidebarOpen ? styles.sidebarOpenMobile : ''
        } ${isSidebarCollapsed ? styles.sidebarCollapsed : ''}`}
    >
      <div className={styles.sidebarHeader}>
        <div className={styles.sidebarTitleRow}>
          <div className={styles.sidebarTitleGroup}>
            <div className={styles.sidebarIconBubble}>
              <ChatBubbleLeftRightIcon className={styles.sidebarHeaderSvg} />
            </div>
            <h2>Conversations</h2>
          </div>
          <button
            type="button"
            className={styles.mobileSidebarCloseBtn}
            onClick={onCloseMobileSidebar}
            title="Close conversations panel"
            aria-label="Close conversations panel"
          >
            <XMarkIcon className={styles.btnSvgIconSmall} />
          </button>
        </div>

        <div className={styles.sidebarActionsGroup}>
          <button
            type="button"
            className={styles.newConferenceBtn}
            onClick={() => {
              if (selectedRoom && onDirectStartVideo) {
                onDirectStartVideo(selectedRoom);
              } else {
                onStartVideoConference();
              }
            }}
            title={selectedRoom ? `Directly start Video Conference in ${selectedRoom.name}` : 'Start or schedule Video Conference'}
          >
            <VideoCameraIcon className={styles.btnSvgIcon} />
            <span className={styles.newChatBtnText}>Video Call</span>
          </button>
          {selectedRoom && (
            <button
              type="button"
              className={styles.newConferenceScheduleBtn}
              onClick={onStartVideoConference}
              title="Schedule custom video conference or invite other members"
            >
              <CalendarDaysIcon className={styles.btnSvgIconSmall} />
            </button>
          )}
          <button
            type="button"
            className={styles.newChatBtn}
            onClick={onStartNewChat}
            title="Start new conversation"
          >
            <PlusIcon className={styles.btnSvgIcon} />
            <span className={styles.newChatBtnText}>New Chat</span>
          </button>
        </div>

        {unreadCount > 0 && (
          <div className={styles.unreadBanner}>
            <span className={styles.pulseDot} />
            <span>
              {unreadCount} unread message{unreadCount !== 1 ? 's' : ''}
            </span>
          </div>
        )}

        <div className={styles.searchBox}>
          <MagnifyingGlassIcon className={styles.searchIcon} aria-hidden="true" />
          <input
            type="text"
            className={styles.searchInput}
            placeholder="Search conversations..."
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {searchTerm && (
            <button
              type="button"
              className={styles.clearSearchBtn}
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
            >
              <XMarkIcon className={styles.btnSvgIconSmall} />
            </button>
          )}
        </div>

        {/* Category Filter Pills - Order: All, Users/Direct, Department, Tickets, Video */}
        <div className={styles.filterPills}>
          <button
            type="button"
            className={`${styles.filterPill} ${styles.filterPillAll} ${activeFilter === 'all' ? styles.filterActiveAll : ''}`}
            onClick={() => onFilterChange('all')}
            title="All conversations"
          >
            <ChatBubbleLeftRightIcon className={styles.filterPillIcon} />
            <span>All</span>
            <span className={styles.pillCount}>{roomTypeCounts.all}</span>
          </button>
          <button
            type="button"
            className={`${styles.filterPill} ${styles.filterPillDirect} ${activeFilter === 'direct' ? styles.filterActiveDirect : ''}`}
            onClick={() => onFilterChange('direct')}
            title="Direct 1-on-1 User Chats"
          >
            <UsersIcon className={styles.filterPillIcon} />
            <span>Users</span>
            <span className={styles.pillCount}>{roomTypeCounts.direct}</span>
          </button>
          <button
            type="button"
            className={`${styles.filterPill} ${styles.filterPillDept} ${activeFilter === 'department' ? styles.filterActiveDept : ''}`}
            onClick={() => onFilterChange('department')}
            title="Department discussion channels"
          >
            <BuildingOffice2Icon className={styles.filterPillIcon} />
            <span>Dept</span>
            <span className={styles.pillCount}>{roomTypeCounts.department}</span>
          </button>
          <button
            type="button"
            className={`${styles.filterPill} ${styles.filterPillTicket} ${activeFilter === 'ticket' ? styles.filterActiveTicket : ''}`}
            onClick={() => onFilterChange('ticket')}
            title="Ticket discussion rooms"
          >
            <TicketIcon className={styles.filterPillIcon} />
            <span>Tickets</span>
            <span className={styles.pillCount}>{roomTypeCounts.ticket}</span>
          </button>
          <button
            type="button"
            className={`${styles.filterPill} ${styles.filterPillVideo} ${activeFilter === 'video' ? styles.filterActiveVideo : ''}`}
            onClick={() => onFilterChange('video')}
            title="Video conferences & active call channels"
          >
            <VideoCameraIcon className={styles.filterPillIcon} />
            <span>Video</span>
            <span className={styles.pillCount}>{roomTypeCounts.video}</span>
          </button>
        </div>
      </div>

      {/* Room List */}
      <div className={styles.roomList}>
        {loading && rooms.length === 0 ? (
          <div className={styles.loadingState}>
            <div className={styles.spinner} />
            <p>Loading your conversations...</p>
          </div>
        ) : displayRooms.length === 0 ? (
          <div className={styles.sidebarEmptyState}>
            <div className={styles.sidebarEmptyIconWrapper}>
              {activeFilter === 'video' ? (
                <VideoCameraIcon className={styles.sidebarEmptyIcon} />
              ) : (
                <ChatBubbleLeftRightIcon className={styles.sidebarEmptyIcon} />
              )}
            </div>
            <h4 className={styles.sidebarEmptyTitle}>
              {activeFilter === 'video' ? 'No video conferences' : 'No conversations'}
            </h4>
            <p className={styles.sidebarEmptySubtitle}>
              {searchTerm
                ? 'No chats match your search query.'
                : activeFilter === 'video'
                  ? 'Launch or schedule an in-app video conference.'
                  : 'Start a direct chat, department channel, or ticket discussion.'}
            </p>
            <div className={styles.sidebarEmptyActions}>
              <button
                type="button"
                className={styles.sidebarEmptyVideoBtn}
                onClick={() => {
                  if (selectedRoom && onDirectStartVideo) {
                    onDirectStartVideo(selectedRoom);
                  } else {
                    onStartVideoConference();
                  }
                }}
              >
                <VideoCameraIcon className={styles.btnSmallIcon} />
                <span>Video Conference</span>
              </button>
              <button
                type="button"
                className={styles.sidebarEmptyChatBtn}
                onClick={onStartNewChat}
              >
                <PlusIcon className={styles.btnSmallIcon} />
                <span>Start New Chat</span>
              </button>
            </div>
          </div>
        ) : (
          displayRooms.map((room) => {
            const isSelected = selectedRoom?.id === room.id;
            const avatarBg = getAvatarGradient(room.name || room.id);
            const isDirect = room.room_type === 'direct';
            const isDirectOnline = Boolean(room.other_user_online);
            const onlineCount = room.online_members_count ?? 0;
            const isVideoRoom = Boolean(
              room.last_message?.includes('[VIDEO_CONFERENCE]') ||
              room.last_message?.includes('[GOOGLE_MEET_CALL]') ||
              room.last_message?.toLowerCase().includes('video conference') ||
              room.name?.toLowerCase().includes('conference')
            );

            return (
              <div
                key={room.id}
                className={`${styles.roomItem} ${isSelected ? styles.activeRoom : ''}`}
                onClick={() => {
                  onSelectRoom(room);
                  onCloseMobileSidebar();
                }}
              >
                <div className={styles.roomAvatarWrapper}>
                  <div className={`${styles.roomAvatar} ${styles.sidebarRoomAvatar}`} style={{ background: avatarBg }}>
                    {isDirect
                      ? room.name?.[0] || 'U'
                      : room.room_type === 'ticket'
                        ? <TicketIcon className={styles.sidebarAvatarIcon} />
                        : <BuildingOffice2Icon className={styles.sidebarAvatarIcon} />}
                  </div>
                  {isDirect ? (
                    <span
                      className={`${styles.onlineIndicator} ${isDirectOnline ? styles.online : styles.offline
                        }`}
                      title={isDirectOnline ? 'Active now on Chat Page' : 'Offline'}
                    />
                  ) : (
                    onlineCount > 0 && (
                      <span
                        className={`${styles.onlineIndicator} ${styles.online}`}
                        title={`${onlineCount} online now`}
                      />
                    )
                  )}
                </div>

                <div className={styles.roomContent}>
                  <div className={styles.roomTopRow}>
                    <span className={styles.roomName} title={room.name}>{room.name}</span>
                    {room.last_message_at && (
                      <span className={styles.roomTime}>
                        {formatTimeOnly(room.last_message_at)}
                      </span>
                    )}
                  </div>

                  <div className={styles.roomBottomRow}>
                    <div className={styles.roomPreviewCluster}>
                      <span
                        className={`${styles.roomTypeBadge} ${room.room_type === 'direct'
                            ? styles.badgeDirect
                            : room.room_type === 'department'
                              ? styles.badgeDepartment
                              : styles.badgeTicket
                          }`}
                      >
                        {room.room_type}
                      </span>
                      {isVideoRoom && (
                        <span className={styles.videoRoomBadge} title="Video Conference Available">
                          <VideoCameraIcon className={styles.videoBadgeIcon} />
                        </span>
                      )}
                      <p className={styles.lastMessagePreview}>
                        {room.last_message
                          ? room.last_message.startsWith('🎥 [VIDEO_CONFERENCE]')
                            ? 'Video Conference Invitation'
                            : room.last_message.startsWith('🎥 [GOOGLE_MEET_CALL]')
                              ? 'Video Meeting Invitation'
                              : room.last_message
                          : 'No messages yet'}
                      </p>
                    </div>
                    {Boolean(room.unread_count && room.unread_count > 0) && (
                      <span className={styles.unreadBadge}>
                        {(room.unread_count ?? 0) > 99 ? '99+' : room.unread_count}
                      </span>
                    )}
                  </div>

                  {/* 1-Click Direct Launch Actions: Start Video Conference or Text Chat */}
                  <div
                    className={`${styles.roomDirectActions} ${isSelected ? styles.roomDirectActionsSelected : ''}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className={`${styles.roomDirectBtn} ${styles.roomDirectBtnChat} ${isSelected && activeViewMode === 'chat' && !isVideoActive ? styles.roomDirectBtnActiveChat : ''
                        }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onDirectStartChat) {
                          onDirectStartChat(room);
                        } else {
                          onSelectRoom(room);
                        }
                        onCloseMobileSidebar();
                      }}
                      title={`Directly open text chat in ${room.name}`}
                    >
                      <ChatBubbleLeftRightIcon className={styles.roomDirectIcon} />
                      <span>Text Chat</span>
                    </button>

                    <button
                      type="button"
                      className={`${styles.roomDirectBtn} ${styles.roomDirectBtnVideo} ${isSelected && (activeViewMode === 'video' || isVideoActive) ? styles.roomDirectBtnActiveVideo : ''
                        }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onDirectStartVideo) {
                          onDirectStartVideo(room);
                        } else {
                          onSelectRoom(room);
                        }
                        onCloseMobileSidebar();
                      }}
                      title={`Directly start video conference in ${room.name}`}
                    >
                      <VideoCameraIcon className={styles.roomDirectIcon} />
                      <span>Video Call</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});

export default ChatSidebar;
