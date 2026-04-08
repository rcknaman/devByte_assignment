-- Experiments table: stores all experiment configs
CREATE TABLE IF NOT EXISTS experiments (
  id         VARCHAR(255) NOT NULL PRIMARY KEY,
  name       VARCHAR(255) NOT NULL,
  variants   JSON         NOT NULL,
  active     TINYINT(1)   DEFAULT 1,
  created_at DATETIME     DEFAULT CURRENT_TIMESTAMP
);

-- Assignments table: durable cache of user→variant mappings
-- If server restarts, we read from here instead of recomputing
CREATE TABLE IF NOT EXISTS assignments (
  user_id       VARCHAR(255) NOT NULL,
  experiment_id VARCHAR(255) NOT NULL,
  variant       VARCHAR(255) NOT NULL,
  config        JSON         NOT NULL,
  assigned_at   DATETIME     DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY   (user_id, experiment_id),
  FOREIGN KEY   (experiment_id) REFERENCES experiments(id)
);

-- Seed two experiments (idempotent)
INSERT IGNORE INTO experiments (id, name, variants) VALUES
  (
    'checkout_button',
    'Checkout Button Color Test',
    '[
      {"name": "control",   "weight": 50, "config": {"color": "blue", "text": "Checkout"}},
      {"name": "treatment", "weight": 50, "config": {"color": "red",  "text": "Buy Now"}}
    ]'
  ),
  (
    'new_pricing_page',
    'Pricing Page Layout Test',
    '[
      {"name": "v1", "weight": 33, "config": {"layout": "standard"}},
      {"name": "v2", "weight": 33, "config": {"layout": "sidebar"}},
      {"name": "v3", "weight": 34, "config": {"layout": "banner"}}
    ]'
  );

-- Events table: tracks conversions (clicks, signups, etc.)
CREATE TABLE IF NOT EXISTS events (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  user_id       VARCHAR(255) NOT NULL,
  experiment_id VARCHAR(255) NOT NULL,
  event_type    VARCHAR(255) NOT NULL, -- e.g., 'click', 'purchase'
  created_at    DATETIME     DEFAULT CURRENT_TIMESTAMP,
  INDEX (experiment_id, event_type)
);
