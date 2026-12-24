import Link from "next/link";
import PublicPlans from "./public-plans";
import PublicExamCategories from "./public-exam-categories";

const features = [
  { title: "Focused practice", text: "Build a steady routine with practice by paper, examination and topic.", icon: "book" as const },
  { title: "Clear progress", text: "Review your own server-scored attempts and return to questions you want to revisit.", icon: "chart" as const },
  { title: "English and Malayalam", text: "Switch languages for questions when verified content is available.", icon: "language" as const },
];

export default function Home() {
  return <main className="premium-home flex-1">
    <section className="premium-hero">
      <div className="premium-hero__grid">
        <div>
          <p className="premium-eyebrow"><span aria-hidden="true" className="premium-eyebrow__dot" /> Independent exam preparation</p>
          <h1 className="premium-hero__title">Make every study session <em>count.</em></h1>
          <p className="premium-hero__copy">Prepare with focused practice, timed mock examinations and clear progress tracking. Original practice questions are based on previous-year examination patterns.</p>
          <div className="premium-hero__actions"><Link className="premium-button premium-button--light" href="/register">Create your account <ArrowIcon /></Link><Link className="premium-button premium-button--outline" href="/subscriptions#plans">Check free trial options</Link></div>
          <div className="premium-hero__trust"><span><CheckIcon /> Private progress</span><span><CheckIcon /> No automatic trial charge</span><span><CheckIcon /> English and Malayalam</span></div>
        </div>
        <StudyIllustration />
      </div>
    </section>

    <section className="premium-section" aria-labelledby="available-exams-heading">
      <div className="premium-section__heading"><p className="premium-section__eyebrow">Your next step</p><h2 id="available-exams-heading" className="premium-section__title">Browse examination categories</h2><p className="premium-section__copy">Explore the current catalog and open a dedicated study workspace when examinations are available.</p></div>
      <PublicExamCategories />
    </section>

    <section className="premium-section premium-section--soft" aria-labelledby="features-heading"><div className="premium-section__inner">
      <div className="premium-section__heading"><p className="premium-section__eyebrow">Made for consistent preparation</p><h2 id="features-heading" className="premium-section__title">Study with a little more direction</h2></div>
      <div className="premium-feature-grid">{features.map(feature => <article className="premium-feature-card" key={feature.title}><span className="premium-feature-card__icon"><FeatureIcon kind={feature.icon} /></span><h3>{feature.title}</h3><p>{feature.text}</p></article>)}</div>
    </div></section>

    <section className="premium-section" aria-labelledby="plans-heading"><div className="premium-section__heading"><p className="premium-section__eyebrow">Current access options</p><h2 id="plans-heading" className="premium-section__title">Choose a plan that fits your preparation</h2><p className="premium-section__copy">Prices, access duration and available payment methods are loaded from the configured plans.</p></div><PublicPlans variant="landing" /><div className="mt-7 text-center"><Link className="premium-button premium-button--blue" href="/subscriptions">Compare all plans <ArrowIcon /></Link></div></section>

    <section className="premium-section premium-section--soft" aria-labelledby="faq-heading"><div className="premium-section__inner"><div className="premium-section__heading"><p className="premium-section__eyebrow">Good to know</p><h2 id="faq-heading" className="premium-section__title">A few questions before you begin</h2></div>
      <div className="premium-faq-grid"><details className="premium-faq"><summary>Can I try the platform before paying?</summary><p>An eligible customer can activate the available free trial without entering payment details. It does not convert to paid access automatically. Trial duration and availability are shown with each configured plan.</p></details><details className="premium-faq"><summary>Are all past examination papers reproduced here?</summary><p>Original practice content is distinguished from reproduced papers. Reproduced material is published only where its source and reproduction permission are recorded.</p></details><details className="premium-faq"><summary>Can I study in Malayalam?</summary><p>You can choose English or Malayalam for questions where that language content is available.</p></details><details className="premium-faq"><summary>How are mock examination results calculated?</summary><p>The platform calculates submitted results on the server using the applicable paper scoring rules.</p></details></div>
      <div className="premium-final-cta mt-8"><div><h2>Start with a focused study plan.</h2><p>Create an account to explore the examination catalog and check trial eligibility.</p></div><Link className="premium-button premium-button--blue" href="/register">Get started <ArrowIcon /></Link></div>
    </div></section>
  </main>;
}

function StudyIllustration() {
  return <div className="premium-illustration" aria-hidden="true"><div className="premium-illustration__halo" /><svg className="premium-illustration__book" viewBox="0 0 520 390" fill="none">
    <ellipse cx="264" cy="330" rx="184" ry="27" fill="#061632" fillOpacity=".33" />
    <path d="M85 112c57-22 111-10 174 25v162c-63-35-117-47-174-25V112Z" fill="#f9fbff" />
    <path d="M435 112c-57-22-111-10-176 25v162c65-35 119-47 176-25V112Z" fill="#e7effd" />
    <path d="M259 137v162M106 138c47-11 92-3 132 18M106 166c47-11 92-3 132 18M106 194c47-11 92-3 132 18M414 138c-46-11-91-3-132 18M414 166c-46-11-91-3-132 18M414 194c-46-11-91-3-132 18" stroke="#a8bde0" strokeWidth="5" strokeLinecap="round" />
    <path d="M84 111c-6 1-12 7-12 14v151c0 8 7 13 14 10 56-22 111-10 173 25V137c-63-35-117-47-175-26Z" stroke="#fff" strokeWidth="5" />
    <path d="M436 111c6 1 12 7 12 14v151c0 8-7 13-14 10-56-22-111-10-175 25V137c65-35 119-47 177-26Z" stroke="#fff" strokeWidth="5" />
    <path d="M151 84c18-35 53-50 89-34-5 31-30 54-72 57M370 78c-16-28-42-39-69-29 5 25 25 42 59 46" stroke="#8fbbff" strokeWidth="8" strokeLinecap="round" />
    <path d="M160 107c16-27 39-42 66-48M357 104c-12-22-30-35-52-42" stroke="#8fbbff" strokeWidth="4" strokeLinecap="round" />
    <circle cx="399" cy="65" r="6" fill="#c5dcff" /><circle cx="129" cy="75" r="4" fill="#c5dcff" />
  </svg></div>;
}

function CheckIcon() { return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m5 10 3.2 3.2L15 6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
function ArrowIcon() { return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="size-4"><path d="M4 10h11m-4-4 4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
function FeatureIcon({ kind }: { kind: "book" | "chart" | "language" }) {
  if (kind === "book") return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M4 5.5c3.2-1.4 5.7-.8 8 1.1 2.3-1.9 4.8-2.5 8-1.1v13c-3.2-1.4-5.7-.8-8 1.1-2.3-1.9-4.8-2.5-8-1.1v-13Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/><path d="M12 6.6v13" stroke="currentColor" strokeWidth="1.7" /></svg>;
  if (kind === "chart") return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M4 19V5m0 14h16M7 15l4-4 3 2 5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /><circle cx="19" cy="7" r="1.3" fill="currentColor" /></svg>;
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M3.5 5.5h7a3 3 0 0 1 3 3v10h-7a3 3 0 0 0-3 1.5v-14.5Zm17 0h-7a3 3 0 0 0-3 3v10h7a3 3 0 0 1 3 1.5v-14.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M6.5 9h4M6.5 12h4M13.5 9h4M13.5 12h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>;
}
