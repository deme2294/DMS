import PageHeader from '../../components/PageHeader/PageHeader';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import DataTable from '../../components/Tables/DataTable';
import { fetchTickets } from '../../api/ticketApi';
import { fetchActiveDepartments } from '../../api/departmentApi';
import { fetchCategories } from '../../api/categoryApi';
import { toShortTicketId } from '../../utils/idUtils';
import type { Ticket } from '../../types/ticket';
import { TICKET_PRIORITIES, getStatusLabel, getStatusClassName } from '../../types/ticket';
import { usePagination } from '../../hooks/usePagination';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import {
  EyeIcon,
  DocumentTextIcon,
  EnvelopeIcon,
  PhoneIcon,
  UserIcon,
  ShieldCheckIcon,
  UserCircleIcon,
  FireIcon,
} from '@heroicons/react/24/outline';
import styles from './CeoTickets.module.css';

type Department = { id: string; name: string };
type Category = { id: string; name: string };

const basePaths: Record<string, string> = {
  admin: '/admin/tickets',
  manager: '/manager/tickets',
  staff: '/staff/tickets',
  tenant: '/tenant/tickets',
  ceo: '/ceo/tickets',
};

export default function CeoTicketList() {
  const { user } = useAuth();
  const base = user ? basePaths[user.role] || '/ceo/tickets' : '/ceo/tickets';
  const { page, limit, setPage, setLimit, resetPage } = usePagination();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [priority, setPriority] = useState('');
  const [category, setCategory] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [message, setMessage] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const { socket } = useSocket();

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      // CEO strictly accesses tickets escalated to higher authority that remain unresolved
      const res = await fetchTickets({
        search,
        status: 'escalated',
        priority,
        category,
        departmentId,
        page,
        limit,
      });
      const rawTickets = res.data?.data || [];
      setTickets(rawTickets);
      setTotalCount(res.data?.pagination?.total ?? rawTickets.length);
      setTotalPages(res.data?.pagination?.totalPages || 1);
    } finally {
      setLoading(false);
    }
  }, [search, priority, category, departmentId, page, limit]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    fetchActiveDepartments().then((res) => setDepartments(res.data.data)).catch(() => {});
    fetchCategories().then((res) => setCategories(res.data.data.map((c: any) => (typeof c === 'string' ? { id: c, name: c } : c)))).catch(() => {});
  }, []);

  useEffect(() => {
    if (!socket || !user) return;
    const handleTicketUpdated = () => {
      loadTickets();
    };
    socket.on('ticket:updated', handleTicketUpdated);
    return () => {
      socket.off('ticket:updated', handleTicketUpdated);
    };
  }, [socket, user, loadTickets]);

  return (
    <div className={styles.page}>
      <PageHeader
        title="Executive Escalated Incidents Oversight"
        description="High-level oversight of unresolved incidents escalated to Higher Authority. Review escalation context and issue binding executive directives or official notices to Administration, Department Managers, or Tenants."
        backTo="/ceo/dashboard"
      />

      {message && <div className={styles.toast}>{message}</div>}

      {/* CEO Executive Escalation Authority Banner */}
      <div className={styles.executiveListBanner}>
        <div className={styles.executiveBannerText}>
          <strong>🏛️ Executive Escalation Mandate:</strong> Only incidents escalated to Higher Authority and approved by Central Administration or forwarded from Administration to the CEO appear in this queue. As Executive Officer, your role is to issue authoritative rulings and binding directives (notices) to direct resolution — operational staff and technician delegation remains with Admin and Managers.
        </div>
        <Link
          to="/ceo/notices/create"
          className={styles.executiveBannerBtn}
          title="Create and publish an executive directive notice"
        >
          <span>📢 Dispatch Executive Directive (Notice)</span>
        </Link>
      </div>

      {/* Single Primary Metric: Escalated to Higher Authority */}
      <div className={styles.statGrid} style={{ display: 'flex', gap: '16px', marginBottom: '24px', flexWrap: 'wrap' }}>
        <div className={`${styles.statCard} ${styles.statEscalated}`} style={{ maxWidth: '340px', width: '100%', cursor: 'default', boxSizing: 'border-box' }}>
          <div className={styles.statMeta}>
            <div className={styles.statValue}>{totalCount}</div>
            <div className={styles.statLabel}>Escalated to Higher Authority</div>
          </div>
          <span className={styles.statIconWrap} aria-hidden="true">
            <FireIcon className={styles.statIcon} />
          </span>
        </div>
      </div>

      <div className={styles.filters}>
        <input
          placeholder="Search reference, track number, title..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); resetPage(); }}
        />
        <select value={priority} onChange={(e) => { setPriority(e.target.value); resetPage(); }}>
          <option value="">All Priorities</option>
          {TICKET_PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select value={category} onChange={(e) => { setCategory(e.target.value); resetPage(); }}>
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
        </select>
        <select value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); resetPage(); }}>
          <option value="">All Departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>

      <DataTable<Ticket>
        pagination={{
          pageSize: limit,
          onPageSizeChange: (pageSize) => {
            setLimit(pageSize);
            resetPage();
          },
        }}
        loading={loading}
        data={tickets}
        columns={[
          {
            key: 'reference',
            label: 'Reference',
            render: (row) => {
              const shortId = toShortTicketId(row);
              return (
                <Link to={`${base}/${shortId}`} className={styles.link}>
                  #{row.ticketNum ?? row.referenceNumber ?? shortId}
                </Link>
              );
            },
          },
          {
            key: 'title',
            label: 'Title',
            minWidth: '260px',
            render: (row) => (
              <div className={styles.ticketTitleCell}>
                <span className={styles.ticketTitleText}>{row.title}</span>
                {row.trackNumber && <span className={styles.ticketTrackNo}>TRK: {row.trackNumber}</span>}
              </div>
            ),
          },
          {
            key: 'tenant',
            label: 'Tenant Name',
            render: (row: Ticket) => (
              <div className={styles.tenantCell}>
                <span className={styles.tenantOrg}>{row.tenantName || row.createdByName || '—'}</span>
                {row.tenantContactPerson && (
                  <span className={styles.tenantSubContact} title="Contact Person">
                    <UserIcon className={styles.contactIconSmall} />
                    <span>{row.tenantContactPerson}</span>
                  </span>
                )}
              </div>
            ),
          },
          {
            key: 'tenantContact',
            label: 'Tenant Contact',
            render: (row: Ticket) => {
              const email = row.tenantEmail || row.createdByEmail;
              const phone = row.tenantPhone || row.createdByPhone;
              if (!email && !phone) return <span className={styles.textMuted}>—</span>;
              return (
                <div className={styles.tenantContactCell}>
                  {email && (
                    <a
                      href={`mailto:${email}`}
                      className={styles.tenantEmailLink}
                      title={`Send email to ${email}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <EnvelopeIcon className={styles.contactIconSmall} />
                      <span className={styles.emailText}>{email}</span>
                    </a>
                  )}
                  {phone && (
                    <a
                      href={`tel:${phone}`}
                      className={styles.tenantPhoneLink}
                      title={`Call ${phone}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <PhoneIcon className={styles.contactIconSmall} />
                      <span>{phone}</span>
                    </a>
                  )}
                </div>
              );
            },
          },
          { key: 'category', label: 'Category' },
          {
            key: 'priority',
            label: 'Priority',
            render: (row) => <span className={`${styles.badge} ${styles[row.priority]}`}>{row.priority}</span>,
          },
          {
            key: 'status',
            label: 'Status',
            render: (row) => (
              <span className={`${styles.badge} ${styles[getStatusClassName(row.status)] || styles[row.status]}`}>
                {getStatusLabel(row.status)}
              </span>
            ),
          },
          { key: 'departmentName', label: 'Department', render: (row) => row.departmentName || '—' },
          {
            key: 'escalationReason',
            label: 'Escalation Reason & Bottleneck',
            minWidth: '220px',
            render: (row: any) => {
              const reason = row.operationalEscalationReason || row.operational_escalation_reason || 'Escalated to Higher Authority';
              return (
                <div className={styles.escalationReasonCell} title={reason}>
                  <div className={styles.escalationReasonTag}>
                    <ShieldCheckIcon style={{ width: 14, height: 14, flexShrink: 0 }} />
                    <span>Higher Authority</span>
                  </div>
                  <div className={styles.escalationReasonText}>
                    {reason}
                  </div>
                </div>
              );
            },
          },
          {
            key: 'createdAt',
            label: 'Created',
            render: (row) => row.createdAt ? new Date(row.createdAt).toLocaleDateString() : '—',
          },
          {
            key: 'actions',
            label: 'Executive Actions',
            minWidth: '280px',
            render: (row) => {
              const shortId = toShortTicketId(row);
              const deptIdParam = row.departmentId || (row as any).department_id || '';
              const categoryParam = encodeURIComponent(row.category || '');
              return (
                <div className={styles.actions} style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <Link
                    to={`${base}/${shortId}`}
                    className={styles.actionBtnView}
                    title="Inspect Escalation Context & Details"
                  >
                    <EyeIcon className={styles.actionIcon} />
                    <span>View Details</span>
                  </Link>

                  <Link
                    to={`/ceo/notices/create?ticketId=${shortId}&targetAudience=admin&departmentId=${deptIdParam}&category=${categoryParam}`}
                    className={styles.actionBtnDirective}
                    title="Issue Executive Directive to Admin or Department Manager"
                  >
                    <DocumentTextIcon className={styles.actionIcon} />
                    <span>📢 Direct Leadership</span>
                  </Link>

                  <Link
                    to={`/ceo/notices/create?ticketId=${shortId}&targetAudience=tenant&category=${categoryParam}`}
                    className={styles.actionBtnTenant}
                    title="Send Direct Decision / Notice to Tenant"
                  >
                    <UserCircleIcon className={styles.actionIcon} />
                    <span>👤 Direct Tenant</span>
                  </Link>
                </div>
              );
            },
          },
        ]}
      />

      <div className={styles.pagination}>
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page} of {totalPages}</span>
        <button disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}
