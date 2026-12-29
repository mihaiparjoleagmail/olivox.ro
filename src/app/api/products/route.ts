import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { listProducts } from "@/lib/products-list";


export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const category = searchParams.get("category");
  const slug = searchParams.get("slug");
  const page = parseInt(searchParams.get("page") || "1");
  const perPage = parseInt(searchParams.get("per_page") || "24");

  // Single product by slug
  if (slug) {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .eq("slug", slug)
      .single();

    if (error || !data) {
      return NextResponse.json({ product: null }, { status: 404 });
    }

    // Resolve addon groups into custom_fields
    if (data.addon_group_ids?.length) {
      const { data: settingsRow } = await supabaseAdmin.from("settings").select("value").eq("key", "addon_groups").single();
      if (settingsRow) {
        try {
          const groups = JSON.parse(settingsRow.value);
          const groupFields = (data.addon_group_ids as string[])
            .flatMap((gid: string) => {
              const group = groups.find((g: { id: string; fields: unknown[] }) => g.id === gid);
              return group?.fields || [];
            });
          data.custom_fields = [...groupFields, ...(data.custom_fields || [])];
        } catch { /* ignore parse errors */ }
      }
    }

    return NextResponse.json({ product: data });
  }
  const r = await listProducts(supabase, searchParams);
  return NextResponse.json(r.body, { status: r.status });
}
