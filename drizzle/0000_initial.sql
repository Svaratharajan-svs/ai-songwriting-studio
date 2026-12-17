CREATE TYPE generation_type AS ENUM ('lyrics', 'music_prompt');
CREATE TYPE attempt_status AS ENUM ('PENDING','RESERVED','GENERATING','SUCCEEDED','FAILED','REFUNDED','REJECTED','UNKNOWN');
CREATE TYPE credit_transaction_type AS ENUM ('INITIAL_GRANT','RESERVATION','FINALIZED','REFUND');

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar(254) NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_id_idx ON sessions(user_id);
CREATE INDEX sessions_expiry_idx ON sessions(expires_at);
CREATE TABLE user_credits (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance integer NOT NULL DEFAULT 10 CHECK (balance >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE generation_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  generation_type generation_type NOT NULL,
  credit_cost integer NOT NULL CHECK (credit_cost > 0),
  status attempt_status NOT NULL DEFAULT 'PENDING',
  idempotency_key varchar(128) NOT NULL,
  request_hash varchar(64) NOT NULL,
  provider_request_id varchar(255),
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  reserved_at timestamptz,
  lease_expires_at timestamptz,
  CONSTRAINT generation_attempts_user_idempotency_idx UNIQUE(user_id, idempotency_key)
);
CREATE INDEX generation_attempts_user_created_idx ON generation_attempts(user_id, created_at);
CREATE INDEX generation_attempts_status_lease_idx ON generation_attempts(status, lease_expires_at);
CREATE TABLE generations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL UNIQUE REFERENCES generation_attempts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  generation_type generation_type NOT NULL,
  input_data jsonb NOT NULL,
  generated_content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX generations_user_created_idx ON generations(user_id, created_at DESC);
CREATE TABLE credit_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  generation_attempt_id uuid REFERENCES generation_attempts(id) ON DELETE CASCADE,
  transaction_type credit_transaction_type NOT NULL,
  amount integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT credit_transactions_attempt_type_idx UNIQUE(generation_attempt_id, transaction_type)
);
CREATE INDEX credit_transactions_user_created_idx ON credit_transactions(user_id, created_at DESC);
CREATE TABLE user_rate_limits (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 0,
  CONSTRAINT user_rate_limits_user_window_idx UNIQUE(user_id, window_start)
);
