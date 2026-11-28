-- Reteaua de distribuitori (etapa 1: inscriere + aprobare din admin).
-- Ruleaza in Supabase -> SQL Editor, proiectul olivox.
-- sponsor_id = sub cine e distribuitorul (NULL = direct sub proprietar).
-- Site-ul NU calculeaza comisioane: le plateste Snep, dupa codul Snep.

CREATE TABLE IF NOT EXISTS distributors (
  id           bigserial PRIMARY KEY,
  created_at   timestamptz NOT NULL DEFAULT now(),
  name         text NOT NULL,
  phone        text NOT NULL,
  email        text NOT NULL,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  slug         text UNIQUE,
  snep_code    text,
  sponsor_id   bigint REFERENCES distributors(id) ON DELETE SET NULL,
  notes        text,
  approved_at  timestamptz,
  consent_at   timestamptz,
  source       text,
  ip           text,
  user_agent   text
);

CREATE INDEX IF NOT EXISTS distributors_status_idx ON distributors (status);
CREATE INDEX IF NOT EXISTS distributors_sponsor_idx ON distributors (sponsor_id);
