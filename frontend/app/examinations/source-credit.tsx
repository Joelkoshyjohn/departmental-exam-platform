export type SourceAttribution = {
  owner: string;
  questionPaperUrl?: string | null;
  finalKeyUrl?: string | null;
};

export default function SourceCredit({ source }: { source?: SourceAttribution | null }) {
  if (!source) return null;
  return <p className="mt-2 text-sm leading-6 text-slate-600">
    Source: <strong className="font-semibold text-slate-800">{source.owner}</strong>
    {source.questionPaperUrl && <> | <a className="font-semibold text-blue-800 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2" href={source.questionPaperUrl} rel="noopener noreferrer" target="_blank">Official question paper</a></>}
    {source.finalKeyUrl && <> | <a className="font-semibold text-blue-800 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2" href={source.finalKeyUrl} rel="noopener noreferrer" target="_blank">Official final key</a></>}
  </p>;
}
