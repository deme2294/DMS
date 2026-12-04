import React from 'react';
import type { RegisteredContact } from '../../../api/chatApi';
import { getAvatarGradient, getRoleColor } from '../types';
import styles from './MeetingInviteModal.module.css';

interface MeetingInviteModalProps {
  show: boolean;
  meetTitle: string;
  meetNotes: string;
  meetUrl: string;
  meetingPlatform: 'dms_conference' | 'google_meet' | 'custom';
  meetingScreenShare: boolean;
  meetingStartAudioMuted: boolean;
  meetingStartVideoMuted: boolean;
  meetingRequireRegisteredOnly: boolean;
  meetingPasscode: string;
  meetingScheduleMode: 'now' | 'scheduled';
  meetingScheduledTime: string;
  meetingDurationMinutes: number;
  sendingMeetInvite: boolean;
  meetSuccessMsg: string;
  loadingContacts: boolean;
  contactSearchQuery: string;
  selectedRoleFilter: string;
  selectedRecipientEmails: string[];
  registeredContacts: RegisteredContact[];
  availableRoles: string[];
  filteredRegisteredContacts: RegisteredContact[];
  onClose: () => void;
  onSetMeetTitle: (title: string) => void;
  onSetMeetNotes: (notes: string) => void;
  onSetMeetUrl: (url: string) => void;
  onSetMeetingPlatform: (platform: 'dms_conference' | 'google_meet' | 'custom') => void;
  onSetMeetingScreenShare: (val: boolean) => void;
  onSetMeetingStartAudioMuted: (val: boolean) => void;
  onSetMeetingStartVideoMuted: (val: boolean) => void;
  onSetMeetingRequireRegisteredOnly: (val: boolean) => void;
  onSetMeetingPasscode: (code: string) => void;
  onSetMeetingScheduleMode: (mode: 'now' | 'scheduled') => void;
  onSetMeetingScheduledTime: (time: string) => void;
  onSetMeetingDurationMinutes: (minutes: number) => void;
  onSetContactSearchQuery: (q: string) => void;
  onSetSelectedRoleFilter: (role: string) => void;
  onToggleRecipientSelection: (email: string) => void;
  onSelectAllInRole: (role: string) => void;
  onClearSelection: () => void;
  onSendMeetInvite: (e: React.FormEvent) => void;
  onStartInAppVideo: () => void;
}

export const MeetingInviteModal: React.FC<MeetingInviteModalProps> = React.memo(({
  show,
  meetTitle,
  meetNotes,
  meetUrl,
  meetingPlatform,
  meetingScreenShare,
  meetingStartAudioMuted,
  meetingStartVideoMuted,
  meetingRequireRegisteredOnly,
  meetingPasscode,
  meetingScheduleMode,
  meetingScheduledTime,
  meetingDurationMinutes,
  sendingMeetInvite,
  meetSuccessMsg,
  loadingContacts,
  contactSearchQuery,
  selectedRoleFilter,
  selectedRecipientEmails,
  registeredContacts,
  availableRoles,
  filteredRegisteredContacts,
  onClose,
  onSetMeetTitle,
  onSetMeetNotes,
  onSetMeetUrl,
  onSetMeetingPlatform,
  onSetMeetingScreenShare,
  onSetMeetingStartAudioMuted,
  onSetMeetingStartVideoMuted,
  onSetMeetingRequireRegisteredOnly,
  onSetMeetingPasscode,
  onSetMeetingScheduleMode,
  onSetMeetingScheduledTime,
  onSetMeetingDurationMinutes,
  onSetContactSearchQuery,
  onSetSelectedRoleFilter,
  onToggleRecipientSelection,
  onSelectAllInRole,
  onClearSelection,
  onSendMeetInvite,
  onStartInAppVideo,
}) => {
  if (!show) return null;

  const nowIsoLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);

  const getEndTimeLocal = (startIso?: string, durationMins = 30): string => {
    if (!startIso) return '';
    const d = new Date(startIso);
    if (isNaN(d.getTime())) return '';
    const end = new Date(d.getTime() + (durationMins || 30) * 60000);
    return new Date(end.getTime() - end.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  };

  const formatTimeLabel = (isoStr?: string): string => {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  };

  const formatDateLabel = (isoStr?: string): string => {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const formatDurationHuman = (mins = 30): string => {
    if (!mins || mins <= 0) return '0 min';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h} hr${h > 1 ? 's' : ''}`;
    return `${m} mins`;
  };

  const handleEndTimeChange = (newEndIso: string) => {
    if (!meetingScheduledTime || !newEndIso) return;
    const start = new Date(meetingScheduledTime).getTime();
    const end = new Date(newEndIso).getTime();
    if (end > start) {
      const diffMins = Math.round((end - start) / 60000);
      if (diffMins > 0) {
        onSetMeetingDurationMinutes(diffMins);
      }
    }
  };

  const applyQuickTimeOffset = (minsToAdd: number) => {
    const baseTime = meetingScheduledTime ? new Date(meetingScheduledTime).getTime() : Date.now();
    const target = new Date(baseTime + minsToAdd * 60 * 1000);
    const isoLocal = new Date(target.getTime() - target.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    onSetMeetingScheduledTime(isoLocal);
  };

  const applyTomorrow = () => {
    const d = meetingScheduledTime ? new Date(meetingScheduledTime) : new Date();
    d.setDate(d.getDate() + 1);
    const isoLocal = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    onSetMeetingScheduledTime(isoLocal);
  };

  const applyNow = () => {
    const d = new Date();
    const isoLocal = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    onSetMeetingScheduledTime(isoLocal);
  };

  const endTimeLocal = getEndTimeLocal(meetingScheduledTime, meetingDurationMinutes);

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        className={styles.modalContent}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className={styles.modalHeader}>
          <div className={styles.titleGroup}>
            <span className={styles.modalIcon}>📹</span>
            <div>
              <h3 className={styles.modalTitle}>Invite to Video & Screen Share</h3>
              <p className={styles.modalSubtitle}>
                Select registered users or user roles to dispatch video conference invitations
              </p>
            </div>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            disabled={sendingMeetInvite}
            title="Close"
          >
            ✕
          </button>
        </div>

        {meetSuccessMsg && (
          <div className={styles.noticeBanner} style={{ margin: '14px 22px 0 22px' }}>
            {meetSuccessMsg}
          </div>
        )}

        <form onSubmit={onSendMeetInvite} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div className={styles.modalBody}>
            {/* Conference Title */}
            <div className={styles.formSection}>
              <label className={styles.fieldLabel}>Meeting Topic / Title</label>
              <input
                type="text"
                value={meetTitle}
                onChange={(e) => onSetMeetTitle(e.target.value)}
                placeholder="e.g. Help Desk Ticket Review & Screen Walkthrough"
                className={styles.textInput}
                required
              />
            </div>

            {/* Platform Selection */}
            <div className={styles.formSection}>
              <label className={styles.fieldLabel}>Conference Engine</label>
              <div className={styles.engineGrid}>
                <button
                  type="button"
                  onClick={() => onSetMeetingPlatform('dms_conference')}
                  className={`${styles.engineCard} ${
                    meetingPlatform === 'dms_conference' ? styles.engineCardWebRtcActive : ''
                  }`}
                >
                  <div className={styles.engineCardTitle}>🛡️ In-App WebRTC</div>
                  <div className={styles.engineCardSub}>Zero external tabs</div>
                </button>

                <button
                  type="button"
                  onClick={() => onSetMeetingPlatform('google_meet')}
                  className={`${styles.engineCard} ${
                    meetingPlatform === 'google_meet' ? styles.engineCardMeetActive : ''
                  }`}
                >
                  <div className={styles.engineCardTitle}>🎥 Google Meet</div>
                  <div className={styles.engineCardSub}>Workspace Link</div>
                </button>

                <button
                  type="button"
                  onClick={() => onSetMeetingPlatform('custom')}
                  className={`${styles.engineCard} ${
                    meetingPlatform === 'custom' ? styles.engineCardCustomActive : ''
                  }`}
                >
                  <div className={styles.engineCardTitle}>🌐 Custom Link</div>
                  <div className={styles.engineCardSub}>External Room</div>
                </button>
              </div>
            </div>

            {/* Custom URL Input if Custom Link chosen */}
            {meetingPlatform === 'custom' && (
              <div className={styles.formSection}>
                <label className={styles.fieldLabel}>Custom Meeting Room URL</label>
                <input
                  type="url"
                  value={meetUrl}
                  onChange={(e) => onSetMeetUrl(e.target.value)}
                  placeholder="https://zoom.us/j/... or https://teams.microsoft.com/..."
                  className={styles.textInput}
                  required
                />
              </div>
            )}

            {/* Event Scheduling & Timing Options */}
            <div className={styles.timingContainer}>
              <div className={styles.timingHeader}>
                <div className={styles.timingTitle}>
                  <span>🗓️</span> Event Scheduling & Timing
                </div>
                <div className={styles.timingModeGroup}>
                  <button
                    type="button"
                    onClick={() => onSetMeetingScheduleMode('now')}
                    className={`${styles.modeToggleBtn} ${
                      meetingScheduleMode === 'now' ? styles.modeToggleBtnNowActive : ''
                    }`}
                  >
                    ⚡ Start Today (Now - Default)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSetMeetingScheduleMode('scheduled');
                      if (!meetingScheduledTime) {
                        const d = new Date(Date.now() + 15 * 60 * 1000);
                        const isoLocal = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
                          .toISOString()
                          .slice(0, 16);
                        onSetMeetingScheduledTime(isoLocal);
                      }
                    }}
                    className={`${styles.modeToggleBtn} ${
                      meetingScheduleMode === 'scheduled' ? styles.modeToggleBtnScheduledActive : ''
                    }`}
                  >
                    📅 Schedule Event Time
                  </button>
                </div>
              </div>

              {meetingScheduleMode === 'now' && (
                <div className={styles.nowBanner}>
                  <span>
                    🗓️ Session Date: <strong>Today ({new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })})</strong> (Immediate Launch)
                  </span>
                  <span className={styles.nowBadge}>Default Today</span>
                </div>
              )}

              {meetingScheduleMode === 'scheduled' ? (
                <>
                  <div className={styles.datetimeGrid}>
                    <div>
                      <label className={styles.datetimeLabel}>
                        📅 Event Start Date & Time
                      </label>
                      <input
                        type="datetime-local"
                        value={meetingScheduledTime}
                        min={nowIsoLocal}
                        onChange={(e) => onSetMeetingScheduledTime(e.target.value)}
                        className={styles.datetimeInput}
                        required={meetingScheduleMode === 'scheduled'}
                      />
                    </div>
                    <div>
                      <label className={styles.datetimeLabel}>
                        🏁 Estimated End Date & Time (Dynamic)
                      </label>
                      <input
                        type="datetime-local"
                        value={endTimeLocal}
                        min={meetingScheduledTime || nowIsoLocal}
                        onChange={(e) => handleEndTimeChange(e.target.value)}
                        className={styles.datetimeInput}
                      />
                    </div>
                  </div>

                  {/* Quick Dynamic Time Adjust Buttons */}
                  <div className={styles.quickAdjustRow}>
                    <span className={styles.quickAdjustLabel}>Quick Time Adjust:</span>
                    <button
                      type="button"
                      className={styles.presetBtn}
                      onClick={applyNow}
                    >
                      ⚡ Now
                    </button>
                    {[
                      { label: '+15m', mins: 15 },
                      { label: '+30m', mins: 30 },
                      { label: '+1h', mins: 60 },
                      { label: '+2h', mins: 120 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        className={styles.presetBtn}
                        onClick={() => applyQuickTimeOffset(preset.mins)}
                      >
                        {preset.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={styles.presetBtn}
                      onClick={applyTomorrow}
                    >
                      Tomorrow (+24h)
                    </button>
                  </div>

                  {/* Time Needed (Duration) Box */}
                  <div className={styles.durationContainer}>
                    <div className={styles.durationHeader}>
                      <label className={styles.durationLabel}>
                        ⏳ Time Needed for Event (Duration):
                      </label>
                      <span className={styles.durationBadge}>
                        {formatDurationHuman(meetingDurationMinutes)}
                      </span>
                    </div>

                    <div className={styles.durationControlsRow}>
                      <div className={styles.durationInputWrap}>
                        <input
                          type="number"
                          min={5}
                          max={720}
                          step={5}
                          value={meetingDurationMinutes}
                          onChange={(e) => {
                            const val = Math.max(5, Math.min(720, Number(e.target.value) || 5));
                            onSetMeetingDurationMinutes(val);
                          }}
                          className={styles.durationNumberInput}
                        />
                        <span className={styles.durationUnitText}>Minutes Needed</span>
                      </div>

                      <div className={styles.durationChipsWrap}>
                        {[15, 30, 45, 60, 90, 120, 180].map((mins) => {
                          const isSelected = meetingDurationMinutes === mins;
                          return (
                            <button
                              key={mins}
                              type="button"
                              className={`${styles.durationChip} ${
                                isSelected ? styles.durationChipActive : ''
                              }`}
                              onClick={() => onSetMeetingDurationMinutes(mins)}
                            >
                              {mins >= 60 ? `${mins / 60}h` : `${mins}m`}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Dynamic Event Schedule Preview Card */}
                  {meetingScheduledTime && (
                    <div className={styles.schedulePreviewCard}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ fontSize: '1.25rem', lineHeight: 1 }}>🗓️</span>
                        <div>
                          <strong className={styles.previewDateText}>
                            {formatDateLabel(meetingScheduledTime)}
                          </strong>
                          <span className={styles.previewTimeText}>
                            ⏰ {formatTimeLabel(meetingScheduledTime)} → {formatTimeLabel(endTimeLocal)}
                          </span>
                        </div>
                      </div>
                      <span className={styles.previewDurationBadge}>
                        ⏱️ {formatDurationHuman(meetingDurationMinutes)}
                      </span>
                    </div>
                  )}

                  <div className={styles.noticeBanner}>
                    🔔 <strong>Notification & Email Delivery:</strong> Registered users will receive the event schedule at their registered email and in their web application notifications. Users can join directly from the chat page based on the created time.
                  </div>
                </>
              ) : (
                <div style={{ fontSize: '0.8rem', color: '#64748b', lineHeight: 1.4 }}>
                  ⚡ Immediate call mode. An instant invite with join button will be dispatched right away to recipients' registered email and web app notification center.
                </div>
              )}
            </div>

            {/* Conference Controls & Permissions */}
            <div className={styles.controlsBox}>
              <div className={styles.controlsTitle}>
                <span>⚙️</span> Conference Controls & Permissions
              </div>

              <div className={styles.checkboxGrid}>
                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={meetingScreenShare}
                    onChange={(e) => onSetMeetingScreenShare(e.target.checked)}
                  />
                  <span>🖥️ Allow Screen Sharing</span>
                </label>

                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={meetingStartAudioMuted}
                    onChange={(e) => onSetMeetingStartAudioMuted(e.target.checked)}
                  />
                  <span>🎙️ Start Audio Muted</span>
                </label>

                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={meetingStartVideoMuted}
                    onChange={(e) => onSetMeetingStartVideoMuted(e.target.checked)}
                  />
                  <span>📹 Start Camera Off</span>
                </label>

                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={meetingRequireRegisteredOnly}
                    onChange={(e) => onSetMeetingRequireRegisteredOnly(e.target.checked)}
                  />
                  <span>🔒 Registered Users Only</span>
                </label>
              </div>

              <div className={styles.passcodeRow}>
                <span className={styles.passcodeLabel}>Optional Passcode:</span>
                <input
                  type="text"
                  value={meetingPasscode}
                  onChange={(e) => onSetMeetingPasscode(e.target.value)}
                  placeholder="e.g. 4829"
                  className={styles.passcodeInput}
                />
              </div>
            </div>

            {/* Role-Based Registered User Selection */}
            <div className={styles.recipientBox}>
              <div className={styles.recipientHeader}>
                <label className={styles.fieldLabel} style={{ margin: 0 }}>
                  Invite Registered Users ({selectedRecipientEmails.length} Selected)
                </label>
                <span className={styles.verifiedBadge}>
                  🔒 Verified System Accounts
                </span>
              </div>

              {/* Role Tabs */}
              <div className={styles.roleTabsWrap}>
                <button
                  type="button"
                  onClick={() => onSetSelectedRoleFilter('all')}
                  className={`${styles.roleTab} ${
                    selectedRoleFilter === 'all' ? styles.roleTabActive : ''
                  }`}
                >
                  All Roles ({registeredContacts.length})
                </button>
                {availableRoles.map((role) => {
                  const count = registeredContacts.filter(
                    (c) => c.role?.toLowerCase() === role.toLowerCase()
                  ).length;
                  const isActive = selectedRoleFilter.toLowerCase() === role.toLowerCase();
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => onSetSelectedRoleFilter(role)}
                      className={`${styles.roleTab} ${isActive ? styles.roleTabActive : ''}`}
                    >
                      {role} ({count})
                    </button>
                  );
                })}
              </div>

              {/* Action Bar: Quick Select Role & Search */}
              <div className={styles.recipientActionsRow}>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => onSelectAllInRole(selectedRoleFilter)}
                    className={styles.presetBtn}
                    style={{ fontWeight: 700 }}
                  >
                    {selectedRoleFilter === 'all'
                      ? 'Toggle All Visible Users'
                      : `Toggle All in ${selectedRoleFilter.toUpperCase()}`}
                  </button>
                  {selectedRecipientEmails.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearSelection}
                      className={styles.presetBtn}
                      style={{ color: '#ef4444', borderColor: '#fca5a5' }}
                    >
                      Clear Selection
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  value={contactSearchQuery}
                  onChange={(e) => onSetContactSearchQuery(e.target.value)}
                  placeholder="Filter by name, email, or role..."
                  className={styles.textInput}
                  style={{ width: '220px', padding: '6px 12px', fontSize: '0.8rem' }}
                />
              </div>

              {/* Registered Users Roster */}
              <div className={styles.rosterList}>
                {loadingContacts ? (
                  <div
                    style={{
                      padding: '18px',
                      textAlign: 'center',
                      fontSize: '0.82rem',
                      color: '#64748b',
                    }}
                  >
                    Loading registered system users...
                  </div>
                ) : filteredRegisteredContacts.length === 0 ? (
                  <div
                    style={{
                      padding: '18px',
                      textAlign: 'center',
                      fontSize: '0.82rem',
                      color: '#64748b',
                    }}
                  >
                    No registered users found matching filter.
                  </div>
                ) : (
                  filteredRegisteredContacts.map((contact) => {
                    const isChecked = selectedRecipientEmails.includes(contact.email.toLowerCase());
                    const rStyle = getRoleColor(contact.role);
                    return (
                      <div
                        key={contact.id}
                        onClick={() => onToggleRecipientSelection(contact.email)}
                        className={`${styles.contactItem} ${
                          isChecked ? styles.contactItemSelected : ''
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          style={{ cursor: 'pointer' }}
                        />
                        <div
                          className={styles.contactAvatar}
                          style={{
                            background: getAvatarGradient(
                              `${contact.first_name} ${contact.last_name}`
                            ),
                          }}
                        >
                          {contact.first_name?.[0] || 'U'}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className={styles.contactName}>
                            {contact.first_name} {contact.last_name}
                            {contact.is_online ? (
                              <span
                                style={{
                                  marginLeft: '6px',
                                  fontSize: '0.68rem',
                                  color: '#10b981',
                                  fontWeight: 700,
                                }}
                              >
                                ● Online
                              </span>
                            ) : null}
                          </div>
                          <div className={styles.contactEmail}>
                            {contact.email}
                          </div>
                        </div>

                        <span
                          style={{
                            fontSize: '0.68rem',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            fontWeight: 600,
                            background: rStyle.bg,
                            color: rStyle.text,
                            border: `1px solid ${rStyle.border}`,
                            textTransform: 'capitalize',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {contact.role}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Additional Notes */}
            <div className={styles.formSection}>
              <label className={styles.fieldLabel}>Agenda Notes & Instructions (Optional)</label>
              <textarea
                value={meetNotes}
                onChange={(e) => onSetMeetNotes(e.target.value)}
                placeholder="e.g. Please join this in-app call to review the ticket and share screen."
                className={styles.textInput}
                rows={2}
                style={{ resize: 'vertical' }}
              />
            </div>
          </div>

          {/* Modal Footer */}
          <div className={styles.modalFooter}>
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={onClose}
              disabled={sendingMeetInvite}
            >
              Cancel
            </button>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={onStartInAppVideo}
                className={styles.launchVideoBtn}
                title="Launch in-app video room immediately"
              >
                📹 Start In-App Video
              </button>

              <button
                type="submit"
                className={styles.dispatchBtn}
                disabled={sendingMeetInvite || selectedRecipientEmails.length === 0}
              >
                {sendingMeetInvite
                  ? 'Dispatching Invites...'
                  : meetingScheduleMode === 'scheduled'
                  ? `🚀 Schedule Event & Dispatch Invites (${selectedRecipientEmails.length} User${
                      selectedRecipientEmails.length > 1 ? 's' : ''
                    })`
                  : `🚀 Dispatch Invites (${selectedRecipientEmails.length} User${
                      selectedRecipientEmails.length > 1 ? 's' : ''
                    })`}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
});

export default MeetingInviteModal;
