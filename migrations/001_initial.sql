CREATE TABLE IF NOT EXISTS exchange_rates (
  id SERIAL PRIMARY KEY,
  rate_bs NUMERIC(14, 4) NOT NULL,
  source VARCHAR(64) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_code VARCHAR(24) UNIQUE NOT NULL,
  user_id UUID NOT NULL REFERENCES neon_auth."user"(id) ON DELETE RESTRICT,
  steam_app_id VARCHAR(20),
  game_title VARCHAR(255) NOT NULL,
  game_url TEXT,
  gift_email VARCHAR(255) NOT NULL,
  price_usd NUMERIC(10, 2) NOT NULL,
  markup_percent NUMERIC(5, 2) NOT NULL DEFAULT 15.00,
  fixed_fee_bs NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  rate_bs NUMERIC(14, 4) NOT NULL,
  total_bs NUMERIC(14, 2) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  payer_bank VARCHAR(80),
  payment_ref VARCHAR(80),
  payer_id_doc VARCHAR(32),
  payer_phone VARCHAR(32),
  paid_amount_bs NUMERIC(14, 2),
  payment_datetime TIMESTAMPTZ,
  telegram_file_id TEXT,
  status VARCHAR(32) NOT NULL DEFAULT 'pending_payment',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS orders_user_id_created_at_idx ON orders(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS order_messages (
  id SERIAL PRIMARY KEY,
  order_code VARCHAR(24) NOT NULL REFERENCES orders(order_code) ON DELETE CASCADE,
  sender VARCHAR(16) NOT NULL CHECK (sender IN ('client', 'admin')),
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
