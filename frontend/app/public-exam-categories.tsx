"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "../lib/api";

type Exam = { id: string; code: string; name: string; subjects: { id: string; name: string }[] };
type Category = { id: string; code: string; name: string; exams: Exam[] };

export default function PublicExamCategories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [selected, setSelected] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let active = true;
    void api<Category[]>("/public/examinations/catalog")
      .then(items => { if (active) { setCategories(items); setSelected(items.find(item => item.exams.length)?.code ?? items[0]?.code ?? ""); setState("ready"); } })
      .catch(() => { if (active) setState("error"); });
    return () => { active = false; };
  }, []);

  if (state === "loading") return <div aria-label="Loading examination catalog" role="status" className="folio-explorer-loading"><div /><div /></div>;
  if (state === "error") return <p role="alert" className="premium-data-message">The examination catalog could not be loaded. <button className="font-semibold underline" onClick={() => location.reload()} type="button">Try again</button></p>;
  if (!categories.length) return <p className="premium-data-message">There are no active examinations in the catalog right now.</p>;

  const category = categories.find(item => item.code === selected) ?? categories[0];
  return <div className="folio-explorer">
    <div className="folio-explorer__list" role="group" aria-label="Choose an examination category">
      {categories.map(item => <button aria-pressed={item.code === category.code} className="folio-explorer__choice" key={item.id} onClick={() => setSelected(item.code)} type="button">
        <span>{item.name}</span><span aria-hidden="true">{item.code === category.code ? "↗" : "→"}</span>
      </button>)}
    </div>
    <section aria-live="polite" className="folio-explorer__detail" aria-label={`${category.name} examinations`}>
      <div className="folio-explorer__detail-top"><span>Examination category</span><span>{category.code}</span></div>
      <h3>{category.name}</h3>
      {category.exams.length ? <>
        <p>Select an examination to see its subjects and available papers.</p>
        <ul>{category.exams.map(exam => <li key={exam.id}><Link href={`/examinations/${exam.id}`}><span><strong>{exam.name}</strong><small>{exam.subjects.length ? exam.subjects.map(subject => subject.name).join(", ") : "Subjects will appear when configured"}</small></span><span aria-hidden="true">↗</span></Link></li>)}</ul>
      </> : <p className="folio-explorer__empty">No public examinations are configured for this category yet. You can open its workspace to check the current catalog and available access plans.</p>}
      <Link className="folio-explorer__footer" href={`/examinations/workspaces/${encodeURIComponent(category.code)}`}>Open {category.name} workspace <span aria-hidden="true">→</span></Link>
    </section>
  </div>;
}
