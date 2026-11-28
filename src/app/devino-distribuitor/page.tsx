import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import DistribuitorForm from "./DistribuitorForm";

const URL = "https://olivox.ro/devino-distribuitor";

export const metadata: Metadata = {
  title: "Devino distribuitor Snep — magazin online propriu | Olivox",
  description:
    "Devino distribuitor Snep alături de Olivox: primești magazinul tău online cu tot catalogul, fără stoc și fără încasări de gestionat. Înscriere rapidă, te sunăm noi.",
  alternates: { canonical: URL },
  openGraph: {
    title: "Devino distribuitor Snep alături de Olivox",
    description: "Magazin online propriu cu tot catalogul Snep, fără stoc. Înscriere rapidă: nume, telefon, email.",
    url: URL,
    type: "website",
    siteName: "olivox.ro",
    locale: "ro_RO",
    images: [{ url: "https://olivox.ro/og-default.jpg", alt: "Devino distribuitor Snep — olivox.ro", width: 1200, height: 630 }],
  },
};

const FAQ: { q: string; a: string }[] = [
  {
    q: "Trebuie să cumpăr stoc de produse?",
    a: "Nu. Clientul comandă din magazinul tău, plătește online direct către Snep, iar coletul pleacă de la noi. Tu nu ții marfă acasă și nu umbli cu bani.",
  },
  {
    q: "Cât pot câștiga?",
    a: "Nu promitem o sumă. Comisioanele sunt plătite de Snep, după planul lor oficial de compensare, și depind în întregime de vânzările și de activitatea fiecăruia. La telefon îți explicăm planul exact, ca să decizi informat.",
  },
  {
    q: "Am nevoie de firmă?",
    a: "Activitatea de distribuitor este una independentă. Condițiile de înregistrare (persoană fizică sau firmă) sunt cele stabilite de Snep pentru România și ți le explicăm înainte să decizi.",
  },
  {
    q: "Ce primesc concret după aprobare?",
    a: "O adresă de magazin a ta (de exemplu ana.olivox.ro) pe care o poți distribui pe Facebook, Instagram, TikTok sau WhatsApp, cu tot catalogul Snep și cu datele tale de contact. Comenzile venite prin magazinul tău sunt ale tale.",
  },
  {
    q: "Pot vinde produsele pe eMAG sau OLX?",
    a: "Nu. Regulamentul Snep nu permite vânzarea pe marketplace-uri (eMAG, OLX, Amazon etc.). Vinzi prin magazinul tău online, social media, WhatsApp și recomandări directe.",
  },
  {
    q: "Mă obligă înscrierea la ceva?",
    a: "Nu. Formularul doar ne spune că ești interesat(ă). Te sunăm, îți explicăm tot și abia apoi decizi dacă mergi mai departe.",
  },
];

const jsonLd = [
  {
    "@context": "https://schema.org",
    "@type": "WebPage",
    url: URL,
    name: "Devino distribuitor Snep",
    description: "Înscriere ca distribuitor independent Snep în rețeaua Olivox.",
  },
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  },
];

const ADVANTAGES: { icon: string; title: string; text: string }[] = [
  { icon: "🛍️", title: "Magazinul tău online", text: "Primești o adresă proprie, gen ana.olivox.ro, cu tot catalogul Snep. O trimiți oricui, cu un singur link." },
  { icon: "📦", title: "Fără stoc, fără colete", text: "Nu cumperi marfă în avans. Comanda se livrează prin curier, direct la clientul tău." },
  { icon: "💳", title: "Fără bani de gestionat", text: "Clientul plătește online cu cardul, direct către Snep. Tu nu încasezi și nu dai rest." },
  { icon: "🌿", title: "Produse italiene", text: "Suplimente alimentare, alimente funcționale și cosmetice naturale Snep, fabricate în Italia." },
  { icon: "🤝", title: "Nu ești singur(ă)", text: "Te ajutăm la început: cum prezinți produsele, ce postezi, cum răspunzi la întrebările clienților." },
  { icon: "⏰", title: "Programul îl alegi tu", text: "Activitate independentă, potrivită și ca preocupare în paralel cu jobul tău." },
];

export default function DevinoDistribuitorPage() {
  return (
    <div className="page-wrapper">
      <Header />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <main className="dist-page">
        <section className="dist-hero">
          <div className="dist-hero__text">
            <div className="eyebrow">★ Devino distribuitor</div>
            <h1>Magazinul tău online cu produse Snep, fără stoc și fără investiție în marfă</h1>
            <p className="dist-hero__lead">
              Intră în echipa Olivox ca distribuitor independent Snep. Primești magazinul tău online, cu tot
              catalogul, pe care îl trimiți prietenilor, clienților și urmăritorilor tăi. Comenzile venite prin
              linkul tău sunt ale tale.
            </p>
            <ul className="dist-hero__checks">
              <li>Înscriere în 30 de secunde: nume, telefon, email</li>
              <li>Te sunăm noi și îți explicăm tot, fără obligații</li>
              <li>După aprobare primești linkul magazinului tău</li>
            </ul>
          </div>
          <div className="dist-hero__form" id="inscriere">
            <DistribuitorForm />
          </div>
        </section>

        <section className="dist-section">
          <div className="eyebrow">Avantaje</div>
          <h2>Ce primești ca distribuitor Olivox</h2>
          <div className="dist-grid">
            {ADVANTAGES.map((a) => (
              <article key={a.title} className="dist-card">
                <div className="dist-card__icon" aria-hidden="true">{a.icon}</div>
                <h3>{a.title}</h3>
                <p>{a.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="dist-section">
          <div className="eyebrow">Cum funcționează</div>
          <h2>Patru pași până la primul tău client</h2>
          <ol className="dist-steps">
            <li><strong>Te înscrii</strong> cu formularul de pe această pagină.</li>
            <li><strong>Te sunăm</strong>, îți explicăm planul Snep și răspundem la întrebări.</li>
            <li><strong>Te înregistrăm</strong> ca distribuitor Snep în echipa noastră și îți aprobăm magazinul.</li>
            <li><strong>Primești linkul</strong> magazinului tău și începi să-l distribui. Comenzile prin linkul tău îți sunt atribuite.</li>
          </ol>
        </section>

        <section className="dist-section">
          <div className="eyebrow">Întrebări frecvente</div>
          <h2>Ce vor să știe cei care încep</h2>
          <div className="dist-faq">
            {FAQ.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="dist-cta">
          <h2>Gata să începi?</h2>
          <p>Lasă-ne datele și te sunăm noi. Discuția nu te obligă la nimic.</p>
          <a href="#inscriere" className="dist-cta__btn">★ Mă înscriu acum</a>
        </section>

        <p className="dist-disclaimer">
          Activitatea de distribuitor Snep este o activitate independentă. Veniturile depind exclusiv de efortul
          și vânzările fiecăruia și nu sunt garantate. Comisioanele se acordă de Snep, conform planului oficial
          de compensare, în funcție de vânzările de produse. Olivox nu percepe
          nicio taxă pentru înscrierea pe acest site.
        </p>
      </main>
      <Footer />
    </div>
  );
}
