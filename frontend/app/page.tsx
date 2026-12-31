import Link from "next/link";
import Image from "next/image";
import PublicPlans from "./public-plans";
import PublicExamCategories from "./public-exam-categories";

const features = [
  { title: "Focused practice", text: "Build a steady routine with practice by paper, examination and topic.", icon: "book" as const },
  { title: "Clear progress", text: "See your results and revisit questions you want to practise.", icon: "chart" as const },
  { title: "English and Malayalam", text: "Switch languages for questions when verified content is available.", icon: "language" as const },
];

export default function Home() {
  return <main className="premium-home flex-1">
    <section className="premium-hero">
      <div className="premium-hero__grid">
        <div>
          <p className="premium-eyebrow"><span aria-hidden="true" className="premium-eyebrow__dot" /> Your preparation, in order</p>
          <h1 className="premium-hero__title">Know your paper.<br />Own your progress.</h1>
          <p className="premium-hero__copy">Find your examination, practise with purpose, and see what needs another look. Build a preparation routine around published papers and original practice questions.</p>
          <div className="premium-hero__actions"><Link className="premium-button premium-button--light" href="/register">Create your account <ArrowIcon /></Link><Link className="premium-button premium-button--outline" href="/examinations">Explore examinations</Link></div>
          <div className="premium-hero__trust"><span><CheckIcon /> Private progress</span><span><CheckIcon /> English and Malayalam where available</span></div>
        </div>
        <div className="folio-hero-art"><figure className="premium-study-photo"><Image alt="Open books and a notebook on a study desk" fetchPriority="high" fill loading="eager" sizes="(max-width: 850px) 92vw, 46vw" src="/study-desk.webp" /></figure><div className="folio-route" aria-label="Study path"><span>Choose an examination</span><span>Find a paper</span><span>Practise and review</span></div></div>
      </div>
    </section>

    <section className="premium-section" aria-labelledby="available-exams-heading">
      <div className="premium-section__heading"><p className="premium-section__eyebrow">Examination explorer</p><h2 id="available-exams-heading" className="premium-section__title">Start with the examination you are preparing for.</h2><p className="premium-section__copy">Browse the current catalog. Subjects and papers appear as they are published.</p></div>
      <PublicExamCategories />
    </section>

    <section className="premium-section premium-section--soft" aria-labelledby="features-heading"><div className="premium-section__inner">
      <div className="premium-section__heading"><p className="premium-section__eyebrow">Made for consistent preparation</p><h2 id="features-heading" className="premium-section__title">Study with a little more direction</h2></div>
      <div className="premium-feature-grid">{features.map(feature => <article className="premium-feature-card" key={feature.title}><span className="premium-feature-card__icon"><FeatureIcon kind={feature.icon} /></span><h3>{feature.title}</h3><p>{feature.text}</p></article>)}</div>
    </div></section>

    <section className="premium-section" aria-labelledby="plans-heading"><div className="premium-section__heading"><p className="premium-section__eyebrow">Current access options</p><h2 id="plans-heading" className="premium-section__title">Choose a plan that fits your preparation</h2><p className="premium-section__copy">Prices, access duration and available payment methods are loaded from the configured plans.</p></div><PublicPlans variant="landing" /><div className="mt-7 text-center"><Link className="premium-button premium-button--blue" href="/subscriptions">Compare all plans <ArrowIcon /></Link></div></section>

    <section className="premium-section premium-section--soft" aria-labelledby="faq-heading"><div className="premium-section__inner"><div className="premium-section__heading"><p className="premium-section__eyebrow">Good to know</p><h2 id="faq-heading" className="premium-section__title">A few questions before you begin</h2></div>
      <div className="premium-faq-grid"><details className="premium-faq"><summary>Can I try the platform before paying?</summary><p>An eligible customer can activate the available free trial without entering payment details. It does not convert to paid access automatically. Trial duration and availability are shown with each configured plan.</p></details><details className="premium-faq"><summary>Are all past examination papers reproduced here?</summary><p>Original practice content is distinguished from reproduced papers. Reproduced material is published only where its source and reproduction permission are recorded.</p></details><details className="premium-faq"><summary>Can I study in Malayalam?</summary><p>You can choose English or Malayalam for questions where that language content is available.</p></details><details className="premium-faq"><summary>How are mock examination results calculated?</summary><p>After you submit, you receive a score based on the paper’s marking rules.</p></details></div>
      <div className="premium-final-cta mt-8"><div><h2>Start with a focused study plan.</h2><p>Create an account to explore the examination catalog and check trial eligibility.</p></div><Link className="premium-button premium-button--blue" href="/register">Get started <ArrowIcon /></Link></div>
    </div></section>
  </main>;
}

function CheckIcon() { return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m5 10 3.2 3.2L15 6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
function ArrowIcon() { return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="size-4"><path d="M4 10h11m-4-4 4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
function FeatureIcon({ kind }: { kind: "book" | "chart" | "language" }) {
  if (kind === "book") return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M4 5.5c3.2-1.4 5.7-.8 8 1.1 2.3-1.9 4.8-2.5 8-1.1v13c-3.2-1.4-5.7-.8-8 1.1-2.3-1.9-4.8-2.5-8-1.1v-13Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/><path d="M12 6.6v13" stroke="currentColor" strokeWidth="1.7" /></svg>;
  if (kind === "chart") return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M4 19V5m0 14h16M7 15l4-4 3 2 5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /><circle cx="19" cy="7" r="1.3" fill="currentColor" /></svg>;
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M3.5 5.5h7a3 3 0 0 1 3 3v10h-7a3 3 0 0 0-3 1.5v-14.5Zm17 0h-7a3 3 0 0 0-3 3v10h7a3 3 0 0 1 3 1.5v-14.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M6.5 9h4M6.5 12h4M13.5 9h4M13.5 12h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>;
}
