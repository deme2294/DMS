import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  SparklesIcon,
  XMarkIcon,
  ArrowPathIcon,
  ArrowsRightLeftIcon,
  BuildingOffice2Icon,
  TagIcon,
  ClockIcon,
  CheckBadgeIcon,
  ShieldCheckIcon,
  GlobeAltIcon,
  DocumentCheckIcon,
} from '@heroicons/react/24/outline';
import type { Ticket, GlobalDuplicateSuggestion } from '../../types/ticket';
import { fetchGlobalDuplicateSuggestions } from '../../api/ticketApi';
import MergeTicketsModal from './MergeTicketsModal';
import styles from './DuplicateDetectionModal.module.css';

interface DuplicateDetectionModalProps {
  open: boolean;
  onClose: () => void;
  departmentId?: string;
  onMergedSuccess?: () => void;
}

export default function DuplicateDetectionModal({
  open,
  onClose,
  departmentId,
  onMergedSuccess,
}: DuplicateDetectionModalProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [suggestions, setSuggestions] = useState<GlobalDuplicateSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterConfidence, setFilterConfidence] = useState<'all' | 'same_tenant' | 'high' | 'medium'>('all');
  const [mergeModalCluster, setMergeModalCluster] = useState<{ target: Ticket; sources: Ticket[] } | null>(null);

  const effectiveDepartmentId = departmentId || (user?.role === 'manager' ? user.departments?.[0]?.id : undefined);

  const loadSuggestions = () => {
    setLoading(true);
    fetchGlobalDuplicateSuggestions(effectiveDepartmentId)
      .then((res) => {
        setSuggestions(res.data?.data || []);
      })
      .catch(() => {
        setSuggestions([]);
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    if (open) {
      loadSuggestions();
    }
  }, [open, effectiveDepartmentId]);

  const filteredSuggestions = useMemo(() => {
    if (filterConfidence === 'all') return suggestions;
    if (filterConfidence === 'same_tenant') {
      return suggestions.filter(
        (s) => s.isSameTenantRepeated || s.isSameTenant || s.pattern === 'same_tenant_repeated' || s.pattern === 'same_tenant'
      );
    }
    return suggestions.filter((s) => s.confidence === filterConfidence);
  }, [suggestions, filterConfidence]);

  if (!open) return null;

  const getClusterTickets = (item: GlobalDuplicateSuggestion): Ticket[] => {
    if (Array.isArray(item.tickets) && item.tickets.length >= 2) {
      return item.tickets;
    }
    const list: Ticket[] = [];
    const seen = new Set<string>();
    for (const c of [item.primaryCandidate || item.ticketA, item.duplicateCandidate || item.ticketB, ...(item.duplicateCandidates || [])]) {
      if (c && c.id && !seen.has(c.id)) {
        seen.add(c.id);
        list.push(c);
      }
    }
    return list;
  };

  const handleCompareAndMerge = (item: GlobalDuplicateSuggestion) => {
    const members = getClusterTickets(item);
    let target = members[0] || item.primaryCandidate || item.ticketA;
    let sources = members.filter((t) => t.id !== target?.id);

    if (user?.role === 'manager' && sources.length > 0) {
      const userDeptIds = (user.departments || []).map((d: any) => String(d.id)).filter(Boolean);
      const targetDept = String(target?.departmentId || (target as any)?.department_id || '');
      if (!targetDept || !userDeptIds.includes(targetDept)) {
        const mgrTicket = sources.find((t) => {
          const d = String(t?.departmentId || (t as any)?.department_id || '');
          return Boolean(d && userDeptIds.includes(d));
        });
        if (mgrTicket) {
          target = mgrTicket;
          sources = members.filter((t) => t.id !== mgrTicket.id);
        }
      }
    }

    if (target) {
      setMergeModalCluster({ target, sources });
    }
  };

  const renderStatusBadge = (status: string) => {
    const s = (status || '').toLowerCase();
    let badgeClass = styles.statusOpen;
    if (s.includes('escalat')) badgeClass = styles.statusEscalated;
    else if (s.includes('progress')) badgeClass = styles.statusProgress;
    else if (s.includes('resolv') || s.includes('closed')) badgeClass = styles.statusResolved;

    return (
      <span className={`${styles.statusPill} ${badgeClass}`}>
        <span className={styles.statusDot} />
        {status.replace(/[._]/g, ' ')}
      </span>
    );
  };

  const renderPriorityBadge = (priority: string) => {
    const p = (priority || '').toLowerCase();
    let pClass = styles.priorityNormal;
    if (p === 'urgent' || p === 'high') pClass = styles.priorityHigh;

    return (
      <span className={`${styles.priorityPill} ${pClass}`}>
        {priority}
      </span>
    );
  };

  const managerDeptName = user?.departments?.[0]?.name;

  return (
    <>
      <div className={styles.modalBackdrop}>
        <div className={styles.modalCard}>
          {/* Header */}
          <div className={styles.modalHeader}>
            <div className={styles.modalHeaderTitleGroup}>
              <div className={styles.modalIconWrap}>
                <SparklesIcon className={styles.modalHeaderIcon} />
              </div>
              <div>
                <div className={styles.headerTagRow}>
                  <h2 className={styles.modalTitle}>Duplicate Ticket Detection Hub</h2>
                  <span className={styles.headerEnginePill}>
                    <span className={styles.headerLiveDot} />
                    Live Engine
                  </span>
                </div>
                <div className={styles.modalSubtitle}>
                  Automated similarity detection engine scans open tickets for duplicate titles, categories, tenants, and timestamps.
                  Merges are never automatic and require explicit authorized confirmation.
                </div>
              </div>
            </div>
            <button type="button" className={styles.modalCloseBtn} onClick={onClose} title="Close window">
              <XMarkIcon style={{ width: 20, height: 20 }} />
            </button>
          </div>

          {/* Filter Bar */}
          <div className={styles.filterBar}>
            <div className={styles.filterTabs}>
              <button
                type="button"
                className={`${styles.filterTabBtn} ${filterConfidence === 'all' ? styles.filterTabBtnActive : ''}`}
                onClick={() => setFilterConfidence('all')}
              >
                All Potential Duplicates <span className={styles.pillCount}>({suggestions.length})</span>
              </button>
              <button
                type="button"
                className={`${styles.filterTabBtn} ${filterConfidence === 'same_tenant' ? styles.filterTabBtnActive : ''}`}
                onClick={() => setFilterConfidence('same_tenant')}
              >
                🔁 Same Tenant Repeated <span className={styles.pillCount}>({suggestions.filter((s) => s.isSameTenantRepeated || s.isSameTenant || s.pattern === 'same_tenant_repeated' || s.pattern === 'same_tenant').length})</span>
              </button>
              <button
                type="button"
                className={`${styles.filterTabBtn} ${filterConfidence === 'high' ? styles.filterTabBtnActive : ''}`}
                onClick={() => setFilterConfidence('high')}
              >
                High Confidence (80%+) <span className={styles.pillCount}>({suggestions.filter((s) => s.confidence === 'high').length})</span>
              </button>
              <button
                type="button"
                className={`${styles.filterTabBtn} ${filterConfidence === 'medium' ? styles.filterTabBtnActive : ''}`}
                onClick={() => setFilterConfidence('medium')}
              >
                Medium Confidence (50–79%) <span className={styles.pillCount}>({suggestions.filter((s) => s.confidence === 'medium').length})</span>
              </button>
            </div>

            <div className={styles.filterActionsRight}>
              <div className={styles.scopeBadge}>
                {user?.role === 'manager' ? (
                  <>
                    <BuildingOffice2Icon style={{ width: 15, height: 15, color: '#3b82f6' }} />
                    <span>Dept: {managerDeptName || 'My Department'}</span>
                  </>
                ) : (
                  <>
                    <GlobeAltIcon style={{ width: 15, height: 15, color: '#3b82f6' }} />
                    <span>Global: All Departments</span>
                  </>
                )}
              </div>

              <button type="button" className={styles.refreshBtn} onClick={loadSuggestions} disabled={loading} title="Re-scan open tickets">
                <ArrowPathIcon style={{ width: 15, height: 15 }} className={loading ? styles.spinAnimation : ''} />
                <span>{loading ? 'Scanning...' : 'Rescan'}</span>
              </button>
            </div>
          </div>

          {/* Body */}
          <div className={styles.modalBody}>
            {loading ? (
              <div className={styles.loadingContainer}>
                <div className={styles.loadingPulseRing}>
                  <ArrowPathIcon className={`${styles.loadingSpinner} ${styles.spinAnimation}`} />
                </div>
                <h3 className={styles.loadingTitle}>Analyzing Ticket Queue...</h3>
                <p className={styles.loadingSubtitle}>
                  Evaluating title semantic similarity, cross-tenant overlap, domain categories, and timeline proximity.
                </p>
              </div>
            ) : filteredSuggestions.length === 0 ? (
              <div className={styles.emptyContainer}>
                <div className={styles.emptyGlowHalo}>
                  <div className={styles.emptyIconRing}>
                    <ShieldCheckIcon className={styles.emptyIcon} />
                  </div>
                </div>

                <div className={styles.emptyStatusPill}>
                  <span className={styles.emptyPulseDot} />
                  Engine Active • Zero Duplicate Collisions Detected
                </div>

                <h3 className={styles.emptyTitle}>All Open Tickets Are Unique</h3>
                <p className={styles.emptySubtitle}>
                  The automated similarity detection engine analyzed active tickets across titles, categories, tenants, and timestamps.
                  Every open ticket currently represents a distinct, isolated issue with independent SLA tracking.
                </p>

                {/* 3-Column Diagnostic Summary Grid */}
                <div className={styles.emptyDiagnosticsGrid}>
                  <div className={styles.diagnosticCard}>
                    <div className={styles.diagnosticIconWrap}>
                      <BuildingOffice2Icon style={{ width: 18, height: 18 }} />
                    </div>
                    <div className={styles.diagnosticContent}>
                      <span className={styles.diagnosticLabel}>Department Scope</span>
                      <strong className={styles.diagnosticValue}>
                        {user?.role === 'manager'
                          ? (managerDeptName || 'Assigned Department')
                          : 'System-Wide (All Departments)'}
                      </strong>
                    </div>
                  </div>

                  <div className={styles.diagnosticCard}>
                    <div className={styles.diagnosticIconWrap}>
                      <SparklesIcon style={{ width: 18, height: 18 }} />
                    </div>
                    <div className={styles.diagnosticContent}>
                      <span className={styles.diagnosticLabel}>Similarity Models</span>
                      <strong className={styles.diagnosticValue}>
                        Levenshtein & Token Clusters
                      </strong>
                    </div>
                  </div>

                  <div className={styles.diagnosticCard}>
                    <div className={styles.diagnosticIconWrap}>
                      <CheckBadgeIcon style={{ width: 18, height: 18 }} />
                    </div>
                    <div className={styles.diagnosticContent}>
                      <span className={styles.diagnosticLabel}>Confidence Filter</span>
                      <strong className={styles.diagnosticValue}>
                        {filterConfidence === 'all'
                          ? 'All Potential Matches (50%+)'
                          : filterConfidence === 'high'
                          ? 'Strict High Confidence (80%+)'
                          : 'Medium Proximity (50–79%)'}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Empty State Call to Actions */}
                <div className={styles.emptyActionsRow}>
                  <button
                    type="button"
                    className={styles.emptyPrimaryBtn}
                    onClick={loadSuggestions}
                    disabled={loading}
                  >
                    <ArrowPathIcon style={{ width: 16, height: 16 }} className={loading ? styles.spinAnimation : ''} />
                    <span>Run Live Rescan</span>
                  </button>

                  <button
                    type="button"
                    className={styles.emptySecondaryBtn}
                    onClick={() => {
                      onClose();
                      navigate('/tickets/duplicate-hub');
                    }}
                  >
                    <DocumentCheckIcon style={{ width: 16, height: 16 }} />
                    <span>Open Merged Tickets Ledger</span>
                  </button>
                </div>
              </div>
            ) : (
              filteredSuggestions.map((item, idx) => {
                const members = getClusterTickets(item);
                const ticketA = members[0] || item.ticketA;
                const ticketB = members[1] || item.ticketB;
                const isMultiCluster = members.length > 2;
                const isCrossTenant = item.isCrossTenant || item.pattern === 'cross_tenant' || item.pattern === 'cross_tenant_time_shifted';
                const isTimeShifted = item.isTimeShifted || item.pattern === 'time_shifted' || item.pattern === 'cross_tenant_time_shifted';

                const renderCandidateCard = (candidate: Ticket, memberIdx: number) => {
                  const isPrimary = memberIdx === 0;
                  return (
                    <div key={candidate.id || memberIdx} className={styles.candidateTicketCard}>
                      <div className={styles.candidateCardHeader}>
                        <span className={isPrimary ? styles.candidateTagPrimary : styles.candidateTagDuplicate}>
                          {isPrimary && <CheckBadgeIcon style={{ width: 14, height: 14 }} />}
                          {isPrimary ? 'Candidate 1 (Target Primary)' : `Candidate ${memberIdx + 1} (Duplicate)`}
                        </span>
                        <span className={styles.ticketRefBadge}>
                          #{candidate.referenceNumber || candidate.id.slice(0, 8)}
                        </span>
                      </div>

                      <h4 className={styles.candidateTitle}>{candidate.title}</h4>

                      <div className={styles.candidateMetaRow}>
                        <div className={styles.metaItem}>
                          <BuildingOffice2Icon style={{ width: 14, height: 14 }} />
                          <span>Tenant:</span>
                          <span className={styles.metaStrong}>{candidate.tenantName || 'N/A'}</span>
                        </div>

                        <div className={styles.metaItem}>
                          <TagIcon style={{ width: 14, height: 14 }} />
                          <span>Cat:</span>
                          <span className={styles.metaStrong}>{candidate.category}</span>
                        </div>

                        {candidate.priority && renderPriorityBadge(candidate.priority)}
                        {candidate.status && renderStatusBadge(candidate.status)}

                        {candidate.createdAt && (
                          <div className={styles.metaItem}>
                            <ClockIcon style={{ width: 14, height: 14 }} />
                            <span>{new Date(candidate.createdAt).toLocaleDateString()}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                };

                return (
                  <div key={item.id || idx} className={styles.suggestionCard}>
                    {/* Top Row: Score Badge, Pattern Tags, Compare & Merge CTA */}
                    <div className={styles.suggestionHeader}>
                      <div className={styles.badgesGroup}>
                        <div className={styles.scoreBadgeWrapper}>
                          <span
                            className={`${styles.suggestionScoreBadge} ${
                              item.score >= 80 ? styles.scoreHigh : item.score >= 50 ? styles.scoreMed : styles.scoreLow
                            }`}
                          >
                            ★ {item.score}% Similarity Match ({item.confidence.toUpperCase()})
                          </span>
                          <div className={styles.scoreBarTrack}>
                            <div
                              className={`${styles.scoreBarFill} ${
                                item.score >= 80 ? styles.scoreBarFillHigh : styles.scoreBarFillMed
                              }`}
                              style={{ width: `${Math.min(100, Math.max(10, item.score))}%` }}
                            />
                          </div>
                        </div>

                        <span className={styles.clusterSizePill}>
                          {members.length} Tickets ({members.length - 1} {members.length - 1 === 1 ? 'Duplicate' : 'Duplicates'})
                        </span>

                        {(item.isSameTenantRepeated || item.pattern === 'same_tenant_repeated' || item.isSameTenant) && (
                          <span className={styles.badgeSameTenant}>
                            🔁 Same Tenant · {ticketA.category || ticketB.category || 'Same Domain'}
                          </span>
                        )}

                        {isCrossTenant && (
                          <span className={styles.badgeCrossTenant}>
                            🏢 Cross-Tenant Incident
                          </span>
                        )}

                        {isTimeShifted && (
                          <span className={styles.badgeTimeShifted}>
                            ⏱️ Time-Shifted Issue
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        className={styles.actionBtn}
                        onClick={() => handleCompareAndMerge(item)}
                      >
                        <ArrowsRightLeftIcon style={{ width: 16, height: 16 }} />
                        <span>Compare & Merge{members.length > 2 ? ` (${members.length - 1})` : ''}</span>
                      </button>
                    </div>

                    {/* Comparison Grid: 2-column for 2 tickets, full-size 2-col cluster grid for >2 tickets */}
                    {isMultiCluster ? (
                      <div className={styles.clusterGrid}>
                        {members.map((m, mIdx) => renderCandidateCard(m, mIdx))}
                      </div>
                    ) : (
                      <div className={styles.comparisonGrid}>
                        {ticketA && renderCandidateCard(ticketA, 0)}
                        <div className={styles.vsDividerCol}>
                          <div className={styles.vsBadge}>VS</div>
                        </div>
                        {ticketB && renderCandidateCard(ticketB, 1)}
                      </div>
                    )}

                    {/* Detection Evidence & Rationale */}
                    {item.reasons && item.reasons.length > 0 && (
                      <div className={styles.reasonsContainer}>
                        <span className={styles.reasonsTitle}>Detection Evidence & Match Criteria:</span>
                        <div className={styles.reasonsRow}>
                          {item.reasons.map((r, rIdx) => (
                            <span key={rIdx} className={styles.reasonChip}>
                              ✓ {r}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className={styles.modalFooter}>
            <div className={styles.footerInfo}>
              <SparklesIcon style={{ width: 16, height: 16, color: '#3b82f6', flexShrink: 0 }} />
              <span>
                Automated similarity detection engine • Explicit authorization required for all merges
              </span>
            </div>
            <button type="button" className={styles.closeBtn} onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>

      {mergeModalCluster && (
        <MergeTicketsModal
          open={Boolean(mergeModalCluster)}
          onClose={() => setMergeModalCluster(null)}
          initialTargetTicket={mergeModalCluster.target}
          preselectedSources={mergeModalCluster.sources}
          onMergedSuccess={() => {
            setMergeModalCluster(null);
            loadSuggestions();
            if (onMergedSuccess) onMergedSuccess();
          }}
        />
      )}
    </>
  );
}
