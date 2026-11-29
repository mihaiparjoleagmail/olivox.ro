import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { MYSNEP_REGISTER_URL } from "@/lib/distributors";

// Ghidul distribuitorului aprobat: inregistrarea pe mysnep, reguli, ce face
// cand primeste o comanda, cum vorbeste cu clientul, cum vinde mai mult.
// Linkul apare in emailul de bun venit (lib/distributors-server.ts).

const URL = "https://olivox.ro/instructiuni-distribuitor";

export const metadata: Metadata = {
  title: "Instrucțiuni pentru distribuitori | Olivox",
  description:
    "Ghidul distribuitorului Olivox: înregistrarea pe mySnep, regulile de respectat, ce faci când primești o comandă, cum vorbești cu clientul și cum vinzi mai mult.",
  alternates: { canonical: URL },
  robots: { index: false, follow: true },
  openGraph: {
    title: "Instrucțiuni pentru distribuitori Olivox",
    description: "Reguli, pașii unei comenzi, cum vorbești cu clientul și cum vinzi mai mult.",
    url: URL,
    type: "website",
    siteName: "olivox.ro",
    locale: "ro_RO",
    images: [{ url: "https://olivox.ro/og-default.jpg", alt: "Instrucțiuni pentru distribuitori — olivox.ro", width: 1200, height: 630 }],
  },
};

const RULES_DO: string[] = [
  "Vinzi prin magazinul tău online (numele-tău.olivox.ro), pe Facebook, Instagram, TikTok, WhatsApp și prin recomandări directe.",
  "Spui mereu că suplimentele sunt „supliment alimentar”, nu medicament.",
  "Vorbești prudent despre beneficii: „poate susține”, „contribuie la”, „tradițional asociat cu”.",
  "Le spui clienților cu probleme de sănătate, însărcinatelor, celor care alăptează sau iau medicamente să întrebe întâi medicul.",
  "Folosești prețurile din magazinul tău: se iau după prețurile Snep și se actualizează singure. Totalul exact îl confirmi cu clientul înainte să-i trimiți linkul de plată.",
  "Răspunzi repede și politicos. Clientul care așteaptă o zi, de obicei, nu mai cumpără.",
  "Păstrezi confidențiale datele clienților (telefon, adresă, email). Le folosești doar pentru comanda lor.",
];

const RULES_DONT: string[] = [
  "Nu vinzi pe eMAG, OLX, Amazon, Bol sau alte marketplace-uri. Regulamentul Snep interzice asta.",
  "Nu spui că un produs „tratează”, „vindecă”, „previne” sau „curează” vreo boală.",
  "Nu promiți kilograme slăbite într-un anumit timp („10 kg în 30 de zile”).",
  "Nu recomanzi doze mai mari decât cele scrise pe etichetă și nu compari produsele cu medicamentele.",
  "La cosmetice nu promiți rezultate garantate și nu le compari cu botoxul sau cu intervențiile estetice.",
  "Nu încasezi bani cash sau în contul tău pentru produse. Plata se face doar cu cardul, direct către Snep.",
  "Nu promiți nimănui că livrăm cu plata ramburs la curier. Nu livrăm așa.",
  "Când recrutezi alți distribuitori, nu promiți venituri („câștigi 5.000 de lei pe lună”). Veniturile depind de efortul fiecăruia și nu sunt garantate.",
  "Nu postezi poze sau texte copiate de pe site-urile altor distribuitori. Folosește materialele de pe olivox.ro sau fă-le pe ale tale.",
];

const ORDER_STEPS: { title: string; text: string }[] = [
  { title: "Primești emailul „Comandă nouă”", text: "Comanda apare și în panoul tău, cu statusul „Nouă / în lucru”. Acolo vezi produsele, totalul, telefonul și adresa clientului." },
  { title: "Suni sau scrii clientului pe WhatsApp, în aceeași zi", text: "Te prezinți, îi mulțumești pentru comandă și confirmi produsele, cantitățile, adresa de livrare și totalul (produse + transport)." },
  { title: "Plasezi comanda în mySnep", text: "Din contul tău de Responsabil pe mySnep introduci comanda cu datele clientului. Dacă nu știi încă cum se face, sună-ne și o facem împreună." },
  { title: "Îi trimiți clientului linkul de plată Snep", text: "Pe WhatsApp sau pe email. Îi explici că plata se face cu cardul, direct către Snep, prin link securizat. Nu se plătește nimic la curier." },
  { title: "Verifici plata și schimbi statusul", text: "După ce clientul plătește, treci comanda în panou pe „Plătită / confirmată”. Dacă nu plătește în 1-2 zile, revii politicos cu un mesaj." },
  { title: "Urmărești livrarea", text: "Livrarea durează de obicei 3-5 zile lucrătoare. Când coletul a ajuns, treci comanda pe „Livrată”." },
  { title: "Revii după câteva zile", text: "Întrebi dacă a ajuns totul în regulă și dacă are întrebări despre utilizare. Așa se nasc clienții care revin." },
];

const PHRASES: { situation: string; text: string }[] = [
  {
    situation: "Primul mesaj după comandă",
    text: "Bună ziua, sunt [prenumele tău], consultant Olivox. Vă mulțumesc pentru comanda de pe [numele-tău].olivox.ro! Vă confirm: [produsele], livrare la [adresa], total [suma] lei cu transportul. E corect?",
  },
  {
    situation: "Când trimiți linkul de plată",
    text: "Vă trimit linkul de plată cu cardul. Plata merge direct la Snep, producătorul italian, printr-o pagină securizată. După plată, coletul pleacă prin curier și ajunge în 3-5 zile lucrătoare.",
  },
  {
    situation: "Când clientul întreabă dacă produsul „vindecă” ceva",
    text: "Este un supliment alimentar, nu un medicament, deci nu tratează boli. Poate susține organismul ca parte dintr-un stil de viață echilibrat. Dacă urmați un tratament, vă rog să întrebați și medicul înainte.",
  },
  {
    situation: "Când clientul vrea plată ramburs",
    text: "Înțeleg. Din păcate, Snep nu lucrează cu plata la curier, ci doar cu cardul, printr-un link securizat. Dacă aveți nevoie, vă explic pas cu pas cum se face.",
  },
  {
    situation: "Mesajul de după livrare",
    text: "Bună ziua! A ajuns coletul în regulă? Dacă aveți întrebări despre cum se folosește produsul, vă stau la dispoziție.",
  },
];

const SELL_MORE: { icon: string; title: string; text: string }[] = [
  { icon: "🔗", title: "Pune linkul peste tot", text: "În bio-ul de pe Instagram și TikTok, pe Facebook la „Despre”, în statusul de WhatsApp." },
  { icon: "🙋", title: "Completează-ți profilul", text: "Din panou adaugă o poză reală, numărul de WhatsApp și câteva cuvinte despre tine. Oamenii cumpără de la oameni, nu de la logo-uri." },
  { icon: "🌿", title: "Folosește tu produsele", text: "Povestește sincer experiența ta, fără exagerări. O părere reală convinge mai mult decât orice reclamă." },
  { icon: "📅", title: "Postează constant", text: "2-3 postări pe săptămână sunt mai bune decât 10 într-o zi și apoi pauză. Alternează: un produs, un sfat, o întrebare, o poveste." },
  { icon: "📚", title: "Trimite articole, nu doar prețuri", text: "Pe olivox.ro găsești ghiduri și articole despre produse. Un link spre un articol util pornește o discuție mai ușor decât o ofertă." },
  { icon: "💬", title: "Răspunde repede", text: "Activează notificările pe email și pe WhatsApp. Un răspuns în prima oră face des diferența dintre o vânzare și un client pierdut." },
  { icon: "🔁", title: "Ține legătura cu clienții", text: "Suplimentele se termină. După 3-4 săptămâni întreabă-i dacă vor să comande din nou. Clienții care revin sunt baza afacerii tale." },
  { icon: "🤝", title: "Cere recomandări", text: "Un client mulțumit are prieteni cu aceleași nevoi. Roagă-l, frumos, să dea linkul mai departe." },
  { icon: "❓", title: "Întreabă-ne", text: "Dacă nu știi ce să răspunzi la o întrebare despre un produs, nu inventa. Scrie-ne și îți răspundem noi." },
];

export default function InstructiuniDistribuitorPage() {
  return (
    <div className="page-wrapper">
      <Header />
      <main className="dist-page">
        <section className="dist-section">
          <div className="eyebrow">★ Pentru distribuitori</div>
          <h1 className="dist-guide__title">Instrucțiuni pentru distribuitorii Olivox</h1>
          <p className="dist-guide__lead">
            Bine ai venit în echipă! Aici găsești tot ce ai nevoie ca să începi: ultimul pas de înregistrare,
            regulile pe care le respectăm toți, ce faci când primești o comandă, cum vorbești cu clienții și cum
            vinzi mai mult. Păstrează pagina la îndemână.
          </p>
          <nav className="dist-guide__toc" aria-label="Cuprins">
            <a href="#inregistrare">1. Înregistrarea pe mySnep</a>
            <a href="#reguli">2. Reguli</a>
            <a href="#comanda">3. Când primești o comandă</a>
            <a href="#client">4. Cum vorbești cu clientul</a>
            <a href="#vanzari">5. Cum vinzi mai mult</a>
          </nav>
        </section>

        <section className="dist-section" id="inregistrare">
          <div className="eyebrow">Pasul obligatoriu</div>
          <h2>1. Înregistrează-te și pe mySnep</h2>
          <div className="dist-guide__box">
            <p>
              Ca să continui procesul de înscriere, trebuie să te înregistrezi și pe platforma Snep, mySnep.
              Fără acest pas nu poți plasa comenzi și nu primești comisioanele.
            </p>
            <ol className="dist-steps">
              <li>Deschide pagina <a href={MYSNEP_REGISTER_URL} target="_blank" rel="noopener noreferrer">www.mysnep.com/ro/400178409</a>.</li>
              <li>Apasă butonul <strong>„Vreau să mă înregistrez ca Responsabil”</strong>.</li>
              <li>Completează datele cerute și urmează pașii până la final.</li>
            </ol>
            <p><strong>Dacă nu reușești, facem împreună acest pas.</strong> Sună-ne sau scrie-ne și te ghidăm.</p>
            <p style={{ margin: 0 }}>
              <a href={MYSNEP_REGISTER_URL} target="_blank" rel="noopener noreferrer" className="dist-cta__btn">
                Mă înregistrez pe mySnep
              </a>
            </p>
          </div>
        </section>

        <section className="dist-section" id="reguli">
          <div className="eyebrow">Reguli</div>
          <h2>2. Regulile pe care le respectăm toți</h2>
          <div className="dist-guide__cols">
            <div className="dist-card">
              <h3>✓ Ce faci</h3>
              <ul className="dist-guide__list dist-guide__list--do">
                {RULES_DO.map((r) => <li key={r}>{r}</li>)}
              </ul>
            </div>
            <div className="dist-card">
              <h3>✕ Ce nu faci</h3>
              <ul className="dist-guide__list dist-guide__list--dont">
                {RULES_DONT.map((r) => <li key={r}>{r}</li>)}
              </ul>
            </div>
          </div>
        </section>

        <section className="dist-section" id="comanda">
          <div className="eyebrow">Pas cu pas</div>
          <h2>3. Ce faci când primești o comandă</h2>
          <ol className="dist-steps">
            {ORDER_STEPS.map((s) => (
              <li key={s.title}><strong>{s.title}.</strong> {s.text}</li>
            ))}
          </ol>
          <p className="dist-guide__note">
            Dacă clientul vrea să renunțe la produse, are drept de retur 14 zile, direct cu Snep. Detaliile sunt pe
            pagina <a href="/livrare-si-retur">Livrare și retur</a>. Trimite-i linkul și ajută-l cu cererea.
          </p>
        </section>

        <section className="dist-section" id="client">
          <div className="eyebrow">Comunicare</div>
          <h2>4. Cum vorbești cu clientul</h2>
          <ul className="dist-guide__list dist-guide__list--do" style={{ maxWidth: 760 }}>
            <li>Ești prietenos(oasă) și răbdător(oare). Mulți clienți comandă online pentru prima dată.</li>
            <li>Asculți întâi ce caută omul, apoi recomanzi. Nu-i vinde tot catalogul.</li>
            <li>Spui adevărul: dacă un produs nu e potrivit pentru cineva, îi spui. Câștigi încredere pe termen lung.</li>
            <li>Nu insiști și nu presezi. „Citește, întreabă, apoi decide” convinge mai mult decât „ultima ofertă”.</li>
            <li>Scrii corect și clar, cu diacritice, fără prea multe emoticoane în discuțiile despre comandă.</li>
          </ul>
          <h3 className="dist-guide__subtitle">Mesaje de folosit (adaptează-le cu vorbele tale)</h3>
          <div className="dist-faq">
            {PHRASES.map((p) => (
              <details key={p.situation}>
                <summary>{p.situation}</summary>
                <p>„{p.text}”</p>
              </details>
            ))}
          </div>
        </section>

        <section className="dist-section" id="vanzari">
          <div className="eyebrow">Sfaturi</div>
          <h2>5. Cum vinzi mai mult</h2>
          <div className="dist-grid">
            {SELL_MORE.map((a) => (
              <article key={a.title} className="dist-card">
                <div className="dist-card__icon" aria-hidden="true">{a.icon}</div>
                <h3>{a.title}</h3>
                <p>{a.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="dist-cta">
          <h2>Ai o întrebare?</h2>
          <p>Nu ești singur(ă). Scrie-ne sau sună-ne și te ajutăm, inclusiv cu înregistrarea pe mySnep.</p>
          <a href="/contact" className="dist-cta__btn">Contactează-ne</a>
          <p style={{ margin: "14px 0 0" }}><a href="/panou" style={{ color: "#fff" }}>Intră în panoul tău →</a></p>
        </section>

        <p className="dist-disclaimer">
          Activitatea de distribuitor Snep este o activitate independentă. Veniturile depind exclusiv de efortul și
          vânzările fiecăruia și nu sunt garantate. Comisioanele se acordă de Snep, conform planului oficial de
          compensare. Suplimentele alimentare nu sunt medicamente și nu sunt destinate tratării, prevenirii sau
          vindecării vreunei boli.
        </p>
      </main>
      <Footer />
    </div>
  );
}
