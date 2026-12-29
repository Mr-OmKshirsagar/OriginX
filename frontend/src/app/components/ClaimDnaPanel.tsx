import { useState } from 'react';
import type { ClaimDna } from '../services/api';

export function ClaimDnaPanel({ dna, isDarkMode }: { dna?: ClaimDna; isDarkMode: boolean }) {
  const [crossScript, setCrossScript] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const styles = isDarkMode ? 'bg-[#111827] border-white/10 text-slate-100' : 'bg-white border-slate-200 text-slate-900';
  if (!dna) return <section className={`rounded-2xl border p-5 ${styles}`}><h3 className="font-semibold">Claim DNA</h3><p className="mt-2 text-sm text-slate-400">No variant analysis available.</p></section>;
  const variants = new Map(dna.variants.map(item => [item.id, item]));
  const semanticCount = dna.coverage.semantic_pairs_evaluated;
  const visible = dna.candidate_links.filter(link => !crossScript || link.cross_script);
  const status = dna.semantic.status === 'ready' ? 'Local model ready' : dna.semantic.status === 'partial' ? 'Partial inference' : dna.semantic.status === 'not_requested' ? 'Lexical only (selected)' : 'Lexical only';
  const basis = {semantic: 'Semantic candidate', lexical: 'Lexical candidate', semantic_and_lexical: 'Semantic + lexical candidate'};
  return (
    <section className={`rounded-2xl border p-5 space-y-4 ${styles}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h3 className="text-xl font-semibold">Claim DNA</h3><p className="text-sm text-slate-400">Multilingual narrative variant comparison</p></div>
        <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-cyan-500 text-xs">{status}</span>
      </div>
      {dna.semantic.warning && <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-500">{dna.semantic.warning}</p>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          ['Unique variants', dna.variants.length],
          ['Candidate links', dna.coverage.candidate_links_total],
          ['Cross-script links', dna.coverage.cross_script_candidate_links],
          ['Semantic pairs scored', `${semanticCount}/${dna.coverage.pairs_evaluated}`],
        ].map(([label, value]) => <div key={label} className="rounded-xl bg-cyan-500/5 border border-cyan-500/20 p-3"><p className="text-xs text-slate-400">{label}</p><p className="text-2xl">{value}</p></div>)}
      </div>
      <p className="text-xs text-slate-400">{dna.coverage.variants_compared}/{dna.coverage.total_variants} variants compared · {semanticCount > 0 ? `${dna.semantic.model} · cosine threshold ${dna.semantic.threshold}` : 'No semantic pair scores'} · {dna.coverage.candidate_links_returned} links returned</p>
      {dna.semantic.truncated_variant_ids.length > 0 && <p className="text-xs text-amber-500">{dna.semantic.truncated_variant_ids.length} long variants excluded from semantic pair scoring (512-token model limit).</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-medium">Candidate relationships</h4>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={crossScript} onChange={e => setCrossScript(e.target.checked)} /> Cross-script only</label>
      </div>
      {visible.length === 0 ? <p className="text-sm text-slate-400">No candidates meet the selected criteria in the returned sample.</p> : visible.slice(0, showAll ? 100 : 8).map(link => (
        <div key={link.source + link.target} className="rounded-xl border border-slate-500/20 p-4 space-y-3">
          <div className="flex flex-wrap justify-between gap-2 text-xs"><span className="font-medium">{basis[link.candidate_basis]}{link.cross_script ? ' · Cross-script' : ''}</span><span className="text-cyan-500">{link.semantic_similarity != null ? `Semantic cosine: ${link.semantic_similarity.toFixed(3)} · ` : ''}{Math.round(link.lexical_similarity * 100)}% token overlap</span></div>
          <div className="grid gap-3 md:grid-cols-2">
            {[link.source, link.target].map(id => <div key={id} className="rounded-lg bg-slate-500/10 p-3 min-w-0"><p className="break-words text-xs text-slate-400">{variants.get(id)?.script_profile} · {variants.get(id)?.occurrences} observation(s)</p><p className="mt-1 text-sm break-words">{variants.get(id)?.text}</p><p className="mt-2 break-words text-xs text-slate-400">{id}</p></div>)}
          </div>
          {link.semantic_input_truncated && <p className="text-xs text-amber-500">Semantic comparison excluded due to input length.</p>}
          {link.mutation_signals.length > 0 && <div className="flex flex-wrap gap-2">{link.mutation_signals.map(signal => <span key={signal} className="rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-500 text-xs px-2 py-1">{signal.replaceAll('_', ' ')}</span>)}</div>}
          {!link.cross_script && link.added_terms.length > 0 && <p className="text-xs text-emerald-500">Added tokens: {link.added_terms.join(', ')}</p>}
          {!link.cross_script && link.removed_terms.length > 0 && <p className="text-xs text-rose-500">Removed tokens: {link.removed_terms.join(', ')}</p>}
        </div>
      ))}
      {visible.length > 8 && <button type="button" className="text-sm text-cyan-500" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all ${visible.length} returned candidates`}</button>}
      <p className="text-xs text-slate-400">{dna.limitation}</p>
    </section>
  );
}
