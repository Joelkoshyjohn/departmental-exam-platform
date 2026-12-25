export type ScoringRule = { correctMarks: string; incorrectMarks: string; unansweredMarks: string };

export default function ScoringRules({ rules }: { rules?: ScoringRule[] }) {
  if (!rules?.length) return null;
  return <details className="mt-4 rounded-xl border border-blue-100 bg-white p-4">
    <summary className="cursor-pointer font-semibold text-blue-900">Marking rules</summary>
    <ul className="mt-2 space-y-1 text-sm text-slate-700">
      {rules.map(rule => <li key={JSON.stringify(rule)}>
        Correct {Number(rule.correctMarks)} · Incorrect {Number(rule.incorrectMarks)} · Unanswered {Number(rule.unansweredMarks)}
      </li>)}
    </ul>
    {rules.length > 1 && <p className="mt-2 text-sm text-slate-600">This attempt includes questions from papers with different marking rules.</p>}
  </details>;
}
