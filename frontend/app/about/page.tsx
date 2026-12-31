import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "About | Departmental Exam Preparation Platform",
  description: "Learn how this independent platform distinguishes original practice content from reproduced previous-year papers.",
};

export default function AboutPage() {
  return <main className="about-folio flex-1">
    <section className="about-folio__hero"><div>
      <p className="about-folio__label">About the platform</p>
      <h1>Preparation deserves a clear path.</h1>
      <p>Departmental Exam Preparation Platform is an independent study service for departmental examinations. It brings examination navigation, focused practice and progress review into one place.</p>
      <Link className="premium-button premium-button--light" href="/examinations">Browse examinations</Link>
    </div></section>
    <section className="about-folio__body" aria-labelledby="approach-title">
      <div><p className="about-folio__label">Our approach</p><h2 id="approach-title">Know what you are studying.</h2></div>
      <div className="about-folio__content">
        <p>Original practice questions are created for preparation based on previous-year examination patterns. They are identified as practice content, not official past questions.</p>
        <p>Reproduced previous-year papers are identified separately. Their source references and permission records are retained in the content management system. Publication requires confirmed reproduction rights and independent review.</p>
        <div className="about-folio__note">This platform is not affiliated with, endorsed by, or operated by any government examination authority.</div>
      </div>
    </section>
  </main>;
}
