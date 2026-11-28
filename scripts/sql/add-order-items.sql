-- Run in Supabase SQL Editor (Project: olivox)
-- Produsele unei comenzi din cos (/cos): lista completa, cu pretul si cantitatea
-- fiecaruia, recalculate pe server. Format:
--   [{ product_id, product_name, product_slug, quantity, unit_price, line_total, image_url, page_path }]
--
-- Pana la rularea acestui script, /api/orders salveaza comanda fara coloana
-- (vezi createOrder in src/lib/db.ts) — nu se pierd comenzi: primul produs sta
-- in coloanele clasice (product_id, product_name, quantity), iar lista intreaga
-- e scrisa la inceputul campului `observations` („COMANDĂ CU N PRODUSE: ...”).

ALTER TABLE orders ADD COLUMN IF NOT EXISTS items jsonb;
