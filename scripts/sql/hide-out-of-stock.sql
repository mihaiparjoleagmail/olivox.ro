-- Run in Supabase SQL Editor (Project: olivox)
-- Produsele indisponibile (stock_status = 'out_of_stock') nu se mai vad pe site:
-- liste, categorii, cautare, pagina produsului, sitemap, feed-uri.
-- Site-ul citeste catalogul cu cheia publica (anon) -> regula de mai jos le ascunde.
-- Adminul, sincronizarea si comenzile folosesc cheia de server (service role),
-- care nu e supusa acestor reguli -> in admin raman vizibile si se pot gestiona.
-- Cand sincronizarea le pune iar pe stoc, reapar singure pe site.

ALTER TABLE products ENABLE ROW LEVEL SECURITY;

-- citirea publica a catalogului (ce era permis si pana acum)
DROP POLICY IF EXISTS products_public_read ON products;
CREATE POLICY products_public_read ON products
  FOR SELECT TO anon, authenticated USING (true);

-- ... dar fara produsele indisponibile (RESTRICTIVE = se aplica peste orice alta regula)
DROP POLICY IF EXISTS products_hide_out_of_stock ON products;
CREATE POLICY products_hide_out_of_stock ON products
  AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (stock_status IS DISTINCT FROM 'out_of_stock');
