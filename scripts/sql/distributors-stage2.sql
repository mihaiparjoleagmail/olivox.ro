-- Reteaua de distribuitori, etapa 2: magazine ana.olivox.ro, comenzi atribuite,
-- panoul distribuitorului. Ruleaza in Supabase -> SQL Editor, proiectul olivox.

-- Profilul public al magazinului (il editeaza distribuitorul sau adminul)
ALTER TABLE distributors ADD COLUMN IF NOT EXISTS display_name text;
ALTER TABLE distributors ADD COLUMN IF NOT EXISTS whatsapp     text;
ALTER TABLE distributors ADD COLUMN IF NOT EXISTS bio          text;
ALTER TABLE distributors ADD COLUMN IF NOT EXISTS photo_url    text;

-- Comanda venita prin magazinul / linkul unui distribuitor
ALTER TABLE orders ADD COLUMN IF NOT EXISTS distributor_id bigint REFERENCES distributors(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS orders_distributor_idx ON orders (distributor_id);

-- Intrarea in panou: link pe email (kind=login, 24h) -> sesiune (kind=session, 30 zile).
-- Se pastreaza doar hash-ul tokenului, nu tokenul.
CREATE TABLE IF NOT EXISTS distributor_sessions (
  token_hash     text PRIMARY KEY,
  distributor_id bigint NOT NULL REFERENCES distributors(id) ON DELETE CASCADE,
  kind           text NOT NULL CHECK (kind IN ('login', 'session')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS distributor_sessions_dist_idx ON distributor_sessions (distributor_id);
