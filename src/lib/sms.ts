// SMS prin smsadvert.ro: acelasi cont si aceeasi integrare ca la tablostar.ro / ghidulfunerar.ro
// (copiat din E:\tablostar\site\src\lib\sms.ts, testat in productie acolo).
// Token: SMS_API_TOKEN (Vercel, Production).

const SMS_API_URL = "https://www.smsadvert.ro/api/sms/";

/** SMS-urile standard nu au diacritice. */
function stripDiacritics(text: string): string {
  const map: Record<string, string> = {
    "ă": "a", "â": "a", "î": "i", "ș": "s", "ț": "t",
    "Ă": "A", "Â": "A", "Î": "I", "Ș": "S", "Ț": "T",
    "ş": "s", "ţ": "t", "Ş": "S", "Ţ": "T",
  };
  return text.replace(/[ăâîșțĂÂÎȘȚşţŞŢ]/g, (ch) => map[ch] || ch);
}

/** Numar romanesc -> +40XXXXXXXXX. */
export function normalizePhoneSms(raw: string): string | null {
  const num = raw.replace(/[^0-9+]/g, "");
  if (num.startsWith("+40") && num.length === 12) return num;
  if (num.startsWith("0040") && num.length === 13) return "+" + num.slice(2);
  if (num.startsWith("40") && num.length === 11) return "+" + num;
  if (num.startsWith("0") && num.length === 10) return "+4" + num;
  return null;
}

/** Doar 07xx e mobil; pe fixe providerul raspunde uneori 200 fara sa livreze. */
export function isMobileRo(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const n = normalizePhoneSms(String(raw));
  return n != null && n.startsWith("+407");
}

export async function sendSms(phone: string, message: string): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.SMS_API_TOKEN;
  if (!token) return { ok: false, error: "SMS_API_TOKEN nu este configurat" };
  const normalized = normalizePhoneSms(phone);
  if (!normalized || !isMobileRo(normalized)) return { ok: false, error: `Numar non-mobil (${phone})` };
  try {
    const res = await fetch(SMS_API_URL, {
      method: "POST",
      headers: {
        Authorization: token.startsWith("Bearer ") ? token : `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ phone: normalized, shortTextMessage: stripDiacritics(message), sendAsShort: true }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error(`[sms] HTTP ${res.status}:`, body);
      return { ok: false, error: `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.error("[sms] fetch error:", err);
    return { ok: false, error: String(err) };
  }
}
