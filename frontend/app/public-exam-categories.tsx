"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "../lib/api";

type Exam = { id: string; code: string; name: string };
type Category = { id: string; code: string; name: string; exams: Exam[] };

export default function PublicExamCategories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => { let active = true; void api<Category[]>("/public/examinations/catalog").then(items => { if (active) { setCategories(items); setState("ready"); } }).catch(() => { if (active) setState("error"); }); return () => { active = false; }; }, []);

  if (state === "loading") return <div aria-label="Loading examination catalog" aria-live="polite" role="status" className="premium-category-grid"><div className="premium-category-skeleton" /><div className="premium-category-skeleton" /><div className="premium-category-skeleton" /></div>;
  if (state === "error") return <p role="status" className="premium-data-message">The examination catalog is temporarily unavailable. Please try again shortly.</p>;
  if (!categories.length) return <p className="premium-data-message">There are no active examinations in the catalog right now.</p>;

  return <div className="premium-category-grid">{categories.map(category => <Link className="premium-category-card" href={`/examinations/workspaces/${encodeURIComponent(category.code)}`} key={category.id}>
    <span className="premium-category-card__icon"><CategoryIcon /></span><span className="min-w-0 flex-1"><span className="premium-category-card__title block">{category.name}</span><span className="premium-category-card__meta block">{category.exams.length ? `${category.exams.length} ${category.exams.length === 1 ? "examination" : "examinations"}` : "No examinations configured yet"}</span></span><span aria-hidden="true" className="premium-category-card__arrow">→</span>
  </Link>)}</div>;
}

function CategoryIcon() { return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M4 5.5c3.2-1.4 5.7-.8 8 1.1 2.3-1.9 4.8-2.5 8-1.1v13c-3.2-1.4-5.7-.8-8 1.1-2.3-1.9-4.8-2.5-8-1.1v-13Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/><path d="M12 6.6v13" stroke="currentColor" strokeWidth="1.7" /></svg>; }
