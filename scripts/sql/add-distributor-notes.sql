-- Run in Supabase SQL Editor (Project: olivox)
-- Observatiile distribuitorului pe o comanda din magazinul lui (scrise in panou,
-- obligatorii la anulare). Le vede si adminul in fisa comenzii.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS distributor_notes text;
