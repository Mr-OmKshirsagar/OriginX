import type { ClaimDna } from '../services/api';

export function ClaimDnaPanel({ dna, isDarkMode }: { dna?: ClaimDna; isDarkMode: boolean }) {
  const styles = isDarkMode ? 'bg-[#111827] border-white/10 text-slate-100' : 'bg-white border-slate-200 text-slate-900';
  if (!dna) return <section className={`rounded-2xl border p-5 ${styles}`}><h3 className="font-semibold">Claim DNA</h3><p className="mt-2 text-sm text-slate-400">No variant analysis available.</p></section>;
  const variants = new Map(dna.variants.map(item => [item.id, item]));
  return (
    <section className={`rounded-2xl border p-5 space-y-4 ${styles}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h3 className="text-xl font-semibold">Claim DNA</h3><p className="text-sm text-slate-400">Narrative variant comparison · Unicode lexical matching</p></div>
        <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-cyan-500 text-xs">{dna.coverage.variants_compared}/{dna.coverage.total_variants} variants compared</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-cyan-500/5 border border-cyan-500/20 p-3"><p className="text-xs text-slate-400">Unique variants</p><p className="text-2xl">{dna.variants.length}</p></div>
        <div className="rounded-xl bg-amber-500/5 border border-amber-500/20 p-3"><p className="text-xs text-slate-400">Candidate relationships</p><p className="text-2xl">{dna.candidate_links.length}</p></div>
      </div>
      {dna.candidate_links.length === 0 ? <p className="text-sm text-slate-400">No sufficiently similar variants in this sample.</p> : dna.candidate_links.slice(0, 8).map(link => (
        <div key={link.source + link.target} className="rounded-xl border border-slate-500/20 p-4 space-y-3">
          <div className="flex justify-between text-xs"><span>Candidate relationship</span><span className="text-cyan-500">{Math.round(link.similarity * 100)}% token overlap</span></div>
          <div className="grid gap-3 md:grid-cols-2">
            {[link.source, link.target].map(id => <div key={id} className="rounded-lg bg-slate-500/10 p-3 min-w-0"><p className="break-words text-xs text-slate-400">{id}</p><p className="mt-1 text-sm break-words">{variants.get(id)?.text}</p></div>)}
          </div>
          {link.mutation_signals.length > 0 && <div className="flex flex-wrap gap-2">{link.mutation_signals.map(signal => <span key={signal} className="rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-500 text-xs px-2 py-1">{signal.replaceAll('_', ' ')}</span>)}</div>}
          {link.added_terms.length > 0 && <p className="text-xs text-emerald-500">Added terms: {link.added_terms.join(', ')}</p>}
          {link.removed_terms.length > 0 && <p className="text-xs text-rose-500">Removed terms: {link.removed_terms.join(', ')}</p>}
        </div>
      ))}
      <p className="text-xs text-slate-400">{dna.limitation}</p>
    </section>
  );
}
