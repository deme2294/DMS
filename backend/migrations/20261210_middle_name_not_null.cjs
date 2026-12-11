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

async function run() {
  console.log('Backfilling NULL middle_name values...');
  const [result] = await pool.query("UPDATE users SET middle_name = '' WHERE middle_name IS NULL");
  console.log(`Backfilled ${result.affectedRows} row(s).`);

  console.log('Altering column to NOT NULL...');
  await pool.query("ALTER TABLE users MODIFY COLUMN middle_name VARCHAR(100) NOT NULL DEFAULT ''");
  console.log('Done: middle_name is now NOT NULL DEFAULT empty string.');

  await pool.end();
}

run().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
