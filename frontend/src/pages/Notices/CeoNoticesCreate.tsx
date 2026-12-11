import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import PageHeader from '../../components/PageHeader/PageHeader';
import { createNotice } from '../../api/noticeApi';
import { fetchCategories, type TicketCategory } from '../../api/categoryApi';
import { fetchTickets, reviewOperationalEscalationCeo } from '../../api/ticketApi';
import { fetchActiveDepartments } from '../../api/departmentApi';
import { fetchTenants } from '../../api/tenantApi';
import type { Ticket } from '../../types/ticket';
import type { Tenant } from '../../types/tenant';
import {
  TagIcon,
  TicketIcon,
  BoltIcon,
  BuildingOffice2Icon,
  ShieldCheckIcon,
  PaperAirplaneIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { validateExpirationDate, getNowDateTimeString, dateErrorStyles } from '../../utils/dateValidation';
import styles from './CeoNotices.module.css';

type NoticeFormValues = {
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high';
  targetAudience: 'all' | 'admin' | 'manager' | 'staff' | 'tenant' | 'department' | 'ceo';
  departmentId?: string;
  tenantId?: string;
  expiresAt?: string;
};

export default function CeoNoticesCreate() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const urlTicketId = searchParams.get('ticketId');
  const urlCategory = searchParams.get('category');
  const urlAudience = (searchParams.get('targetAudience') as NoticeFormValues['targetAudience']) || null;
  const urlDeptId = searchParams.get('departmentId') || '';
  const urlTenantId = searchParams.get('tenantId') || '';

  const [mode, setMode] = useState<'category' | 'manual'>('category');
  const [allEscalatedTickets, setAllEscalatedTickets] = useState<Ticket[]>([]);
  const [categories, setCategories] = useState<TicketCategory[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<TicketCategory | null>(null);
  const [departments, setDepartments] = useState<{ id: string; name: string; code: string }[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);

  // Tickets associated with the selected category (escalated to higher authority only)
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);

  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);
  const [publishIntent, setPublishIntent] = useState<'draft' | 'published'>('published');

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    setError,
    formState: { errors },
  } = useForm<NoticeFormValues>({
    defaultValues: {
      priority: 'high',
      targetAudience: urlAudience || 'admin',
      departmentId: urlDeptId || '',
      tenantId: urlTenantId || '',
    },
  });

  const currentAudience = watch('targetAudience');

  // Load categories & fetch escalated unresolved tickets
  useEffect(() => {
    let isMounted = true;
    setLoadingInitial(true);

    Promise.all([
      fetchCategories({ status: 'active' }),
      fetchActiveDepartments(),
      fetchTickets({ status: 'escalated', limit: 100 }),
      fetchTenants({ limit: 1000, sortBy: 'organization_name', sortOrder: 'ASC' }).catch(() => ({ data: { data: [] } })),
    ])
      .then(([catRes, deptRes, ticketRes, tenantRes]) => {
        if (!isMounted) return;

        const allCats: TicketCategory[] = Array.isArray(catRes.data?.data) ? catRes.data.data : [];
        const depts = deptRes.data?.data || [];
        setDepartments(depts);
        setTenants(tenantRes.data?.data || []);

        // Filter tickets to ONLY unresolved tickets escalated to Higher Authority
        const rawTickets: Ticket[] = ticketRes.data?.data || [];
        const unresolvedEscalated = rawTickets.filter(
          (t) =>
            (t.isEscalated || (t as any).is_escalated || t.status === 'escalated' || t.status?.startsWith('escalated.')) &&
            !['resolved', 'closed', 'completed'].includes(t.status)
        );
        setAllEscalatedTickets(unresolvedEscalated);

        const matchesCat = (t: Ticket, cat: TicketCategory) => {
          const catName = cat.name.toLowerCase();
          const tCat = (t.category || (t as any).categoryName || '').toLowerCase();
          const tCatId = (t as any).categoryId;
          return tCat === catName || tCatId === cat.id;
        };

        // Filter categories: ONLY categories that have tickets escalated to higher authority
        const escalatedCats = allCats.filter((cat) =>
          unresolvedEscalated.some((t) => matchesCat(t, cat))
        );

        setCategories(escalatedCats);

        // Determine initial category to select
        let initialCat: TicketCategory | null = null;
        if (urlCategory) {
          initialCat =
            escalatedCats.find(
              (c) => c.name.toLowerCase() === urlCategory.toLowerCase() || c.id === urlCategory
            ) || null;
        }

        let initialTkt: Ticket | null = null;
        if (urlTicketId) {
          const cleanId = urlTicketId.toLowerCase();
          initialTkt =
            unresolvedEscalated.find(
              (t) =>
                t.id.toLowerCase() === cleanId ||
                (t.referenceNumber && t.referenceNumber.toLowerCase() === cleanId) ||
                (t.ticketNum && String(t.ticketNum).toLowerCase() === cleanId) ||
                (t.trackNumber && t.trackNumber.toLowerCase() === cleanId)
            ) || null;

          if (initialTkt && !initialCat) {
            initialCat = escalatedCats.find((c) => matchesCat(initialTkt!, c)) || null;
          }
        }

        if (!initialCat && escalatedCats.length > 0) {
          initialCat = escalatedCats[0];
        }

        if (initialCat) {
          setSelectedCategory(initialCat);
          if (urlAudience) {
            setValue('targetAudience', urlAudience);
            if (urlDeptId) setValue('departmentId', urlDeptId);
            else if (urlAudience === 'manager' && (initialTkt?.departmentId || initialCat.departmentId)) {
              setValue('departmentId', initialTkt?.departmentId || initialCat.departmentId || '');
            }
          } else {
            const isDirect = initialCat.routingType === 'direct';
            if (isDirect && initialCat.departmentId) {
              setValue('targetAudience', 'manager');
              setValue('departmentId', initialCat.departmentId);
            } else {
              setValue('targetAudience', 'admin');
              setValue('departmentId', '');
            }
          }

          const catTickets = unresolvedEscalated.filter((t) => matchesCat(t, initialCat!));
          setTickets(catTickets);

          if (initialTkt) {
            handleSelectTicket(initialTkt, initialCat, urlAudience || undefined);
          }
        }
      })
      .catch((err) => console.error('Failed to load initial data:', err))
      .finally(() => {
        if (isMounted) setLoadingInitial(false);
      });

    return () => {
      isMounted = false;
    };
  }, [urlTicketId, urlCategory]);

  // When a category is chosen, calculate routing and load relevant tickets
  const handleCategoryChange = (category: TicketCategory) => {
    setSelectedCategory(category);
    setSelectedTicket(null);

    // Automated Routing Rule based on category routingType:
    // 1. If routingType is 'direct' -> routes to the department's Manager
    // 2. If routingType is 'general' -> routes to Admin
    const isDirect = category.routingType === 'direct';
    if (isDirect && category.departmentId) {
      setValue('targetAudience', 'manager');
      setValue('departmentId', category.departmentId);
    } else {
      setValue('targetAudience', 'admin');
      setValue('departmentId', '');
    }

    // Filter tickets to ONLY escalated tickets in this category
    const catTickets = allEscalatedTickets.filter(
      (t) =>
        (t.category && t.category.toLowerCase() === category.name.toLowerCase()) ||
        ((t as any).categoryId && (t as any).categoryId === category.id) ||
        ((t as any).categoryName && (t as any).categoryName.toLowerCase() === category.name.toLowerCase())
    );
    setTickets(catTickets);
  };

  // Prefill title & description from selected ticket tailored to target audience
  const handleSelectTicket = (
    t: Ticket,
    cat = selectedCategory,
    explicitAudience?: NoticeFormValues['targetAudience']
  ) => {
    if (selectedTicket?.id === t.id && !explicitAudience) {
      setSelectedTicket(null);
      return;
    }
    setSelectedTicket(t);

    const refNum = t.referenceNumber || t.id.slice(0, 8);
    const audienceToUse = explicitAudience || watch('targetAudience') || 'admin';

    const escalationReason =
      t.operational_escalation_reason ||
      (t as any).escalationReason ||
      'Incident escalated to Higher Authority for executive review & binding directive.';

    if (audienceToUse === 'tenant') {
      setValue('title', `Executive Notice to Tenant: Escalated Incident #${refNum} - ${t.title}`);
      const tenantTemplate = [
        `EXECUTIVE NOTICE — DIRECT CLIENT ASSURANCE`,
        `===========================================`,
        `Incident Reference: #${refNum}`,
        `Title: ${t.title}`,
        `Client / Organization: ${t.tenantName || 'Tenant'}`,
        `Executive Review Status: ESCALATED TO HIGHER AUTHORITY`,
        ``,
        `DEAR VALUED TENANT,`,
        `Your incident has been escalated to Executive Authority due to complexity exceeding standard resolution channels.`,
        ``,
        `CURRENT STATUS & ACTIONS TAKEN:`,
        `The Executive Directorate has personally reviewed Incident #${refNum} ("${t.title}"). Specific operational directives have been dispatched to ensure priority handling.`,
        ``,
        `RESOLUTION TIMELINE & COMMITMENT:`,
        `1. High-level resources have been dedicated to resolving your reported difficulty.`,
        `2. Technical leadership has been instructed to expedite resolution within target SLA parameters.`,
        `3. You will receive direct updates as milestones are reached.`,
        ``,
        `For further assistance, this notice remains linked directly to your incident tracking record.`,
      ]
        .filter(Boolean)
        .join('\n');
      setValue('description', tenantTemplate);
      return;
    }

    if (audienceToUse === 'manager') {
      setValue('title', `Executive Technical Directive to Manager: #${refNum} - ${t.title}`);
      const managerTemplate = [
        `EXECUTIVE OPERATIONAL DIRECTIVE — DEPARTMENT MANAGER`,
        `====================================================`,
        `Incident Reference: #${refNum}`,
        `Title: ${t.title}`,
        `Target Department: ${cat?.departmentName || t.departmentName || 'Assigned Department'}`,
        `Urgency Level: ${(t.priority || 'high').toUpperCase()}`,
        ``,
        `ESCALATION CONTEXT:`,
        `"${escalationReason}"`,
        ``,
        `EXECUTIVE RESOLUTION DIRECTIVE (HOW TO FIX):`,
        `1. Department leadership is instructed to immediately coordinate qualified senior technical staff to diagnose the root cause.`,
        `2. Apply the necessary technical fixes, bypass temporary blocks, and ensure complete service restoration.`,
        `3. Report resolution completion and post technical summary to the ticket audit trail without delay.`,
      ]
        .filter(Boolean)
        .join('\n');
      setValue('description', managerTemplate);
      return;
    }

    // Default: Central Administration (Admin)
    setValue('title', `Executive Directive to Admin: Escalated Incident #${refNum} - ${t.title}`);
    const adminTemplate = [
      `EXECUTIVE ACTION DIRECTIVE — CENTRAL ADMINISTRATION`,
      `===================================================`,
      `Incident Reference: #${refNum}`,
      `Title: ${t.title}`,
      `Category: ${cat?.name || t.category} [${(cat?.routingType || 'GENERAL').toUpperCase()} ROUTING]`,
      `Targeted Authority: Central System Administration (Admin)`,
      `Urgency Level: ${(t.priority || 'high').toUpperCase()} | Lifecycle: ${t.status?.toUpperCase()}`,
      t.tenantName ? `Tenant / Client: ${t.tenantName}` : '',
      t.departmentName ? `Assigned Department: ${t.departmentName}` : '',
      ``,
      `ESCALATION REASON & BOTTLENECK:`,
      `"${escalationReason}"`,
      ``,
      `EXECUTIVE DIRECTIVE & MANDATE (WHAT SHOULD BE DONE):`,
      `The Executive Directorate has reviewed the escalation context for Incident #${refNum}.`,
      `1. Central Administration must oversee the cross-functional resolution of this escalated bottleneck immediately.`,
      `2. Authorize necessary system privileges, inter-departmental transfers, or vendor coordination if required.`,
      `3. Maintain direct tenant communication and audit-trail logging until full resolution is validated.`,
    ]
      .filter(Boolean)
      .join('\n');
    setValue('description', adminTemplate);
  };

  const onSubmit = async (values: NoticeFormValues) => {
    setSaving(true);
    setServerError('');
    try {
      let finalAudience = values.targetAudience;
      let finalDeptId = values.departmentId || null;

      // Only auto-override if no explicit audience parameter was passed and in category mode
      if (mode === 'category' && selectedCategory && !urlAudience) {
        if (values.targetAudience === 'tenant') {
          finalAudience = 'tenant';
        } else if (values.targetAudience === 'manager' || selectedCategory.routingType === 'direct') {
          finalAudience = 'manager';
          finalDeptId = values.departmentId || selectedCategory.departmentId || null;
        } else {
          finalAudience = 'admin';
          finalDeptId = null;
        }
      }

      const payload: Record<string, unknown> = {
        title: values.title.trim(),
        description: values.description.trim(),
        priority: values.priority,
        status: publishIntent,
        targetAudience: finalAudience,
        departmentId: finalDeptId,
        tenantId: finalAudience === 'tenant' ? (values.tenantId || null) : null,
      };

      if (values.expiresAt) {
        const dateCheck = validateExpirationDate(values.expiresAt);
        if (!dateCheck.valid) {
          setError('expiresAt', { type: 'manual', message: dateCheck.message });
          setSaving(false);
          return;
        }
        payload.expiresAt = values.expiresAt.replace('T', ' ') + ':00';
      } else {
        payload.expiresAt = null;
      }

      const createdRes = await createNotice(payload);
      const createdNotice = (createdRes as any)?.data?.data || (createdRes as any)?.data;
      const createdNoticeId = createdNotice?.id;

      // If notice was created in context of an escalated ticket, record executive ruling on ticket
      const ticketToRecord =
        selectedTicket ||
        (urlTicketId
          ? tickets.find(
              (t) =>
                t.id === urlTicketId ||
                String(t.ticketNum) === urlTicketId ||
                t.referenceNumber === urlTicketId
            )
          : null);

      if (ticketToRecord) {
        const activeEsc =
          (ticketToRecord as any).operationalEscalations?.find(
            (e: any) => e.status === 'pending_ceo' || e.destination === 'ceo'
          ) || (ticketToRecord as any).operationalEscalations?.[0];

        if (activeEsc) {
          try {
            await reviewOperationalEscalationCeo(ticketToRecord.id, activeEsc.id, {
              decision:
                finalAudience === 'tenant'
                  ? 'direct_notice_tenant'
                  : finalAudience === 'manager'
                  ? 'directive_manager'
                  : 'directive_admin',
              notes: `[Executive Notice Published #${createdNoticeId || 'N/A'}]: ${values.title.trim()}\n\n${values.description.trim()}`,
              directiveTarget: finalAudience as any,
              tenantMessage: finalAudience === 'tenant' ? values.description.trim() : undefined,
              noticeId: createdNoticeId ? String(createdNoticeId) : undefined,
            });
          } catch (escErr) {
            console.warn('Could not record executive ruling on ticket escalation:', escErr);
          }
        }
      }

      navigate('/ceo/notices', {
        state: {
          noticeCreated: true,
          title: values.title.trim(),
          status: publishIntent,
          targetAudience: finalAudience,
        },
      });
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      setServerError(e?.response?.data?.message || 'Failed to dispatch executive notice');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.formPage}>
      <PageHeader
        title="Write Executive Notice & Directive"
        description="Dispatch binding operational notices to Admin or Department Managers based on ticket categories and active incidents."
        backTo="/ceo/notices"
      />

      {/* Mode Tabs */}
      <div className={styles.modeTabs}>
        <button
          type="button"
          className={`${styles.modeTab} ${mode === 'category' ? styles.modeTabActive : ''}`}
          onClick={() => setMode('category')}
        >
          <TagIcon style={{ width: 18, height: 18 }} />
          <span>Route by Ticket Category & Incidents</span>
        </button>
        <button
          type="button"
          className={`${styles.modeTab} ${mode === 'manual' ? styles.modeTabActive : ''}`}
          onClick={() => setMode('manual')}
        >
          <BuildingOffice2Icon style={{ width: 18, height: 18 }} />
          <span>Manual Audience Directive</span>
        </button>
      </div>

      <form className={styles.form} onSubmit={handleSubmit(onSubmit)}>
        {serverError && <div className={styles.errorBanner}>{serverError}</div>}

        {/* ── Category & Ticket Selection (Mode: Category) ── */}
        {mode === 'category' ? (
          loadingInitial ? (
            <div style={{ padding: '32px', textAlign: 'center', color: '#64748b', fontSize: '0.9rem' }}>
              Loading escalated incident categories...
            </div>
          ) : categories.length === 0 ? (
            <div className={styles.emptyCategoriesBanner}>
              <ShieldCheckIcon style={{ width: 32, height: 32, color: '#059669', flexShrink: 0 }} />
              <div>
                <h4 style={{ margin: '0 0 6px', fontSize: '0.98rem', fontWeight: 750, color: '#065f46' }}>
                  No Incidents Currently Escalated to Higher Authority
                </h4>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#047857', lineHeight: 1.5 }}>
                  Only ticket categories with unresolved incidents escalated to Higher Authority are shown here. All departmental tickets are currently being managed within standard operational parameters by Admin and Managers.
                </p>
                <p style={{ margin: '10px 0 0', fontSize: '0.82rem', color: '#64748b', lineHeight: 1.45 }}>
                  To dispatch an organizational announcement or executive policy notice without an active escalation, switch to the <strong>Manual Audience Directive</strong> tab above.
                </p>
              </div>
            </div>
          ) : (
            <div>
              <div className={styles.formGroup}>
                <label htmlFor="categorySelector">
                  Select Escalated Incident Category for Automatic Role Routing *
                </label>
                <select
                  id="categorySelector"
                  value={selectedCategory?.id || ''}
                  onChange={(e) => {
                    const cat = categories.find((c) => c.id === e.target.value);
                    if (cat) handleCategoryChange(cat);
                  }}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — [
                      {c.routingType === 'direct'
                        ? `🎯 DIRECT ROUTE ➔ Manager: ${c.departmentName || 'Assigned Dept'}`
                        : '⚡ GENERAL ROUTE ➔ Admin'}
                      ]
                    </option>
                  ))}
                </select>
              </div>

              {/* Live Routing Indicator Banner */}
              {selectedCategory && (
                <div
                  className={`${styles.routingBanner} ${
                    selectedCategory.routingType === 'direct'
                      ? styles.routingBannerDirect
                      : styles.routingBannerGeneral
                  }`}
                >
                  <div className={styles.routingHeader}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {selectedCategory.routingType === 'direct' ? (
                        <span className={`${styles.routingBadge} ${styles.routingBadgeDirect}`}>
                          <CheckCircleIcon style={{ width: 15, height: 15 }} /> Direct Route
                        </span>
                      ) : (
                        <span className={`${styles.routingBadge} ${styles.routingBadgeGeneral}`}>
                          <BoltIcon style={{ width: 15, height: 15 }} /> General Route
                        </span>
                      )}
                      <span className={styles.routingTargetText}>
                        {selectedCategory.routingType === 'direct'
                          ? `Target: Department Manager (${selectedCategory.departmentName || 'Assigned Department'})`
                          : 'Target: Central Administration (Admin)'}
                      </span>
                    </div>
                  </div>
                  <div className={styles.routingSub}>
                    {selectedCategory.routingType === 'direct'
                      ? `Notices under "${selectedCategory.name}" bypass general triage and are dispatched straight to the Department Head of ${selectedCategory.departmentName} for immediate resolution.`
                      : `Notices under "${selectedCategory.name}" are routed directly to System Administrators for organization-wide triage and cross-departmental coordination.`}
                  </div>
                </div>
              )}

              {/* Ticket Browser & Linking */}
              <div className={styles.ticketSection}>
                <div className={styles.ticketSectionTitle}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <TicketIcon style={{ width: 18, height: 18, color: '#2563eb' }} />
                    <span>Escalated Incidents Awaiting Directive ({selectedCategory?.name})</span>
                  </div>
                  {selectedTicket && (
                    <button
                      type="button"
                      className={styles.prefillBtn}
                      onClick={() => handleSelectTicket(selectedTicket)}
                      title="Clear selected ticket"
                    >
                      Clear Ticket Selection
                    </button>
                  )}
                </div>

                {tickets.length === 0 ? (
                  <div
                    style={{
                      padding: '16px',
                      fontSize: '0.85rem',
                      color: '#64748b',
                      background: 'rgba(0,0,0,0.02)',
                      borderRadius: 8,
                      textAlign: 'center',
                    }}
                  >
                    No escalated tickets under {selectedCategory?.name}. You can still dispatch an executive policy directive for this category below.
                  </div>
                ) : (
                  <div className={styles.ticketGrid}>
                    {tickets.map((t) => {
                      const isSelected = selectedTicket?.id === t.id;
                      const ref = t.referenceNumber || t.id.slice(0, 8);
                      const escReason = t.operational_escalation_reason || (t as any).escalationReason;
                      return (
                        <div
                          key={t.id}
                          className={`${styles.ticketCard} ${isSelected ? styles.ticketCardSelected : ''}`}
                          onClick={() => handleSelectTicket(t)}
                          title="Click to base executive directive on this incident"
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span className={styles.ticketRef}>#{ref}</span>
                            <span
                              style={{
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                textTransform: 'uppercase',
                                color: t.priority === 'urgent' || t.priority === 'high' ? '#ef4444' : '#64748b',
                              }}
                            >
                              {t.priority}
                            </span>
                          </div>
                          <div className={styles.ticketSubject}>{t.title}</div>
                          <div className={styles.ticketMetaRow}>
                            <span>Status: {t.status}</span>
                            <span>{t.departmentName || t.tenantName || 'Internal'}</span>
                          </div>
                          {escReason && (
                            <div className={styles.ticketReasonSnippet} title={escReason}>
                              🚨 Reason: {escReason}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )
        ) : (
          /* ── Manual Audience Selection (Mode: Manual) ── */
          <div className={styles.formRow}>
            <div className={styles.formGroup}>
              <label htmlFor="targetAudience">Target Audience *</label>
              <select id="targetAudience" {...register('targetAudience')}>
                <option value="admin">System Administration (Admin)</option>
                <option value="manager">Department Managers (Manager)</option>
                <option value="all">All (Organization-wide Announcement)</option>
                <option value="staff">All Support Staff</option>
                <option value="tenant">All Tenant Organizations</option>
              </select>
            </div>

            {currentAudience === 'manager' && (
              <div className={styles.formGroup}>
                <label htmlFor="departmentId">Filter by Department (Optional / All if empty)</label>
                <select id="departmentId" {...register('departmentId')}>
                  <option value="">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {currentAudience === 'tenant' && (
              <div className={styles.formGroup}>
                <label htmlFor="tenantId">Tenant Organization (All or Specific Tenant)</label>
                <select id="tenantId" {...register('tenantId')}>
                  <option value="">All Tenants (All Registered Organizations)</option>
                  {tenants.map((tenant) => (
                    <option key={tenant.id} value={tenant.id}>
                      {tenant.organizationName}{tenant.status !== 'active' ? ` (${tenant.status})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {/* ── Notice Details ── */}
        <div className={styles.formSection}>
          <div className={styles.formSectionTitle}>Directive Details</div>

          <div className={styles.formGroup}>
            <label htmlFor="title">Notice Title *</label>
            <input
              id="title"
              {...register('title', {
                required: 'Title is required',
                minLength: { value: 3, message: 'Minimum 3 characters' },
              })}
              placeholder="e.g. Executive Directive: High Severity Inflow Resolution"
            />
            {errors.title && <span className={styles.fieldError}>{errors.title.message}</span>}
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="description">Directive Content &amp; Operational Requirements *</label>
            <textarea
              id="description"
              rows={8}
              {...register('description', {
                required: 'Description is required',
                minLength: { value: 20, message: 'Description must be at least 20 characters' },
              })}
              placeholder="Specify clear instructions, deadlines, or escalation directives..."
            />
            {errors.description && (
              <span className={styles.fieldError}>{errors.description.message}</span>
            )}
          </div>
        </div>

        <div className={styles.formSection}>
          <div className={styles.formSectionTitle}>Priority &amp; Schedule</div>

          <div className={styles.formRow}>
            <div className={styles.formGroup}>
              <label htmlFor="priority">Executive Priority Level</label>
              <select id="priority" {...register('priority')}>
                <option value="high">High (Executive Escalation)</option>
                <option value="medium">Medium (Standard Directive)</option>
                <option value="low">Low (Informational / Advisory)</option>
              </select>
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="expiresAt">Expiration Date (Optional)</label>
              <input
                id="expiresAt"
                type="datetime-local"
                min={getNowDateTimeString()}
                style={errors.expiresAt ? dateErrorStyles.inputError : undefined}
                {...register('expiresAt', {
                  validate: (val) => {
                    const res = validateExpirationDate(val);
                    return res.valid || res.message;
                  },
                })}
              />
              {errors.expiresAt && (
                <span className={styles.fieldError} style={dateErrorStyles.messageText}>
                  ⚠️ {errors.expiresAt.message}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Executive Guarantee Hint */}
        <div className={styles.hint}>
          <span className={styles.hintIcon}>👑</span>
          <span>
            Executive notices carry executive-level oversight. Once published, target role recipients
            (Admin or Department Managers) receive real-time dashboard notifications and email alerts.
            Acknowledgements are recorded in the executive governance ledger.
          </span>
        </div>

        {/* Form Actions */}
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() => navigate('/ceo/notices')}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={styles.btnSecondary}
            disabled={saving}
            onClick={() => setPublishIntent('draft')}
          >
            {saving && publishIntent === 'draft' ? 'Saving Draft...' : '📝 Save as Draft'}
          </button>
          <button
            type="submit"
            className={styles.btnPrimary}
            disabled={saving}
            onClick={() => setPublishIntent('published')}
          >
            {saving && publishIntent === 'published' ? (
              'Publishing Directive...'
            ) : (
              <>
                <PaperAirplaneIcon style={{ width: 17, height: 17, display: 'inline', marginRight: 6 }} />
                Publish Directive Now
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
