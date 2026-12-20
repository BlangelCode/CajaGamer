ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS user_id UUID NOT NULL
  REFERENCES neon_auth."user"(id) ON DELETE RESTRICT;

ALTER TABLE orders
  ALTER COLUMN user_id SET NOT NULL;

ALTER TABLE orders
  DROP COLUMN IF EXISTS access_pin;

CREATE INDEX IF NOT EXISTS orders_user_id_created_at_idx
  ON orders(user_id, created_at DESC);
