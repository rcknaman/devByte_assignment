/**
 * experiments.js — Experiment configuration & deterministic variant assignment
 *
 * This module is intentionally free of any I/O dependencies (no DB, no queue).
 * It provides:
 *   1. A built-in seed experiment config (always available, no infra required).
 *   2. An in-process cache that can be hydrated from the DB at startup.
 *   3. The pure `assignVariant` function used for deterministic hashing.
 */

const crypto = require('crypto');

/**
 * Fallback experiments used when the DB is unavailable.
 * The system always serves these — DB hydration is additive, not required.
 */
const SEED_EXPERIMENTS = {
    checkout_button: {
        id: 'checkout_button',
        name: 'Checkout Button Color Test',
        variants: [
            { name: 'control', weight: 50, config: { color: 'blue', text: 'Checkout' } },
            { name: 'treatment', weight: 50, config: { color: 'red', text: 'Buy Now' } },
        ],
    },
    new_pricing_page: {
        id: 'new_pricing_page',
        name: 'Pricing Page Layout Test',
        variants: [
            { name: 'v1', weight: 33, config: { layout: 'standard' } },
            { name: 'v2', weight: 33, config: { layout: 'sidebar' } },
            { name: 'v3', weight: 34, config: { layout: 'banner' } },
        ],
    },
};

// In-process cache — starts with seed data, optionally overwritten from DB
let EXPERIMENTS = { ...SEED_EXPERIMENTS };

/**
 * Hydrate the in-process cache from an external source (e.g. DB rows).
 * @param {Object} dbExperiments - map of { [experimentId]: { id, name, variants } }
 */
function hydrateExperiments(dbExperiments) {
    // Merge: DB experiments take precedence over seeds
    EXPERIMENTS = { ...SEED_EXPERIMENTS, ...dbExperiments };
    console.log(`[Experiments] Cache hydrated: ${Object.keys(EXPERIMENTS).length} experiments`);
}

/**
 * Return the current in-process experiment map (always non-empty).
 */
function getExperiments() {
    return EXPERIMENTS;
}

/**
 * Deterministically assigns a variant to a user.
 *
 * Algorithm:
 *   MD5("experimentId:userId") → 32-char hex → take first 8 chars → parse as uint32
 *   → modulo 100 → bucket (0-99) → walk variant weights cumulatively → first match
 *
 * Properties:
 *   - Pure function: same inputs always produce same output (no randomness).
 *   - O(1): hash is constant-time; variant scan is bounded by variant count.
 *   - Namespace isolation: different experiments produce independent buckets
 *     for the same user because the experimentId is part of the hash key.
 *
 * @param {string} userId
 * @param {string} experimentId
 * @param {Array<{name: string, weight: number, config: object}>} variants
 * @returns {{ name: string, weight: number, config: object }}
 */
function assignVariant(userId, experimentId, variants) {
    const hash = crypto.createHash('md5').update(`${experimentId}:${userId}`).digest('hex');
    const hashInt = parseInt(hash.substring(0, 8), 16);   // uint32, always deterministic
    const bucket = hashInt % 100;                         // 0-99

    let cumulative = 0;
    for (const variant of variants) {
        cumulative += variant.weight;
        if (bucket < cumulative) return variant;
    }
}

module.exports = { assignVariant, getExperiments, hydrateExperiments, SEED_EXPERIMENTS };
