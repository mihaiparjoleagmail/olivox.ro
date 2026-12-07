import { NextResponse } from "next/server";
import { getOrders, updateOrderStatus, deleteOrder } from "@/lib/db";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";

const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASS = process.env.ADMIN_PASS || "olivox2026!";

function checkAuth(request: Request): boolean {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Basic ")) return false;
  const decoded = atob(auth.slice(6));
  const [user, pass] = decoded.split(":");
  return user === ADMIN_USER && pass === ADMIN_PASS;
}

export async function GET(request: Request) {
  if (!checkAuth(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const orders = await getOrders();
    return NextResponse.json(orders);
  } catch (error) {
    return NextResponse.json(
      { error: "Failed to fetch orders", details: String(error) },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  if (!checkAuth(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { id, ...fields } = body;
    if (fields.status && Object.keys(fields).length === 1) {
      const order = await updateOrderStatus(id, fields.status);
      return NextResponse.json(order);
    }
    // Full update
    const update: Record<string, unknown> = {};
    for (const key of ["status", "customer_name", "customer_phone", "customer_email", "birth_date", "postal_code", "address", "county", "localitate", "strada", "product_name", "product_slug", "quantity", "observations", "custom_field_values", "order_value", "shipping_cost", "locker_id", "shipping_method", "awb_number", "awb_status", "fan_awb", "fan_status", "sd_awb", "sd_status", "eb_awb", "eb_status", "ramburs", "fgo_serie", "fgo_numar", "fgo_link", "admin_notes"]) {
      if (fields[key] !== undefined) update[key] = fields[key];
    }
    let res = await supabase.from("orders").update(update).eq("id", id).select().single();

    // Migrarea scripts/sql/add-birthdate-postalcode.sql poate sa nu fi rulat
    // inca: salvam restul campurilor in loc sa pice tot formularul de editare.
    if (res.error && (res.error.code === "PGRST204" || res.error.code === "42703")) {
      const optional = ["birth_date", "postal_code", "shipping_cost"].filter((k) => k in update);
      if (optional.length > 0) {
        console.error(`orders: coloane lipsa (${optional.join(", ")}) — ruleaza migrarile din scripts/sql/`);
        for (const key of optional) delete update[key];
        res = await supabase.from("orders").update(update).eq("id", id).select().single();
      }
    }

    if (res.error) throw res.error;
    return NextResponse.json(res.data);
  } catch (error) {
    return NextResponse.json(
      { error: "Failed to update order", details: String(error) },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  if (!checkAuth(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await request.json();
    await deleteOrder(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: "Failed to delete order", details: String(error) },
      { status: 500 }
    );
  }
}
