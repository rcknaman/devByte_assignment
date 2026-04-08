const express = require('express');
const crypto = require('crypto');
const morgan = require('morgan');

const { loadExperiments, getAssignment } = require('./src/db');
const { connectQueue, enqueueAssignment } = require('./src/queue');

const app = express();

app.use(morgan('combined'));
app.use(express.json());

// In-process experiment cache (refreshed at startup from DB)
let EXPERIMENTS = {};

/**
 * Deterministically assigns a variant to a user.
 * MD5(experimentId:userId) → integer → bucket (0-99) → variant by cumulative weight.
 * Identical inputs always produce identical output — no state needed.
 */
function assignVariant(userId, experimentId, variants) {
  const hash = crypto.createHash('md5').update(`${experimentId}:${userId}`).digest('hex');
  const hashInt = parseInt(hash.substring(0, 8), 16);
  const bucket = hashInt % 100;

  let cumulative = 0;
  for (const variant of variants) {
    cumulative += variant.weight;
    if (bucket < cumulative) return variant;
  }
  return variants[0]; // safety fallback
}

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Core endpoint
app.get('/experiment', async (req, res) => {
  const userId = req.query.user_id;
  if (!userId) {
    return res.status(400).json({ error: 'user_id is required.' });
  }

  try {
    const results = {};

    for (const [expId, experiment] of Object.entries(EXPERIMENTS)) {
      // 1. Check DB first (surviving previous assignments across restarts)
      const cached = await getAssignment(userId, expId);

      if (cached) {
        results[expId] = { variant: cached.variant, config: cached.config };
      } else {
        // 2. Compute deterministically
        const assigned = assignVariant(userId, expId, experiment.variants);
        results[expId] = { variant: assigned.name, config: assigned.config };

        // 3. Enqueue DB write asynchronously — does NOT block the response
        enqueueAssignment(userId, expId, assigned.name, assigned.config);
      }
    }

    return res.json({ user_id: userId, experiments: results });
  } catch (err) {
    console.error('Error processing /experiment:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// Startup
async function start() {
  // Load experiment configs from DB
  EXPERIMENTS = await loadExperiments();
  console.log(`[Server] Loaded ${Object.keys(EXPERIMENTS).length} experiments from DB`);

  // Connect publisher side of RabbitMQ
  await connectQueue();

  return app;
}

module.exports = { app, start, assignVariant };
