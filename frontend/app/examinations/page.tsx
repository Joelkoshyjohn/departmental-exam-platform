import ExamCatalogClient from "./exam-catalog-client";
import { Suspense } from "react";
export default function ExaminationsPage() {
  return <Suspense fallback={<main className="p-8" role="status">Loading examinations…</main>}><ExamCatalogClient /></Suspense>;
}
