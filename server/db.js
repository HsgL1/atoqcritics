// Подключение к базе PostgreSQL (Supabase).
const { Pool } = require('pg');
const { DATABASE_URL } = require('./config');

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false },
  // The database is on another continent: a new connection costs about a second,
  // a query on an open one 0.15 s. So keep connections open between visits.
  // They still close after 10 idle minutes. At most 6, so that two copies of the
  // server during a deploy plus the backup fit into the free plan's 15.
  max: 6,
  idleTimeoutMillis: 10 * 60 * 1000,
  keepAlive: true
});

// Without this handler a connection dropped by the database while idle
// would stop the whole server. The pool opens a new one by itself.
pool.on('error', err => {
  console.warn('Соединение с базой закрылось, откроется новое:', err.message);
});

module.exports = { pool };
