-- Run in Supabase SQL Editor (Project: olivox)
-- Parola distribuitorului pentru intrarea in panou (email + parola, pe
-- olivox.ro/admin, <magazin>.olivox.ro/admin sau /panou). Format scrypt:
--   scrypt$<salt base64url>$<hash base64url>
-- NULL = distribuitorul n-a setat inca parola (intra cu linkul pe email).
ALTER TABLE distributors ADD COLUMN IF NOT EXISTS password_hash text;
