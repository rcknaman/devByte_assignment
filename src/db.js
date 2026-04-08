/**
 * db.js — MySQL persistence layer (optional for correctness, required for durability)
 *
 * The server starts and serves traffic even if MySQL is temporarily unavailable;
 * assignments are still deterministic (see experiments.js). The DB provides:
 *   - Cross-restart durability for cached assignments (belt + suspenders).
 *   - Centralised experiment config management (override seeds at runtime).
 */

const mysql = require('mysql2/promise');

// Connection pool — lazily connects; safe to create before DB is ready.
const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    database: process.env.DB_NAME || 'abtest',
    user: process.env.DB_USER || 'abuser',
    password: process.env.DB_PASSWORD || 'abpass',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    connectTimeout: 10_000,
});

/**
 * Wait until MySQL is reachable (up to `retries` × `delayMs`).
 * Called at startup so the app doesn't crash if MySQL is still booting.
 */
async function waitForDB(retries = 15, delayMs = 3000) {
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            const conn = await pool.getConnection();
            conn.release();
            console.log('[DB] MySQL connection established.');
            return true;
        } catch (err) {
            console.warn(`[DB] Attempt ${attempt}/${retries} — not ready: ${err.message}`);
            if (attempt === retries) return false; // caller handles graceful degradation
            await new Promise(r => setTimeout(r, delayMs));
        }
    }
}

/**
 * Load all active experiments from DB.
 * Returns a map of { [experimentId]: { id, name, variants[] } }.
 * variants is automatically parsed from JSON by mysql2.
 */
async function loadExperiments() {
    const [rows] = await pool.query(
        'SELECT id, name, variants FROM experiments WHERE active = 1'
    );
    return rows.reduce((acc, row) => {
        // mysql2 auto-parses JSON columns → variants is already an array
        acc[row.id] = { id: row.id, name: row.name, variants: row.variants };
        return acc;
    }, {});
}

/**
 * Look up a previously persisted assignment.
 * Returns { variant: string, config: object } or null.
 *
 * NOTE: mysql2 does NOT auto-parse JSON for non-native-JSON columns.
 * The `config` column is declared JSON in MySQL 8, so mysql2 WILL parse it
 * automatically — but we add a defensive parse in case the driver returns a string.
 */
async function getAssignment(userId, experimentId) {
    const [rows] = await pool.query(
        'SELECT variant, config FROM assignments WHERE user_id = ? AND experiment_id = ?',
        [userId, experimentId]
    );
    if (!rows[0]) return null;

    const row = rows[0];
    return {
        variant: row.variant,
        config: typeof row.config === 'string' ? JSON.parse(row.config) : row.config,
    };
}

/**
 * Persist an assignment.
 * INSERT IGNORE makes this idempotent — safe to call multiple times for the same pair.
 */
async function saveAssignment(userId, experimentId, variantName, config) {
    await pool.query(
        `INSERT IGNORE INTO assignments (user_id, experiment_id, variant, config)
     VALUES (?, ?, ?, ?)`,
        [userId, experimentId, variantName, JSON.stringify(config)]
    );
}

/**
 * Persist a conversion event.
 */
async function saveEvent(userId, experimentId, eventType) {
    await pool.query(
        `INSERT INTO events (user_id, experiment_id, event_type)
     VALUES (?, ?, ?)`,
        [userId, experimentId, eventType]
    );
}

/**
 * Get conversion statistics for an experiment.
 */
async function getExperimentResults(experimentId) {
    const [rows] = await pool.query(
        `SELECT 
            a.variant,
            COUNT(DISTINCT a.user_id) as total_users,
            COUNT(DISTINCT e.id) as total_events
         FROM assignments a
         LEFT JOIN events e ON a.user_id = e.user_id AND a.experiment_id = e.experiment_id
         WHERE a.experiment_id = ?
         GROUP BY a.variant`,
        [experimentId]
    );
    return rows;
}

module.exports = { pool, waitForDB, loadExperiments, getAssignment, saveAssignment, saveEvent, getExperimentResults };
