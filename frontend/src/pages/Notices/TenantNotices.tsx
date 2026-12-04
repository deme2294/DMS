import { useEffect, useState } from 'react';
import PageHeader from '../../components/PageHeader/PageHeader';
import {
  getMyNotices,
  acknowledgeNotice,
  getNoticeReplies,
  createNoticeReply,
  deleteNoticeReply,
} from '../../api/noticeApi';
import { buildAttachmentUrl } from '../../utils/attachmentUtils';
import styles from './TenantNotices.module.css';

interface Notice {
  id: string;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high';
  status: string;
  target_audience: string;
  department_name: string | null;
  tenant_id?: string | null;
  tenant_name?: string | null;
  tenantName?: string | null;
  creatorName: string;
  creator_role: string;
  creator_first_name?: string;
  creator_last_name?: string;
  assignedToName: string | null;
  isAcknowledged: boolean;
  acknowledgedAt: string | null;
  created_at: string;
  createdAt?: string;
  published_at?: string | null;
  publishedAt?: string | null;
  expires_at: string | null;
}

interface Reply {
  id: string;
  noticeId: string;
  userId: string;
  userName: string;
  userRole: string;
  message: string;
  visibility: string;
  isInternal: boolean;
  attachmentPath: string | null;
  attachmentName: string | null;
  attachmentSize: number | null;
  createdAt: string;
  updatedAt: string;
}

const PRIORITY_CONFIG = {
  high:   { label: 'High',   color: '#dc2626', bg: '#fef2f2', border: '#fecaca', dot: '#dc2626' },
  medium: { label: 'Medium', color: '#d97706', bg: '#fffbeb', border: '#fde68a', dot: '#f59e0b' },
  low:    { label: 'Low',    color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe', dot: '#3b82f6' },
};

function PriorityPill({ priority }: { priority: string }) {
  const cfg = PRIORITY_CONFIG[priority as keyof typeof PRIORITY_CONFIG] ?? PRIORITY_CONFIG.low;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '3px 10px',
        borderRadius: 999,
        fontSize: '0.72rem',
        fontWeight: 700,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        background: cfg.bg,
        color: cfg.color,
        border: `1px solid ${cfg.border}`,
        whiteSpace: 'nowrap',
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: cfg.dot,
          flexShrink: 0,
          display: 'inline-block',
        }}
      />
      {cfg.label}
    </span>
  );
}

function MetaChip({ label, value }: { label: string; value: string }) {
  return (
    <span className={styles.metaChip}>
      <span className={styles.metaLabel}>{label}</span>
      <span className={styles.metaValue}>{value}</span>
    </span>
  );
}

function formatDate(dateStr: string | null | undefined, includeTime = false) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

export default function TenantNotices() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [replyMessage, setReplyMessage] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [loadingReplies, setLoadingReplies] = useState(false);

  const loadNotices = async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, limit: 10 };
      if (search) params.search = search;
      const res = await getMyNotices(params);
      setNotices(res.data.data || []);
      setTotalPages(res.data.pagination?.totalPages || 1);
    } catch {
      /* silent */
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadNotices(); }, [page, search]);

  const handleAcknowledge = async (noticeId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await acknowledgeNotice(noticeId);
      loadNotices();
    } catch { /* silent */ }
  };

  const handleToggleReplies = async (noticeId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (replyOpenId === noticeId) {
      setReplyOpenId(null);
      setReplies([]);
      return;
    }
    setReplyOpenId(noticeId);
    setLoadingReplies(true);
    try {
      const res = await getNoticeReplies(noticeId);
      setReplies(res.data.data || []);
    } catch { setReplies([]); }
    finally { setLoadingReplies(false); }
  };

  const handleSubmitReply = async (e: React.FormEvent, noticeId: string) => {
    e.preventDefault();
    if (!replyMessage.trim() || submittingReply) return;
    setSubmittingReply(true);
    try {
      await createNoticeReply(noticeId, { message: replyMessage.trim(), visibility: 'all' });
      setReplyMessage('');
      const res = await getNoticeReplies(noticeId);
      setReplies(res.data.data || []);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to submit reply');
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleDeleteReply = async (replyId: string, noticeId: string) => {
    if (!window.confirm('Delete this reply?')) return;
    try {
      await deleteNoticeReply(replyId);
      setReplies((prev) => prev.filter((r) => r.id !== replyId));
    } catch { /* silent */ }
  };

  const filteredNotices = notices.filter((n) => {
    if (filter === 'unread') return !n.isAcknowledged;
    if (filter === 'read') return n.isAcknowledged;
    return true;
  });

  const unreadCount = notices.filter((n) => !n.isAcknowledged).length;

  return (
    <div className={styles.page}>
      <PageHeader
        title="My Notices"
        description="Notices and announcements addressed to you"
      />

      {/* ── Stats bar ── */}
      <div className={styles.statsBar}>
        <div className={styles.statCard}>
          <span className={styles.statNum}>{notices.length}</span>
          <span className={styles.statLbl}>Total</span>
        </div>
        <div className={`${styles.statCard} ${unreadCount > 0 ? styles.statUnread : ''}`}>
          <span className={styles.statNum}>{unreadCount}</span>
          <span className={styles.statLbl}>Unread</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statNum}>{notices.length - unreadCount}</span>
          <span className={styles.statLbl}>Acknowledged</span>
        </div>
      </div>

      {/* ── Filters ── */}
      <div className={styles.filterBar}>
        <div className={styles.searchWrap}>
          <svg className={styles.searchIcon} viewBox="0 0 20 20" fill="none">
            <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" strokeWidth="1.6" />
            <path d="M13.5 13.5L17 17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <input
            type="text"
            placeholder="Search notices…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className={styles.searchInput}
          />
        </div>

        <div className={styles.filterTabs}>
          {[
            { key: 'all',    label: 'All' },
            { key: 'unread', label: 'Unread' },
            { key: 'read',   label: 'Read' },
          ].map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`${styles.filterTab} ${filter === key ? styles.filterTabActive : ''}`}
            >
              {label}
              {key === 'unread' && unreadCount > 0 && (
                <span className={styles.filterBadge}>{unreadCount}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ── Notice list ── */}
      {loading ? (
        <div className={styles.loadingState}>
          <div className={styles.spinner} />
          <p>Loading your notices…</p>
        </div>
      ) : filteredNotices.length === 0 ? (
        <div className={styles.emptyState}>
          <svg viewBox="0 0 48 48" fill="none" className={styles.emptyIcon}>
            <rect x="8" y="12" width="32" height="28" rx="4" stroke="currentColor" strokeWidth="2" />
            <path d="M16 20h16M16 26h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <circle cx="36" cy="12" r="6" fill="#e2e8f0" />
          </svg>
          <p className={styles.emptyTitle}>No notices found</p>
          <p className={styles.emptySub}>
            {filter !== 'all' ? 'Try switching to "All" to see everything.' : 'You have no notices yet.'}
          </p>
        </div>
      ) : (
        <div className={styles.list}>
          {filteredNotices.map((notice) => {
            const isExpanded = expandedId === notice.id;
            const isReplyOpen = replyOpenId === notice.id;
            const pubDate = notice.published_at || notice.publishedAt || notice.created_at || notice.createdAt;
            const creatorName = notice.creator_first_name
              ? `${notice.creator_first_name} ${notice.creator_last_name ?? ''}`.trim()
              : notice.creatorName || 'System';
            const creatorRole = (notice.creator_role || '').replace(/_/g, ' ');
            const orgLabel = notice.tenant_name || notice.tenantName || 'All Tenants';
            const priorityCfg = PRIORITY_CONFIG[notice.priority] ?? PRIORITY_CONFIG.low;

            // truncate description at 180 chars
            const DESC_LIMIT = 180;
            const needsTruncate = notice.description.length > DESC_LIMIT;
            const displayDesc = needsTruncate && !isExpanded
              ? notice.description.slice(0, DESC_LIMIT).trimEnd() + '…'
              : notice.description;

            return (
              <div
                key={notice.id}
                className={`${styles.card} ${!notice.isAcknowledged ? styles.cardUnread : ''}`}
                style={{ borderLeftColor: priorityCfg.dot }}
              >
                {/* ── Card top ── */}
                <div className={styles.cardTop}>
                  <div className={styles.cardTopLeft}>
                    {!notice.isAcknowledged && (
                      <span className={styles.newDot} title="New" />
                    )}
                    <h3 className={styles.cardTitle}>{notice.title}</h3>
                  </div>
                  <div className={styles.cardTopRight}>
                    <PriorityPill priority={notice.priority} />
                    {!notice.isAcknowledged && (
                      <span className={styles.newBadge}>NEW</span>
                    )}
                  </div>
                </div>

                {/* ── Description ── */}
                <div className={styles.cardBody}>
                  <p className={styles.cardDesc}>{displayDesc}</p>
                  {needsTruncate && (
                    <button
                      className={styles.expandBtn}
                      onClick={() => setExpandedId(isExpanded ? null : notice.id)}
                    >
                      {isExpanded ? 'Show less ↑' : 'Read more ↓'}
                    </button>
                  )}
                </div>

                {/* ── Meta row ── */}
                <div className={styles.metaRow}>
                  <MetaChip label="From" value={`${creatorName} (${creatorRole})`} />
                  <MetaChip label="Organization" value={orgLabel} />
                  {pubDate && (
                    <MetaChip label="Published" value={formatDate(pubDate, true)} />
                  )}
                  {notice.expires_at && (
                    <MetaChip label="Expires" value={formatDate(notice.expires_at)} />
                  )}
                </div>

                {/* ── Footer actions ── */}
                <div className={styles.cardFooter}>
                  <div className={styles.footerLeft}>
                    {notice.isAcknowledged ? (
                      <span className={styles.ackLabel}>
                        <svg viewBox="0 0 16 16" fill="none" className={styles.ackIcon}>
                          <path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        Acknowledged on {formatDate(notice.acknowledgedAt)}
                      </span>
                    ) : (
                      <button
                        className={styles.btnAck}
                        onClick={(e) => handleAcknowledge(notice.id, e)}
                      >
                        <svg viewBox="0 0 16 16" fill="none" className={styles.btnIcon}>
                          <path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        Mark as Read
                      </button>
                    )}
                  </div>

                  <button
                    className={`${styles.btnReply} ${isReplyOpen ? styles.btnReplyActive : ''}`}
                    onClick={(e) => handleToggleReplies(notice.id, e)}
                  >
                    <svg viewBox="0 0 16 16" fill="none" className={styles.btnIcon}>
                      <path d="M14 2H2a1 1 0 00-1 1v8a1 1 0 001 1h3l3 3 3-3h3a1 1 0 001-1V3a1 1 0 00-1-1z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                    </svg>
                    {isReplyOpen ? 'Close' : 'Replies'}
                  </button>
                </div>

                {/* ── Inline replies panel ── */}
                {isReplyOpen && (
                  <div className={styles.repliesPanel}>
                    <div className={styles.repliesDivider} />

                    {loadingReplies ? (
                      <div className={styles.repliesLoading}>
                        <div className={styles.spinnerSm} />
                        <span>Loading replies…</span>
                      </div>
                    ) : replies.length === 0 ? (
                      <p className={styles.noReplies}>No responses yet from the team.</p>
                    ) : (
                      <div className={styles.repliesList}>
                        {replies.map((reply) => (
                          <div key={reply.id} className={styles.replyItem}>
                            <div className={styles.replyAvatar}>
                              {(reply.userName || 'T').charAt(0).toUpperCase()}
                            </div>
                            <div className={styles.replyContent}>
                              <div className={styles.replyMeta}>
                                <span className={styles.replyAuthor}>{reply.userName}</span>
                                <span className={styles.replyRole}>{reply.userRole}</span>
                                <span className={styles.replyTime}>
                                  {formatDate(reply.createdAt, true)}
                                </span>
                              </div>
                              <p className={styles.replyText}>{reply.message}</p>
                              {reply.attachmentPath && (
                                <a
                                  href={buildAttachmentUrl(reply.attachmentPath)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={styles.replyAttach}
                                >
                                  <svg viewBox="0 0 16 16" fill="none" className={styles.attachIcon}>
                                    <path d="M4 8V4a4 4 0 018 0v5a3 3 0 01-6 0V5a2 2 0 014 0v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                                  </svg>
                                  {reply.attachmentName || 'Attachment'}
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Reply compose */}
                    <form
                      className={styles.replyCompose}
                      onSubmit={(e) => handleSubmitReply(e, notice.id)}
                    >
                      <textarea
                        className={styles.replyTextarea}
                        placeholder="Write a reply…"
                        rows={2}
                        value={replyMessage}
                        onChange={(e) => setReplyMessage(e.target.value)}
                      />
                      <div className={styles.composeFooter}>
                        <button
                          type="submit"
                          className={styles.btnSend}
                          disabled={!replyMessage.trim() || submittingReply}
                        >
                          {submittingReply ? 'Sending…' : 'Send Reply'}
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ── Pagination ── */}
      {totalPages > 1 && (
        <div className={styles.pagination}>
          <button
            className={styles.pageBtn}
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            ← Previous
          </button>
          <span className={styles.pageInfo}>
            Page <strong>{page}</strong> of <strong>{totalPages}</strong>
          </span>
          <button
            className={styles.pageBtn}
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next →
          </button>
        </div>
      )}
    </div>
  );
}
