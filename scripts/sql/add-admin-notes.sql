-- Run in Supabase SQL Editor (Project: olivox)
-- Observatiile interne ale adminului pe comanda (fisa comenzii din /admin).
-- Nu le vede clientul si nici distribuitorul; nu pleaca pe AWB.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS admin_notes text;
