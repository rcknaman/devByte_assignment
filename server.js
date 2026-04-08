/**
 * server.js — Express application
 *
 * Design decisions:
 *
 *   1. STATELESS HOT PATH: The `/experiment` endpoint uses only the in-process
 *      experiment cache + deterministic hashing. It never blocks on a DB call
 *      during the assignment itself. DB lookups/writes are fire-and-forget.
 *
 *   2. GRACEFUL DEGRADATION: If MySQL or RabbitMQ are unavailable at startup
 *      the server still starts and serves traffic using seed experiment data.
 *      Persistence is best-effort and additive.
 *
 *   3. CONSISTENCY ACROSS RESTARTS: The same user_id + experiment_id pair always
 *      produces the same variant because the hash function MD5(expId:userId) is
 *      deterministic and the experiment config (weights) is stable in the DB.
 */

const express = require('express');
const morgan = require('morgan');

const { assignVariant, getExperiments, hydrateExperiments } = require('./src/experiments');
const { waitForDB, loadExperiments, getAssignment, getExperimentResults } = require('./src/db');
const { connectQueue, enqueueAssignment, enqueueEvent } = require('./src/queue');

const app = express();

app.use(morgan('combined'));
app.use(express.json());

// ──────────────────────────────────────────────────────────────────────────────
// Health check
// ──────────────────────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// ──────────────────────────────────────────────────────────────────────────────
// POST /track
//
// Records a conversion event (e.g., button click, purchase).
// Payload: { "user_id": "42", "experiment_id": "checkout_button", "event_type": "click" }
// ──────────────────────────────────────────────────────────────────────────────
app.post('/track', async (req, res) => {
  const { user_id, experiment_id, event_type } = req.body;

  if (!user_id || !experiment_id || !event_type) {
    return res.status(400).json({ error: 'user_id, experiment_id, and event_type are required.' });
  }

  try {
    enqueueEvent(user_id, experiment_id, event_type);
    return res.status(202).json({ status: 'event_queued' });
  } catch (err) {
    console.error('[/track] Error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// ──────────────────────────────────────────────────────────────────────────────
// GET /results?experiment_id=<id>
//
// Returns summary statistics and conversion rates for a specific experiment.
// ──────────────────────────────────────────────────────────────────────────────
app.get('/results', async (req, res) => {
  const { experiment_id } = req.query;

  if (!experiment_id) {
    return res.status(400).json({ error: 'experiment_id is required.' });
  }

  try {
    const stats = await getExperimentResults(experiment_id);

    const formatted = stats.map(row => ({
      variant: row.variant,
      users: row.total_users,
      conversions: row.total_events,
      conversion_rate: row.total_users > 0
        ? ((row.total_events / row.total_users) * 100).toFixed(2) + '%'
        : '0%'
    }));

    return res.json({
      experiment_id,
      results: formatted
    });
  } catch (err) {
    console.error('[/results] Error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// ──────────────────────────────────────────────────────────────────────────────
// GET /experiment?user_id=<id>
//
// Returns the assigned variant for every active experiment for this user.
// Each assignment is:
//   - Deterministic: same user always gets same variant (hash-based).
//   - Consistent across restarts: hash input (userId + experimentId) never changes.
//   - Optionally cached in DB via async write-through (does NOT block response).
// ──────────────────────────────────────────────────────────────────────────────
app.get('/experiment', async (req, res) => {
  const userId = String(req.query.user_id || '').trim();
  if (!userId) {
    return res.status(400).json({ error: 'user_id query parameter is required.' });
  }

  try {
    const experiments = getExperiments();   // always returns ≥ seed experiments
    const results = {};

    for (const [expId, experiment] of Object.entries(experiments)) {
      // Deterministic assignment — pure function, no I/O, always consistent
      const assigned = assignVariant(userId, expId, experiment.variants);

      results[expId] = {
        variant: assigned.name,
        config: assigned.config,
      };

      // Async write-through: persist to DB so we have a durable audit log.
      // We do NOT await this — the HTTP response is already determined above.
      // If the DB write fails, the next request will re-derive the same variant
      // (hash is idempotent) and retry the write. No data loss.
      persistAssignmentAsync(userId, expId, assigned.name, assigned.config);
    }

    return res.json({ user_id: userId, experiments: results });
  } catch (err) {
    console.error('[/experiment] Error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

/**
 * Fire-and-forget persistence. Uses the queue if available, falls back to nothing.
 * Never throws — errors are logged and swallowed so the hot path is unaffected.
 */
function persistAssignmentAsync(userId, expId, variantName, config) {
  try {
    enqueueAssignment(userId, expId, variantName, config);
  } catch (err) {
    console.warn('[persist] Queue unavailable, skipping write:', err.message);
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Startup: connect to external services if available, hydrate cache, then serve.
// The server starts regardless — external services are optional enhancements.
// ──────────────────────────────────────────────────────────────────────────────
async function start() {
  // 1. Try to connect to MySQL and hydrate experiment cache from DB.
  //    If this fails, the server still starts with seed experiments.
  const dbReady = await waitForDB();
  if (dbReady) {
    try {
      const dbExperiments = await loadExperiments();
      hydrateExperiments(dbExperiments);
    } catch (err) {
      console.warn('[Startup] Could not load experiments from DB:', err.message);
      console.warn('[Startup] Falling back to seed experiments — service still healthy.');
    }
  } else {
    console.warn('[Startup] DB unavailable — using seed experiments. Service still healthy.');
  }

  // 2. Try to connect the RabbitMQ publisher (assignment write-through).
  //    If this fails, assignments still work — persistence is just skipped.
  try {
    await connectQueue();
  } catch (err) {
    console.warn('[Startup] RabbitMQ unavailable — write-through persistence disabled.');
    console.warn('[Startup] Assignments remain deterministic; durability degraded.');
  }

  return app;
}

module.exports = { app, start, assignVariant };
