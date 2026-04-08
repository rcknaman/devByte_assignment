const express = require('express');
const crypto = require('crypto');
const morgan = require('morgan');

const app = express();

// Request logging for observability and debuggability
app.use(morgan('combined'));
app.use(express.json());

// Hardcoded experiment configurations for the purpose of the exercise.
const EXPERIMENTS = {
  'checkout_button': {
    id: 'checkout_button',
    variants: [
      { name: 'control', weight: 50, config: { color: 'blue', text: 'Checkout' } },
      { name: 'treatment', weight: 50, config: { color: 'red', text: 'Buy Now' } }
    ]
  },
  'new_pricing_page': {
    id: 'new_pricing_page',
    variants: [
      { name: 'v1', weight: 33, config: { layout: 'standard' } },
      { name: 'v2', weight: 33, config: { layout: 'sidebar' } },
      { name: 'v3', weight: 34, config: { layout: 'banner' } }
    ]
  }
};

/**
 * Deterministically assigns a variant to a user based on user_id and experiment_id.
 * It uses MD5 hash mapped to an integer (0-99) to allocate buckets.
 */
function assignVariant(userId, experimentId, variants) {
  const hashInput = `${experimentId}:${userId}`;
  const hash = crypto.createHash('md5').update(hashInput).digest('hex');

  // Take first 8 characters and parse as integer to get a deterministic number
  const hashInt = parseInt(hash.substring(0, 8), 16);

  // Get a bucket between 0 and 99
  const bucket = hashInt % 100;

  let cumulativeWeight = 0;
  for (const variant of variants) {
    cumulativeWeight += variant.weight;
    if (bucket < cumulativeWeight) {
      return variant;
    }
  }

  // Fallback to the first variant if weights don't sum nicely (safety net)
  return variants[0];
}

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Core functionality endpoint: Returns experiment assignments for a given user
app.get('/experiment', (req, res) => {
  const userId = req.query.user_id;

  if (!userId) {
    return res.status(400).json({
      error: 'Missing parameter. user_id is required.'
    });
  }

  try {
    const results = {};

    // Assign a variant for every active experiment
    for (const [expId, experiment] of Object.entries(EXPERIMENTS)) {
      const assignedVariant = assignVariant(userId, expId, experiment.variants);
      results[expId] = {
        variant: assignedVariant.name,
        config: assignedVariant.config
      };
    }

    // Serve all experiment configurations to the frontend client
    return res.status(200).json({
      user_id: userId,
      experiments: results
    });
  } catch (error) {
    console.error('Error assigning variants:', error);
    return res.status(500).json({ error: 'Internal server error while assigning variants.' });
  }
});

// For testing purposes
module.exports = { app, assignVariant, EXPERIMENTS };
