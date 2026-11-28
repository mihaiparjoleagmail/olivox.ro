import { NextResponse } from "next/server";
import { getApprovedBySlug } from "@/lib/distributors-server";

// Datele publice ale magazinului unui distribuitor (ana.olivox.ro): nume,
// WhatsApp/telefon, poza, prezentarea. Fara email, cod Snep sau note.
export async function GET(request: Request) {
  const slug = (new URL(request.url).searchParams.get("slug") || "").toLowerCase();
  const d = await getApprovedBySlug(slug);
  if (!d) return NextResponse.json(null, { headers: { "Cache-Control": "public, s-maxage=60" } });
  return NextResponse.json(
    { slug: d.slug, name: d.name, phone: d.whatsapp || d.phone, email: d.email, bio: d.bio, photo_url: d.photo_url },
    { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=600" } }
  );
}
