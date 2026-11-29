import { NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { sessionDistributor } from "@/lib/distributors-server";

// Comenzile venite prin magazinul distribuitorului logat; el le schimba statusul.
const ORDER_STATUSES = ["in procesare", "finalizata", "livrat", "anulata", "retur"];

export async function GET(request: Request) {
  const d = await sessionDistributor(request);
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("distributor_id", d.id)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // doar ce ii trebuie distribuitorului (fara note interne, facturi, IP etc.)
  return NextResponse.json((data || []).map((o) => ({
    id: o.id, created_at: o.created_at, status: o.status,
    customer_name: o.customer_name, customer_phone: o.customer_phone, customer_email: o.customer_email,
    address: o.address, county: o.county, localitate: o.localitate, strada: o.strada, postal_code: o.postal_code, birth_date: o.birth_date, observations: o.observations,
    product_name: o.product_name, quantity: o.quantity, items: o.items,
    order_value: o.order_value, shipping_cost: o.shipping_cost, shipping_method: o.shipping_method,
    order_source: o.order_source,
    awb: o.fan_awb || o.sd_awb || o.eb_awb || o.awb_number || null,
  })));
}

export async function PATCH(request: Request) {
  const d = await sessionDistributor(request);
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const id = Number(body?.id);
  const status = String(body?.status || "");
  if (!id || !ORDER_STATUSES.includes(status)) return NextResponse.json({ error: "Status invalid." }, { status: 400 });
  const { data, error } = await supabase
    .from("orders").update({ status }).eq("id", id).eq("distributor_id", d.id).select("id, status").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Comanda nu e din magazinul tău." }, { status: 404 });
  return NextResponse.json(data);
}
