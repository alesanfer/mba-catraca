-- F03: ingressos e cobranças do gateway
CREATE TABLE tickets (
  id            text PRIMARY KEY,
  code          text NOT NULL UNIQUE,
  event_id      text NOT NULL REFERENCES events(id),
  user_id       text REFERENCES users(id),
  buyer_email   text NOT NULL,
  channel       text NOT NULL CHECK (channel IN ('web', 'partner')),
  status        text NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  price_cents   integer NOT NULL CHECK (price_cents > 0),
  card_last4    text NOT NULL,
  checked_in    boolean NOT NULL DEFAULT false,
  checked_in_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz
);

CREATE INDEX tickets_event_status_idx ON tickets (event_id, status);
CREATE INDEX tickets_user_idx ON tickets (user_id, created_at);

CREATE TABLE gateway_charges (
  ticket_id    text PRIMARY KEY REFERENCES tickets(id),
  outcome      text NOT NULL CHECK (outcome IN ('approved', 'declined')),
  respond_at   timestamptz NOT NULL,
  delivered_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX gateway_charges_due_idx ON gateway_charges (respond_at) WHERE delivered_at IS NULL;
