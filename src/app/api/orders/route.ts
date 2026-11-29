import { NextResponse } from "next/server";
import { sendOrderEmail, sendClientEmail, type OrderEmailItem } from "@/lib/email";
import { getSiteConfig, resolveShippingCost } from "@/lib/site-config";
import { distributorForRequest, sendDistributorOrderEmail } from "@/lib/distributors-server";
import { phoneKey } from "@/lib/cart-recovery";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { normalizeQuantity, recalcCart, recalcProductsValue, TOLERANTA_RON } from "@/lib/order-pricing";

/** Acceptam doar dd.mm.yyyy si verificam ca e o data reala (nu 31.02.1990). */
function isValidBirthDate(value: string): boolean {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value);
  if (!m) return false;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return false;
  const now = new Date();
  return d <= now && year >= 1900;
}

/** Sursa comenzii vine din browser ca obiect ({label,...}) sau text. */
function orderSource(raw: unknown): string {
  if (typeof raw === "string") return raw.slice(0, 200);
  if (raw && typeof raw === "object") {
    const s = raw as Record<string, unknown>;
    return String(s.label || s.source || "").slice(0, 200);
  }
  return "";
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { customer_name, customer_phone, address } = body;

    if (!customer_name || !customer_phone || !address) {
      return NextResponse.json(
        { error: "Nume, telefon si adresa sunt obligatorii." },
        { status: 400 }
      );
    }

    const birthDate = String(body.birth_date || "").trim();
    if (!isValidBirthDate(birthDate)) {
      return NextResponse.json(
        { error: "Data nasterii este obligatorie si trebuie sa fie in formatul zz.ll.aaaa." },
        { status: 400 }
      );
    }

    const postalCode = String(body.postal_code || "").trim();
    if (!/^\d{6}$/.test(postalCode)) {
      return NextResponse.json(
        { error: "Codul postal este obligatoriu si trebuie sa aiba 6 cifre." },
        { status: 400 }
      );
    }

    const config = await getSiteConfig();
    const isCart = Array.isArray(body.items);

    let productId: number | null = null;
    let productName = "";
    let productSlug = "";
    let quantity = 1;
    let productsValue = 0;
    let shippingCost = 0;
    let orderValue = 0;
    let observations = String(body.observations || "").slice(0, 2000);
    let items: OrderEmailItem[] = [];

    if (isCart) {
      // Comanda din cos (/cos): fiecare pret din DB x cantitate, transportul o
      // singura data pe valoarea intregului cos (lib/cart.ts computeCartTotals —
      // aceeasi functie ca in browser). Daca suma trimisa difera, refuzam cu 409
      // si trimitem preturile corecte, ca browserul sa-si actualizeze cosul.
      const r = await recalcCart(body.items, config);
      if (!r.ok) {
        return NextResponse.json({ error: r.error, missing: r.missing || [] }, { status: 409 });
      }
      const { lines, totals } = r;
      if (Math.abs(totals.total - (Number(body.order_value) || 0)) > TOLERANTA_RON) {
        console.warn("Total cos respins", { trimis: body.order_value, calculat: totals.total });
        return NextResponse.json(
          {
            error: `Prețurile din coș s-au actualizat. Totalul corect este ${totals.total} RON — verifică și apasă din nou „Plasează comanda”.`,
            expected: {
              total: totals.total,
              products_total: totals.productsTotal,
              shipping: totals.shipping,
              unit_prices: Object.fromEntries(lines.map((l) => [String(l.product_id), l.unit_price])),
            },
          },
          { status: 409 }
        );
      }
      const first = lines[0];
      const n = lines.length;
      productId = first.product_id;
      productSlug = first.product_slug;
      productName = n > 1 ? `${first.product_name} (+${n - 1} ${n - 1 === 1 ? "produs" : "produse"})` : first.product_name;
      quantity = first.quantity;
      productsValue = totals.productsTotal;
      shippingCost = totals.shipping;
      orderValue = totals.total;
      items = lines.map((l) => ({
        product_id: l.product_id,
        product_name: l.product_name,
        product_slug: l.product_slug,
        quantity: l.quantity,
        unit_price: l.unit_price,
        line_total: l.line_total,
        image_url: l.image_url,
        page_path: l.page_path,
      }));
      // Lista completa si in observatii: se vede in admin / email / AWB chiar
      // daca coloana `items` nu exista inca (scripts/sql/add-order-items.sql).
      if (n > 1) {
        const lista = items.map((it, i) => `${i + 1}. ${it.product_name} × ${it.quantity} — ${it.line_total} RON`).join("\n");
        observations = [`COMANDĂ CU ${n} PRODUSE:\n${lista}`, observations.trim()].filter(Boolean).join("\n");
      }
    } else {
      // Formularul vechi, de un singur produs (pagini ramase in cache).
      quantity = normalizeQuantity(body.quantity);
      const server = await recalcProductsValue(body.product_id, quantity);
      const clientProductsValue = Number(body.products_value) || 0;
      if (server && Math.abs(server.productsValue - clientProductsValue) > TOLERANTA_RON) {
        console.warn(
          `Comanda: valoarea trimisa (${clientProductsValue}) difera de cea din baza (${server.productsValue}) pentru produsul ${body.product_id} x${quantity} — se foloseste cea din baza.`
        );
      }
      productId = Number(body.product_id) || null;
      productName = server?.name || body.product_name || "";
      productSlug = server?.slug || body.product_slug || "";
      productsValue = server ? server.productsValue : clientProductsValue;
      shippingCost = resolveShippingCost(productsValue, config);
      orderValue = productsValue > 0 ? productsValue + shippingCost : Number(body.order_value) || 0;
      if (productsValue <= 0) shippingCost = Number(body.shipping_cost) || 0;
    }

    // Comanda venita prin magazinul unui distribuitor (subdomeniu sau linkul lui, 30 de zile).
    const distributor = await distributorForRequest(request).catch(() => null);

    const { createOrder } = await import("@/lib/db");
    const order = await createOrder({
      product_id: productId,
      product_name: productName,
      product_slug: productSlug,
      quantity,
      customer_name,
      customer_phone,
      customer_email: body.customer_email || "",
      address,
      observations,
      order_value: orderValue,
      shipping_cost: shippingCost,
      shipping_method: body.shipping_method || "",
      locker_id: body.locker_id || null,
      order_source: orderSource(body.order_source),
      custom_field_values: body.custom_field_values || {},
      birth_date: birthDate,
      postal_code: postalCode,
      // Adresa si pe bucati, in coloane separate — vezi @/lib/address.
      county: String(body.county || "").trim(),
      localitate: String(body.localitate || "").trim(),
      strada: String(body.strada || "").trim(),
      ...(isCart ? { items } : {}),
      ...(distributor ? { distributor_id: distributor.id } : {}),
    });

    // Cosul abandonat al aceluiasi client (alt dispozitiv / alta sesiune) nu mai primeste mesaje de recuperare.
    const orderPhone = phoneKey(String(body.customer_phone || ""));
    if (orderPhone) {
      await supabaseAdmin.from("abandoned_carts").update({ resolved_at: new Date().toISOString() })
        .eq("normalized_phone", orderPhone).is("resolved_at", null)
        .then(({ error }) => { if (error) console.error("abandoned_carts resolve:", error.message); });
    }

    const emailErrors: string[] = [];
    // Emailurile arata cifrele salvate in comanda, nu ce a trimis clientul.
    const emailData = {
      customer_name,
      customer_phone,
      customer_email: body.customer_email || "",
      address,
      birth_date: birthDate,
      postal_code: postalCode,
      observations: String(body.observations || ""),
      order_id: order.id,
      product_name: order.product_name,
      quantity: order.quantity,
      items: isCart ? items : undefined,
      products_value: productsValue,
      order_value: order.order_value,
      shipping_cost: order.shipping_cost,
      distributor: distributor ? { name: distributor.name, slug: distributor.slug, phone: distributor.whatsapp || distributor.phone } : undefined,
    };

    try {
      await sendOrderEmail(emailData);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`Admin email failed for order #${order.id}:`, msg);
      emailErrors.push(`Admin email: ${msg}`);
    }

    if (distributor) {
      try {
        await sendDistributorOrderEmail(distributor, {
          ...emailData,
          lines: isCart
            ? items.map((it) => ({ name: it.product_name, quantity: it.quantity, total: it.line_total }))
            : [{ name: order.product_name, quantity: order.quantity, total: productsValue || undefined }],
        });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error(`Distributor email failed for order #${order.id}:`, msg);
        emailErrors.push(`Distributor email: ${msg}`);
      }
    }

    try {
      await sendClientEmail(emailData);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`Client email failed for order #${order.id}:`, msg);
      emailErrors.push(`Client email: ${msg}`);
    }

    return NextResponse.json(
      {
        ...order,
        items: isCart ? items : undefined,
        products_value: productsValue,
        email_errors: emailErrors.length > 0 ? emailErrors : undefined,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Order creation failed:", error);
    return NextResponse.json(
      { error: "Comanda nu a putut fi salvata. Incearca din nou.", details: String(error) },
      { status: 500 }
    );
  }
}
