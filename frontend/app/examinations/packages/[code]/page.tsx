import { Suspense } from "react";
import WorkspaceDirectory from "../../workspace-directory";

export default function PackagePage({ params }: PageProps<"/examinations/packages/[code]">) {
  return <Suspense fallback={<main className="catalog-workspace" role="status">Loading examination package…</main>}><PackageContent params={params} /></Suspense>;
}

async function PackageContent({ params }: Pick<PageProps<"/examinations/packages/[code]">, "params">) {
  const { code } = await params;
  return <WorkspaceDirectory code={code} kind="package" />;
}
