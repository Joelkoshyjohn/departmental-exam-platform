import { Suspense } from "react";
import WorkspaceDirectory from "../../workspace-directory";

export default function CategoryPage({ params }: PageProps<"/examinations/workspaces/[code]">) {
  return <Suspense fallback={<main className="catalog-workspace" role="status">Loading examination category…</main>}><CategoryContent params={params} /></Suspense>;
}

async function CategoryContent({ params }: Pick<PageProps<"/examinations/workspaces/[code]">, "params">) {
  const { code } = await params;
  return <WorkspaceDirectory code={code} kind="category" />;
}
