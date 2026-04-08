const mysql = require('mysql2/promise');

const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    database: process.env.DB_NAME || 'abtest',
    user: process.env.DB_USER || 'abuser',
    password: process.env.DB_PASSWORD || 'abpass',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
});

/**
 * Load all active experiments from DB.
 * Called at startup and cached in-process (see server.js).
 */
async function loadExperiments() {
    const [rows] = await pool.query(
        'SELECT id, name, variants FROM experiments WHERE active = 1'
    );
    return rows.reduce((acc, row) => {
        // mysql2 auto-parses JSON columns into JS objects
        acc[row.id] = { id: row.id, name: row.name, variants: row.variants };
        return acc;
    }, {});
}

/**
 * Look up an existing cached assignment from DB.
 * Returns { variant, config } or null if not yet assigned.
 */
async function getAssignment(userId, experimentId) {
    const [rows] = await pool.query(
        'SELECT variant, config FROM assignments WHERE user_id = ? AND experiment_id = ?',
        [userId, experimentId]
    );
    return rows[0] || null;
}

/**
 * Persist an assignment to DB.
 * INSERT IGNORE makes this idempotent — safe to call many times for the same user+experiment.
 */
async function saveAssignment(userId, experimentId, variantName, config) {
    await pool.query(
        `INSERT IGNORE INTO assignments (user_id, experiment_id, variant, config)
     VALUES (?, ?, ?, ?)`,
        [userId, experimentId, variantName, JSON.stringify(config)]
    );
}

module.exports = { pool, loadExperiments, getAssignment, saveAssignment };
