const express = require('express');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 8080;

app.use(express.json());

// Hardcoded experiment configurations for the purpose of the exercise.
// In a real scenario, this would come from a database or a config service.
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

// Core functionality endpoint
app.get('/assign', (req, res) => {
  const userId = req.query.user_id;
  const experimentId = req.query.experiment_id;

  if (!userId || !experimentId) {
    return res.status(400).json({
      error: 'Missing parameters. Both user_id and experiment_id are required.'
    });
  }

  const experiment = EXPERIMENTS[experimentId];
  if (!experiment) {
    return res.status(404).json({
      error: 'Experiment not found.'
    });
  }

  try {
    const assignedVariant = assignVariant(userId, experimentId, experiment.variants);

    return res.status(200).json({
      user_id: userId,
      experiment_id: experimentId,
      variant: assignedVariant.name,
      config: assignedVariant.config
    });
  } catch (error) {
    console.error('Error assigning variant:', error);
    return res.status(500).json({ error: 'Internal server error while assigning variant.' });
  }
});

// Start the server
const server = app.listen(PORT, () => {
  console.log(`A/B Experimentation System running on port ${PORT}`);
});

// For testing purposes
module.exports = { app, server, assignVariant };
