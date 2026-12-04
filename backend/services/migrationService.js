import pool from '../config/db.js';

export async function runAutoMigrations() {
  console.log('[MIGRATION] Checking database schema...');
  try {
    // 1. Ensure missing tables exist
    await pool.query(`
      CREATE TABLE IF NOT EXISTS notices (
        id CHAR(36) PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        description TEXT,
        image VARCHAR(255),
        attachment VARCHAR(500),
        attachment_name VARCHAR(255),
        priority ENUM('low','medium','high') DEFAULT 'medium',
        status ENUM('draft','published','archived') DEFAULT 'draft',
        target_audience ENUM('all','admin','manager','staff','tenant','department') DEFAULT 'all',
        expires_at DATETIME NULL,
        published_at DATETIME NULL,
        expiry_warned TINYINT(1) NOT NULL DEFAULT 0,
        created_by CHAR(36) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS notice_recipients (
        id CHAR(36) PRIMARY KEY,
        notice_id CHAR(36) NOT NULL,
        user_id CHAR(36) NOT NULL,
        acknowledged_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_notice_user (notice_id, user_id),
        KEY idx_notice_recipients_notice (notice_id),
        KEY idx_notice_recipients_user (user_id)
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS notice_replies (
        id CHAR(36) PRIMARY KEY,
        notice_id CHAR(36) NOT NULL,
        user_id CHAR(36) NOT NULL,
        message TEXT NOT NULL,
        visibility ENUM('all','internal') DEFAULT 'all',
        attachment_path VARCHAR(500) NULL,
        attachment_name VARCHAR(255) NULL,
        attachment_size INT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY idx_notice_replies_notice (notice_id),
        KEY idx_notice_replies_user (user_id)
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS feedback (
        id CHAR(36) PRIMARY KEY,
        tenant_id CHAR(36) NULL,
        subject VARCHAR(200) NOT NULL,
        message TEXT NOT NULL,
        rating INT,
        status ENUM('pending','read','resolved') DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS feedback_replies (
        id CHAR(36) PRIMARY KEY,
        feedback_id CHAR(36) NOT NULL,
        replied_by CHAR(36) NOT NULL,
        message TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS knowledge_base (
        id CHAR(36) PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        content TEXT NOT NULL,
        category VARCHAR(100),
        tags VARCHAR(500),
        attachment VARCHAR(500),
        attachment_name VARCHAR(255),
        status ENUM('draft','published') DEFAULT 'draft',
        author_id CHAR(36) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS office_locations (
        id CHAR(36) PRIMARY KEY,
        user_id CHAR(36) NOT NULL,
        employee_name VARCHAR(150) NOT NULL,
        employee_number VARCHAR(50),
        email VARCHAR(150),
        phone_extension VARCHAR(20),
        office_number VARCHAR(50),
        floor VARCHAR(20),
        building VARCHAR(100),
        building_id CHAR(36) NULL,
        description TEXT,
        map_coordinates VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS ticket_categories (
        id CHAR(36) PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        description VARCHAR(255) NULL,
        department_id CHAR(36) NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'approved',
        routing_type ENUM('general','direct') NOT NULL DEFAULT 'general',
        sla_policy_id CHAR(36) NULL,
        requested_by CHAR(36) NULL,
        reviewed_by CHAR(36) NULL,
        reviewed_at DATETIME NULL,
        review_notes VARCHAR(255) NULL,
        created_by CHAR(36) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_category_name (name)
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS sla_policies (
        id CHAR(36) PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        priority ENUM('low','medium','high','urgent') NOT NULL,
        category_id CHAR(36) NULL,
        response_hours INT NOT NULL DEFAULT 4,
        resolution_hours INT NOT NULL DEFAULT 24,
        escalation_hours INT DEFAULT 0,
        working_hours JSON NULL,
        description VARCHAR(255) NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS ticket_category_requests (
        id CHAR(36) PRIMARY KEY,
        category_id CHAR(36) NOT NULL,
        requested_by CHAR(36) NULL,
        department_id CHAR(36) NULL,
        name VARCHAR(100) NOT NULL,
        description VARCHAR(255) NULL,
        status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
        reviewed_by CHAR(36) NULL,
        reviewed_at DATETIME NULL,
        review_notes VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        KEY idx_tcr_category (category_id),
        KEY idx_tcr_status (status)
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS chat_message_deletions (
        id VARCHAR(36) PRIMARY KEY,
        message_id VARCHAR(36) NOT NULL,
        user_id VARCHAR(36) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_chat_msg_user_del (message_id, user_id),
        KEY idx_cmd_user (user_id),
        KEY idx_cmd_message (message_id)
      )
    `);

    // Helper functions for checking column/index existence
    const columnExists = async (table, column) => {
      const [rows] = await pool.query(
        `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS 
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column]
      );
      return rows[0].cnt > 0;
    };

    const indexExists = async (table, indexName) => {
      const [rows] = await pool.query(
        `SELECT COUNT(*) AS cnt FROM information_schema.STATISTICS 
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
        [table, indexName]
      );
      return rows[0].cnt > 0;
    };

    // 2. Table notices -> column expiry_warned
    if (!(await columnExists('notices', 'expiry_warned'))) {
      await pool.query('ALTER TABLE notices ADD COLUMN expiry_warned TINYINT(1) NOT NULL DEFAULT 0');
      console.log('[MIGRATION] Added column notices.expiry_warned');
    }

    // 2a. Table notices -> Add department_id for department-specific notices
    if (!(await columnExists('notices', 'department_id'))) {
      await pool.query('ALTER TABLE notices ADD COLUMN department_id CHAR(36) NULL AFTER target_audience');
      console.log('[MIGRATION] Added column notices.department_id');
    }

    // 2a.1 Table notices -> Add tenant_id for single-tenant-targeted notices
    if (!(await columnExists('notices', 'tenant_id'))) {
      await pool.query('ALTER TABLE notices ADD COLUMN tenant_id CHAR(36) NULL AFTER department_id');
      console.log('[MIGRATION] Added column notices.tenant_id');
    }

    // 2b. Table notices -> Add assigned_to for manager-to-staff assignments
    if (!(await columnExists('notices', 'assigned_to'))) {
      await pool.query('ALTER TABLE notices ADD COLUMN assigned_to CHAR(36) NULL AFTER department_id');
      console.log('[MIGRATION] Added column notices.assigned_to');
    }

    // 2c. Table notices -> Add assigned_by for tracking who assigned the notice
    if (!(await columnExists('notices', 'assigned_by'))) {
      await pool.query('ALTER TABLE notices ADD COLUMN assigned_by CHAR(36) NULL AFTER assigned_to');
      console.log('[MIGRATION] Added column notices.assigned_by');
    }

    // 2c.1 Table notices -> Expand target_audience to include 'ceo' for escalations and executive routing
    try {
      await pool.query("ALTER TABLE notices MODIFY COLUMN target_audience ENUM('all','admin','manager','staff','tenant','department','ceo') DEFAULT 'all'");
    } catch {
      // ignore if already updated
    }

    // 2d. Table notices -> Add creator_role for tracking who created the notice
    if (!(await columnExists('notices', 'creator_role'))) {
      await pool.query("ALTER TABLE notices ADD COLUMN creator_role ENUM('admin','manager','ceo','staff') NULL AFTER created_by");
      console.log('[MIGRATION] Added column notices.creator_role');
    } else {
      try {
        await pool.query("ALTER TABLE notices MODIFY COLUMN creator_role ENUM('admin','manager','ceo','staff') NULL");
      } catch {
        // ignore if already modified
      }
    }

    // 2e. Table notices -> Add published_at for recording the exact publication timestamp
    if (!(await columnExists('notices', 'published_at'))) {
      await pool.query('ALTER TABLE notices ADD COLUMN published_at DATETIME NULL AFTER expires_at');
      console.log('[MIGRATION] Added column notices.published_at');
      await pool.query("UPDATE notices SET published_at = created_at WHERE status = 'published' AND published_at IS NULL");
      console.log('[MIGRATION] Backfilled published_at for existing published notices');
    }

    // 3. Table tickets -> add tenant confirmation and escalation columns
    try {
      const [statusCol] = await pool.query(
        "SELECT DATA_TYPE, CHARACTER_MAXIMUM_LENGTH FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tickets' AND COLUMN_NAME = 'status'"
      );
      if (statusCol.length > 0 && statusCol[0].DATA_TYPE !== 'varchar') {
        await pool.query("ALTER TABLE tickets MODIFY COLUMN status VARCHAR(50) NOT NULL DEFAULT 'open'");
        console.log('[MIGRATION] Modified tickets.status to VARCHAR(50)');
      }
    } catch (err) {
      console.warn('[MIGRATION] Notice checking tickets.status column:', err.message);
    }
    if (!(await columnExists('tickets', 'tenant_confirmation_status'))) {
      await pool.query(`ALTER TABLE tickets ADD COLUMN tenant_confirmation_status ENUM('not_required','pending','approved','rejected') NOT NULL DEFAULT 'not_required'`);
      console.log('[MIGRATION] Added column tickets.tenant_confirmation_status');
    }

    if (!(await columnExists('tickets', 'is_escalated'))) {
      await pool.query(`ALTER TABLE tickets ADD COLUMN is_escalated TINYINT(1) NOT NULL DEFAULT 0`);
      console.log('[MIGRATION] Added column tickets.is_escalated');
    }

    if (!(await columnExists('tickets', 'approved_by'))) {
      await pool.query(`ALTER TABLE tickets ADD COLUMN approved_by CHAR(36) NULL`);
      console.log('[MIGRATION] Added column tickets.approved_by');
    }

    if (!(await columnExists('tickets', 'reopened_by'))) {
      await pool.query(`ALTER TABLE tickets ADD COLUMN reopened_by CHAR(36) NULL`);
      console.log('[MIGRATION] Added column tickets.reopened_by');
    }

    if (!(await columnExists('tickets', 'reopen_reason'))) {
      await pool.query(`ALTER TABLE tickets ADD COLUMN reopen_reason TEXT NULL`);
      console.log('[MIGRATION] Added column tickets.reopen_reason');
    }

    if (!(await columnExists('tickets', 'reopen_requested_at'))) {
      await pool.query(`ALTER TABLE tickets ADD COLUMN reopen_requested_at DATETIME NULL`);
      console.log('[MIGRATION] Added column tickets.reopen_requested_at');
    }

    if (!(await columnExists('tickets', 'reopen_requested_by'))) {
      await pool.query(`ALTER TABLE tickets ADD COLUMN reopen_requested_by CHAR(36) NULL`);
      console.log('[MIGRATION] Added column tickets.reopen_requested_by');
    }

    if (!(await columnExists('tickets', 'reopen_request_reason'))) {
      await pool.query(`ALTER TABLE tickets ADD COLUMN reopen_request_reason TEXT NULL`);
      console.log('[MIGRATION] Added column tickets.reopen_request_reason');
    }

    if (!(await columnExists('tickets', 'reopen_status'))) {
      await pool.query(`ALTER TABLE tickets ADD COLUMN reopen_status ENUM('none','requested','approved','rejected') NOT NULL DEFAULT 'none'`);
      console.log('[MIGRATION] Added column tickets.reopen_status');
    }

    if (!(await columnExists('tickets', 'first_response_at'))) {
      await pool.query(`ALTER TABLE tickets ADD COLUMN first_response_at DATETIME NULL`);
      console.log('[MIGRATION] Added column tickets.first_response_at');
      await pool.query(`
        UPDATE tickets t
        JOIN (
          SELECT tr.ticket_id, MIN(tr.created_at) AS first_reply_at
          FROM ticket_replies tr
          JOIN tickets tk ON tk.id = tr.ticket_id
          WHERE tr.is_internal = 0 AND tr.user_id != tk.created_by
          GROUP BY tr.ticket_id
        ) tr ON tr.ticket_id = t.id
        SET t.first_response_at = tr.first_reply_at
        WHERE t.first_response_at IS NULL
      `).catch(() => {});
    }

    if (!(await columnExists('ticket_attachments', 'comment'))) {
      await pool.query(`ALTER TABLE ticket_attachments ADD COLUMN comment TEXT NULL AFTER uploaded_by`);
      console.log('[MIGRATION] Added column ticket_attachments.comment');
    }

    // 3a. Table tickets -> migrate old statuses to new primary statuses
    const [oldStatusRows] = await pool.query(`SELECT id, status FROM tickets WHERE status IN ('accepted','completed','approved','rejected','escalated')`);
    for (const row of oldStatusRows) {
      let newStatus = row.status;
      if (row.status === 'accepted') newStatus = 'in_progress';
      else if (row.status === 'completed') newStatus = 'resolved';
      else if (row.status === 'approved') {
        newStatus = 'closed';
        await pool.query(`UPDATE tickets SET status = :newStatus, tenant_confirmation_status = 'approved', approved_at = COALESCE(approved_at, NOW()) WHERE id = :id`, { newStatus, id: row.id });
        continue;
      }
      else if (row.status === 'rejected') {
        newStatus = 'reopened';
        await pool.query(`UPDATE tickets SET status = :newStatus, tenant_confirmation_status = 'rejected', reopened_at = COALESCE(reopened_at, NOW()) WHERE id = :id`, { newStatus, id: row.id });
        continue;
      }
      else if (row.status === 'escalated') {
        await pool.query(`UPDATE tickets SET is_escalated = 1, escalated_at = COALESCE(escalated_at, NOW()) WHERE id = :id`, { id: row.id });
        continue;
      }
      await pool.query(`UPDATE tickets SET status = :newStatus WHERE id = :id`, { newStatus, id: row.id });
    }
    if (oldStatusRows.length) {
      console.log(`[MIGRATION] Migrated ${oldStatusRows.length} tickets from old statuses to new primary statuses`);
    }
    if (!(await columnExists('tickets', 'response_due_date'))) {
      await pool.query('ALTER TABLE tickets ADD COLUMN response_due_date DATETIME NULL');
      console.log('[MIGRATION] Added column tickets.response_due_date');
    }
    if (!(await columnExists('tickets', 'escalation_due_date'))) {
      await pool.query('ALTER TABLE tickets ADD COLUMN escalation_due_date DATETIME NULL');
      console.log('[MIGRATION] Added column tickets.escalation_due_date');
    }
    if (!(await columnExists('tickets', 'response_sla_breached'))) {
      await pool.query('ALTER TABLE tickets ADD COLUMN response_sla_breached TINYINT(1) DEFAULT 0');
      console.log('[MIGRATION] Added column tickets.response_sla_breached');
    }
    if (!(await columnExists('tickets', 'escalation_sla_breached'))) {
      await pool.query('ALTER TABLE tickets ADD COLUMN escalation_sla_breached TINYINT(1) DEFAULT 0');
      console.log('[MIGRATION] Added column tickets.escalation_sla_breached');
    }
    if (!(await columnExists('tickets', 'sla_achieved'))) {
      await pool.query('ALTER TABLE tickets ADD COLUMN sla_achieved TINYINT(1) DEFAULT 0');
      console.log('[MIGRATION] Added column tickets.sla_achieved');
    }
    if (!(await columnExists('tickets', 'is_overdue'))) {
      await pool.query('ALTER TABLE tickets ADD COLUMN is_overdue TINYINT(1) DEFAULT 0');
      console.log('[MIGRATION] Added column tickets.is_overdue');
    }
    if (!(await columnExists('tickets', 'last_sla_warning_at'))) {
      await pool.query('ALTER TABLE tickets ADD COLUMN last_sla_warning_at DATETIME NULL');
      console.log('[MIGRATION] Added column tickets.last_sla_warning_at');
    }

    // 3a. Table tickets -> routing_type (general = admin routes; direct = auto-routed to department at creation)
    if (!(await columnExists('tickets', 'routing_type'))) {
      await pool.query(`ALTER TABLE tickets ADD COLUMN routing_type ENUM('general','direct') NOT NULL DEFAULT 'general' AFTER auto_department_id`);
      console.log('[MIGRATION] Added column tickets.routing_type');
      // Backfill from the category so historical tickets reflect their creation routing
      await pool.query(
        `UPDATE tickets t
         LEFT JOIN ticket_categories tc ON tc.name = t.category
         SET t.routing_type = tc.routing_type
         WHERE tc.routing_type IS NOT NULL`
      );
      console.log('[MIGRATION] Backfilled tickets.routing_type from ticket_categories');
    }

    // Ticket indexes
    if (!(await indexExists('tickets', 'idx_ticket_response_due'))) {
      await pool.query('ALTER TABLE tickets ADD INDEX idx_ticket_response_due (response_due_date)');
    }
    if (!(await indexExists('tickets', 'idx_ticket_escalation_due'))) {
      await pool.query('ALTER TABLE tickets ADD INDEX idx_ticket_escalation_due (escalation_due_date)');
    }
    if (!(await indexExists('tickets', 'idx_ticket_is_overdue'))) {
      await pool.query('ALTER TABLE tickets ADD INDEX idx_ticket_is_overdue (is_overdue)');
    }
    if (!(await indexExists('tickets', 'idx_ticket_last_sla_warning'))) {
      await pool.query('ALTER TABLE tickets ADD INDEX idx_ticket_last_sla_warning (last_sla_warning_at)');
    }

    // 4. Table notifications -> notice_id & type enum
    if (!(await columnExists('notifications', 'notice_id'))) {
      await pool.query('ALTER TABLE notifications ADD COLUMN notice_id CHAR(36) NULL');
      console.log('[MIGRATION] Added column notifications.notice_id');
    }

    if (!(await columnExists('notifications', 'room_id'))) {
      await pool.query('ALTER TABLE notifications ADD COLUMN room_id CHAR(36) NULL');
      console.log('[MIGRATION] Added column notifications.room_id');
    }

    if (!(await columnExists('notifications', 'article_id'))) {
      await pool.query('ALTER TABLE notifications ADD COLUMN article_id CHAR(36) NULL');
      console.log('[MIGRATION] Added column notifications.article_id');
    }

    const [enumRows] = await pool.query(
      `SELECT COLUMN_TYPE FROM information_schema.COLUMNS 
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notifications' AND COLUMN_NAME = 'type'`
    );
    if (enumRows.length && !enumRows[0].COLUMN_TYPE.includes("'chat'")) {
      await pool.query(`
        ALTER TABLE notifications MODIFY COLUMN type ENUM(
          'ticket','reply','status','assignment','notice',
          'category','sla','escalation','completion','approval',
          'rejection','reopen','merge','note','internal','chat'
        ) DEFAULT 'ticket'
      `);
      console.log('[MIGRATION] Updated notifications.type ENUM');
    }

    // Clean up misplaced SLA and internal notifications mistakenly routed to tenants in the past (local & deployment)
    try {
      await pool.query(`
        DELETE n FROM notifications n
        JOIN users u ON u.id = n.user_id
        JOIN roles r ON r.id = u.role_id
        WHERE r.name = 'tenant' AND n.type IN ('sla', 'internal')
      `);
    } catch (_) {}

    // 5. Table ticket_categories workflow columns
    if (!(await columnExists('ticket_categories', 'status'))) {
      await pool.query(`
        ALTER TABLE ticket_categories
          ADD COLUMN status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'approved',
          ADD COLUMN sla_policy_id CHAR(36) NULL,
          ADD COLUMN requested_by CHAR(36) NULL,
          ADD COLUMN reviewed_by CHAR(36) NULL,
          ADD COLUMN reviewed_at DATETIME NULL,
          ADD COLUMN review_notes VARCHAR(255) NULL
      `);
      console.log('[MIGRATION] Added ticket_categories workflow columns');
    }

    // 5a. Table ticket_categories -> routing_type (general = admin routes, direct = auto-route to department)
    if (!(await columnExists('ticket_categories', 'routing_type'))) {
      await pool.query(`ALTER TABLE ticket_categories ADD COLUMN routing_type ENUM('general','direct') NOT NULL DEFAULT 'general'`);
      console.log('[MIGRATION] Added column ticket_categories.routing_type');
    }

    // 5b. Table assignments -> allow NULL for system/auto routing (assigned_by / assigned_to may be unset when the system routes a ticket)
    const assignmentNullCols = ['assigned_by', 'assigned_to'];
    for (const col of assignmentNullCols) {
      if (!(await columnExists('assignments', col))) continue;
      const [nullRows] = await pool.query(
        `SELECT IS_NULLABLE AS is_nullable
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assignments' AND COLUMN_NAME = :col`,
        { col }
      );
      if (nullRows[0]?.is_nullable !== 'YES') {
        await pool.query(`ALTER TABLE assignments MODIFY COLUMN ${col} CHAR(36) NULL`);
        console.log(`[MIGRATION] Made assignments.${col} nullable (system routing)`);
      }
    }

    // 5c. Table ticket_status_history -> allow NULL changed_by for system-generated status transitions
    if (await columnExists('ticket_status_history', 'changed_by')) {
      const [shNullRows] = await pool.query(
        `SELECT IS_NULLABLE AS is_nullable
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ticket_status_history' AND COLUMN_NAME = 'changed_by'`
      );
      if (shNullRows[0]?.is_nullable !== 'YES') {
        await pool.query(`ALTER TABLE ticket_status_history MODIFY COLUMN changed_by CHAR(36) NULL`);
        console.log('[MIGRATION] Made ticket_status_history.changed_by nullable (system routing)');
      }
    }

    // 6. Table sla_policies category_id
    if (!(await columnExists('sla_policies', 'category_id'))) {
      await pool.query(`
        ALTER TABLE sla_policies
          ADD COLUMN category_id CHAR(36) NULL AFTER priority,
          ADD COLUMN escalation_hours INT DEFAULT 0 AFTER resolution_hours,
          ADD COLUMN working_hours JSON NULL AFTER escalation_hours
      `);
      console.log('[MIGRATION] Added sla_policies category & hours columns');
    }

    // 7. Table audit_logs extra columns
    if (!(await columnExists('audit_logs', 'role'))) {
      await pool.query(`
        ALTER TABLE audit_logs
          ADD COLUMN role VARCHAR(50) NULL,
          ADD COLUMN old_value JSON NULL,
          ADD COLUMN new_value JSON NULL,
          ADD COLUMN browser VARCHAR(255) NULL
      `);
      console.log('[MIGRATION] Added audit_logs extra columns');
    }

    // 8. Table ticket_status_history extra columns
    if (!(await columnExists('ticket_status_history', 'role'))) {
      await pool.query(`
        ALTER TABLE ticket_status_history
          ADD COLUMN role VARCHAR(50) NULL,
          ADD COLUMN browser VARCHAR(255) NULL
      `);
      console.log('[MIGRATION] Added ticket_status_history extra columns');
    }

    // 9. Table ticket_replies extra columns
    if (!(await columnExists('ticket_replies', 'type'))) {
      await pool.query(`
        ALTER TABLE ticket_replies
          ADD COLUMN type ENUM('comment','note','reply') NOT NULL DEFAULT 'reply',
          ADD COLUMN is_internal TINYINT(1) NOT NULL DEFAULT 0
      `);
      console.log('[MIGRATION] Added ticket_replies extra columns');
    }

    // 9a. Table ticket_replies -> department_ids (comma-separated target departments for internal replies)
    if (!(await columnExists('ticket_replies', 'department_ids'))) {
      await pool.query(`ALTER TABLE ticket_replies ADD COLUMN department_ids VARCHAR(500) NULL`);
      console.log('[MIGRATION] Added column ticket_replies.department_ids');
    }

    // 9b. Table ticket_replies -> extend visibility ENUM to support tenant/department/admin targeting
    const [replyVisRows] = await pool.query(
      `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ticket_replies' AND COLUMN_NAME = 'visibility'`
    );
    if (replyVisRows.length && !replyVisRows[0].COLUMN_TYPE.includes("'admin'")) {
      await pool.query(
        `ALTER TABLE ticket_replies MODIFY COLUMN visibility ENUM('all','internal','tenant','department','both','admin') NOT NULL DEFAULT 'all'`
      );
      console.log('[MIGRATION] Extended ticket_replies.visibility ENUM to include admin');
    }

    // 9c. Table ticket_replies -> target_user_id (for assigning/directing comment to staff)
    if (!(await columnExists('ticket_replies', 'target_user_id'))) {
      await pool.query(`ALTER TABLE ticket_replies ADD COLUMN target_user_id CHAR(36) NULL`);
      console.log('[MIGRATION] Added column ticket_replies.target_user_id');
    }

    // 10. Table feedback -> ticket-based feedback fields
    if (!(await columnExists('feedback', 'ticket_id'))) {
      await pool.query(`
        ALTER TABLE feedback
          ADD COLUMN ticket_id CHAR(36) NULL AFTER tenant_id,
          ADD COLUMN feedback_type ENUM('suggestion','complaint','improvement','bug','other') NOT NULL DEFAULT 'suggestion',
          ADD COLUMN what_should_change TEXT NULL,
          ADD COLUMN what_is_correct TEXT NULL,
          ADD COLUMN what_is_wrong TEXT NULL,
          ADD COLUMN how_it_should_go TEXT NULL,
          ADD COLUMN admin_response TEXT NULL,
          ADD COLUMN response_at DATETIME NULL,
          ADD COLUMN response_by CHAR(36) NULL
      `);
      console.log('[MIGRATION] Added feedback ticket-based columns');
    
    }

    // 10a. Feedback assignment workflow columns
    const feedbackWorkflowCols = [
      { col: 'department_id', def: 'CHAR(36) NULL' },
      { col: 'assigned_to_user_id', def: 'CHAR(36) NULL' },
      { col: 'admin_directive', def: 'TEXT NULL' },
      { col: 'department_notes', def: 'TEXT NULL' },
      { col: 'feedback_num', def: 'INT NULL' },
      { col: 'article_id', def: 'CHAR(36) NULL' },
    ];
    for (const { col, def } of feedbackWorkflowCols) {
      if (!(await columnExists('feedback', col))) {
        await pool.query(`ALTER TABLE feedback ADD COLUMN ${col} ${def}`);
        console.log(`[MIGRATION] Added column feedback.${col}`);
      }
    }
    try {
      await pool.query("ALTER TABLE feedback MODIFY COLUMN status VARCHAR(40) NOT NULL DEFAULT 'pending'");
    } catch (_) {}

    // Ensure manager and staff have feedback permissions
    try {
      await pool.query(
        `INSERT IGNORE INTO role_permissions (role_id, permission_id)
         SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
         WHERE r.name IN ('manager', 'staff') AND p.code IN ('feedback.read', 'feedback.update')`
      );
    } catch (_) {}

    // 11. Add professional attributes to office_locations
    const officeCols = ['capacity', 'amenities', 'availability_status', 'price_per_month', 'latitude', 'longitude', 'address', 'contact_person', 'contact_phone', 'notes'];
    for (const col of officeCols) {
      if (!(await columnExists('office_locations', col))) {
        let colType = 'VARCHAR(255)';
        if (col === 'capacity') colType = 'INT DEFAULT 0';
        if (col === 'price_per_month') colType = 'DECIMAL(10,2) DEFAULT 0';
        if (col === 'latitude' || col === 'longitude') colType = 'DECIMAL(10,8) DEFAULT NULL';
        if (col === 'availability_status') colType = "ENUM('available','occupied','maintenance') DEFAULT 'available'";
        await pool.query(`ALTER TABLE office_locations ADD COLUMN ${col} ${colType}`);
        console.log(`[MIGRATION] Added column office_locations.${col}`);
      }
    }

    // 12. Create office_bookings table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS office_bookings (
        id CHAR(36) PRIMARY KEY,
        office_location_id CHAR(36) NOT NULL,
        tenant_id CHAR(36) NOT NULL,
        booked_by_user_id CHAR(36) NOT NULL,
        purpose VARCHAR(200) NOT NULL,
        start_date DATETIME NOT NULL,
        end_date DATETIME NULL,
        status ENUM('pending','confirmed','active','completed','cancelled') DEFAULT 'pending',
        notes TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY idx_booking_office (office_location_id),
        KEY idx_booking_tenant (tenant_id),
        KEY idx_booking_status (status)
      )
    `);
    console.log('[MIGRATION] Created/verified office_bookings table');

    // 13. Create office_feedback table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS office_feedback (
        id CHAR(36) PRIMARY KEY,
        office_location_id CHAR(36) NOT NULL,
        tenant_id CHAR(36) NOT NULL,
        user_id CHAR(36) NOT NULL,
        subject VARCHAR(200) NOT NULL,
        message TEXT NOT NULL,
        rating INT NULL,
        status ENUM('pending','read','resolved') DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY idx_office_feedback_office (office_location_id),
        KEY idx_office_feedback_tenant (tenant_id),
        KEY idx_office_feedback_user (user_id),
        KEY idx_office_feedback_status (status)
      )
    `);
    console.log('[MIGRATION] Created/verified office_feedback table');

    // 14. Create office_feedback_replies table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS office_feedback_replies (
        id CHAR(36) PRIMARY KEY,
        office_feedback_id CHAR(36) NOT NULL,
        replied_by CHAR(36) NOT NULL,
        message TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        KEY idx_office_feedback_replies_feedback (office_feedback_id),
        KEY idx_office_feedback_replies_user (replied_by)
      )
    `);
    console.log('[MIGRATION] Created/verified office_feedback_replies table');

    // ===================== KNOWLEDGE BASE SCHEMA MIGRATION =====================
    // 18. Update knowledge_base status ENUM and add missing columns
    const [kbEnumRows] = await pool.query(
      `SELECT COLUMN_TYPE FROM information_schema.COLUMNS 
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'knowledge_base' AND COLUMN_NAME = 'status'`
    );
    if (kbEnumRows.length && !kbEnumRows[0].COLUMN_TYPE.includes("'needs_revision'")) {
      await pool.query(`
        ALTER TABLE knowledge_base 
        MODIFY COLUMN status ENUM('draft','pending_approval','needs_revision','approved','published','unpublished','rejected','archived','restored') 
        DEFAULT 'draft'
      `);
      console.log('[MIGRATION] Updated knowledge_base status ENUM');
    }

    const kbCols = [
      { col: 'article_reference', def: "VARCHAR(50) NULL UNIQUE" },
      { col: 'slug', def: "VARCHAR(255) NULL" },
      { col: 'summary', def: "TEXT NULL" },
      { col: 'visibility', def: "ENUM('tenant','internal','department','restricted','public') DEFAULT 'internal'" },
      { col: 'version', def: "VARCHAR(20) DEFAULT '1.0'" },
      { col: 'updated_by', def: "CHAR(36) NULL" },
      { col: 'submitted_by', def: "CHAR(36) NULL" },
      { col: 'reviewed_by', def: "CHAR(36) NULL" },
      { col: 'approved_by', def: "CHAR(36) NULL" },
      { col: 'approved_at', def: "DATETIME NULL" },
      { col: 'rejected_by', def: "CHAR(36) NULL" },
      { col: 'rejected_at', def: "DATETIME NULL" },
      { col: 'unpublished_by', def: "CHAR(36) NULL" },
      { col: 'unpublish_reason', def: "TEXT NULL" },
      { col: 'unpublished_at', def: "DATETIME NULL" },
      { col: 'archived_by', def: "CHAR(36) NULL" },
      { col: 'archived_at', def: "DATETIME NULL" },
      { col: 'deleted_at', def: "DATETIME NULL" },
      { col: 'view_count', def: "INT DEFAULT 0" },
      { col: 'tenant_view_count', def: "INT DEFAULT 0" },
      { col: 'helpful_count', def: "INT DEFAULT 0" },
      { col: 'not_helpful_count', def: "INT DEFAULT 0" },
    ];
    for (const { col, def } of kbCols) {
      if (!(await columnExists('knowledge_base', col))) {
        await pool.query(`ALTER TABLE knowledge_base ADD COLUMN ${col} ${def}`);
        console.log(`[MIGRATION] Added column knowledge_base.${col}`);
      }
    }

    // Backfill knowledge_base.tenant_view_count from audit_logs
    try {
      await pool.query(`
        UPDATE knowledge_base kb
        SET tenant_view_count = COALESCE(
          (SELECT COUNT(*) FROM audit_logs a
           JOIN users u ON u.id = a.user_id
           JOIN roles r ON r.id = u.role_id
           WHERE a.entity_id = kb.id AND a.action = 'ARTICLE_VIEWED' AND r.name = 'tenant'),
          0
        )
      `);
    } catch (e) {
      console.warn('[MIGRATION] Backfill tenant_view_count skipped:', e.message);
    }

    // Knowledge base indexes
    if (!(await indexExists('knowledge_base', 'idx_kb_status'))) {
      await pool.query('ALTER TABLE knowledge_base ADD INDEX idx_kb_status (status)');
    }
    if (!(await indexExists('knowledge_base', 'idx_kb_category'))) {
      await pool.query('ALTER TABLE knowledge_base ADD INDEX idx_kb_category (category)');
    }
    if (!(await indexExists('knowledge_base', 'idx_kb_department'))) {
      await pool.query('ALTER TABLE knowledge_base ADD INDEX idx_kb_department (department_id)');
    }
    if (!(await indexExists('knowledge_base', 'idx_kb_author'))) {
      await pool.query('ALTER TABLE knowledge_base ADD INDEX idx_kb_author (author_id)');
    }
    if (!(await indexExists('knowledge_base', 'idx_kb_slug'))) {
      await pool.query('ALTER TABLE knowledge_base ADD UNIQUE INDEX idx_kb_slug (slug)');
    }
    if (!(await indexExists('knowledge_base', 'idx_kb_reference'))) {
      await pool.query('ALTER TABLE knowledge_base ADD UNIQUE INDEX idx_kb_reference (article_reference)');
    }

    // 19. Create knowledge_categories table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS knowledge_categories (
        id CHAR(36) PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        slug VARCHAR(100) NOT NULL,
        description TEXT NULL,
        icon VARCHAR(50) NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        parent_id CHAR(36) NULL,
        department_id CHAR(36) NULL,
        created_by CHAR(36) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY idx_kb_category_parent (parent_id),
        KEY idx_kb_category_active (is_active),
        KEY idx_kb_category_dept (department_id),
        KEY idx_kb_category_name (name)
      )
    `);
    try {
      const [colCheck] = await pool.query("SHOW COLUMNS FROM knowledge_categories LIKE 'department_id'");
      if (!colCheck.length) {
        await pool.query("ALTER TABLE knowledge_categories ADD COLUMN department_id CHAR(36) NULL AFTER parent_id, ADD KEY idx_kb_category_dept (department_id)");
      }
    } catch {
      // ignore
    }
    console.log('[MIGRATION] Created/verified knowledge_categories table');

    // 20. Create knowledge_article_versions table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS knowledge_article_versions (
        id CHAR(36) PRIMARY KEY,
        article_id CHAR(36) NOT NULL,
        version_number VARCHAR(20) NOT NULL,
        title VARCHAR(200) NOT NULL,
        content TEXT NOT NULL,
        summary TEXT NULL,
        category VARCHAR(100) NULL,
        category_id CHAR(36) NULL,
        tags VARCHAR(500) NULL,
        visibility VARCHAR(50) NULL,
        change_summary TEXT NULL,
        created_by CHAR(36) NOT NULL,
        approved_by CHAR(36) NULL,
        approved_at DATETIME NULL,
        published_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_kb_article_version (article_id, version_number),
        KEY idx_kb_version_article (article_id),
        KEY idx_kb_version_number (version_number)
      )
    `);

    // Ensure snapshot columns exist if table was created in an older schema
    const versionCols = [
      { col: 'summary', def: 'TEXT NULL AFTER content' },
      { col: 'category', def: 'VARCHAR(100) NULL AFTER summary' },
      { col: 'tags', def: 'VARCHAR(500) NULL AFTER category' },
      { col: 'visibility', def: 'VARCHAR(50) NULL AFTER tags' },
    ];
    for (const { col, def } of versionCols) {
      const [colRows] = await pool.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'knowledge_article_versions' AND COLUMN_NAME = ?`,
        [col]
      );
      if (!colRows.length) {
        await pool.query(`ALTER TABLE knowledge_article_versions ADD COLUMN ${col} ${def}`);
      }
    }

    // Ensure unique constraint on (article_id, version_number) exists
    const [verIdx] = await pool.query(
      `SHOW INDEX FROM knowledge_article_versions WHERE Key_name = 'uq_kb_article_version'`
    );
    if (!verIdx.length) {
      await pool.query(`ALTER TABLE knowledge_article_versions ADD UNIQUE KEY uq_kb_article_version (article_id, version_number)`);
    }

    // Backfill baseline version 1.0 snapshot for published or approved articles that lack snapshots
    try {
      const [publishedArticles] = await pool.query(
        `SELECT * FROM knowledge_base WHERE status IN ('published', 'approved', 'unpublished', 'archived', 'restored')`
      );
      for (const a of publishedArticles) {
        const [existing] = await pool.query(
          `SELECT id FROM knowledge_article_versions WHERE article_id = ? AND version_number = ? LIMIT 1`,
          [a.id, a.version || '1.0']
        );
        if (!existing.length) {
          const { v4: uuidv4 } = await import('uuid');
          await pool.query(
            `INSERT INTO knowledge_article_versions
              (id, article_id, version_number, title, content, summary, category, category_id, tags, visibility, change_summary, created_by, approved_by, approved_at, published_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              uuidv4(), a.id, a.version || '1.0', a.title, a.content, a.summary || null, a.category || null, a.department_id || null, a.tags || null, a.visibility || 'public',
              `Initial published release (v${a.version || '1.0'})`, a.author_id, a.approved_by || null, a.approved_at || null, a.published_at || null, a.created_at || new Date()
            ]
          );
        }
      }
    } catch (backfillErr) {
      console.error('[MIGRATION] Warning during version backfill:', backfillErr.message);
    }
    console.log('[MIGRATION] Created/verified knowledge_article_versions table');

    // 21. Create knowledge_attachments table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS knowledge_attachments (
        id CHAR(36) PRIMARY KEY,
        article_id CHAR(36) NOT NULL,
        file_name VARCHAR(255) NOT NULL,
        file_path VARCHAR(500) NOT NULL,
        file_size INT NULL,
        mime_type VARCHAR(100) NULL,
        file_extension VARCHAR(20) NULL,
        uploaded_by CHAR(36) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        KEY idx_kb_attachment_article (article_id)
      )
    `);
    console.log('[MIGRATION] Created/verified knowledge_attachments table');

    // 22. Add knowledge base permissions
    const kbPermissions = [
      'knowledge.submit', 'knowledge.review', 'knowledge.request_revision',
      'knowledge.reject', 'knowledge.unpublish', 'knowledge.archive', 'knowledge.restore',
      'knowledge.manage_categories', 'knowledge.view_versions', 'knowledge.manage_versions',
      'knowledge.view_audit', 'knowledge.view_statistics'
    ];
    for (const code of kbPermissions) {
      await pool.query(
        `INSERT IGNORE INTO permissions (code, description) VALUES (?, ?)`,
        [code, code.replace('knowledge.', '').replace(/_/g, ' ')]
      );
    }

    // Ensure admin gets all new permissions
    await pool.query(
      `INSERT IGNORE INTO role_permissions (role_id, permission_id)
       SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
       WHERE r.name = 'admin' AND p.code IN ('knowledge.submit','knowledge.review','knowledge.request_revision','knowledge.reject','knowledge.unpublish','knowledge.archive','knowledge.restore','knowledge.manage_categories','knowledge.view_versions','knowledge.manage_versions','knowledge.view_audit','knowledge.view_statistics')`
    );

    // Ensure manager has review and approval permissions for department articles and notice manage permissions
    await pool.query(
      `INSERT IGNORE INTO role_permissions (role_id, permission_id)
       SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
       WHERE r.name = 'manager' AND p.code IN (
         'knowledge.read','knowledge.create','knowledge.update','knowledge.submit',
         'knowledge.review','knowledge.request_revision','knowledge.approve','knowledge.reject',
         'knowledge.categories','knowledge.view_versions',
         'notices.read','notices.create','notices.update','notices.delete'
       )`
    );

    // Ensure staff has submit permission for department articles and notice creation/update/deletion to department head
    await pool.query(
      `INSERT IGNORE INTO role_permissions (role_id, permission_id)
       SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
       WHERE r.name = 'staff' AND p.code IN (
         'knowledge.read','knowledge.create','knowledge.update','knowledge.submit',
         'knowledge.view_versions','notices.read','notices.create','notices.update','notices.delete'
       )`
    );

    // 23. Add CEO and Executive Analytics permissions
    const ceoPermissions = [
      'ceo.dashboard', 'executive.analytics', 'executive.reports', 'executive.approvals', 'executive.remarks'
    ];
    for (const code of ceoPermissions) {
      await pool.query(
        `INSERT IGNORE INTO permissions (code, description) VALUES (?, ?)`,
        [code, code.replace('executive.', 'Executive ').replace('ceo.', 'CEO ').replace(/_/g, ' ')]
      );
    }
    await pool.query(
      `INSERT IGNORE INTO role_permissions (role_id, permission_id)
       SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
       WHERE r.name = 'ceo' AND p.code IN (
         'users.read', 'tickets.read', 'tickets.create', 'tickets.assign', 'tickets.approve',
         'tickets.close', 'tickets.escalate', 'tickets.merge', 'tickets.reopen', 'tickets.complete',
         'tickets.reassign', 'tickets.change_priority', 'tickets.change_category', 'tickets.internal_note',
         'departments.read', 'dashboard.read',
         'notices.read', 'feedback.read', 'knowledge.read', 'office.read',
         'reports.read', 'audit.read', 'ceo.dashboard', 'executive.analytics',
         'executive.reports', 'executive.approvals', 'executive.remarks'
       )`
    );

    // 14a. Add admin_response columns to office_feedback table
    const officeFeedbackCols = [
      { col: 'admin_response', def: "TEXT NULL" },
      { col: 'response_at', def: "TIMESTAMP NULL" },
      { col: 'response_by', def: "CHAR(36) NULL" },
    ];
    for (const { col, def } of officeFeedbackCols) {
      if (!(await columnExists('office_feedback', col))) {
        await pool.query(`ALTER TABLE office_feedback ADD COLUMN ${col} ${def}`);
        console.log(`[MIGRATION] Added column office_feedback.${col}`);
      }
    }

    // 15. Add user_code column to users table for auto-generated user IDs
    if (!(await columnExists('users', 'user_code'))) {
      await pool.query('ALTER TABLE users ADD COLUMN user_code VARCHAR(20) NULL');
      console.log('[MIGRATION] Added column users.user_code');
    }

    // 15b. Add user_num column to users table for sequential numeric ID
    if (!(await columnExists('users', 'user_num'))) {
      try {
        await pool.query('ALTER TABLE users ADD COLUMN user_num INT AUTO_INCREMENT UNIQUE KEY');
        console.log('[MIGRATION] Added column users.user_num (auto-increment)');
      } catch (err) {
        try {
          await pool.query('ALTER TABLE users ADD COLUMN user_num INT NULL UNIQUE');
          console.log('[MIGRATION] Added column users.user_num (unique)');
          await pool.query(`
            UPDATE users u
            JOIN (
              SELECT id, (@row_number := @row_number + 1) AS new_num
              FROM users, (SELECT @row_number := 0) t
              ORDER BY created_at ASC
            ) r ON r.id = u.id
            SET u.user_num = r.new_num
            WHERE u.user_num IS NULL
          `);
        } catch (innerErr) {
          console.warn('[MIGRATION] Note on users.user_num column:', innerErr.message);
        }
      }
    }

    // 16. Assign 4-to-6 digit numeric user codes to existing users
    const [unassignedUsers] = await pool.query(
      `SELECT u.id, u.created_at
       FROM users u
       WHERE u.user_code IS NULL OR u.user_code NOT REGEXP '^[0-9]{4,6}$'
       ORDER BY u.created_at ASC, u.id ASC`
    );

    if (unassignedUsers.length > 0) {
      const [maxRows] = await pool.query(
        `SELECT user_code FROM users WHERE user_code REGEXP '^[0-9]{4,6}$' ORDER BY CAST(user_code AS UNSIGNED) DESC LIMIT 1`
      );
      let nextNum = 1001;
      if (maxRows.length && maxRows[0].user_code) {
        const parsed = parseInt(maxRows[0].user_code, 10);
        if (!isNaN(parsed) && parsed >= 1000) {
          nextNum = parsed + 1;
        }
      }

      for (const u of unassignedUsers) {
        const userCode = String(nextNum++);
        await pool.query(
          'UPDATE users SET user_code = :userCode WHERE id = :id',
          { userCode, id: u.id }
        );
      }
      console.log(`[MIGRATION] Assigned 4-6 digit numeric user codes to ${unassignedUsers.length} users`);
    }

    // 17. Add missing columns to assignments table
    const assignmentCols = [
      { col: 'role', def: "VARCHAR(50) NULL AFTER notes" },
      { col: 'priority', def: "VARCHAR(20) NULL" },
      { col: 'category', def: "VARCHAR(100) NULL" },
      { col: 'from_assignment_id', def: "CHAR(36) NULL" },
      { col: 'accepted_at', def: "DATETIME NULL" },
      { col: 'rejected_at', def: "DATETIME NULL" },
      { col: 'reassigned_at', def: "DATETIME NULL" },
    ];
    for (const { col, def } of assignmentCols) {
      if (!(await columnExists('assignments', col))) {
        await pool.query(`ALTER TABLE assignments ADD COLUMN ${col} ${def}`);
        console.log(`[MIGRATION] Added column assignments.${col}`);
      }
    }

    // 18. Create knowledge_article_feedback table and ensure 1-feedback-per-user deduplication
    await pool.query(`
      CREATE TABLE IF NOT EXISTS knowledge_article_feedback (
        id CHAR(36) PRIMARY KEY,
        article_id CHAR(36) NOT NULL,
        user_id CHAR(36) NOT NULL,
        is_helpful TINYINT(1) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_kb_article_user (article_id, user_id),
        KEY idx_kb_article_feedback_art (article_id),
        KEY idx_kb_article_feedback_usr (user_id)
      )
    `);
    console.log('[MIGRATION] Created/verified knowledge_article_feedback table');

    if (!(await columnExists('knowledge_article_feedback', 'reason'))) {
      await pool.query('ALTER TABLE knowledge_article_feedback ADD COLUMN reason VARCHAR(255) NULL');
      console.log('[MIGRATION] Added column knowledge_article_feedback.reason');
    }
    if (!(await columnExists('knowledge_article_feedback', 'comment'))) {
      await pool.query('ALTER TABLE knowledge_article_feedback ADD COLUMN comment TEXT NULL');
      console.log('[MIGRATION] Added column knowledge_article_feedback.comment');
    }
    if (!(await columnExists('knowledge_article_feedback', 'what_is_helpful'))) {
      await pool.query('ALTER TABLE knowledge_article_feedback ADD COLUMN what_is_helpful TEXT NULL');
      console.log('[MIGRATION] Added column knowledge_article_feedback.what_is_helpful');
    }
    if (!(await columnExists('knowledge_article_feedback', 'what_should_change'))) {
      await pool.query('ALTER TABLE knowledge_article_feedback ADD COLUMN what_should_change TEXT NULL');
      console.log('[MIGRATION] Added column knowledge_article_feedback.what_should_change');
    }

    // Populate deduplicated feedback from historical audit_logs if any
    try {
      const [existingFeedbackLogs] = await pool.query(`
        SELECT user_id, entity_id AS article_id, details, created_at
        FROM audit_logs
        WHERE action = 'ARTICLE_FEEDBACK_SUBMITTED'
        ORDER BY created_at ASC
      `);
      for (const log of existingFeedbackLogs) {
        if (!log.article_id || !log.user_id) continue;
        let isHelpful = 1;
        try {
          const parsed = typeof log.details === 'string' ? JSON.parse(log.details) : log.details;
          isHelpful = parsed?.helpful === false ? 0 : 1;
        } catch {}
        await pool.query(
          `INSERT INTO knowledge_article_feedback (id, article_id, user_id, is_helpful)
           VALUES (UUID(), ?, ?, ?)
           ON DUPLICATE KEY UPDATE is_helpful = VALUES(is_helpful)`,
          [log.article_id, log.user_id, isHelpful]
        );
      }

      // Synchronize article counts with deduplicated feedback table
      await pool.query(`
        UPDATE knowledge_base kb
        SET 
          helpful_count = (
            SELECT COUNT(*) FROM knowledge_article_feedback kaf 
            WHERE kaf.article_id = kb.id AND kaf.is_helpful = 1
          ),
          not_helpful_count = (
            SELECT COUNT(*) FROM knowledge_article_feedback kaf 
            WHERE kaf.article_id = kb.id AND kaf.is_helpful = 0
          )
        WHERE kb.id IN (SELECT DISTINCT article_id FROM knowledge_article_feedback)
      `);
    } catch (migErr) {
      console.error('[MIGRATION] Warning during knowledge feedback historical sync:', migErr.message);
    }

    // Ensure all roles that can view/rate knowledge articles have knowledge.rate permission
    try {
      await pool.query(
        `INSERT IGNORE INTO role_permissions (role_id, permission_id)
         SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
         WHERE p.code = 'knowledge.rate' AND r.name IN ('admin', 'manager', 'staff', 'tenant')`
      );
    } catch (permErr) {
      console.error('[MIGRATION] Warning seeding knowledge.rate permission:', permErr.message);
    }

    // 19. Fix SLA Policies missing escalation_hours and backfill active tickets escalation_due_date
    try {
      // 19a. Ensure escalation_hours has realistic default values in sla_policies
      await pool.query(`
        UPDATE sla_policies
        SET escalation_hours = CASE
          WHEN priority = 'urgent' THEN 2
          WHEN priority = 'high' THEN 4
          WHEN priority = 'medium' THEN 12
          WHEN priority = 'low' THEN 36
          ELSE 12
        END
        WHERE escalation_hours IS NULL OR escalation_hours = 0
      `);

      // 19b. Backfill escalation_due_date on active tickets where it was computed as NULL
      await pool.query(`
        UPDATE tickets t
        LEFT JOIN sla_policies sp ON sp.id = t.sla_policy_id
        SET t.escalation_due_date = DATE_ADD(
          t.created_at,
          INTERVAL COALESCE(sp.escalation_hours, CASE
            WHEN t.priority = 'urgent' THEN 2
            WHEN t.priority = 'high' THEN 4
            WHEN t.priority = 'medium' THEN 12
            WHEN t.priority = 'low' THEN 36
            ELSE 12
          END) HOUR
        )
        WHERE t.escalation_due_date IS NULL
          AND t.status NOT IN ('resolved', 'closed', 'completed', 'rejected', 'cancelled')
      `);
      console.log('[MIGRATION] Verified/updated SLA policy escalation hours and backfilled active ticket escalation due dates.');
    } catch (slaMigErr) {
      console.error('[MIGRATION] Warning updating SLA escalation policies/tickets:', slaMigErr.message);
    }

    console.log('[MIGRATION] Schema verification completed successfully.');
    
    // Run chat tables migration
    await createChatTables();

    // Reduce entity IDs to 4-digit numbers and backfill existing entities
    await migrateEntityIdsToFourDigits();

  } catch (err) {
    console.error('[MIGRATION] Error running auto-migrations:', err.message);
  }
}

// ===================== CHAT TABLES MIGRATION =====================
export async function createChatTables() {
  console.log('[MIGRATION] Creating chat system tables...');
  try {
    // 18. chat_rooms table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS chat_rooms (
        id CHAR(36) PRIMARY KEY,
        room_type ENUM('ticket', 'direct', 'department') NOT NULL,
        ticket_id CHAR(36) NULL,
        department_id CHAR(36) NULL,
        name VARCHAR(200) NOT NULL,
        created_by CHAR(36) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY idx_room_type (room_type),
        KEY idx_room_ticket (ticket_id),
        KEY idx_room_department (department_id),
        KEY idx_room_creator (created_by)
      )
    `);
    console.log('[MIGRATION] Created/verified chat_rooms table');

    // 19. chat_participants table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS chat_participants (
        id CHAR(36) PRIMARY KEY,
        room_id CHAR(36) NOT NULL,
        user_id CHAR(36) NOT NULL,
        joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        last_seen DATETIME NULL,
        is_active TINYINT(1) DEFAULT 1,
        UNIQUE KEY uq_room_user (room_id, user_id),
        KEY idx_participant_room (room_id),
        KEY idx_participant_user (user_id)
      )
    `);
    console.log('[MIGRATION] Created/verified chat_participants table');

    // 20. chat_messages table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS chat_messages (
        id CHAR(36) PRIMARY KEY,
        room_id CHAR(36) NOT NULL,
        sender_id CHAR(36) NOT NULL,
        message_type ENUM('text', 'image', 'file') DEFAULT 'text',
        message TEXT NOT NULL,
        attachment_path VARCHAR(500) NULL,
        attachment_name VARCHAR(255) NULL,
        attachment_size INT NULL,
        is_edited TINYINT(1) DEFAULT 0,
        edited_at DATETIME NULL,
        is_deleted TINYINT(1) DEFAULT 0,
        deleted_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        KEY idx_message_room (room_id),
        KEY idx_message_sender (sender_id),
        KEY idx_message_created (created_at)
      )
    `);
    console.log('[MIGRATION] Created/verified chat_messages table');

    // 21. message_read_status table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS message_read_status (
        id CHAR(36) PRIMARY KEY,
        message_id CHAR(36) NOT NULL,
        user_id CHAR(36) NOT NULL,
        read_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_message_user (message_id, user_id),
        KEY idx_read_message (message_id),
        KEY idx_read_user (user_id)
      )
    `);
    console.log('[MIGRATION] Created/verified message_read_status table');

    // 22. typing_indicators table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS typing_indicators (
        id CHAR(36) PRIMARY KEY,
        room_id CHAR(36) NOT NULL,
        user_id CHAR(36) NOT NULL,
        is_typing TINYINT(1) DEFAULT 1,
        started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_typing_room_user (room_id, user_id),
        KEY idx_typing_room (room_id)
      )
    `);
    console.log('[MIGRATION] Created/verified typing_indicators table');

    // 23. user_online_status table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_online_status (
        id CHAR(36) PRIMARY KEY,
        user_id CHAR(36) NOT NULL,
        is_online TINYINT(1) DEFAULT 0,
        last_seen DATETIME NULL,
        socket_id VARCHAR(255) NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_user_online (user_id),
        KEY idx_online_status (is_online)
      )
    `);
    console.log('[MIGRATION] Created/verified user_online_status table');

    // 24. Ensure tickets.reopen permission exists and is granted to authorized roles
    try {
      await pool.query(`INSERT IGNORE INTO permissions (id, code, description) VALUES (UUID(), 'tickets.reopen', 'Reopen tickets')`);
      await pool.query(`
        INSERT IGNORE INTO role_permissions (role_id, permission_id)
        SELECT r.id, p.id
        FROM roles r
        CROSS JOIN permissions p
        WHERE p.code = 'tickets.reopen'
          AND r.name IN ('admin', 'manager', 'tenant', 'ceo')
      `);
      console.log('[MIGRATION] Verified tickets.reopen permission for authorized roles');
    } catch (permErr) {
      console.warn('[MIGRATION] Note on tickets.reopen permission:', permErr.message);
    }

    console.log('[MIGRATION] ✅ Chat system tables created successfully');
  } catch (err) {
    console.error('[MIGRATION] ❌ Error creating chat tables:', err.message);
  }
}


export async function migrateEntityIdsToFourDigits() {
  console.log('[MIGRATION] Checking entity IDs format (reducing to 4 digits)...');
  const columnExists = async (table, column) => {
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS 
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [table, column]
    );
    return rows[0].cnt > 0;
  };
  try {
    // 1. Users
    const [longUsers] = await pool.query(
      "SELECT id, user_code FROM users WHERE id NOT REGEXP '^[0-9]{4}$'"
    );
    if (longUsers.length > 0) {
      console.log(`[MIGRATION] Migrating ${longUsers.length} users to 4-digit numeric IDs...`);
      const [maxUserRows] = await pool.query(
        "SELECT user_code FROM users WHERE user_code REGEXP '^[0-9]{4}$' ORDER BY CAST(user_code AS UNSIGNED) DESC LIMIT 1"
      );
      let nextUserNum = 1001;
      if (maxUserRows.length && maxUserRows[0].user_code) {
        const val = parseInt(maxUserRows[0].user_code, 10);
        if (!isNaN(val) && val >= 1000) nextUserNum = val + 1;
      }

      await pool.query('SET FOREIGN_KEY_CHECKS = 0');
      for (const u of longUsers) {
        let newId = (u.user_code && /^\d{4}$/.test(u.user_code)) ? u.user_code : String(nextUserNum++);
        const [conflict] = await pool.query('SELECT id FROM users WHERE id = :newId', { newId });
        if (conflict.length && conflict[0].id !== u.id) {
          newId = String(nextUserNum++);
        }
        const oldId = u.id;

        await pool.query('UPDATE users SET id = :newId, user_code = :newId WHERE id = :oldId', { newId, oldId });
        
        const userUpdates = [
          ['departments', 'head_user_id'],
          ['user_departments', 'user_id'],
          ['tickets', 'created_by'],
          ['tickets', 'assigned_to'],
          ['tickets', 'approved_by'],
          ['tickets', 'reopened_by'],
          ['ticket_replies', 'user_id'],
          ['ticket_replies', 'target_user_id'],
          ['ticket_status_history', 'changed_by'],
          ['audit_logs', 'user_id'],
          ['chat_participants', 'user_id'],
          ['chat_messages', 'sender_id'],
          ['assignments', 'user_id'],
          ['assignments', 'assigned_to'],
          ['assignments', 'assigned_by'],
          ['notice_recipients', 'user_id'],
          ['notice_replies', 'user_id'],
          ['notices', 'assigned_to'],
          ['notices', 'assigned_by'],
          ['feedback', 'user_id'],
          ['feedback_replies', 'user_id'],
          ['knowledge_base', 'author_id'],
          ['knowledge_base', 'approved_by'],
          ['knowledge_base', 'published_by'],
          ['knowledge_base', 'archived_by'],
          ['login_history', 'user_id'],
          ['refresh_tokens', 'user_id'],
          ['typing_indicators', 'user_id'],
          ['user_online_status', 'user_id'],
          ['office_bookings', 'booked_by_user_id'],
          ['office_feedback', 'user_id'],
          ['office_feedback_replies', 'replied_by'],
        ];

        for (const [table, col] of userUpdates) {
          try {
            await pool.query(`UPDATE \`${table}\` SET \`${col}\` = :newId WHERE \`${col}\` = :oldId`, { newId, oldId });
          } catch (e) {}
        }
      }
      await pool.query('SET FOREIGN_KEY_CHECKS = 1');
      console.log(`[MIGRATION] Successfully converted ${longUsers.length} user IDs to 4-digit numbers.`);
    }

    // 2. Departments
    const [longDepts] = await pool.query(
      "SELECT id, code FROM departments WHERE id NOT REGEXP '^[0-9]{4}$'"
    );
    if (longDepts.length > 0) {
      console.log(`[MIGRATION] Migrating ${longDepts.length} departments to 4-digit numeric IDs...`);
      const [maxDeptRows] = await pool.query(
        "SELECT id FROM departments WHERE id REGEXP '^[0-9]{4}$' ORDER BY CAST(id AS UNSIGNED) DESC LIMIT 1"
      );
      let nextDeptNum = 2001;
      if (maxDeptRows.length && maxDeptRows[0].id) {
        const val = parseInt(maxDeptRows[0].id, 10);
        if (!isNaN(val) && val >= 2000) nextDeptNum = val + 1;
      }

      await pool.query('SET FOREIGN_KEY_CHECKS = 0');
      for (const d of longDepts) {
        const newId = String(nextDeptNum++);
        const oldId = d.id;
        await pool.query('UPDATE departments SET id = :newId WHERE id = :oldId', { newId, oldId });
        const deptUpdates = [
          ['user_departments', 'department_id'],
          ['ticket_categories', 'department_id'],
          ['tickets', 'department_id'],
          ['notices', 'department_id'],
        ];
        for (const [table, col] of deptUpdates) {
          try {
            await pool.query(`UPDATE \`${table}\` SET \`${col}\` = :newId WHERE \`${col}\` = :oldId`, { newId, oldId });
          } catch (e) {}
        }
      }
      await pool.query('SET FOREIGN_KEY_CHECKS = 1');
      console.log(`[MIGRATION] Successfully converted ${longDepts.length} department IDs to 4-digit numbers.`);
    }

    // 3. Tenants
    const [longTenants] = await pool.query(
      "SELECT id FROM tenants WHERE id NOT REGEXP '^[0-9]{4}$'"
    );
    if (longTenants.length > 0) {
      console.log(`[MIGRATION] Migrating ${longTenants.length} tenants to 4-digit numeric IDs...`);
      const [maxTenantRows] = await pool.query(
        "SELECT id FROM tenants WHERE id REGEXP '^[0-9]{4}$' ORDER BY CAST(id AS UNSIGNED) DESC LIMIT 1"
      );
      let nextTenantNum = 3001;
      if (maxTenantRows.length && maxTenantRows[0].id) {
        const val = parseInt(maxTenantRows[0].id, 10);
        if (!isNaN(val) && val >= 3000) nextTenantNum = val + 1;
      }

      await pool.query('SET FOREIGN_KEY_CHECKS = 0');
      for (const t of longTenants) {
        const newId = String(nextTenantNum++);
        const oldId = t.id;
        await pool.query('UPDATE tenants SET id = :newId WHERE id = :oldId', { newId, oldId });
        const tenantUpdates = [
          ['users', 'tenant_id'],
          ['tickets', 'tenant_id'],
        ];
        for (const [table, col] of tenantUpdates) {
          try {
            await pool.query(`UPDATE \`${table}\` SET \`${col}\` = :newId WHERE \`${col}\` = :oldId`, { newId, oldId });
          } catch (e) {}
        }
      }
      await pool.query('SET FOREIGN_KEY_CHECKS = 1');
      console.log(`[MIGRATION] Successfully converted ${longTenants.length} tenant IDs to 4-digit numbers.`);
    }

    // 4. Ticket Categories
    const [longCats] = await pool.query(
      "SELECT id FROM ticket_categories WHERE id NOT REGEXP '^[0-9]{4}$'"
    );
    if (longCats.length > 0) {
      console.log(`[MIGRATION] Migrating ${longCats.length} categories to 4-digit numeric IDs...`);
      const [maxCatRows] = await pool.query(
        "SELECT id FROM ticket_categories WHERE id REGEXP '^[0-9]{4}$' ORDER BY CAST(id AS UNSIGNED) DESC LIMIT 1"
      );
      let nextCatNum = 4001;
      if (maxCatRows.length && maxCatRows[0].id) {
        const val = parseInt(maxCatRows[0].id, 10);
        if (!isNaN(val) && val >= 4000) nextCatNum = val + 1;
      }

      await pool.query('SET FOREIGN_KEY_CHECKS = 0');
      for (const c of longCats) {
        const newId = String(nextCatNum++);
        const oldId = c.id;
        await pool.query('UPDATE ticket_categories SET id = :newId WHERE id = :oldId', { newId, oldId });
        const catUpdates = [
          ['tickets', 'category_id'],
          ['sla_policies', 'category_id'],
        ];
        for (const [table, col] of catUpdates) {
          try {
            await pool.query(`UPDATE \`${table}\` SET \`${col}\` = :newId WHERE \`${col}\` = :oldId`, { newId, oldId });
          } catch (e) {}
        }
      }
      await pool.query('SET FOREIGN_KEY_CHECKS = 1');
      console.log(`[MIGRATION] Successfully converted ${longCats.length} category IDs to 4-digit numbers.`);
    }

    // 5. SLA Policies
    const [longSlas] = await pool.query(
      "SELECT id FROM sla_policies WHERE id NOT REGEXP '^[0-9]{4}$'"
    );
    if (longSlas.length > 0) {
      console.log(`[MIGRATION] Migrating ${longSlas.length} SLA policies to 4-digit numeric IDs...`);
      const [maxSlaRows] = await pool.query(
        "SELECT id FROM sla_policies WHERE id REGEXP '^[0-9]{4}$' ORDER BY CAST(id AS UNSIGNED) DESC LIMIT 1"
      );
      let nextSlaNum = 5001;
      if (maxSlaRows.length && maxSlaRows[0].id) {
        const val = parseInt(maxSlaRows[0].id, 10);
        if (!isNaN(val) && val >= 5000) nextSlaNum = val + 1;
      }

      await pool.query('SET FOREIGN_KEY_CHECKS = 0');
      for (const s of longSlas) {
        const newId = String(nextSlaNum++);
        const oldId = s.id;
        await pool.query('UPDATE sla_policies SET id = :newId WHERE id = :oldId', { newId, oldId });
        const slaUpdates = [
          ['ticket_categories', 'sla_policy_id'],
          ['tickets', 'sla_policy_id'],
        ];
        for (const [table, col] of slaUpdates) {
          try {
            await pool.query(`UPDATE \`${table}\` SET \`${col}\` = :newId WHERE \`${col}\` = :oldId`, { newId, oldId });
          } catch (e) {}
        }
      }
      await pool.query('SET FOREIGN_KEY_CHECKS = 1');
      console.log(`[MIGRATION] Successfully converted ${longSlas.length} SLA policy IDs to 4-digit numbers.`);
    }

    // 6. Office Locations
    const [longOffices] = await pool.query(
      "SELECT id FROM office_locations WHERE id NOT REGEXP '^[0-9]{4}$'"
    );
    if (longOffices.length > 0) {
      let nextOfficeNum = 6001;
      await pool.query('SET FOREIGN_KEY_CHECKS = 0');
      for (const o of longOffices) {
        const newId = String(nextOfficeNum++);
        const oldId = o.id;
        await pool.query('UPDATE office_locations SET id = :newId WHERE id = :oldId', { newId, oldId });
        try { await pool.query('UPDATE office_bookings SET location_id = :newId WHERE location_id = :oldId', { newId, oldId }); } catch (e) {}
        try { await pool.query('UPDATE office_feedback SET location_id = :newId WHERE location_id = :oldId', { newId, oldId }); } catch (e) {}
      }
      await pool.query('SET FOREIGN_KEY_CHECKS = 1');
    }

    // 7. Notices
    if (!(await columnExists('notices', 'legacy_id'))) {
      await pool.query('ALTER TABLE notices ADD COLUMN legacy_id VARCHAR(64) NULL AFTER id');
    }
    const [maxNotice] = await pool.query("SELECT MAX(CAST(id AS UNSIGNED)) AS max_id FROM notices WHERE id REGEXP '^[0-9]{4}$'");
    let nextNoticeNum = Math.max(7000, Number(maxNotice[0]?.max_id || 0)) + 1;
    const [longNotices] = await pool.query(
      "SELECT id FROM notices WHERE id NOT REGEXP '^[0-9]{4}$'"
    );
    if (longNotices.length > 0) {
      await pool.query('SET FOREIGN_KEY_CHECKS = 0');
      for (const n of longNotices) {
        while (true) {
          const checkId = String(nextNoticeNum);
          const [exists] = await pool.query('SELECT id FROM notices WHERE id = ? LIMIT 1', [checkId]);
          if (!exists.length) break;
          nextNoticeNum++;
        }
        const newId = String(nextNoticeNum);
        const oldId = n.id;
        await pool.query('UPDATE notices SET id = :newId, legacy_id = :oldId WHERE id = :oldId', { newId, oldId });
        try { await pool.query('UPDATE notice_recipients SET notice_id = :newId WHERE notice_id = :oldId', { newId, oldId }); } catch (e) {}
        try { await pool.query('UPDATE notice_replies SET notice_id = :newId WHERE notice_id = :oldId', { newId, oldId }); } catch (e) {}
        try { await pool.query('UPDATE notifications SET notice_id = :newId WHERE notice_id = :oldId', { newId, oldId }); } catch (e) {}
        nextNoticeNum++;
      }
      await pool.query('SET FOREIGN_KEY_CHECKS = 1');
    }

    // 8. Feedback
    if (!(await columnExists('feedback', 'legacy_id'))) {
      await pool.query('ALTER TABLE feedback ADD COLUMN legacy_id VARCHAR(64) NULL AFTER id');
    }
    // Populate feedback_num for any existing clean 4-digit ID rows
    await pool.query("UPDATE feedback SET feedback_num = CAST(id AS UNSIGNED) WHERE feedback_num IS NULL AND id REGEXP '^[0-9]+$'");

    const [maxFb] = await pool.query("SELECT MAX(CAST(id AS UNSIGNED)) AS max_id, MAX(feedback_num) AS max_num FROM feedback WHERE id REGEXP '^[0-9]{4}$' OR feedback_num IS NOT NULL");
    let nextFeedbackNum = Math.max(8000, Number(maxFb[0]?.max_id || 0), Number(maxFb[0]?.max_num || 0)) + 1;

    const [longFeedback] = await pool.query(
      "SELECT id FROM feedback WHERE id NOT REGEXP '^[0-9]{4}$' ORDER BY created_at ASC"
    );
    if (longFeedback.length > 0) {
      await pool.query('SET FOREIGN_KEY_CHECKS = 0');
      for (const f of longFeedback) {
        while (true) {
          const checkId = String(nextFeedbackNum);
          const [exists] = await pool.query('SELECT id FROM feedback WHERE id = ? OR feedback_num = ? LIMIT 1', [checkId, nextFeedbackNum]);
          if (!exists.length) break;
          nextFeedbackNum++;
        }
        const newId = String(nextFeedbackNum);
        const oldId = f.id;
        await pool.query(
          'UPDATE feedback SET id = :newId, feedback_num = :nextFeedbackNum, legacy_id = :oldId WHERE id = :oldId',
          { newId, nextFeedbackNum, oldId }
        );
        try { await pool.query('UPDATE feedback_replies SET feedback_id = :newId WHERE feedback_id = :oldId', { newId, oldId }); } catch (e) {}
        try { await pool.query('UPDATE notifications SET feedback_id = :newId WHERE feedback_id = :oldId', { newId, oldId }); } catch (e) {}
        nextFeedbackNum++;
      }
      await pool.query('SET FOREIGN_KEY_CHECKS = 1');
    }

  } catch (err) {
    console.error('[MIGRATION] Warning in migrateEntityIdsToFourDigits:', err.message);
    try { await pool.query('SET FOREIGN_KEY_CHECKS = 1'); } catch (e) {}
  }
}
