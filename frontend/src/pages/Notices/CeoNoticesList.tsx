import PageHeader from '../../components/PageHeader/PageHeader';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import DataTable from '../../components/Tables/DataTable';
import Modal from '../../components/Modal/Modal';
import {
  fetchNotices,
  deleteNotice,
  updateNotice,
  fetchNoticeCategories,
  acknowledgeNotice,
  fetchMyAcknowledgements,
} from '../../api/noticeApi';
import type { Notice } from '../../types/notice';
import { usePagination } from '../../hooks/usePagination';
import { usePermission } from '../../hooks/usePermission';
import { useAuth } from '../../context/AuthContext';
import { buildAttachmentUrl } from '../../utils/attachmentUtils';
import { toShortNoticeId } from '../../utils/idUtils';
import styles from './CeoNotices.module.css';

import {
  EyeIcon,
  PencilSquareIcon,
  TrashIcon,
  PaperAirplaneIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  CalendarDaysIcon,
  BuildingOffice2Icon,
  UserGroupIcon,
  UserCircleIcon,
  TagIcon,
  ExclamationTriangleIcon,
  ClockIcon,
  InformationCircleIcon,
  DocumentTextIcon,
  ArchiveBoxIcon,
  ArrowDownTrayIcon,
  CheckBadgeIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';

export default function CeoNoticesList() {
  const navigate = useNavigate();
  const location = useLocation();
  const { can } = usePermission();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { page, limit, setPage, setLimit, resetPage } = usePagination();
  const [notices, setNotices] = useState<Notice[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [acknowledgedIds, setAcknowledgedIds] = useState<Set<string>>(new Set());
  const [createdAlert, setCreatedAlert] = useState<{
    title: string;
    status: string;
    targetAudience?: string;
  } | null>(null);

  // Modal states
  const [viewingNotice, setViewingNotice] = useState<Notice | null>(null);
  const [deleteNoticeTarget, setDeleteNoticeTarget] = useState<Notice | null>(null);

  // Listen for created notice passed from CeoNoticesCreate navigation state
  useEffect(() => {
    const st = location.state as {
      noticeCreated?: boolean;
      title?: string;
      status?: string;
      targetAudience?: string;
    } | null;

    if (st?.noticeCreated) {
      setCreatedAlert({
        title: st.title || 'Executive Directive',
        status: st.status || 'published',
        targetAudience: st.targetAudience,
      });
      // Clear history state to avoid showing it again on refresh
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  const loadNotices = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchNotices({ search, status, category, page, limit });
      setNotices(res.data.data);
      setTotalPages(res.data.pagination?.totalPages || 1);
      setTotalItems(res.data.pagination?.total || res.data.data.length);
    } finally {
      setLoading(false);
    }
  }, [search, status, category, page, limit]);

  const loadCategories = useCallback(async () => {
    try {
      const res = await fetchNoticeCategories();
      setCategories(res.data.data);
    } catch {
      setCategories(['General', 'Maintenance', 'Policy', 'Announcement']);
    }
  }, []);

  // Recipients (non-admins) fetch their own acknowledgement state.
  const loadMyAcknowledgements = useCallback(async () => {
    if (isAdmin) return;
    try {
      const res = await fetchMyAcknowledgements();
      setAcknowledgedIds(new Set(res.data.data));
    } catch {
      // ignore
    }
  }, [isAdmin]);

  useEffect(() => {
    loadNotices();
  }, [loadNotices]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    loadMyAcknowledgements();
  }, [loadMyAcknowledgements]);

  const confirmDelete = async () => {
    if (!deleteNoticeTarget) return;
    try {
      await deleteNotice(deleteNoticeTarget.id);
      setMessage(`Notice "${deleteNoticeTarget.title}" deleted successfully`);
      setDeleteNoticeTarget(null);
      if (viewingNotice?.id === deleteNoticeTarget.id) {
        setViewingNotice(null);
      }
      loadNotices();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to delete notice';
      setMessage(msg);
      setDeleteNoticeTarget(null);
    }
  };

  const handlePublish = async (notice: Notice) => {
    try {
      const now = new Date().toISOString();
      await updateNotice(notice.id, { status: 'published' });
      setMessage(`Notice "${notice.title}" published successfully.`);
      if (viewingNotice?.id === notice.id) {
        setViewingNotice((prev) =>
          prev ? { ...prev, status: 'published', publishedAt: now, published_at: now } : null
        );
      }
      loadNotices();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to publish notice';
      setMessage(msg);
    }
  };

  const handleToggleStatus = async (notice: Notice) => {
    try {
      const newStatus = notice.status === 'draft' ? 'published' : 'draft';
      await updateNotice(notice.id, { status: newStatus });
      setMessage(`Notice ${newStatus === 'published' ? 'published' : 'moved to draft'} successfully`);
      if (viewingNotice?.id === notice.id) {
        setViewingNotice((prev) => (prev ? { ...prev, status: newStatus } : null));
      }
      loadNotices();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to update status';
      setMessage(msg);
    }
  };

  const handleAcknowledge = async (notice: Notice) => {
    try {
      await acknowledgeNotice(notice.id);
      setAcknowledgedIds((prev) => new Set(prev).add(notice.id));
      setMessage(`Notice "${notice.title}" acknowledged.`);
      if (viewingNotice?.id === notice.id) {
        setViewingNotice((prev) =>
          prev
            ? {
                ...prev,
                recipientCounts: prev.recipientCounts
                  ? {
                      ...prev.recipientCounts,
                      acknowledged: prev.recipientCounts.acknowledged + 1,
                    }
                  : undefined,
              }
            : null
        );
      }
      loadNotices();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to acknowledge notice';
      setMessage(msg);
    }
  };

  const renderPriorityBadge = (priority: string) => {
    const meta = {
      high: { label: 'High', className: styles.priorityHigh, icon: ExclamationTriangleIcon },
      medium: { label: 'Medium', className: styles.priorityMedium, icon: ClockIcon },
      low: { label: 'Low', className: styles.priorityLow, icon: InformationCircleIcon },
    }[priority] || { label: priority, className: styles.priorityLow, icon: InformationCircleIcon };

    const Icon = meta.icon;
    return (
      <span className={`${styles.priorityBadge} ${meta.className}`}>
        <Icon className={styles.priorityIcon} />
        <span>{meta.label}</span>
      </span>
    );
  };

  const renderStatusBadge = (status: string, onToggle?: () => void, canToggle?: boolean) => {
    if (status === 'published') {
      if (canToggle && onToggle) {
        return (
          <button
            type="button"
            className={`${styles.statusToggle} ${styles.statusPublished}`}
            onClick={onToggle}
            title="Click to move back to draft"
          >
            <CheckCircleIcon className={styles.statusIcon} />
            <span>Published</span>
          </button>
        );
      }
      return (
        <span className={`${styles.statusBadge} ${styles.statusPublished}`}>
          <CheckCircleIcon className={styles.statusIcon} />
          <span>Published</span>
        </span>
      );
    }
    if (status === 'archived') {
      return (
        <span className={`${styles.statusBadge} ${styles.statusArchived}`}>
          <ArchiveBoxIcon className={styles.statusIcon} />
          <span>Archived</span>
        </span>
      );
    }
    return (
      <span className={`${styles.statusBadge} ${styles.statusDraft}`}>
        <DocumentTextIcon className={styles.statusIcon} />
        <span>Draft</span>
      </span>
    );
  };

  const canManageNotice = (notice: Notice) => {
    const isCreator =
      notice.createdBy === user?.id ||
      notice.created_by === user?.id ||
      (notice as any).creator_id === user?.id;
    return can('notices.manage') || user?.role === 'ceo' || isCreator;
  };

  const columns = [
    {
      key: 'title',
      label: 'Title',
      render: (row: Notice) => (
        <button
          type="button"
          className={styles.titleBtn}
          onClick={() => setViewingNotice(row)}
          title="Click to view details"
        >
          <span className={styles.titleText}>{row.title}</span>
          {row.category && (
            <span className={styles.categoryPill}>
              <TagIcon className={styles.categoryIcon} />
              <span>{row.category}</span>
            </span>
          )}
        </button>
      ),
    },
    {
      key: 'priority',
      label: 'Priority',
      render: (row: Notice) => renderPriorityBadge(row.priority),
    },
    {
      key: 'targetAudience',
      label: 'Target / Department',
      render: (row: Notice) => {
        const aud = (row as any).target_audience || row.targetAudience || 'all';
        const dept = (row as any).department_name || row.departmentName;
        const tenantName = (row as any).tenant_name || row.tenantName;
        return (
          <div className={styles.targetCell}>
            <span className={styles.targetAudience}>
              <UserGroupIcon className={styles.targetIcon} />
              <span>{aud}</span>
            </span>
            {dept && (
              <span className={styles.targetDepartment} title={`Department: ${dept}`}>
                <BuildingOffice2Icon className={styles.targetIcon} />
                <span>{dept}</span>
              </span>
            )}
            {aud === 'tenant' && (
              <span className={styles.targetDepartment} title={tenantName ? `Tenant: ${tenantName}` : 'All Tenants'}>
                <BuildingOffice2Icon className={styles.targetIcon} />
                <span>{tenantName || 'All Tenants'}</span>
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'status',
      label: 'Status',
      render: (row: Notice) => {
        const canManage = canManageNotice(row);
        return renderStatusBadge(row.status, () => handleToggleStatus(row), canManage);
      },
    },
    {
      key: 'createdByName',
      label: 'Author',
      render: (row: Notice) => {
        const authorName = (row as any).creator_first_name
          ? `${(row as any).creator_first_name} ${(row as any).creator_last_name || ''}`
          : row.createdByName || 'Executive Office';
        const role = (row as any).creator_role;
        return (
          <div className={styles.authorCell}>
            <span className={styles.authorName}>
              <UserCircleIcon className={styles.authorIcon} />
              <span>{authorName}</span>
            </span>
            {role && <span className={styles.authorRole}>({role})</span>}
          </div>
        );
      },
    },
    {
      key: 'createdAt',
      label: 'Created Date',
      render: (row: Notice) => {
        const dateVal = row.createdAt || row.created_at;
        return (
          <span className={styles.expiresCell}>
            <CalendarDaysIcon className={styles.metaIcon} />
            <span>{dateVal ? new Date(dateVal).toLocaleDateString() : '—'}</span>
          </span>
        );
      },
    },
    {
      key: 'expiresAt',
      label: 'Expires',
      render: (row: Notice) => (
        <span className={styles.expiresCell}>
          <ClockIcon className={styles.metaIcon} />
          <span>{row.expiresAt || row.expires_at ? new Date((row.expiresAt || row.expires_at)!).toLocaleDateString() : 'Never'}</span>
        </span>
      ),
    },
    ...(isAdmin
      ? [
          {
            key: 'recipients',
            label: 'Acknowledged',
            render: (row: Notice) =>
              row.recipientCounts ? (
                <div className={styles.ackCell}>
                  <span className={styles.ackCount}>
                    <CheckBadgeIcon className={styles.ackIcon} />
                    <span>
                      {row.recipientCounts.acknowledged}/{row.recipientCounts.total}
                    </span>
                  </span>
                  {row.recipientCounts.total > 0 && (
                    <div className={styles.ackProgressBar}>
                      <div
                        className={styles.ackProgressFill}
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (row.recipientCounts.acknowledged / row.recipientCounts.total) * 100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <span className={styles.date}>—</span>
              ),
          },
        ]
      : []),
    ...(isAdmin
      ? []
      : [
          {
            key: 'ack',
            label: 'Your Action',
            render: (row: Notice) => {
              if (row.status !== 'published') return <span className={styles.date}>—</span>;
              if (acknowledgedIds.has(row.id)) {
                return (
                  <span className={`${styles.statusBadge} ${styles.statusPublished}`}>
                    <CheckCircleIcon className={styles.statusIcon} />
                    <span>Acknowledged</span>
                  </span>
                );
              }
              return (
                <button
                  type="button"
                  className={`${styles.actionBtn} ${styles.actionBtnAcknowledge}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleAcknowledge(row);
                  }}
                >
                  <CheckCircleIcon className={styles.actionIcon} />
                  <span>Acknowledge</span>
                </button>
              );
            },
          },
        ]),
    {
      key: 'actions',
      label: 'Actions',
      render: (row: Notice) => {
        const canManage = canManageNotice(row);
        return (
          <div className={styles.actionGroup}>
            {/* View action button — always available */}
            <button
              type="button"
              className={`${styles.actionBtn} ${styles.actionBtnView}`}
              title="View notice details"
              onClick={() => setViewingNotice(row)}
            >
              <EyeIcon className={styles.actionIcon} />
              <span>View</span>
            </button>

            {canManage && (
              <>
                {(row.status === 'draft' || row.status === 'archived') && (
                  <button
                    type="button"
                    className={`${styles.actionBtn} ${styles.actionBtnPublish}`}
                    title="Publish notice to audience"
                    onClick={() => handlePublish(row)}
                  >
                    <PaperAirplaneIcon className={styles.actionIcon} />
                    <span>Publish</span>
                  </button>
                )}
                {row.status === 'published' && (
                  <button
                    type="button"
                    className={`${styles.actionBtn} ${styles.actionBtnDraft}`}
                    title="Revert notice back to draft"
                    onClick={() => handleToggleStatus(row)}
                  >
                    <ArrowPathIcon className={styles.actionIcon} />
                    <span>Draft</span>
                  </button>
                )}
                <button
                  type="button"
                  className={`${styles.actionBtn} ${styles.actionBtnEdit}`}
                  title="Edit notice"
                  onClick={() => navigate(`/ceo/notices/${toShortNoticeId(row)}/edit`)}
                >
                  <PencilSquareIcon className={styles.actionIcon} />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  className={`${styles.actionBtn} ${styles.actionBtnDelete}`}
                  title="Delete notice"
                  onClick={() => setDeleteNoticeTarget(row)}
                >
                  <TrashIcon className={styles.actionIcon} />
                  <span>Delete</span>
                </button>
              </>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className={styles.page}>
      <PageHeader
        title="Executive Notice Management"
        description="Create, publish, and route executive notices based on ticket categories and operational directives."
        backTo="/ceo/dashboard"
        actionLabel={can('notices.manage') || can('notices.create') || user?.role === 'ceo' ? '+ Write Executive Notice' : undefined}
        onAction={can('notices.manage') || can('notices.create') || user?.role === 'ceo' ? () => navigate('/ceo/notices/create') : undefined}
      />

      {createdAlert && (
        <div className={styles.createdAlertBanner}>
          <div className={styles.createdAlertLeft}>
            <div className={styles.createdAlertIconWrap}>
              <CheckCircleIcon className={styles.createdAlertIcon} />
            </div>
            <div>
              <h4 className={styles.createdAlertTitle}>
                Executive Directive Successfully {createdAlert.status === 'published' ? 'Published & Dispatched' : 'Created as Draft'}!
              </h4>
              <p className={styles.createdAlertDesc}>
                Notice &ldquo;<strong>{createdAlert.title}</strong>&rdquo; has been created and registered in the executive notice governance ledger.
              </p>
            </div>
          </div>
          <button
            type="button"
            className={styles.createdAlertClose}
            onClick={() => setCreatedAlert(null)}
            aria-label="Dismiss alert"
          >
            <XMarkIcon style={{ width: 20, height: 20 }} />
          </button>
        </div>
      )}

      {message && <div className={styles.toast}>{message}</div>}

      <div className={styles.filters}>
        <input
          placeholder="Search by title or content..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            resetPage();
          }}
        />
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            resetPage();
          }}
        >
          <option value="">All Status</option>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </select>
        <select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            resetPage();
          }}
        >
          <option value="">All Categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      <DataTable<Notice> loading={loading} data={notices} columns={columns} />

      <div className={styles.paginationBar}>
        <div className={styles.paginationLeft}>
          <span className={styles.paginationInfo}>
            Showing{' '}
            <strong className={styles.paginationHighlight}>
              {totalItems === 0 ? 0 : (page - 1) * limit + 1}
            </strong>{' '}
            to{' '}
            <strong className={styles.paginationHighlight}>
              {Math.min(page * limit, totalItems)}
            </strong>{' '}
            of <strong className={styles.paginationHighlight}>{totalItems}</strong> notices
          </span>
          <div className={styles.pageSizeWrapper}>
            <label htmlFor="ceoNoticesPageSize" className={styles.pageSizeLabel}>Rows per page:</label>
            <select
              id="ceoNoticesPageSize"
              className={styles.pageSizeSelect}
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                resetPage();
              }}
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </div>
        </div>

        <div className={styles.paginationControls}>
          <button
            type="button"
            className={styles.pageNavBtn}
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </button>
          <div className={styles.pageNumbers}>
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter((p) => totalPages <= 7 || p === 1 || p === totalPages || Math.abs(p - page) <= 1)
              .map((p, idx, arr) => (
                <span key={p} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {idx > 0 && p - arr[idx - 1] > 1 && <span className={styles.pageEllipsis}>…</span>}
                  <button
                    type="button"
                    className={`${styles.pageNumberBtn} ${p === page ? styles.pageNumberActive : ''}`}
                    onClick={() => setPage(p)}
                  >
                    {p}
                  </button>
                </span>
              ))}
          </div>
          <button
            type="button"
            className={styles.pageNavBtn}
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      </div>

      {/* ── View Notice Details Modal ── */}
      {viewingNotice && (
        <Modal
          open={!!viewingNotice}
          title="Notice Details"
          onClose={() => setViewingNotice(null)}
          size="xl"
          maxWidth="min(1100px, calc(100vw - 32px))"
          className={styles.noticeDetailModal}
          headerExtra={
            <div className={styles.detailHeaderBadges}>
              {renderPriorityBadge(viewingNotice.priority)}
              {renderStatusBadge(viewingNotice.status)}
            </div>
          }
          footer={
            <div className={styles.modalFooterActions}>
              <div className={styles.modalFooterLeft}>
                <button
                  type="button"
                  className={styles.modalBtnSecondary}
                  onClick={() => setViewingNotice(null)}
                >
                  Close
                </button>
              </div>
              <div className={styles.modalFooterRight}>
                {canManageNotice(viewingNotice) && (
                  <>
                    {(viewingNotice.status === 'draft' || viewingNotice.status === 'archived') && (
                      <button
                        type="button"
                        className={`${styles.actionBtn} ${styles.actionBtnPublish}`}
                        onClick={() => {
                          const target = viewingNotice;
                          handlePublish(target);
                        }}
                      >
                        <PaperAirplaneIcon className={styles.actionIcon} />
                        <span>Publish Notice</span>
                      </button>
                    )}
                    {viewingNotice.status === 'published' && (
                      <button
                        type="button"
                        className={`${styles.actionBtn} ${styles.actionBtnDraft}`}
                        onClick={() => {
                          const target = viewingNotice;
                          handleToggleStatus(target);
                        }}
                      >
                        <ArrowPathIcon className={styles.actionIcon} />
                        <span>Move to Draft</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className={`${styles.actionBtn} ${styles.actionBtnEdit}`}
                      onClick={() => {
                        navigate(`/ceo/notices/${toShortNoticeId(viewingNotice)}/edit`);
                      }}
                    >
                      <PencilSquareIcon className={styles.actionIcon} />
                      <span>Edit Notice</span>
                    </button>
                    <button
                      type="button"
                      className={`${styles.actionBtn} ${styles.actionBtnDelete}`}
                      onClick={() => {
                        const target = viewingNotice;
                        setViewingNotice(null);
                        setDeleteNoticeTarget(target);
                      }}
                    >
                      <TrashIcon className={styles.actionIcon} />
                      <span>Delete</span>
                    </button>
                  </>
                )}
                {!isAdmin &&
                  viewingNotice.status === 'published' &&
                  !acknowledgedIds.has(viewingNotice.id) && (
                    <button
                      type="button"
                      className={`${styles.actionBtn} ${styles.actionBtnAcknowledge}`}
                      onClick={() => {
                        handleAcknowledge(viewingNotice);
                      }}
                    >
                      <CheckCircleIcon className={styles.actionIcon} />
                      <span>Acknowledge Notice</span>
                    </button>
                  )}
              </div>
            </div>
          }
        >
          <div className={styles.detailContainer}>
            <div className={styles.detailHeaderBadges}>
              <span className={styles.categoryPill}>
                <UserGroupIcon className={styles.categoryIcon} />
                <span>
                  Target:{' '}
                  <strong style={{ textTransform: 'capitalize' }}>
                    {(viewingNotice as any).target_audience || viewingNotice.targetAudience || 'all'}
                  </strong>
                </span>
              </span>
              {viewingNotice.category && (
                <span className={styles.categoryPill}>
                  <TagIcon className={styles.categoryIcon} />
                  <span>{viewingNotice.category}</span>
                </span>
              )}
            </div>

            <h3 className={styles.detailNoticeTitle}>{viewingNotice.title}</h3>

            <div className={styles.detailMetaGrid}>
              <div className={`${styles.detailMetaCard} ${styles.metaCardAuthor}`}>
                <div className={styles.metaCardTop}>
                  <div className={`${styles.metaIconBox} ${styles.metaIconAuthor}`}>
                    <UserCircleIcon className={styles.metaIcon} />
                  </div>
                  <span className={styles.detailMetaLabel}>Author</span>
                </div>
                <span className={styles.detailMetaValue}>
                  {(viewingNotice as any).creator_first_name
                    ? `${(viewingNotice as any).creator_first_name} ${
                        (viewingNotice as any).creator_last_name || ''
                      }`
                    : viewingNotice.createdByName || 'Executive Office'}
                  {(viewingNotice as any).creator_role && ` (${(viewingNotice as any).creator_role})`}
                </span>
              </div>

              <div className={`${styles.detailMetaCard} ${styles.metaCardDate}`}>
                <div className={styles.metaCardTop}>
                  <div className={`${styles.metaIconBox} ${styles.metaIconDate}`}>
                    <CalendarDaysIcon className={styles.metaIcon} />
                  </div>
                  <span className={styles.detailMetaLabel}>Created Date</span>
                </div>
                <span className={styles.detailMetaValue}>
                  {viewingNotice.createdAt || viewingNotice.created_at
                    ? new Date((viewingNotice.createdAt || viewingNotice.created_at)!).toLocaleDateString([], {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })
                    : '—'}
                </span>
              </div>

              {(viewingNotice.publishedAt || viewingNotice.published_at || viewingNotice.status === 'published') && (
                <div className={`${styles.detailMetaCard} ${styles.metaCardPublished}`}>
                  <div className={styles.metaCardTop}>
                    <div className={`${styles.metaIconBox} ${styles.metaIconPublished}`}>
                      <PaperAirplaneIcon className={styles.metaIcon} />
                    </div>
                    <span className={styles.detailMetaLabel}>Published Time</span>
                  </div>
                  <span className={styles.detailMetaValue}>
                    {viewingNotice.publishedAt || viewingNotice.published_at
                      ? new Date((viewingNotice.publishedAt || viewingNotice.published_at)!).toLocaleString([], {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : viewingNotice.createdAt || viewingNotice.created_at
                        ? new Date((viewingNotice.createdAt || viewingNotice.created_at)!).toLocaleString([], {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}
                  </span>
                </div>
              )}

              <div className={`${styles.detailMetaCard} ${styles.metaCardExpires}`}>
                <div className={styles.metaCardTop}>
                  <div className={`${styles.metaIconBox} ${styles.metaIconExpires}`}>
                    <ClockIcon className={styles.metaIcon} />
                  </div>
                  <span className={styles.detailMetaLabel}>Expiration Date</span>
                </div>
                <span className={styles.detailMetaValue}>
                  {viewingNotice.expiresAt || viewingNotice.expires_at
                    ? new Date((viewingNotice.expiresAt || viewingNotice.expires_at)!).toLocaleDateString([], {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })
                    : 'Never'}
                </span>
              </div>

              {((viewingNotice as any).department_name || viewingNotice.departmentName) && (
                <div className={`${styles.detailMetaCard} ${styles.metaCardDept}`}>
                  <div className={styles.metaCardTop}>
                    <div className={`${styles.metaIconBox} ${styles.metaIconDept}`}>
                      <BuildingOffice2Icon className={styles.metaIcon} />
                    </div>
                    <span className={styles.detailMetaLabel}>Department</span>
                  </div>
                  <span className={styles.detailMetaValue}>
                    {(viewingNotice as any).department_name || viewingNotice.departmentName}
                  </span>
                </div>
              )}

              {(((viewingNotice as any).target_audience || viewingNotice.targetAudience) === 'tenant' ||
                (viewingNotice as any).tenant_name ||
                viewingNotice.tenantName) && (
                <div className={`${styles.detailMetaCard} ${styles.metaCardDept}`}>
                  <div className={styles.metaCardTop}>
                    <div className={`${styles.metaIconBox} ${styles.metaIconDept}`}>
                      <BuildingOffice2Icon className={styles.metaIcon} />
                    </div>
                    <span className={styles.detailMetaLabel}>Target Tenant</span>
                  </div>
                  <span className={styles.detailMetaValue}>
                    {(viewingNotice as any).tenant_name || viewingNotice.tenantName || 'All Tenants (All Organizations)'}
                  </span>
                </div>
              )}

              {viewingNotice.recipientCounts && (
                <div className={`${styles.detailMetaCard} ${styles.metaCardAck}`}>
                  <div className={styles.metaCardTop}>
                    <div className={`${styles.metaIconBox} ${styles.metaIconAck}`}>
                      <CheckBadgeIcon className={styles.metaIcon} />
                    </div>
                    <span className={styles.detailMetaLabel}>Acknowledgements</span>
                  </div>
                  <span className={styles.detailMetaValue}>
                    {viewingNotice.recipientCounts.acknowledged} /{' '}
                    {viewingNotice.recipientCounts.total}
                    {viewingNotice.recipientCounts.total > 0 &&
                      ` (${Math.round(
                        (viewingNotice.recipientCounts.acknowledged /
                          viewingNotice.recipientCounts.total) *
                          100
                      )}%)`}
                  </span>
                </div>
              )}
            </div>

            <div className={styles.detailContentCard}>
              <div className={styles.detailContentHeader}>
                <div className={styles.contentSectionIconBox}>
                  <DocumentTextIcon className={styles.contentSectionIcon} />
                </div>
                <h4 className={styles.detailContentTitle}>Notice Content</h4>
              </div>
              <div className={styles.detailContentBody}>
                {(viewingNotice.description || 'No description provided.')
                  .split(/\n{2,}/)
                  .map((paragraph, pIdx) => (
                    <p key={pIdx} className={styles.detailContentText}>
                      {paragraph}
                    </p>
                  ))}
              </div>
            </div>

            {(viewingNotice.attachment || viewingNotice.image) && (
              <div className={styles.detailAttachmentCard}>
                <div className={styles.detailAttachmentInfo}>
                  <DocumentTextIcon className={styles.actionIcon} />
                  <span className={styles.detailAttachmentName}>
                    {viewingNotice.attachmentName || 'Notice Attachment'}
                  </span>
                </div>
                <a
                  href={buildAttachmentUrl(viewingNotice.attachment || viewingNotice.image)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.detailAttachmentBtn}
                >
                  <ArrowDownTrayIcon className={styles.actionIcon} />
                  <span>Download Attachment</span>
                </a>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* ── Confirm Delete Modal ── */}
      {deleteNoticeTarget && (
        <Modal
          open={!!deleteNoticeTarget}
          title="Delete Notice"
          onClose={() => setDeleteNoticeTarget(null)}
          maxWidth="460px"
          footer={
            <div className={styles.modalFooterActions}>
              <button
                type="button"
                className={styles.modalBtnSecondary}
                onClick={() => setDeleteNoticeTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={`${styles.actionBtn} ${styles.actionBtnDelete}`}
                onClick={confirmDelete}
              >
                <TrashIcon className={styles.actionIcon} />
                <span>Delete Notice</span>
              </button>
            </div>
          }
        >
          <p
            style={{
              margin: 0,
              fontSize: '0.95rem',
              color: 'var(--text-primary, #334155)',
              lineHeight: 1.5,
            }}
          >
            Are you sure you want to delete notice{' '}
            <strong>"{deleteNoticeTarget.title}"</strong>? This action cannot be undone.
          </p>
        </Modal>
      )}
    </div>
  );
}
