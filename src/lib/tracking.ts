const STORAGE_KEY = "order_source";

interface OrderSource {
  source: string;
  medium: string;
  campaign: string;
  label: string;
}

const REFERRER_MAP: Record<string, { source: string; medium: string }> = {
  "google.": { source: "google", medium: "organic" },
  "bing.": { source: "bing", medium: "organic" },
  "yahoo.": { source: "yahoo", medium: "organic" },
  "duckduckgo.": { source: "duckduckgo", medium: "organic" },
  "facebook.com": { source: "facebook", medium: "social" },
  "fb.com": { source: "facebook", medium: "social" },
  "instagram.com": { source: "instagram", medium: "social" },
  "tiktok.com": { source: "tiktok", medium: "social" },
  "twitter.com": { source: "twitter", medium: "social" },
  "x.com": { source: "twitter", medium: "social" },
  "pinterest.com": { source: "pinterest", medium: "social" },
  "youtube.com": { source: "youtube", medium: "social" },
};

function detectLabel(source: string, medium: string): string {
  if (medium === "cpc" || medium === "paid" || medium === "ads") return `${source} ads`;
  if (medium === "organic") return `${source} organic`;
  if (medium === "social") return `${source}`;
  if (medium === "email") return "email";
  if (source === "direct") return "direct";
  if (source) return source;
  return "direct";
}

// Sursa se pastreaza si in localStorage (30 de zile), nu doar in sesiunea
// tab-ului: clientul care revine peste cateva ore sau deschide un tab nou ar fi
// pierdut-o, iar primul referrer din tabul nou era chiar site-ul nostru
// („magicgift.ro / referral”). Domeniul propriu nu e niciodata o sursa.
const LONG_KEY = "order_source_v2";
const LONG_TTL_MS = 30 * 24 * 3600 * 1000;

function readLong(): OrderSource | null {
  try {
    const raw = localStorage.getItem(LONG_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as OrderSource & { at?: number };
    if (!v.at || Date.now() - v.at > LONG_TTL_MS) return null;
    return { source: v.source, medium: v.medium, campaign: v.campaign, label: v.label };
  } catch {
    return null;
  }
}

function save(data: OrderSource): void {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch {}
  try { localStorage.setItem(LONG_KEY, JSON.stringify({ ...data, at: Date.now() })); } catch {}
}

function isOwnHost(ref: string): boolean {
  try {
    const h = new URL(ref).hostname.replace(/^www\./, "");
    const own = window.location.hostname.replace(/^www\./, "");
    return h === own || h.endsWith("." + own) || h.endsWith(".vercel.app");
  } catch {
    return false;
  }
}

export function captureSource(): void {
  if (typeof window === "undefined") return;

  const params = new URLSearchParams(window.location.search);
  const utmSource = params.get("utm_source");
  const utmMedium = params.get("utm_medium");
  const utmCampaign = params.get("utm_campaign");
  // click-id-uri de la platformele de ads (auto-tagging, fara UTM)
  const gclid = params.get("gclid") || params.get("gbraid") || params.get("wbraid");
  const fbclid = params.get("fbclid");
  const ttclid = params.get("ttclid");
  const ref = (document.referrer || "").toLowerCase();
  const externalRef = !!ref && !isOwnHost(ref);

  // Fara semnal nou (navigare interna / tab nou din site): pastram sursa deja
  // stiuta — din sesiune, altfel din ultimele 30 de zile.
  if (!utmSource && !gclid && !fbclid && !ttclid && !externalRef) {
    if (sessionStorage.getItem(STORAGE_KEY)) return;
    const long = readLong();
    if (long) { save(long); return; }
  } else if (sessionStorage.getItem(STORAGE_KEY) && !utmSource && !gclid && !fbclid && !ttclid) {
    // In aceeasi sesiune, primul contact castiga (un referrer extern ulterior,
    // ex. intoarcerea de la plata, nu rescrie sursa).
    return;
  }

  let source = "";
  let medium = "";
  const campaign = utmCampaign || "";

  if (utmSource) {
    source = utmSource.toLowerCase();
    medium = (utmMedium || "").toLowerCase();
  } else if (gclid) {
    // click Google Ads fara UTM (auto-tagging) -> nu mai cade pe "google organic"
    source = "google";
    medium = "cpc";
  } else if (fbclid) {
    source = "facebook";
    medium = "paid";
  } else if (ttclid) {
    source = "tiktok";
    medium = "paid";
  } else if (externalRef) {
    let matched = false;
    for (const [domain, info] of Object.entries(REFERRER_MAP)) {
      if (ref.includes(domain)) {
        source = info.source;
        medium = info.medium;
        matched = true;
        break;
      }
    }
    if (!matched) {
      try {
        source = new URL(ref).hostname.replace("www.", "");
      } catch {
        source = "referral";
      }
      medium = "referral";
    }
  } else if (/(^|;\s*)_fbc=/.test(document.cookie)) {
    // Cookie-ul _fbc il pune pixelul Meta doar dupa un click pe reclama.
    source = "facebook";
    medium = "paid";
  } else {
    source = "direct";
    medium = "";
  }

  save({ source, medium, campaign, label: detectLabel(source, medium) });
}

export function getSource(): OrderSource {
  if (typeof window === "undefined") return { source: "", medium: "", campaign: "", label: "direct" };
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { source: "direct", medium: "", campaign: "", label: "direct" };
}
