import React, { useState, useEffect, useCallback, useMemo, startTransition } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowsRightLeftIcon,
  MagnifyingGlassIcon,
  ArrowPathIcon,
  BuildingOffice2Icon,
  ClockIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  UserCircleIcon,
  ArrowTopRightOnSquareIcon,
  ShieldCheckIcon,
  DocumentDuplicateIcon,
  TagIcon,
  SparklesIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDoubleLeftIcon,
  ChevronDoubleRightIcon,
  EyeIcon,
} from '@heroicons/react/24/outline';
import { useAuth } from '../../context/AuthContext';
import { fetchGlobalDuplicateSuggestions, fetchMergedTicketsLedger } from '../../api/ticketApi';
import { fetchDepartments } from '../../api/departmentApi';
import type { GlobalDuplicateSuggestion, MergedTicketRecord, Ticket } from '../../types/ticket';
import MergeTicketsModal from '../../components/DuplicateTickets/MergeTicketsModal';
import DuplicateDetectionModal from '../../components/DuplicateTickets/DuplicateDetectionModal';
import styles from './TicketDuplicateHub.module.css';

/**
 * Formats a reason string by highlighting category domains, labels, and quoted keywords
 */
const renderFormattedReason = (text: string) => {
  const colonIndex = text.indexOf(':');
  let label = '';
  let body = text;

  if (colonIndex > 0 && colonIndex < 35 && !text.slice(0, colonIndex).includes('"')) {
    label = text.slice(0, colonIndex + 1);
    body = text.slice(colonIndex + 1).trim();
  }

  const parts = body.split(/(".*?"|\(.*?\))/g);

  return (
    <div className={styles.reasonTextWrap}>
      {label && <strong className={styles.reasonLabel}>{label} </strong>}
      <span className={styles.reasonBody}>
        {parts.map((part, idx) => {
          if (!part) return null;
          const isQuoted = part.startsWith('"') && part.endsWith('"');
          const isParenPhrase = part.startsWith('(') && part.endsWith(')') && part.length > 3;
          if (isQuoted || isParenPhrase) {
            return (
              <span key={idx} className={styles.reasonHighlight}>
                {part}
              </span>
            );
          }
          return <React.Fragment key={idx}>{part}</React.Fragment>;
        })}
      </span>
    </div>
  );
};

export const TicketDuplicateHub: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  // Tab State: 'suggestions' | 'ledger'
  const [activeTab, setActiveTab] = useState<'suggestions' | 'ledger'>('suggestions');

  // Filter Pill State: 'all' | 'same_tenant' | 'cross_tenant' | 'time_shifted' | 'high_confidence'
  const [filterPill, setFilterPill] = useState<'all' | 'same_tenant' | 'cross_tenant' | 'time_shifted' | 'high_confidence'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Data States
  const [suggestions, setSuggestions] = useState<GlobalDuplicateSuggestion[]>([]);
  const [ledger, setLedger] = useState<MergedTicketRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Merge Modals
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [targetTicketForMerge, setTargetTicketForMerge] = useState<Ticket | null>(null);
  const [preselectedSources, setPreselectedSources] = useState<Ticket[]>([]);

  // Per-cluster primary override & selected duplicate IDs (supports 2, 3, 4+ tickets)
  const [clusterPrimaryMap, setClusterPrimaryMap] = useState<Record<string, string>>({});
  const [clusterSelectedMap, setClusterSelectedMap] = useState<Record<string, string[]>>({});

  // Manual Scan Modal
  const [scanModalOpen, setScanModalOpen] = useState(false);

  // Department Filter & Inline Inspection State
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string>('all');
  const [departmentsList, setDepartmentsList] = useState<{ id: string; name: string }[]>([]);
  const [expandedTicketId, setExpandedTicketId] = useState<string | null>(null);

  // Pagination States for Merged Ledger
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerPageSize, setLedgerPageSize] = useState(10);

  // Pagination States for Suggested Duplicate Pairs
  const [sugPage, setSugPage] = useState(1);
  const [sugPageSize, setSugPageSize] = useState(10);

  // Load active departments for filtering
  useEffect(() => {
    fetchDepartments({ limit: 100 })
      .then((res) => {
        if (res.data?.data) {
          setDepartmentsList(res.data.data.map((d: any) => ({ id: d.id, name: d.name })));
        }
      })
      .catch((err) => console.error('Failed to fetch departments for filter', err));
  }, []);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      // For Admin & CEO, default to whole system (undefined) unless a specific department is chosen
      let filterDeptParam: string | undefined = undefined;
      if (user?.role === 'manager') {
        filterDeptParam = selectedDeptFilter !== 'all' ? selectedDeptFilter : user?.departments?.[0]?.id;
      } else {
        filterDeptParam = selectedDeptFilter !== 'all' ? selectedDeptFilter : undefined;
      }

      const [sugResult, ledResult] = await Promise.allSettled([
        fetchGlobalDuplicateSuggestions(filterDeptParam),
        fetchMergedTicketsLedger(filterDeptParam),
      ]);

      const failures: string[] = [];
      const nextSuggestions =
        sugResult.status === 'fulfilled' ? sugResult.value.data?.data || [] : null;
      const nextLedger =
        ledResult.status === 'fulfilled' ? ledResult.value.data?.data || [] : null;

      if (sugResult.status === 'rejected') {
        const msg =
          (sugResult.reason as any)?.response?.data?.message ||
          (sugResult.reason as any)?.message ||
          'Unable to load duplicate suggestions.';
        failures.push(msg);
      }

      if (ledResult.status === 'rejected') {
        const msg =
          (ledResult.reason as any)?.response?.data?.message ||
          (ledResult.reason as any)?.message ||
          'Unable to load merged tickets ledger.';
        failures.push(msg);
      }

      startTransition(() => {
        if (nextSuggestions !== null) setSuggestions(nextSuggestions);
        if (nextLedger !== null) setLedger(nextLedger);
        if (failures.length > 0) {
          setError(failures.join(' '));
        }
      });
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load duplicate tickets data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, selectedDeptFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const getClusterTickets = useCallback((s: GlobalDuplicateSuggestion): Ticket[] => {
    if (Array.isArray(s.tickets) && s.tickets.length >= 2) {
      return s.tickets;
    }
    const list: Ticket[] = [];
    const seen = new Set<string>();
    for (const candidate of [s.primaryCandidate || s.ticketA, s.duplicateCandidate || s.ticketB, ...(s.duplicateCandidates || [])]) {
      if (candidate && candidate.id && !seen.has(candidate.id)) {
        seen.add(candidate.id);
        list.push(candidate);
      }
    }
    return list;
  }, []);

  const getClusterKey = useCallback((s: GlobalDuplicateSuggestion, fallbackIdx = 0): string => {
    if (s.id) return s.id;
    const all = getClusterTickets(s);
    return all.length > 0 ? all.map((t) => t.id).join('__') : `cluster-${fallbackIdx}`;
  }, [getClusterTickets]);

  // Compute Statistics (every count is per unique cluster or unique ticket — never > created tickets)
  const stats = useMemo(() => {
    const totalSuggested = suggestions.length;
    const uniqueTicketIds = new Set<string>();
    let totalDuplicateTickets = 0;
    for (const s of suggestions) {
      const members = getClusterTickets(s);
      members.forEach((t) => uniqueTicketIds.add(t.id));
      totalDuplicateTickets += Math.max(0, members.length - 1);
    }
    const totalInvolvedTickets = uniqueTicketIds.size;
    const sameTenantCount = suggestions.filter(
      (s) => s.isSameTenantRepeated || s.isSameTenant || s.pattern === 'same_tenant_repeated' || s.pattern === 'same_tenant'
    ).length;
    const crossTenantCount = suggestions.filter(
      (s) => s.isCrossTenant || s.pattern === 'cross_tenant' || s.pattern === 'cross_tenant_time_shifted'
    ).length;
    const timeShiftedCount = suggestions.filter(
      (s) => s.isTimeShifted || s.pattern === 'time_shifted' || s.pattern === 'cross_tenant_time_shifted' || (s.hoursDiff !== null && s.hoursDiff !== undefined && s.hoursDiff >= 0.5)
    ).length;
    const totalMerged = ledger.length;
    return {
      totalSuggested,
      totalInvolvedTickets,
      totalDuplicateTickets,
      sameTenantCount,
      crossTenantCount,
      timeShiftedCount,
      totalMerged,
    };
  }, [suggestions, ledger, getClusterTickets]);

  // Filtered Suggestions
  const filteredSuggestions = useMemo(() => {
    return suggestions.filter((s) => {
      // Pattern Filter
      if (filterPill === 'same_tenant' && !(s.isSameTenantRepeated || s.isSameTenant || s.pattern === 'same_tenant_repeated' || s.pattern === 'same_tenant')) {
        return false;
      }
      if (filterPill === 'cross_tenant' && !(s.isCrossTenant || s.pattern === 'cross_tenant' || s.pattern === 'cross_tenant_time_shifted')) {
        return false;
      }
      if (filterPill === 'time_shifted' && !(s.isTimeShifted || s.pattern === 'time_shifted' || s.pattern === 'cross_tenant_time_shifted' || (s.hoursDiff !== null && s.hoursDiff !== undefined && s.hoursDiff >= 0.5))) {
        return false;
      }
      if (filterPill === 'high_confidence' && s.score < 70) {
        return false;
      }

      // Search Query across ALL tickets in the cluster
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const members = getClusterTickets(s);
        return members.some((t: any) => {
          const ref = (t?.referenceNumber || t?.reference_number || t?.id || '').toLowerCase();
          const trk = (t?.trackNumber || t?.track_number || '').toLowerCase();
          const title = (t?.title || '').toLowerCase();
          const tenant = (t?.tenantName || t?.tenant_name || '').toLowerCase();
          const dept = (t?.departmentName || t?.department_name || '').toLowerCase();
          const cat = (t?.category || '').toLowerCase();
          const desc = (t?.description || '').toLowerCase();
          return (
            ref.includes(q) ||
            trk.includes(q) ||
            title.includes(q) ||
            tenant.includes(q) ||
            dept.includes(q) ||
            cat.includes(q) ||
            desc.includes(q)
          );
        });
      }

      return true;
    });
  }, [suggestions, filterPill, searchQuery, getClusterTickets]);

  // Filtered Ledger
  const filteredLedger = useMemo(() => {
    if (!searchQuery.trim()) return ledger;
    const q = searchQuery.toLowerCase();
    return ledger.filter((item) =>
      (item.title?.toLowerCase() || '').includes(q) ||
      (item.referenceNumber?.toLowerCase() || '').includes(q) ||
      (item.trackNumber?.toLowerCase() || '').includes(q) ||
      (item.primaryReference?.toLowerCase() || '').includes(q) ||
      (item.primaryTitle?.toLowerCase() || '').includes(q) ||
      (item.tenantName?.toLowerCase() || '').includes(q) ||
      (item.departmentName?.toLowerCase() || '').includes(q) ||
      (item.assignedToName?.toLowerCase() || '').includes(q) ||
      (item.category?.toLowerCase() || '').includes(q) ||
      (item.description?.toLowerCase() || '').includes(q) ||
      (item.mergeReason?.toLowerCase() || '').includes(q)
    );
  }, [ledger, searchQuery]);

  // Reset pagination on filter or search changes
  useEffect(() => {
    setLedgerPage(1);
    setExpandedTicketId(null);
  }, [selectedDeptFilter, searchQuery]);

  useEffect(() => {
    setSugPage(1);
  }, [filterPill, searchQuery]);

  // Paginated Ledger Calculations
  const totalLedgerItems = filteredLedger.length;
  const totalLedgerPages = Math.ceil(totalLedgerItems / ledgerPageSize) || 1;
  const ledgerStartIndex = (ledgerPage - 1) * ledgerPageSize;
  const ledgerEndIndex = Math.min(ledgerStartIndex + ledgerPageSize, totalLedgerItems);
  const paginatedLedger = useMemo(() => {
    return filteredLedger.slice(ledgerStartIndex, ledgerStartIndex + ledgerPageSize);
  }, [filteredLedger, ledgerStartIndex, ledgerPageSize]);

  // Paginated Suggestions Calculations
  const totalSugItems = filteredSuggestions.length;
  const totalSugPages = Math.ceil(totalSugItems / sugPageSize) || 1;
  const sugStartIndex = (sugPage - 1) * sugPageSize;
  const sugEndIndex = Math.min(sugStartIndex + sugPageSize, totalSugItems);
  const paginatedSuggestions = useMemo(() => {
    return filteredSuggestions.slice(sugStartIndex, sugStartIndex + sugPageSize);
  }, [filteredSuggestions, sugStartIndex, sugPageSize]);

  // Helper for responsive page number buttons
  const getPageNumbers = (current: number, total: number) => {
    if (total <= 5) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    const pages: (number | string)[] = [];
    if (current <= 3) {
      pages.push(1, 2, 3, 4, '...', total);
    } else if (current >= total - 2) {
      pages.push(1, '...', total - 3, total - 2, total - 1, total);
    } else {
      pages.push(1, '...', current - 1, current, current + 1, '...', total);
    }
    return pages;
  };

  const handleOpenMergeCluster = (primary: Ticket, sources: Ticket[]) => {
    let target: Ticket = primary;
    let finalSources: Ticket[] = sources.filter((s) => s.id !== primary.id);

    if (user?.role === 'manager' && finalSources.length > 0) {
      const userDeptIds = (user.departments || []).map((d: any) => String(d.id)).filter(Boolean);
      const targetDept = String(primary?.departmentId || (primary as any)?.department_id || '');
      if (!targetDept || !userDeptIds.includes(targetDept)) {
        const mgrTicket = finalSources.find((s) => {
          const sDept = String(s?.departmentId || (s as any)?.department_id || '');
          return Boolean(sDept && userDeptIds.includes(sDept));
        });
        if (mgrTicket) {
          target = mgrTicket;
          finalSources = [primary, ...finalSources.filter((s) => s.id !== mgrTicket.id)];
        }
      }
    }

    setTargetTicketForMerge(target);
    setPreselectedSources(finalSources);
    setMergeModalOpen(true);
  };

  const handleToggleTicketInCluster = (clusterKey: string, ticketId: string, defaultSelectedIds: string[]) => {
    setClusterSelectedMap((prev) => {
      const current = prev[clusterKey] ?? defaultSelectedIds;
      const exists = current.includes(ticketId);
      const next = exists ? current.filter((id) => id !== ticketId) : [...current, ticketId];
      return { ...prev, [clusterKey]: next };
    });
  };

  const handleSetClusterPrimary = (clusterKey: string, newPrimaryId: string, allMembers: Ticket[]) => {
    setClusterPrimaryMap((prev) => ({ ...prev, [clusterKey]: newPrimaryId }));
    setClusterSelectedMap((prev) => ({
      ...prev,
      [clusterKey]: allMembers.filter((t) => t.id !== newPrimaryId).map((t) => t.id),
    }));
  };

  const handleMergeSuccess = () => {
    setMergeModalOpen(false);
    setClusterPrimaryMap({});
    setClusterSelectedMap({});
    loadData(true);
  };

  // Determine Ticket Detail Base Route for role
  const getTicketDetailPath = (id: string) => {
    if (user?.role === 'ceo') return `/ceo/tickets/${id}`;
    if (user?.role === 'admin') return `/admin/tickets/${id}`;
    if (user?.role === 'manager') return `/manager/tickets/${id}`;
    return `/tickets/${id}`;
  };

  const renderLedgerStatusBadge = (status: string) => {
    const s = (status || '').toLowerCase();
    let badgeClass = styles.ledgerStatusOpen;
    if (s.includes('resolv') || s.includes('closed') || s.includes('complet')) {
      badgeClass = styles.ledgerStatusResolved;
    } else if (s.includes('escalat')) {
      badgeClass = styles.ledgerStatusEscalated;
    } else if (s.includes('progress')) {
      badgeClass = styles.ledgerStatusProgress;
    }

    return (
      <span className={`${styles.ledgerStatusBadge} ${badgeClass}`}>
        <span className={styles.statusDot} />
        {status.replace(/[._]/g, ' ')}
      </span>
    );
  };

  return (
    <div className={styles.container}>
      {/* ── Enterprise Dashboard Header ── */}
      <div className={styles.headerCard}>
        <div className={styles.titleArea}>
          <div className={styles.badgeHeader}>
            <ArrowsRightLeftIcon style={{ width: 13, height: 13 }} />
            <span>INCIDENT INTELLIGENCE</span>
          </div>
          <h1 className={styles.title}>Duplicate &amp; Merged Tickets</h1>
          <p className={styles.subtitle}>
            Identify recurring incidents, detect duplicate tickets, and consolidate related issues while preserving tenant audit trails and SLA history.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() => loadData(true)}
            disabled={loading || refreshing}
            title="Refresh duplicate analysis"
          >
            <ArrowPathIcon style={{ width: 16, height: 16 }} className={refreshing ? 'spin' : ''} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh Data'}</span>
          </button>

          <button
            type="button"
            className={styles.btnPrimary}
            onClick={() => setScanModalOpen(true)}
            title="Scan for duplicate tickets across the system"
          >
            <MagnifyingGlassIcon style={{ width: 16, height: 16 }} />
            <span>Scan for Duplicates</span>
          </button>
        </div>
      </div>

      {/* ── Dashboard Error Alert ── */}
      {error && (
        <div className={styles.errorAlert}>
          <ExclamationTriangleIcon style={{ width: 20, height: 20, flexShrink: 0 }} />
          <div style={{ flex: 1 }}>{error}</div>
          <button type="button" onClick={() => loadData(true)} className={styles.retryBtn}>
            Retry
          </button>
        </div>
      )}

      {/* ── Unified KPI Summary Cards ── */}
      <div className={styles.kpiGrid}>
        <div
          className={`${styles.kpiCard} ${styles.kpiCardInteractive} ${styles.kpiAccentBlue} ${filterPill === 'all' && activeTab === 'suggestions' ? styles.kpiCardActive : ''}`}
          onClick={() => {
            setActiveTab('suggestions');
            setFilterPill('all');
          }}
          title="Filter by all suggested duplicate pairs"
        >
          <div className={styles.kpiIconWrap}>
            <ArrowsRightLeftIcon className={styles.kpiIconSvg} />
          </div>
          <div className={styles.kpiInfo}>
            <span className={styles.kpiValue}>{stats.totalSuggested}</span>
            <span className={styles.kpiLabel}>
              Duplicate Groups ({stats.totalInvolvedTickets} Tickets)
            </span>
          </div>
        </div>

        <div
          className={`${styles.kpiCard} ${styles.kpiCardInteractive} ${styles.kpiAccentPurple} ${filterPill === 'same_tenant' && activeTab === 'suggestions' ? styles.kpiCardActive : ''}`}
          onClick={() => {
            setActiveTab('suggestions');
            setFilterPill('same_tenant');
          }}
          title="Filter by same tenant repeated incidents"
        >
          <div className={styles.kpiIconWrap}>
            <DocumentDuplicateIcon className={styles.kpiIconSvg} />
          </div>
          <div className={styles.kpiInfo}>
            <span className={styles.kpiValue}>{stats.sameTenantCount}</span>
            <span className={styles.kpiLabel}>Same Tenant Repeated</span>
          </div>
        </div>

        <div
          className={`${styles.kpiCard} ${styles.kpiCardInteractive} ${styles.kpiAccentPink} ${filterPill === 'cross_tenant' && activeTab === 'suggestions' ? styles.kpiCardActive : ''}`}
          onClick={() => {
            setActiveTab('suggestions');
            setFilterPill('cross_tenant');
          }}
          title="Filter by cross-tenant incidents"
        >
          <div className={styles.kpiIconWrap}>
            <BuildingOffice2Icon className={styles.kpiIconSvg} />
          </div>
          <div className={styles.kpiInfo}>
            <span className={styles.kpiValue}>{stats.crossTenantCount}</span>
            <span className={styles.kpiLabel}>Cross-Tenant Incidents</span>
          </div>
        </div>

        <div
          className={`${styles.kpiCard} ${styles.kpiCardInteractive} ${styles.kpiAccentGreen} ${filterPill === 'time_shifted' && activeTab === 'suggestions' ? styles.kpiCardActive : ''}`}
          onClick={() => {
            setActiveTab('suggestions');
            setFilterPill('time_shifted');
          }}
          title="Filter by time-shifted / recurring tickets"
        >
          <div className={styles.kpiIconWrap}>
            <ClockIcon className={styles.kpiIconSvg} />
          </div>
          <div className={styles.kpiInfo}>
            <span className={styles.kpiValue}>{stats.timeShiftedCount}</span>
            <span className={styles.kpiLabel}>Time-Shifted / Recurring</span>
          </div>
        </div>

        <div
          className={`${styles.kpiCard} ${styles.kpiCardInteractive} ${styles.kpiAccentSlate} ${activeTab === 'ledger' ? styles.kpiCardActive : ''}`}
          onClick={() => setActiveTab('ledger')}
          title="Switch to Active Merged Tickets ledger"
        >
          <div className={styles.kpiIconWrap}>
            <ShieldCheckIcon className={styles.kpiIconSvg} />
          </div>
          <div className={styles.kpiInfo}>
            <span className={styles.kpiValue}>{stats.totalMerged}</span>
            <span className={styles.kpiLabel}>Active Merged Tickets</span>
          </div>
        </div>
      </div>

      {/* ── Main Tab Navigation ── */}
      <div className={styles.tabsContainer}>
        <button
          className={`${styles.tabBtn} ${activeTab === 'suggestions' ? styles.tabBtnActive : ''}`}
          onClick={() => setActiveTab('suggestions')}
        >
          <span>Suggested Duplicate Groups</span>
          <span className={styles.tabCount}>{suggestions.length}</span>
        </button>

        <button
          className={`${styles.tabBtn} ${activeTab === 'ledger' ? styles.tabBtnActive : ''}`}
          onClick={() => setActiveTab('ledger')}
        >
          <span>Merged Tickets Ledger</span>
          <span className={styles.tabCount}>{ledger.length}</span>
        </button>
      </div>

      {/* ── Tab Content: Suggested Duplicates ── */}
      {activeTab === 'suggestions' && (
        <div>
          {/* Filter Bar */}
          <div className={styles.filterBar}>
            <div className={styles.pillsRow}>
              <button
                className={`${styles.pillBtn} ${filterPill === 'all' ? styles.pillBtnActive : ''}`}
                onClick={() => setFilterPill('all')}
              >
                <span>All Suggestions</span>
                <span>({suggestions.length})</span>
              </button>

              <button
                className={`${styles.pillBtn} ${filterPill === 'same_tenant' ? styles.pillBtnActive : ''}`}
                onClick={() => setFilterPill('same_tenant')}
              >
                <span>🔁 Same Tenant (Repeated Issues)</span>
                <span>({stats.sameTenantCount})</span>
              </button>

              <button
                className={`${styles.pillBtn} ${filterPill === 'cross_tenant' ? styles.pillBtnActive : ''}`}
                onClick={() => setFilterPill('cross_tenant')}
              >
                <span>🏢 Cross-Tenant Only</span>
                <span>({stats.crossTenantCount})</span>
              </button>

              <button
                className={`${styles.pillBtn} ${filterPill === 'time_shifted' ? styles.pillBtnActive : ''}`}
                onClick={() => setFilterPill('time_shifted')}
              >
                <span>⏱️ Time-Shifted / Recurring</span>
                <span>({stats.timeShiftedCount})</span>
              </button>

              <button
                className={`${styles.pillBtn} ${filterPill === 'high_confidence' ? styles.pillBtnActive : ''}`}
                onClick={() => setFilterPill('high_confidence')}
              >
                <span>⭐ High Confidence (≥70%)</span>
              </button>
            </div>

            <input
              type="text"
              placeholder="Search by title, ref, or tenant..."
              className={styles.searchInput}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {/* Suggestions List */}
          {loading ? (
            <div className={styles.emptyState}>
              <ArrowPathIcon style={{ width: 32, height: 32 }} className="spin" />
              <p>Scanning active tickets for similarity across tenants and timestamps...</p>
            </div>
          ) : filteredSuggestions.length === 0 ? (
            <div className={styles.emptyState}>
              <span className={styles.emptyIcon}>🔍</span>
              <h3>No Duplicate Groups Found</h3>
              <p>
                {filterPill !== 'all' || searchQuery
                  ? `No duplicate groups match the active filter ("${filterPill.replace(/_/g, ' ')}") or search query.`
                  : 'No tickets currently meet the similarity threshold.'}
              </p>
              {(filterPill !== 'all' || searchQuery) && (
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => {
                    setFilterPill('all');
                    setSearchQuery('');
                  }}
                  style={{ marginTop: 14 }}
                >
                  <ArrowPathIcon style={{ width: 15, height: 15 }} />
                  <span>View All Suggestions ({suggestions.length})</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Pagination Selection Above Duplicate Groups */}
              {totalSugItems > 0 && (
                <div className={`${styles.paginationTopBar} ${styles.suggestionsTopBar}`}>
                  <div className={styles.paginationInfo}>
                    <span>
                      Showing <strong>{totalSugItems === 0 ? 0 : sugStartIndex + 1}</strong>–<strong>{sugEndIndex}</strong> of <strong>{totalSugItems}</strong> duplicate groups ({stats.totalInvolvedTickets} unique tickets)
                    </span>
                    <div className={styles.pageSizeGroup}>
                      <span>Show:</span>
                      <select
                        className={styles.pageSizeSelect}
                        value={sugPageSize}
                        onChange={(e) => {
                          setSugPageSize(Number(e.target.value));
                          setSugPage(1);
                        }}
                        title="Items per page"
                      >
                        <option value={5}>5 / page</option>
                        <option value={10}>10 / page</option>
                        <option value={20}>20 / page</option>
                        <option value={50}>50 / page</option>
                      </select>
                    </div>
                  </div>
                  <span className={styles.pageNumberIndicator}>
                    Page {sugPage} of {totalSugPages}
                  </span>
                </div>
              )}

              <div className={styles.suggestionList}>
              {paginatedSuggestions.map((sug, idx) => {
                const clusterKey = getClusterKey(sug, idx);
                const rawMembers = getClusterTickets(sug);
                const defaultPrimary = rawMembers[0];
                const chosenPrimaryId = clusterPrimaryMap[clusterKey] || defaultPrimary?.id;
                const primaryTicket = rawMembers.find((t) => t.id === chosenPrimaryId) || defaultPrimary;
                const duplicateMembers = rawMembers.filter((t) => t.id !== primaryTicket?.id);
                const orderedMembers = primaryTicket ? [primaryTicket, ...duplicateMembers] : rawMembers;
                const defaultSelectedIds = duplicateMembers.map((t) => t.id);
                const selectedIds = clusterSelectedMap[clusterKey] ?? defaultSelectedIds;
                const selectedSourceTickets = duplicateMembers.filter((t) => selectedIds.includes(t.id));

                const primaryAny = primaryTicket as any;
                const cleanPrimaryRef = String(
                  primaryAny?.referenceNumber || primaryAny?.reference_number || (primaryAny?.id ? primaryAny.id.slice(0, 8) : '')
                ).replace(/^#/, '');

                const isSameTenantRepeated = sug.isSameTenantRepeated || sug.isSameTenant || sug.pattern === 'same_tenant_repeated' || sug.pattern === 'same_tenant';
                const isCrossTenant = sug.isCrossTenant || sug.pattern === 'cross_tenant' || sug.pattern === 'cross_tenant_time_shifted';
                const isTimeShifted = sug.isTimeShifted || sug.pattern === 'time_shifted' || sug.pattern === 'cross_tenant_time_shifted';
                const isMultiCluster = orderedMembers.length > 2;

                const renderTicketCard = (ticketItem: any, memberIdx: number) => {
                  const isPrimary = ticketItem.id === primaryTicket?.id;
                  const isChecked = !isPrimary && selectedIds.includes(ticketItem.id);
                  const refVal = ticketItem?.referenceNumber || ticketItem?.reference_number || (ticketItem?.id ? `#${ticketItem.id.slice(0, 8)}` : '');
                  const cleanRef = String(refVal).replace(/^#/, '');
                  const tenantName = ticketItem?.tenantName || ticketItem?.tenant_name || ticketItem?.tenant_organization || 'Tenant Organization';
                  const deptName = ticketItem?.departmentName || ticketItem?.department_name || 'General';
                  const dateVal = ticketItem?.createdAt || ticketItem?.created_at;
                  const statusVal = ticketItem?.status || 'open';
                  const assignedName = ticketItem?.assignedToName || ticketItem?.assigned_to_name;

                  return (
                    <div
                      key={ticketItem.id || memberIdx}
                      className={`${styles.ticketSide} ${isPrimary ? styles.ticketSidePrimary : ''} ${isChecked ? styles.ticketSideSelected : ''}`}
                    >
                      <div className={styles.ticketSideHeader}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className={`${styles.candidateTag} ${isPrimary ? styles.primaryTag : styles.duplicateTag}`}>
                            {isPrimary ? 'Recommended Primary Ticket' : `Duplicate #${memberIdx + 1}`}
                          </span>
                          <span className={styles.ticketRef}>#{cleanRef}</span>
                        </div>
                        <div>{renderLedgerStatusBadge(statusVal)}</div>
                      </div>

                      <h4 className={styles.ticketTitle}>{ticketItem.title}</h4>

                      {ticketItem.description && (
                        <div className={styles.ticketDescSnippet} title={ticketItem.description}>
                          {ticketItem.description}
                        </div>
                      )}

                      <div className={styles.ticketMetaRow}>
                        <div className={styles.metaItem}>
                          <BuildingOffice2Icon style={{ width: 14, height: 14 }} />
                          <span>Tenant:</span>{' '}
                          <span className={styles.metaHighlight}>{tenantName}</span>
                        </div>

                        <div className={styles.metaItem}>
                          <TagIcon style={{ width: 14, height: 14 }} />
                          <span>Category:</span>{' '}
                          <span className={styles.metaHighlight}>{ticketItem.category || 'General'}</span>
                        </div>

                        <div className={styles.metaItem}>
                          <ClockIcon style={{ width: 14, height: 14 }} />
                          <span>Created:</span>{' '}
                          <span className={styles.metaHighlight}>
                            {dateVal ? new Date(dateVal).toLocaleDateString() : 'N/A'}
                          </span>
                        </div>

                        <div className={styles.metaItem}>
                          <span>Dept:</span>{' '}
                          <span className={styles.metaHighlight}>{deptName}</span>
                        </div>

                        <div className={styles.metaItem}>
                          <span>Priority:</span>{' '}
                          <span className={styles.metaHighlight}>{ticketItem.priority || 'normal'}</span>
                        </div>

                        <div className={styles.metaItem}>
                          <UserCircleIcon style={{ width: 14, height: 14 }} />
                          <span>Assigned:</span>{' '}
                          <span className={styles.metaHighlight}>{assignedName || 'Unassigned'}</span>
                        </div>
                      </div>

                      <div className={styles.ticketCardFooter}>
                        {isPrimary ? (
                          <span className={styles.ticketCheckLabel} style={{ cursor: 'default', color: '#2563eb' }}>
                            <CheckCircleIcon style={{ width: 16, height: 16 }} />
                            <span>Primary Target</span>
                          </span>
                        ) : (
                          <label className={styles.ticketCheckLabel}>
                            <input
                              type="checkbox"
                              className={styles.ticketCheckbox}
                              checked={isChecked}
                              onChange={() => handleToggleTicketInCluster(clusterKey, ticketItem.id, defaultSelectedIds)}
                            />
                            <span>Include in Merge</span>
                          </label>
                        )}

                        <div className={styles.ticketInlineActions}>
                          {!isPrimary && (
                            <button
                              type="button"
                              className={styles.inlineActionBtn}
                              onClick={() => handleSetClusterPrimary(clusterKey, ticketItem.id, rawMembers)}
                              title={`Make #${cleanRef} the primary ticket`}
                            >
                              <span>Set Primary</span>
                            </button>
                          )}
                          <Link
                            to={getTicketDetailPath(ticketItem.id)}
                            className={styles.inlineActionBtn}
                            target="_blank"
                            rel="noreferrer"
                            title={`Open Ticket #${cleanRef} details in new tab`}
                          >
                            <span>View #{cleanRef}</span>
                            <ArrowTopRightOnSquareIcon style={{ width: 13, height: 13 }} />
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                };

                return (
                  <div key={`${clusterKey}-${idx}`} className={styles.suggestionCard}>
                    {/* Top Row: Pattern Badge, Cluster Size & Similarity Score */}
                    <div className={cardTopRowStyle(sug.score)}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {isSameTenantRepeated ? (
                          <span className={`${styles.patternBadge} ${styles.badgeSameTenant}`}>
                            🔁 Same Tenant Repeated · {primaryTicket?.category || 'Same Domain'}
                          </span>
                        ) : isCrossTenant && isTimeShifted ? (
                          <span className={`${styles.patternBadge} ${styles.badgeCombined}`}>
                            🏢 Cross-Tenant &amp; ⏱️ Time-Shifted Incident
                          </span>
                        ) : isCrossTenant ? (
                          <span className={`${styles.patternBadge} ${styles.badgeCrossTenant}`}>
                            🏢 Cross-Tenant Incident (Different Tenants)
                          </span>
                        ) : isTimeShifted ? (
                          <span className={`${styles.patternBadge} ${styles.badgeTimeShifted}`}>
                            ⏱️ Time-Shifted / Recurring Issue
                          </span>
                        ) : (
                          <span className={`${styles.patternBadge} ${styles.badgeSimilar}`}>
                            Identical / Similar Issue
                          </span>
                        )}

                        <span className={styles.clusterCountBadge}>
                          {orderedMembers.length} Tickets · {duplicateMembers.length} {duplicateMembers.length === 1 ? 'Duplicate' : 'Duplicates'}
                        </span>

                        <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                          Confidence:{' '}
                          <strong className={sug.score >= 70 ? styles.confidenceHigh : styles.confidenceMed}>
                            {(sug.confidence || 'medium').toUpperCase()}
                          </strong>
                        </span>
                      </div>

                      <div className={styles.scoreMeter}>
                        <div className={styles.scoreBarBg}>
                          <div
                            className={styles.scoreBarFill}
                            style={{
                              width: `${Math.min(100, Math.max(10, sug.score))}%`,
                              background: sug.score >= 70 ? '#16a34a' : sug.score >= 50 ? '#2563eb' : '#f59e0b',
                            }}
                          />
                        </div>
                        <span className={sug.score >= 70 ? styles.confidenceHigh : styles.confidenceMed}>
                          {sug.score}% Match
                        </span>
                      </div>
                    </div>

                    {/* Ticket Cards: Side-by-Side for 2 tickets, Full-Size 2-Column Grid for >2 tickets */}
                    {isMultiCluster ? (
                      <div className={styles.clusterGrid}>
                        {orderedMembers.map((member, mIdx) => renderTicketCard(member, mIdx))}
                      </div>
                    ) : (
                      <div className={styles.comparisonGrid}>
                        {orderedMembers[0] && renderTicketCard(orderedMembers[0], 0)}
                        <div className={styles.dividerCol}>
                          <div className={styles.dividerIcon}>⮂</div>
                          <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase' }}>VS</span>
                        </div>
                        {orderedMembers[1] && renderTicketCard(orderedMembers[1], 1)}
                      </div>
                    )}

                    {/* Reasons & Comparison Findings - High Contrast, Large & Professional UI */}
                    {sug.reasons && sug.reasons.length > 0 && (
                      <div className={styles.reasonsBox}>
                        <div className={styles.reasonsHeader}>
                          <div className={styles.reasonsHeaderLeft}>
                            <span className={styles.reasonsIconWrapper}>
                              <SparklesIcon className={styles.reasonsIcon} />
                            </span>
                            <div>
                              <h4 className={styles.reasonsTitle}>Detection Rationale &amp; Similarity Signals</h4>
                              <p className={styles.reasonsSubtitle}>
                                Automated analysis confirmed {sug.reasons.length} matching criteria across {orderedMembers.length} tickets
                              </p>
                            </div>
                          </div>
                          <span className={styles.reasonsCountBadge}>
                            {sug.reasons.length} {sug.reasons.length === 1 ? 'Signal Matched' : 'Signals Matched'}
                          </span>
                        </div>

                        <div className={styles.reasonsGrid}>
                          {sug.reasons.map((r, rIdx) => (
                            <div key={rIdx} className={styles.reasonCard}>
                              <div className={styles.reasonCardIcon}>
                                <CheckCircleIcon className={styles.checkIcon} />
                              </div>
                              <div className={styles.reasonContent}>
                                {renderFormattedReason(r)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Actions Row */}
                    <div className={styles.cardActions}>
                      <div className={styles.selectionSummary}>
                        <strong>{selectedSourceTickets.length}</strong> of <strong>{duplicateMembers.length}</strong> duplicate{duplicateMembers.length === 1 ? '' : 's'} selected to merge into <strong>#{cleanPrimaryRef}</strong>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        {isMultiCluster && (
                          <button
                            type="button"
                            className={styles.btnSecondary}
                            onClick={() =>
                              setClusterSelectedMap((prev) => ({
                                ...prev,
                                [clusterKey]:
                                  selectedSourceTickets.length === duplicateMembers.length ? [] : defaultSelectedIds,
                              }))
                            }
                          >
                            <span>
                              {selectedSourceTickets.length === duplicateMembers.length ? 'Deselect All' : `Select All (${duplicateMembers.length})`}
                            </span>
                          </button>
                        )}

                        <button
                          className={styles.btnPrimary}
                          disabled={selectedSourceTickets.length === 0}
                          onClick={() => primaryTicket && handleOpenMergeCluster(primaryTicket, selectedSourceTickets)}
                          title="Review and merge selected duplicate ticket(s) into primary"
                        >
                          <ArrowsRightLeftIcon style={{ width: 16, height: 16 }} />
                          <span>
                            Compare &amp; Merge{selectedSourceTickets.length > 1 ? ` (${selectedSourceTickets.length})` : ''}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Navigation Buttons At the Bottom of Suggestions */}
            {totalSugPages > 1 && (
              <div className={`${styles.paginationBottomBar} ${styles.suggestionsBottomBar}`}>
                <span className={styles.pageNumberIndicator}>
                  Page {sugPage} of {totalSugPages}
                </span>
                <div className={styles.paginationControls}>
                  <button
                    type="button"
                    className={styles.pageBtn}
                    onClick={() => setSugPage(1)}
                    disabled={sugPage <= 1}
                    title="First page"
                  >
                    <ChevronDoubleLeftIcon style={{ width: 14, height: 14 }} />
                  </button>
                  <button
                    type="button"
                    className={styles.pageBtn}
                    onClick={() => setSugPage((p) => Math.max(1, p - 1))}
                    disabled={sugPage <= 1}
                    title="Previous page"
                  >
                    <ChevronLeftIcon style={{ width: 14, height: 14 }} />
                    <span>Prev</span>
                  </button>

                  {getPageNumbers(sugPage, totalSugPages).map((p, idx) =>
                    p === '...' ? (
                      <span key={`sug-ellipsis-${idx}`} className={styles.pageEllipsis}>
                        ...
                      </span>
                    ) : (
                      <button
                        key={`sug-page-${p}`}
                        type="button"
                        className={`${styles.pageBtn} ${sugPage === p ? styles.pageBtnActive : ''}`}
                        onClick={() => setSugPage(Number(p))}
                      >
                        {p}
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    className={styles.pageBtn}
                    onClick={() => setSugPage((p) => Math.min(totalSugPages, p + 1))}
                    disabled={sugPage >= totalSugPages}
                    title="Next page"
                  >
                    <span>Next</span>
                    <ChevronRightIcon style={{ width: 14, height: 14 }} />
                  </button>
                  <button
                    type="button"
                    className={styles.pageBtn}
                    onClick={() => setSugPage(totalSugPages)}
                    disabled={sugPage >= totalSugPages}
                    title="Last page"
                  >
                    <ChevronDoubleRightIcon style={{ width: 14, height: 14 }} />
                  </button>
                </div>
              </div>
            )}
            </>
          )}
        </div>
      )}

      {/* ── Tab Content: Merged Tickets Ledger ── */}
      {activeTab === 'ledger' && (
        <div>
          {/* Filter Bar */}
          <div className={styles.filterBar}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <select
                className={styles.deptSelect}
                value={selectedDeptFilter}
                onChange={(e) => setSelectedDeptFilter(e.target.value)}
                title="Filter merged ledger by department"
              >
                <option value="all">🏢 All Departments (Whole System)</option>
                {departmentsList.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>

              <span style={{ fontSize: '0.88rem', color: '#64748b' }}>
                Showing all <strong>{filteredLedger.length}</strong> duplicate tickets merged across the system.
              </span>
            </div>

            <input
              type="text"
              placeholder="Search merged ledger by ref, title, tenant, dept, or reason..."
              className={styles.searchInput}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className={styles.tableCard}>
            {loading ? (
              <div className={styles.emptyState}>
                <ArrowPathIcon style={{ width: 32, height: 32 }} className="spin" />
                <p>Loading merged tickets ledger...</p>
              </div>
            ) : filteredLedger.length === 0 ? (
              <div className={styles.emptyState}>
                <span className={styles.emptyIcon}>📋</span>
                <h3>No Merged Tickets in Ledger</h3>
                <p>
                  {selectedDeptFilter !== 'all'
                    ? 'No duplicate tickets have been merged for the selected department.'
                    : 'There are currently no tickets merged into a primary ticket across the whole organization.'}
                </p>
              </div>
            ) : (
              <>
                {/* Pagination Selection Above Merged Ledger Table */}
                {totalLedgerItems > 0 && (
                  <div className={styles.paginationTopBar}>
                    <div className={styles.paginationInfo}>
                      <span>
                        Showing <strong>{totalLedgerItems === 0 ? 0 : ledgerStartIndex + 1}</strong>–<strong>{ledgerEndIndex}</strong> of <strong>{totalLedgerItems}</strong> merged tickets
                      </span>
                      <div className={styles.pageSizeGroup}>
                        <span>Show:</span>
                        <select
                          className={styles.pageSizeSelect}
                          value={ledgerPageSize}
                          onChange={(e) => {
                            setLedgerPageSize(Number(e.target.value));
                            setLedgerPage(1);
                          }}
                          title="Items per page"
                        >
                          <option value={5}>5 / page</option>
                          <option value={10}>10 / page</option>
                          <option value={25}>25 / page</option>
                          <option value={50}>50 / page</option>
                        </select>
                      </div>
                    </div>
                    <span className={styles.pageNumberIndicator}>
                      Page {ledgerPage} of {totalLedgerPages}
                    </span>
                  </div>
                )}

                <div className={styles.tableScrollWrapper}>
                <table className={styles.ledgerTable}>
                  <thead>
                    <tr>
                      <th style={{ width: '20%' }}>Merged Ticket</th>
                      <th style={{ width: '11%' }}>Tenant</th>
                      <th style={{ width: '19%' }}>Linked Primary Ticket</th>
                      <th style={{ width: '10%' }}>Primary Status</th>
                      <th style={{ width: '13%' }}>Local Assignment</th>
                      <th style={{ width: '15%' }}>Merged Audit</th>
                      <th style={{ width: '12%', minWidth: 118, textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedLedger.map((row) => {
                      const isExpanded = expandedTicketId === row.id;
                      return (
                        <React.Fragment key={row.id}>
                          <tr>
                            {/* Merged Ticket */}
                            <td>
                              <div className={styles.ledgerTicketCol}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  <Link to={getTicketDetailPath(row.id)} className={styles.ledgerTicketRef}>
                                    #{row.referenceNumber || row.id.slice(0, 8)}
                                  </Link>
                                  {row.priority && (
                                    <span
                                      style={{
                                        fontSize: '0.68rem',
                                        fontWeight: 700,
                                        textTransform: 'uppercase',
                                        padding: '1px 6px',
                                        borderRadius: 4,
                                        background:
                                          row.priority.toLowerCase() === 'high' || row.priority.toLowerCase() === 'urgent'
                                            ? '#fee2e2'
                                            : '#f1f5f9',
                                        color:
                                          row.priority.toLowerCase() === 'high' || row.priority.toLowerCase() === 'urgent'
                                            ? '#b91c1c'
                                            : '#475569',
                                      }}
                                    >
                                      {row.priority}
                                    </span>
                                  )}
                                </div>
                                <span className={styles.ledgerTicketTitle} title={row.title}>
                                  {row.title}
                                </span>
                                <div className={styles.ledgerMetaBadges}>
                                  <span className={styles.ledgerMergedTag}>Merged</span>
                                  {row.similarityScore != null && (
                                    <span className={styles.ledgerMatchTag}>
                                      {Math.round(row.similarityScore)}% Match
                                    </span>
                                  )}
                                  {row.category && (
                                    <span className={styles.ledgerCategoryTag}>
                                      {row.category}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* Tenant */}
                            <td>
                              <div className={styles.ledgerTenantCol}>
                                <div className={styles.ledgerTenantName}>
                                  <BuildingOffice2Icon style={{ width: 15, height: 15, flexShrink: 0 }} />
                                  <span>{row.tenantName || 'Tenant'}</span>
                                </div>
                              </div>
                            </td>

                            {/* Linked Primary Ticket */}
                            <td>
                              <div className={styles.ledgerTicketCol}>
                                <div className={styles.primaryLinkRow}>
                                  <span className={styles.primaryTargetPill}>Primary</span>
                                  <Link to={getTicketDetailPath(row.primaryId)} className={styles.ledgerPrimaryRef}>
                                    #{row.primaryReference || row.primaryId.slice(0, 8)}
                                  </Link>
                                </div>
                                <span className={styles.ledgerPrimaryTitle} title={row.primaryTitle}>
                                  {row.primaryTitle}
                                </span>
                                {row.primaryDepartmentName && (
                                  <span style={{ fontSize: '0.73rem', color: '#64748b' }}>
                                    Dept: {row.primaryDepartmentName}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Live Primary Status */}
                            <td>
                              {renderLedgerStatusBadge(row.primaryStatus)}
                            </td>

                            {/* Local Assignment */}
                            <td>
                              <div className={styles.ledgerAssignCol}>
                                <div className={styles.assignItem}>
                                  <span className={styles.assignLabel}>Dept:</span>
                                  <span className={styles.assignValue}>{row.departmentName || 'Not Assigned'}</span>
                                </div>
                                <div className={styles.assignItem}>
                                  <span className={styles.assignLabel}>Staff:</span>
                                  <span className={styles.assignValue}>{row.assignedToName || 'Unassigned'}</span>
                                </div>
                              </div>
                            </td>

                            {/* Merged Date & Reason */}
                            <td>
                              <div className={styles.ledgerAuditCol}>
                                <div className={styles.auditMeta}>
                                  <ClockIcon style={{ width: 13, height: 13, flexShrink: 0 }} />
                                  <span>{row.mergedAt ? new Date(row.mergedAt).toLocaleDateString() : 'N/A'}</span>
                                  <span className={styles.auditActor}>
                                    by {row.mergedByName || 'System Admin'}
                                  </span>
                                </div>
                                <div className={styles.auditReason} title={row.mergeReason}>
                                  &ldquo;{row.mergeReason || 'Duplicate consolidated into primary incident'}&rdquo;
                                </div>
                                {(row.originalStatus || row.originalSlaStatus) && (
                                  <div className={styles.ledgerMetaBadges}>
                                    {row.originalStatus && (
                                      <span className={styles.ledgerCategoryTag}>
                                        Was {row.originalStatus.replace(/_/g, ' ')}
                                      </span>
                                    )}
                                    {row.originalSlaStatus && (
                                      <span className={styles.ledgerSlaTag}>
                                        SLA Frozen
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* Action */}
                            <td style={{ textAlign: 'center' }}>
                              <div className={styles.ledgerActionStack}>
                                <button
                                  type="button"
                                  className={styles.rowExpandBtn}
                                  onClick={() => setExpandedTicketId(isExpanded ? null : row.id)}
                                  title={isExpanded ? 'Collapse ticket details' : 'View whole merged ticket audit'}
                                >
                                  {isExpanded ? (
                                    <>
                                      <ChevronUpIcon style={{ width: 13, height: 13, flexShrink: 0 }} />
                                      <span>Hide</span>
                                    </>
                                  ) : (
                                    <>
                                      <EyeIcon style={{ width: 13, height: 13, flexShrink: 0 }} />
                                      <span>Whole Ticket</span>
                                    </>
                                  )}
                                </button>
                                <Link
                                  to={getTicketDetailPath(row.id)}
                                  className={styles.ledgerActionBtn}
                                  title="Open merged ticket management view"
                                >
                                  <span>Manage Merged</span>
                                  <ArrowTopRightOnSquareIcon style={{ width: 13, height: 13, flexShrink: 0 }} />
                                </Link>
                                <Link
                                  to={getTicketDetailPath(row.primaryId)}
                                  className={styles.ledgerSecondaryActionBtn}
                                  title="Open primary target ticket"
                                >
                                  <span>Manage Primary</span>
                                  <ArrowTopRightOnSquareIcon style={{ width: 12, height: 12, flexShrink: 0 }} />
                                </Link>
                              </div>
                            </td>
                          </tr>

                          {/* ── Whole Merged Ticket Expanded View ── */}
                          {isExpanded && (
                            <tr className={styles.detailExpandRow}>
                              <td colSpan={7} className={styles.detailExpandCell}>
                                <div className={styles.expandedDetailBox}>
                                  <div className={styles.expandedHeader}>
                                    <div className={styles.expandedTitleRow}>
                                      <span className={styles.expandedRef}>#{row.referenceNumber || row.id.slice(0, 8)}</span>
                                      <h4 className={styles.expandedTitle}>{row.title}</h4>
                                      <span className={styles.expandedStatusBadge}>{row.status}</span>
                                    </div>
                                    <div className={styles.expandedMetaRow}>
                                      <span><strong>Tracking #:</strong> {row.trackNumber || 'N/A'}</span>
                                      <span><strong>Priority:</strong> {row.priority || 'Normal'}</span>
                                      <span><strong>Category:</strong> {row.category || 'General'}</span>
                                      <span><strong>Submitted:</strong> {row.createdAt ? new Date(row.createdAt).toLocaleString() : 'N/A'}</span>
                                    </div>
                                  </div>

                                  {/* Problem Description */}
                                  <div className={styles.expandedSection}>
                                    <h5 className={styles.expandedSectionHeading}>Problem Description & Original Request</h5>
                                    <div className={styles.expandedDescText}>
                                      {row.description || 'No detailed description recorded for this ticket.'}
                                    </div>
                                  </div>

                                  {/* Full Merge Audit Details */}
                                  <div className={styles.expandedAuditGrid}>
                                    <div className={styles.expandedAuditCard}>
                                      <span className={styles.expandedAuditLabel}>Merged Into Primary Ticket</span>
                                      <div className={styles.expandedPrimaryLink}>
                                        <Link to={getTicketDetailPath(row.primaryId)} className={styles.ledgerPrimaryRef}>
                                          #{row.primaryReference || row.primaryId.slice(0, 8)}
                                        </Link>
                                        <span className={styles.expandedPrimaryTitle}>{row.primaryTitle}</span>
                                        {renderLedgerStatusBadge(row.primaryStatus)}
                                      </div>
                                      <p style={{ margin: '6px 0 2px', fontSize: '0.82rem' }}>
                                        <strong>Primary Dept:</strong> {row.primaryDepartmentName || 'Unassigned'}
                                      </p>
                                      <p style={{ margin: '2px 0', fontSize: '0.82rem' }}>
                                        <strong>Primary Staff:</strong> {row.primaryAssignedToName || 'Unassigned'}
                                      </p>
                                      {row.primaryResolutionNotes && (
                                        <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#475569' }}>
                                          <strong>Resolution Notes:</strong> {row.primaryResolutionNotes}
                                        </p>
                                      )}
                                    </div>

                                    <div className={styles.expandedAuditCard}>
                                      <span className={styles.expandedAuditLabel}>Consolidation & Merge Audit</span>
                                      <p style={{ margin: '4px 0', fontSize: '0.84rem' }}>
                                        <strong>Merged On:</strong> {row.mergedAt ? new Date(row.mergedAt).toLocaleString() : 'N/A'}
                                      </p>
                                      <p style={{ margin: '4px 0', fontSize: '0.84rem' }}>
                                        <strong>Accepted / Authorized By:</strong> {row.mergedByName || 'System Administrator'}
                                      </p>
                                      <p style={{ margin: '4px 0', fontSize: '0.84rem' }}>
                                        <strong>Similarity Match:</strong> {row.similarityScore != null ? `${Math.round(row.similarityScore)}%` : 'Manual Consolidation'}
                                      </p>
                                      <p style={{ margin: '4px 0', fontSize: '0.84rem' }}>
                                        <strong>Pre-Merge Status & SLA:</strong> {row.originalStatus || row.status} • {row.originalSlaStatus ? `Frozen (${row.originalSlaStatus.replace(/_/g, ' ')})` : 'Frozen on merge'}
                                      </p>
                                      <p style={{ margin: '4px 0', fontSize: '0.84rem' }}>
                                        <strong>Merge Acceptance Reason:</strong> {row.mergeReason || 'Duplicate consolidated into primary incident.'}
                                      </p>
                                    </div>

                                    <div className={styles.expandedAuditCard}>
                                      <span className={styles.expandedAuditLabel}>Original Ticket Ownership</span>
                                      <p style={{ margin: '4px 0', fontSize: '0.84rem' }}>
                                        <strong>Tenant:</strong> {row.tenantName || 'N/A'}
                                      </p>
                                      <p style={{ margin: '4px 0', fontSize: '0.84rem' }}>
                                        <strong>Original Department:</strong> {row.departmentName || 'Unassigned'}
                                      </p>
                                      <p style={{ margin: '4px 0', fontSize: '0.84rem' }}>
                                        <strong>Original Assigned Staff:</strong> {row.assignedToName || 'Unassigned'}
                                      </p>
                                    </div>
                                  </div>

                                  <div className={styles.expandedFooterActions}>
                                    <Link to={getTicketDetailPath(row.id)} className={styles.btnPrimary} style={{ height: 34, fontSize: '0.82rem' }}>
                                      <span>Manage Merged Ticket</span>
                                      <ArrowTopRightOnSquareIcon style={{ width: 14, height: 14 }} />
                                    </Link>
                                    <Link to={getTicketDetailPath(row.primaryId)} className={styles.btnSecondary} style={{ height: 34, fontSize: '0.82rem' }}>
                                      <span>Manage Primary Target Ticket</span>
                                      <ArrowTopRightOnSquareIcon style={{ width: 14, height: 14 }} />
                                    </Link>
                                    <button
                                      type="button"
                                      className={styles.btnSecondary}
                                      style={{ height: 34, fontSize: '0.82rem' }}
                                      onClick={() => setExpandedTicketId(null)}
                                    >
                                      Close Details
                                    </button>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Navigation Buttons At the Bottom of Merged Ledger Table */}
              {totalLedgerPages > 1 && (
                <div className={styles.paginationBottomBar}>
                  <span className={styles.pageNumberIndicator}>
                    Page {ledgerPage} of {totalLedgerPages}
                  </span>
                  <div className={styles.paginationControls}>
                    <button
                      type="button"
                      className={styles.pageBtn}
                      onClick={() => {
                        setLedgerPage(1);
                        setExpandedTicketId(null);
                      }}
                      disabled={ledgerPage <= 1}
                      title="First page"
                    >
                      <ChevronDoubleLeftIcon style={{ width: 14, height: 14 }} />
                    </button>
                    <button
                      type="button"
                      className={styles.pageBtn}
                      onClick={() => {
                        setLedgerPage((p) => Math.max(1, p - 1));
                        setExpandedTicketId(null);
                      }}
                      disabled={ledgerPage <= 1}
                      title="Previous page"
                    >
                      <ChevronLeftIcon style={{ width: 14, height: 14 }} />
                      <span>Prev</span>
                    </button>

                    {getPageNumbers(ledgerPage, totalLedgerPages).map((p, idx) =>
                      p === '...' ? (
                        <span key={`led-ellipsis-${idx}`} className={styles.pageEllipsis}>
                          ...
                        </span>
                      ) : (
                        <button
                          key={`led-page-${p}`}
                          type="button"
                          className={`${styles.pageBtn} ${ledgerPage === p ? styles.pageBtnActive : ''}`}
                          onClick={() => {
                            setLedgerPage(Number(p));
                            setExpandedTicketId(null);
                          }}
                        >
                          {p}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      className={styles.pageBtn}
                      onClick={() => {
                        setLedgerPage((p) => Math.min(totalLedgerPages, p + 1));
                        setExpandedTicketId(null);
                      }}
                      disabled={ledgerPage >= totalLedgerPages}
                      title="Next page"
                    >
                      <span>Next</span>
                      <ChevronRightIcon style={{ width: 14, height: 14 }} />
                    </button>
                    <button
                      type="button"
                      className={styles.pageBtn}
                      onClick={() => {
                        setLedgerPage(totalLedgerPages);
                        setExpandedTicketId(null);
                      }}
                      disabled={ledgerPage >= totalLedgerPages}
                      title="Last page"
                    >
                      <ChevronDoubleRightIcon style={{ width: 14, height: 14 }} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          </div>
        </div>
      )}

      {/* ── Modals ── */}
      {mergeModalOpen && targetTicketForMerge && (
        <MergeTicketsModal
          open={mergeModalOpen}
          onClose={() => setMergeModalOpen(false)}
          initialTargetTicket={targetTicketForMerge}
          onMergedSuccess={handleMergeSuccess}
          preselectedSources={preselectedSources}
        />
      )}

      {scanModalOpen && (
        <DuplicateDetectionModal
          open={scanModalOpen}
          onClose={() => setScanModalOpen(false)}
          departmentId={user?.role === 'manager' ? user?.departments?.[0]?.id : undefined}
          onMergedSuccess={handleMergeSuccess}
        />
      )}
    </div>
  );
};

function cardTopRowStyle(_score: number): string {
  return styles.cardTopRow;
}
