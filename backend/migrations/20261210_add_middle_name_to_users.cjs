const mysql = require('../node_modules/mysql2/promise');
const dotenv = require('../node_modules/dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '../.env') });

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'dms',
  port: process.env.DB_PORT || 3306,
});

async function runMigration() {
  console.log('Running add middle_name to users migration...');

  const [cols] = await pool.query(
    `SELECT COLUMN_NAME
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users'`,
    [process.env.DB_NAME || 'dms']
  );
  const colNames = cols.map((c) => c.COLUMN_NAME);

  if (!colNames.includes('middle_name')) {
    console.log('Adding users.middle_name column after last_name...');
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN middle_name VARCHAR(100) NULL DEFAULT NULL AFTER last_name
    `);
    console.log('Column added successfully.');
  } else {
    console.log('Column users.middle_name already exists — skipping.');
  }

  console.log('Migration completed successfully!');
  await pool.end();
}

runMigration().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
