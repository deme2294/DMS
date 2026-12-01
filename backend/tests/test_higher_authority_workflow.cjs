const mysql = require('../node_modules/mysql2/promise');
const dotenv = require('../node_modules/dotenv');
const path = require('path');
const assert = require('assert');

dotenv.config({ path: path.join(__dirname, '../.env') });

let pool;

async function loadModules() {
  const { default: dbPool } = await import('../config/db.js');
  pool = dbPool;
  const operationalService = await import('../services/operationalEscalationService.js');
  const ticketService = await import('../services/ticketService.js');
  const ticketRepo = await import('../repository/ticketRepository.js');
  const notificationRepo = await import('../repository/notificationRepository.js');
  return { pool, operationalService, ticketService, ticketRepo, notificationRepo };
}

let passed = 0;
let failed = 0;

function report(testName, ok, err = null) {
  if (ok) {
    console.log(`  ✓ [PASS] ${testName}`);
    passed++;
  } else {
    console.error(`  ✗ [FAIL] ${testName}:`, err?.message || err);
    failed++;
  }
}

async function runTests() {
  console.log('\n======================================================');
  console.log(' RUNNING END-TO-END HIGHER AUTHORITY WORKFLOW TEST');
  console.log('======================================================\n');

  const { operationalService, ticketService, ticketRepo } = await loadModules();

  const adminUser = { id: '1001', role: 'admin', first_name: 'Admin', last_name: 'User' };
  const ceoUser = { id: '1002', role: 'ceo', first_name: 'CEO', last_name: 'Director' };
  const managerUser = { id: '1008', role: 'manager', first_name: 'IT', last_name: 'Manager' };
  const staffUser = { id: '1009', role: 'staff', first_name: 'Yesuf', last_name: 'Staff' };
  const collaboratorStaff = { id: '1006', role: 'staff', first_name: 'Alemayehu', last_name: 'Staff' };
  const tenantUser = { id: '1005', role: 'tenant', tenant_id: '3001', first_name: 'Diribe', last_name: 'Tenant' };

  async function createTicket(routingType = 'general', overrides = {}) {
    const id = 'wf-test-' + Math.random().toString(36).substring(2, 9);
    const ref = 'HD-WF-' + Math.floor(10000 + Math.random() * 90000);
    const trk = 'TRK-WF-' + Math.random().toString(36).substring(2, 6).toUpperCase();

    const data = {
      id,
      reference_number: ref,
      track_number: trk,
      tenant_id: '3001',
      created_by: '1005',
      department_id: '2002', // IT Support
      assigned_to: '1009',   // staff
      title: 'Workflow Test Ticket ' + id,
      description: 'Testing escalation to higher authority workflow',
      priority: 'high',
      category: 'Hardware',
      routing_type: routingType,
      status: 'assigned',
      sla_status: 'within_target',
      operational_escalation_status: 'none',
      is_escalated: 0,
      escalation_sla_breached: 0,
      is_overdue: 0,
      response_due_date: new Date(Date.now() + 3600000),
      escalation_due_date: new Date(Date.now() + 7200000),
      due_date: new Date(Date.now() + 14400000),
      ...overrides,
    };

    await pool.query(
      `INSERT INTO tickets
        (id, reference_number, track_number, tenant_id, created_by, department_id, assigned_to,
         title, description, priority, category, routing_type, status, sla_status, operational_escalation_status,
         is_escalated, escalation_sla_breached, is_overdue, response_due_date, escalation_due_date, due_date, created_at, updated_at)
       VALUES
        (:id, :reference_number, :track_number, :tenant_id, :created_by, :department_id, :assigned_to,
         :title, :description, :priority, :category, :routing_type, :status, :sla_status, :operational_escalation_status,
         :is_escalated, :escalation_sla_breached, :is_overdue, :response_due_date, :escalation_due_date, :due_date, NOW(), NOW())`,
      data
    );

    return id;
  }

  // --- STAGE 1: Staff Escalation to Department Manager ---
  let tId1, esc1;
  try {
    tId1 = await createTicket('general');
    esc1 = await operationalService.requestOperationalEscalation(
      staffUser,
      tId1,
      {
        escalationReason: 'Complex Network Defect',
        problemDescription: 'Switch packet drop occurring on core switch VLAN 50',
        actionsAttempted: 'Rebooted access switch and replaced patch cables',
        assistanceRequired: 'Department manager review and additional network specialist',
        destination: 'manager',
      }
    );

    const t = await ticketRepo.findById(tId1);
    assert.strictEqual(t.status, 'escalated');
    assert.strictEqual(t.operational_escalation_status, 'pending_manager');
    assert.strictEqual(esc1.destination, 'manager');
    assert.strictEqual(esc1.status, 'pending_manager');
    report('Stage 1: Staff assigned escalates to Department Manager', true);
  } catch (err) {
    report('Stage 1: Staff assigned escalates to Department Manager', false, err);
  }

  // --- STAGE 2: Department Manager collaborates with additional staff ---
  try {
    await operationalService.reviewByManager(
      managerUser,
      tId1,
      esc1.id,
      {
        decision: 'collaborate',
        notes: 'Assigned specialist Alemayehu to collaborate on VLAN debugging',
        collaboratorIds: ['1006'],
      }
    );

    const t = await ticketRepo.findById(tId1);
    assert.strictEqual(t.status, 'in_progress');
    assert.strictEqual(t.operational_escalation_status, 'collaborative');
    report('Stage 2: Department Manager adds staff collaborator to solve ticket', true);
  } catch (err) {
    report('Stage 2: Department Manager adds staff collaborator to solve ticket', false, err);
  }

  // --- STAGE 3A: Solved at department level with DIRECT routing category ---
  try {
    const tDirectId = await createTicket('direct', { status: 'in_progress', operational_escalation_status: 'collaborative' });
    await ticketService.approveResolution(managerUser, tDirectId, 'Resolved by department team');

    const t = await ticketRepo.findById(tDirectId);
    assert.strictEqual(t.status, 'waiting_tenant', 'Direct routing ticket should bypass Admin pending_approval and directly reach tenant');
    assert.strictEqual(t.tenant_confirmation_status, 'pending');

    // Tenant confirms
    await ticketService.approveResolution(tenantUser, tDirectId, 'Everything is working perfectly', {}, { rating: 5, feedback: 'Great service' });
    const closedTicket = await ticketRepo.findById(tDirectId);
    assert.strictEqual(closedTicket.status, 'closed');
    report('Stage 3A: Direct routing ticket resolution directly reaches tenant and tenant confirms', true);
  } catch (err) {
    report('Stage 3A: Direct routing ticket resolution directly reaches tenant and tenant confirms', false, err);
  }

  // --- STAGE 3B: Solved at department level with GENERAL routing category ---
  try {
    const tGeneralId = await createTicket('general', { status: 'in_progress', operational_escalation_status: 'collaborative' });
    await ticketService.approveResolution(managerUser, tGeneralId, 'Resolved by department team');

    let t = await ticketRepo.findById(tGeneralId);
    assert.strictEqual(t.status, 'pending_approval', 'General routing ticket requires Admin verification');

    // Admin verifies
    await ticketService.approveResolution(adminUser, tGeneralId, 'Admin verified department resolution');
    t = await ticketRepo.findById(tGeneralId);
    assert.strictEqual(t.status, 'waiting_tenant', 'After Admin verification, routes to tenant for confirmation');

    // Tenant confirms
    await ticketService.approveResolution(tenantUser, tGeneralId, 'Confirmed fixed by tenant');
    t = await ticketRepo.findById(tGeneralId);
    assert.strictEqual(t.status, 'closed');
    report('Stage 3B: General routing ticket routes to Admin, then to tenant for confirmation', true);
  } catch (err) {
    report('Stage 3B: General routing ticket routes to Admin, then to tenant for confirmation', false, err);
  }

  // --- STAGE 4: Issue cannot be solved at department level -> Manager APPROVES escalation to Higher Level (Admin) ---
  try {
    await operationalService.reviewByManager(
      managerUser,
      tId1,
      esc1.id,
      {
        decision: 'escalate_to_admin',
        notes: 'Department team collaborated but issue is upstream fiber cut exceeding department jurisdiction',
      }
    );

    const t = await ticketRepo.findById(tId1);
    assert.strictEqual(t.status, 'escalated');
    assert.strictEqual(t.operational_escalation_status, 'pending_admin');
    report('Stage 4: Department Manager approves escalation to Higher Level (Admin)', true);
  } catch (err) {
    report('Stage 4: Department Manager approves escalation to Higher Level (Admin)', false, err);
  }

  // --- STAGE 5: Admin reviews & routes to Higher Authority (Executive Officer / CEO) ---
  try {
    await operationalService.reviewByAdmin(
      adminUser,
      tId1,
      esc1.id,
      {
        decision: 'escalate_to_ceo',
        notes: 'Upstream vendor contractual breach requiring Executive Director binding directive',
      }
    );

    const t = await ticketRepo.findById(tId1);
    assert.strictEqual(t.status, 'escalated');
    assert.strictEqual(t.operational_escalation_status, 'pending_ceo');
    report('Stage 5: Admin reviews manager escalation and routes to Higher Authority (CEO)', true);
  } catch (err) {
    report('Stage 5: Admin reviews manager escalation and routes to Higher Authority (CEO)', false, err);
  }

  // --- STAGE 6: CEO Ticket List filters ONLY higher-authority escalations, strictly excluding SLA breaches ---
  try {
    // Create an SLA breached ticket that is NOT an operational escalation to CEO
    const slaBreachTicketId = await createTicket('general', {
      status: 'escalated',
      is_escalated: 1,
      escalation_sla_breached: 1,
      operational_escalation_status: 'none',
    });

    const ceoList = await ticketRepo.findAll({ isCeoEscalatedOnly: true });
    const ceoTicketIds = ceoList.data.map(tk => tk.id);

    assert.ok(ceoTicketIds.includes(tId1), 'CEO queue must contain the operational escalation routed to CEO');
    assert.ok(!ceoTicketIds.includes(slaBreachTicketId), 'CEO queue must strictly EXCLUDE SLA breach escalations');
    report('Stage 6: CEO queue strictly contains higher-authority escalations and excludes SLA breach escalations', true);
  } catch (err) {
    report('Stage 6: CEO queue strictly contains higher-authority escalations and excludes SLA breach escalations', false, err);
  }

  // --- STAGE 7: Executive Officer (CEO) gives End Decision on the ticket ---
  try {
    await operationalService.reviewByCeo(
      ceoUser,
      tId1,
      esc1.id,
      {
        decision: 'ruling',
        notes: 'Executive Directive: Emergency bypass activated; SLA credits authorized; directives issued to Telecom Provider.',
        tenantMessage: 'The Executive Directorate has authorized immediate infrastructure bypass to restore your services.',
        directiveTarget: 'all',
      }
    );

    const t = await ticketRepo.findById(tId1);
    assert.strictEqual(t.operational_escalation_status, 'executive_decided');
    report('Stage 7: Executive Officer (CEO) renders end decision on the incident', true);
  } catch (err) {
    report('Stage 7: Executive Officer (CEO) renders end decision on the incident', false, err);
  }

  // --- STAGE 8: Admin announces the Executive Decision to the Tenant ---
  try {
    await operationalService.announceExecutiveDecision(
      adminUser,
      tId1,
      esc1.id,
      {
        announcementMessage: 'Administration Announcement: Per Executive Directorate ruling, the emergency bypass is in effect. Please verify your connection.',
      }
    );

    const t = await ticketRepo.findById(tId1);
    assert.strictEqual(t.status, 'waiting_tenant');
    assert.strictEqual(t.tenant_confirmation_status, 'pending');
    assert.strictEqual(t.operational_escalation_status, 'resolved');
    report('Stage 8: Admin officially announces executive decision to tenant and routes for confirmation', true);
  } catch (err) {
    report('Stage 8: Admin officially announces executive decision to tenant and routes for confirmation', false, err);
  }

  // --- STAGE 9: Tenant confirms resolution after executive announcement ---
  try {
    await ticketService.approveResolution(
      tenantUser,
      tId1,
      'Tenant verified: Network is fully functional after emergency bypass',
      {},
      { rating: 5, feedback: 'Resolved by highest authority decision' }
    );

    const t = await ticketRepo.findById(tId1);
    assert.strictEqual(t.status, 'closed');
    assert.strictEqual(t.tenant_confirmation_status, 'approved');
    report('Stage 9: Tenant confirms resolution and ticket officially closes', true);
  } catch (err) {
    report('Stage 9: Tenant confirms resolution and ticket officially closes', false, err);
  }

  console.log('\n======================================================');
  console.log(` RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
