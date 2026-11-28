import { NextResponse } from "next/server";
import { deleteSession, exchangeLoginToken, sessionCookie } from "@/lib/distributors-server";

// POST {t}: linkul din email -> cookie de sesiune (30 de zile). DELETE: iesire.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const session = await exchangeLoginToken(String(body?.t || ""));
  if (!session) {
    return NextResponse.json({ error: "Linkul a expirat sau a fost deja folosit. Cere unul nou mai jos." }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.headers.append("Set-Cookie", sessionCookie(request, session, 30 * 86400));
  return res;
}

export async function DELETE(request: Request) {
  await deleteSession(request);
  const res = NextResponse.json({ ok: true });
  res.headers.append("Set-Cookie", sessionCookie(request, "", 0));
  return res;
}
