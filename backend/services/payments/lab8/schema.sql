CREATE TABLE IF NOT EXISTS payments (
  id text PRIMARY KEY,
  order_id text UNIQUE NOT NULL,
  user_id text NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  method text NOT NULL CHECK (method IN ('CARD', 'CASH')),
  status text NOT NULL CHECK (status IN ('SUCCESS','REFUNDED')),
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS payments_by_user ON payments(user_id,created_at);
-- Keep a cancellation fence even when the original request timed out before capture.
CREATE TABLE IF NOT EXISTS cancelled_orders(order_id text PRIMARY KEY);
CREATE TABLE IF NOT EXISTS outbox (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transport text NOT NULL CHECK (transport IN ('kafka','rabbitmq')),
  payload jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS outbox_head ON outbox(transport, seq);
