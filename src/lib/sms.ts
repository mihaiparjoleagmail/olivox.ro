// Trimitere SMS prin smso.ro, contul comun al site-urilor (din 24 dec. 2026, inainte smsadvert.ro).
// Documentatia: https://api-docs.smso.ro. In Vercel: SMSO_API_KEY (expira la 365 de zile de la
// generare) si, optional, SMSO_SENDER_ID (implicit 4, numarul scurt).

const SMSO_URL = "https://app.smso.ro/api/v1/send";

const ERORI: Record<number, string> = {
  400: "cerere invalida",
  401: "cheie API invalida sau expirata",
  402: "credit insuficient",
  403: "mesajul contine cuvinte interzise",
  405: "destinatarul s-a dezabonat",
  409: "prea multe mesaje pe minut",
  422: "numar international nepermis",
};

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

/**
 * „marketing” (implicit): smso.ro nu trimite celor dezabonati la ei. Toate SMS-urile
 * magazinului (cos abandonat, cerere de recenzie) sunt de tipul asta.
 * Textul erorii conteaza: „credit” opreste coada, „HTTP …” permite reincercarea (sms-recenzii.ts).
 */
export async function sendSms(
  phone: string,
  message: string,
  type: "marketing" | "transactional" = "marketing"
): Promise<{ ok: boolean; error?: string }> {
  const key = process.env.SMSO_API_KEY?.replace(/\s+/g, "");
  if (!key) {
    console.warn("[sms] SMSO_API_KEY nu este configurat — trimitere sarita.");
    return { ok: false, error: "SMSO_API_KEY not configured" };
  }
  const to = normalizePhoneSms(phone);
  if (!to || !isMobileRo(to)) {
    return { ok: false, error: `Numar non-mobil (${phone}) — SMS-ul nu se poate livra.` };
  }
  try {
    const res = await fetch(SMSO_URL, {
      method: "POST",
      headers: { "X-Authorization": key, Accept: "application/json" },
      body: new URLSearchParams({ sender: process.env.SMSO_SENDER_ID?.trim() || "4", to, body: stripDiacritics(message), type }),
    });
    const text = await res.text().catch(() => "");
    let json: { status?: number; responseToken?: string } = {};
    try {
      json = JSON.parse(text);
    } catch {
      // raspuns care nu e JSON
    }
    // Codul poate veni si in corp, nu doar ca status HTTP.
    const cod = res.ok ? json.status ?? res.status : res.status;
    if (cod === 200 && json.responseToken) return { ok: true };
    console.error(`[sms] smso ${cod}:`, text.slice(0, 200));
    return { ok: false, error: `HTTP ${cod} ${ERORI[cod] ?? "raspuns neasteptat"}` };
  } catch (err) {
    console.error("[sms] fetch error:", err);
    return { ok: false, error: String(err) };
  }
}
