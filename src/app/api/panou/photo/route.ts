import { NextResponse } from "next/server";
import { uploadToR2 } from "@/lib/r2";
import { sessionDistributor } from "@/lib/distributors-server";

// Poza de profil a distribuitorului logat (max 5 MB, doar imagini).
export async function POST(request: Request) {
  const d = await sessionDistributor(request);
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Alege o poză." }, { status: 400 });
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return NextResponse.json({ error: "Poza trebuie să fie JPG, PNG sau WebP." }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Poza e prea mare (maxim 5 MB)." }, { status: 400 });
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const url = await uploadToR2(Buffer.from(await file.arrayBuffer()), `distribuitori/${d.id}-${Date.now()}.${ext}`, file.type);
  return NextResponse.json({ url });
}
