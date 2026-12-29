import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDownToLine, ArrowRight, Clock3, ExternalLink, GitBranch, Pause, Play, RotateCcw } from 'lucide-react';
import type { NarrativeEvolution, NarrativeRelationship } from '../services/api';

const time = (value: string | null | undefined) => value ? value.replace('T', ' ').replace('Z', ' UTC') : 'Time unknown';
const human = (value: string) => value.replaceAll('_', ' ');
const short = (value: string, length = 120) => value.length > length ? value.slice(0, length - 1) + '…' : value;
function duration(seconds: number | null) {
  if (seconds === null) return 'Unknown interval';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  if (seconds < 86400) return `${(seconds / 3600).toFixed(1)} h`;
  return `${(seconds / 86400).toFixed(1)} d`;
}

export function NarrativeEvolutionPanel({ report, isDarkMode }: {report: NarrativeEvolution; isDarkMode: boolean}) {
  const dark = isDarkMode;
  const buckets = report.timeline.buckets;
  const [cursor, setCursor] = useState(Math.max(0, buckets.length - 1));
  const [playing, setPlaying] = useState(false);
  const [platform, setPlatform] = useState('all');
  const [tab, setTab] = useState<'timeline' | 'variants' | 'references' | 'activity'>('timeline');
  const [selectedId, setSelectedId] = useState<string | null>(report.events[0]?.id || null);
  const [mutationOnly, setMutationOnly] = useState(false);
  const [selectedVariant, setSelectedVariant] = useState('all');
  const [showAll, setShowAll] = useState(false);
  const panel = dark ? 'border-white/10 bg-[#111827] text-slate-100' : 'border-slate-200 bg-white text-slate-900';
  const inset = dark ? 'border-white/10 bg-[#0b1120]' : 'border-slate-200 bg-slate-50';
  const muted = dark ? 'text-slate-400' : 'text-slate-500';
  const control = `rounded-lg border px-3 py-2 text-sm ${inset}`;
  const c = report.coverage;
  const eventMap = useMemo(() => new Map(report.events.map(e => [e.id, e])), [report]);
  const variantMap = useMemo(() => new Map(report.variants.map((v,i) => [v.id, {...v, display: `Variant ${i+1}`} ])), [report]);
  const currentBucket = buckets[Math.min(cursor, buckets.length - 1)];
  const visibleIds = useMemo(() => new Set(buckets.slice(0,cursor+1).flatMap(b => b.event_ids)), [buckets,cursor]);
  const replaying = buckets.length > 0 && cursor < buckets.length - 1;
  const viewEvents = report.events.filter(e => e.timestamp && visibleIds.has(e.id) && (platform === 'all' || e.platform === platform));
  const undated = report.events.filter(e => !e.timestamp && (platform === 'all' || e.platform === platform));
  const selected = selectedId ? eventMap.get(selectedId) : undefined;
  const selectedVisible = selected && (!selected.timestamp || visibleIds.has(selected.id)) && (platform === 'all' || selected.platform === platform);
  const activeEvent = selectedVisible ? selected : viewEvents[0] || undated[0];
  const currentVariants = new Set(report.events.filter(e => !e.timestamp ? false : visibleIds.has(e.id)).map(e => e.variant_id));
  const relationships = report.candidate_relationships.filter(r => (!mutationOnly || r.mutation_signals.length > 0) &&
    (selectedVariant === 'all' || r.source === selectedVariant || r.target === selectedVariant));
  const recorded = report.recorded_links.filter(e => platform === 'all' || eventMap.get(e.target)?.platform === platform);
  const peak = Math.max(1, ...buckets.map(b => b.observations));

  useEffect(() => {
    setCursor(Math.max(0, report.timeline.buckets.length - 1)); setPlaying(false); setPlatform('all'); setTab('timeline');
    setSelectedId(report.events[0]?.id || null); setMutationOnly(false); setSelectedVariant('all'); setShowAll(false);
  }, [report]);
  useEffect(() => {
    if (!playing || buckets.length < 2) return;
    const id = window.setInterval(() => setCursor(prev => {
      if (prev >= buckets.length - 1) return prev;
      return prev + 1;
    }), 800);
    return () => window.clearInterval(id);
  }, [playing,buckets.length]);
  useEffect(() => { if (cursor >= buckets.length - 1) setPlaying(false); }, [cursor,buckets.length]);

  const exportReport = () => {
    const blob = new Blob([JSON.stringify(report, null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
    anchor.href=url; anchor.download='originx-narrative-evolution.json'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  };
  const selectEvent = (id: string) => {
    const e = eventMap.get(id);
    if (!e) return;
    setPlatform('all'); setSelectedId(id); setTab('timeline'); setPlaying(false);
    const bucket = buckets.findIndex(b => b.event_ids.includes(id));
    if (bucket >= 0) setCursor(bucket);
  };
  const renderRelation = (r: NarrativeRelationship) => {
    const a = variantMap.get(r.earlier_variant || r.source);
    const b = variantMap.get(r.later_variant || r.target);
    return <div key={r.source+r.target} className={`rounded-xl border p-4 space-y-3 ${inset}`}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="px-2 py-1 rounded-full border border-violet-500/30 text-violet-500">Similarity candidate</span>
        <span className={muted}>{r.temporal_relation === 'ordered' ? `First-observed gap: ${duration(r.gap_seconds)}` : r.temporal_relation === 'tied' ? 'Tied timestamps · no temporal direction' : 'Time unknown · no temporal direction'}</span>
        {r.cross_script && <span className="text-cyan-500">Cross-script</span>}
      </div>
      <div className="grid md:grid-cols-[minmax(0,1fr)_40px_minmax(0,1fr)] gap-2 items-center">
        {[a,b].map((v,i) => <div key={i} className={`contents`}>
          {i===1 && <div className="flex justify-center text-violet-500">{r.temporal_relation==='ordered' ? <ArrowRight className="w-5 h-5"/> : <GitBranch className="w-5 h-5"/>}</div>}
          <div className="rounded-lg border border-slate-500/20 p-3 min-w-0"><p className="text-xs text-violet-500">{v?.display}</p><p className="font-medium text-sm mt-1 break-words">{v?.text}</p><p className={`mt-2 text-xs ${muted}`}>First observed: {time(v?.first_observed)}</p></div>
        </div>)}
      </div>
      <p className={`text-xs ${muted}`}>{r.semantic_similarity !== null ? `Semantic cosine ${r.semantic_similarity.toFixed(3)} · ` : ''}Token overlap {Math.round(r.lexical_similarity*100)}% · {human(r.candidate_basis)}</p>
      {r.mutation_signals.length > 0 && <div className="flex flex-wrap gap-2">{r.mutation_signals.map(signal => <span key={signal} className="rounded-full bg-amber-500/10 text-amber-600 border border-amber-500/25 px-2.5 py-1 text-xs">{human(signal)}</span>)}</div>}
      {!r.cross_script && r.temporal_relation==='ordered' && <p className={`text-xs ${muted}`}>{r.added_terms.length ? `Added tokens: ${r.added_terms.join(', ')}. ` : ''}{r.removed_terms.length ? `Removed tokens: ${r.removed_terms.join(', ')}.` : ''}</p>}
      <p className="text-xs text-violet-500">Related content and first-observed order do not establish copying or transmission.</p>
      <div className="flex gap-3">{[a,b].map(v => v?.first_event_ids[0] && <button key={v.id} type="button" className="text-xs text-cyan-500" onClick={() => selectEvent(v.first_event_ids[0])}>Inspect {v.display}</button>)}</div>
    </div>;
  };
  return <section className={`rounded-2xl border p-5 space-y-5 ${panel}`}>
    <div className="flex flex-wrap justify-between items-start gap-3">
      <div><div className="flex items-center gap-2"><Activity className="w-5 h-5 text-cyan-500"/><h2 className="text-xl font-semibold">Narrative Evolution</h2></div><p className={`text-sm mt-1 ${muted}`}>Observed content changes, temporal order and recorded interactions.</p></div>
      <button type="button" onClick={exportReport} className="flex items-center gap-2 rounded-lg border border-cyan-500/30 px-3 py-2 text-sm text-cyan-500"><ArrowDownToLine className="w-4 h-4"/> Export JSON</button>
    </div>
    <div role="status" className={`border rounded-lg p-3 text-sm ${report.provenance === 'synthetic' || report.provider_status !== 'available' ? 'border-amber-500/25 bg-amber-500/10 text-amber-600' : 'border-cyan-500/25 bg-cyan-500/10 text-cyan-600'}`}>
      {report.provenance === 'synthetic' ? 'Fictional demo — all accounts, platforms and observations are invented.' : report.provider_status === 'unavailable' ? 'Reddit provider unavailable. No observations were substituted.' : report.provenance === 'submitted' ? 'User-submitted observations — source metadata has not been independently verified.' : report.provider_status === 'partial' ? 'Partial Reddit sample — some comment requests failed or were skipped.' : 'Bounded Reddit search sample — not exhaustive.'}
    </div>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {[[c.unique_observations,'Analyzed observations'],[c.unique_variants,'Distinct text variants'],[c.recorded_parent_links,'Recorded parent links'],[c.mutation_candidates,'Mutation candidates']].map(([value,label]) => <div key={label} className={`rounded-xl border p-3 ${inset}`}><p className={`text-xs ${muted}`}>{label}</p><p className="text-2xl font-semibold tabular-nums mt-1">{value}</p></div>)}
    </div>
    <div className={`rounded-xl border p-4 space-y-2 ${inset}`}>
      <div className="flex flex-wrap gap-3 items-center justify-between"><div><p className="text-xs text-cyan-500">Earliest observed in sample</p><p className="font-semibold text-sm mt-1">{time(report.earliest_observed?.timestamp)}</p></div>{report.earliest_observed && <span className="text-xs text-slate-500">{report.earliest_observed.event_ids.length} record(s) tied at earliest time</span>}</div>
      <div className={`flex flex-wrap gap-x-4 gap-y-1 text-xs ${muted}`}><span>{c.input_records} supplied rows</span><span>{c.duplicate_records_collapsed} duplicates collapsed</span><span>{c.conflicting_records_excluded} conflicting rows excluded</span><span>{c.undated_observations} undated</span><span>{c.distinct_platform_accounts} known platform accounts</span><span>{c.parent_references_unresolved} unresolved parent references</span></div>
      {c.records_excluded_by_limit+c.blank_records_excluded+c.oversized_records_excluded+c.unidentified_records_retained > 0 && <p className="text-xs text-amber-600">Coverage: {c.records_excluded_by_limit} over sample limit · {c.blank_records_excluded} blank · {c.oversized_records_excluded} oversized · {c.unidentified_records_retained} rows without stable ID (not proven unique).</p>}
      {c.conflicting_ids.length > 0 && <details className="text-xs text-amber-600"><summary>Inspect conflicting identifiers</summary><ul className="list-disc ml-4 mt-1">{c.conflicting_ids.map(v => <li key={v.platform+v.external_id}>{v.platform}: {v.external_id} — {v.records_excluded} excluded rows</li>)}</ul></details>}
      {report.collection?.comment_requests_attempted !== undefined && <p className={`text-xs ${muted}`}>Reddit: {report.collection.posts_returned || 0} posts · {report.collection.comments_returned || 0} comments · {report.collection.comment_requests_failed || 0}/{report.collection.comment_requests_attempted} comment requests failed.</p>}
    </div>
    <div className={`rounded-xl border p-4 space-y-3 ${inset}`}>
      <div className="flex justify-between flex-wrap items-center gap-2"><div><h3 className="font-medium">Observation replay</h3><p className={`text-xs ${muted}`}>UTC time buckets · {duration(report.timeline.bucket_seconds)} each · all platforms</p></div>{buckets.length > 1 && <div className="flex gap-2"><button type="button" aria-label="Reset replay" className="rounded-lg border border-slate-500/25 p-2" onClick={() => {setPlaying(false);setCursor(0);}}><RotateCcw className="w-4 h-4"/></button><button type="button" className="inline-flex items-center gap-1 border border-cyan-500/35 text-cyan-500 px-3 py-2 rounded-lg text-xs" onClick={() => {if(playing)setPlaying(false);else{if(cursor>=buckets.length-1)setCursor(0);setPlaying(true);}}}>{playing?<Pause className="w-4 h-4"/>:<Play className="w-4 h-4"/>}{playing?'Pause':'Play'}</button></div>}</div>
      {buckets.length > 0 ? <>
        <div className="flex items-end gap-1 h-32 border-b border-slate-500/25 px-1" role="group" aria-label="Observation histogram">
          {buckets.map((b,i) => <button type="button" key={b.start} title={`${time(b.start)}: ${b.observations} observations`} aria-label={`Replay to ${time(b.start)}, ${b.observations} observations`} aria-pressed={cursor===i} onClick={() => {setCursor(i);setPlaying(false);setTab('timeline');}} className="flex-1 min-w-0 flex items-end justify-center h-full focus:outline-cyan-500" style={{opacity:i>cursor ? 0.35 : 1}}><span className={`block w-full rounded-t-sm transition-colors ${i===cursor?'bg-cyan-400':'bg-cyan-700'}`} style={{height:`${b.observations/peak*94}%`}}/></button>)}
        </div>
        <div className={`flex justify-between text-[10px] gap-3 ${muted}`}><span>{time(buckets[0].start)}</span><span>{time(buckets[buckets.length-1].end_exclusive)}</span></div>
        <label className="text-xs font-medium" htmlFor="narrative-replay-slider">Replay through {time(currentBucket?.end_exclusive)} (exclusive)</label>
        <input id="narrative-replay-slider" type="range" min={0} max={Math.max(0,buckets.length-1)} value={Math.min(cursor,buckets.length-1)} onChange={e=>{setCursor(Number(e.target.value));setPlaying(false);setTab('timeline');}} className="w-full accent-cyan-500" disabled={buckets.length<2}/>
        <div className="grid grid-cols-3 gap-2 text-center">
          {[[currentBucket?.cumulative_observations||0,'Dated records'],[currentBucket?.cumulative_variants||0,'Dated variants'],[currentBucket?.cumulative_accounts||0,'Known accounts']].map(([n,l])=><div key={l} className="rounded-lg border border-slate-500/20 p-2"><p className="font-semibold tabular-nums">{n}</p><p className={`text-[11px] ${muted}`}>{l}</p></div>)}
        </div>
      </> : <p className={`text-sm ${muted}`}>No usable timestamped observations to replay.</p>}
      <p className={`text-xs ${muted}`}>{report.timeline.scope} Undated records are shown separately.</p>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      {([['timeline','Timeline'],['variants','Variant relationships'],['references','Parent references'],['activity','Reply activity']] as const).map(([key,label]) => <button key={key} type="button" aria-pressed={tab===key} onClick={()=>{setTab(key);setShowAll(false);}} className={`rounded-lg border px-3 py-2 text-sm ${tab===key?'border-cyan-500/60 text-cyan-500 bg-cyan-500/10':'border-slate-500/20'}`}>{label}</button>)}
      {tab !== 'variants' && <select aria-label="Filter platform" value={platform} onChange={e=>{setPlatform(e.target.value);setShowAll(false)}} className={control}><option value="all">All platforms</option>{report.platforms.map(p=><option value={p.platform} key={p.platform}>{p.platform}</option>)}</select>}
    </div>
    {tab==='timeline' && <div className="grid xl:grid-cols-[minmax(0,1.3fr)_minmax(260px,1fr)] gap-4">
      <div className={`rounded-xl border p-3 max-h-[530px] overflow-y-auto space-y-2 ${inset}`}>
        <p className={`text-xs ${muted}`}>{viewEvents.length} dated records shown{replaying?' · replay cutoff applied':''}</p>
        {viewEvents.map(e=><button key={e.id} type="button" onClick={()=>setSelectedId(e.id)} className={`w-full p-3 border rounded-lg text-left ${activeEvent?.id===e.id?'border-cyan-500/60 bg-cyan-500/10':'border-slate-500/20'}`}><div className="flex gap-2 items-center text-xs text-cyan-500"><Clock3 className="w-3.5 h-3.5 shrink-0"/>{time(e.timestamp)}</div><p className="text-sm font-medium mt-1 break-words">{short(e.claim_text)}</p><p className={`text-xs mt-1 ${muted}`}>{e.account_id?e.user_id:'Unknown account'} · {e.platform} · {variantMap.get(e.variant_id)?.display}</p></button>)}
        {viewEvents.length===0 && <p className={`text-sm ${muted}`}>No dated observations in this view.</p>}
        {undated.length>0 && <><p className="text-xs text-amber-600 border-t border-slate-500/20 pt-3 mt-3">Undated ({undated.length}) — outside replay</p>{undated.map(e=><button key={e.id} type="button" onClick={()=>setSelectedId(e.id)} className={`w-full text-left p-3 rounded-lg border ${activeEvent?.id===e.id?'border-cyan-500/60':'border-slate-500/20'}`}><p className="text-sm break-words">{short(e.claim_text)}</p><p className={`text-xs ${muted}`}>{e.platform} · {e.account_id?e.user_id:'Unknown account'}</p></button>)}</>}
      </div>
      <div className={`rounded-xl border p-4 space-y-3 break-words max-h-[530px] overflow-y-auto ${inset}`}>
        <h3 className="font-semibold text-sm">Observation inspector</h3>
        {activeEvent ? <><p className="text-xs text-violet-500">{variantMap.get(activeEvent.variant_id)?.display}</p><p className="font-medium">{activeEvent.claim_text}</p><p className={`text-xs ${muted}`}>{time(activeEvent.timestamp)} · {activeEvent.platform} · {activeEvent.account_id?activeEvent.user_id:'Unknown account'}</p>
        {activeEvent.external_id && <p className={`text-xs ${muted}`}>Reported event ID: {activeEvent.external_id}</p>}
        {activeEvent.observations>1 && <p className="text-xs text-amber-600">{activeEvent.observations} identical identified observations collapsed.</p>}
        <p className="text-xs">Parent status: <span className={activeEvent.parent_status==='recorded_reference'?'text-cyan-500':'text-amber-600'}>{human(activeEvent.parent_status)}</span></p>
        {activeEvent.parent_id && <button type="button" className="text-sm text-cyan-500 text-left" onClick={()=>selectEvent(activeEvent.parent_id!)}>Inspect recorded parent: {short(eventMap.get(activeEvent.parent_id)?.claim_text||'')}</button>}
        {activeEvent.permalink && report.provenance!=='synthetic' && <a href={activeEvent.permalink} target="_blank" rel="noopener noreferrer" className="inline-flex gap-2 items-center text-sm text-cyan-500"><ExternalLink className="w-4 h-4"/> Open reported permalink</a>}
        <button type="button" className="block text-sm text-violet-500" onClick={()=>{setSelectedVariant(activeEvent.variant_id);setTab('variants');}}>Explore related variants</button>
        </> : <p className={`text-sm ${muted}`}>Select an observation to inspect its metadata.</p>}
      </div>
    </div>}
    {tab==='variants' && <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3"><select aria-label="Select a variant" value={selectedVariant} onChange={e=>{setSelectedVariant(e.target.value);setShowAll(false);}} className={control}><option value="all">All variants</option>{[...variantMap.values()].map(v=><option key={v.id} value={v.id}>{v.display}: {short(v.text,60)}</option>)}</select><label className="text-sm flex gap-2 items-center"><input type="checkbox" checked={mutationOnly} onChange={e=>{setMutationOnly(e.target.checked);setShowAll(false);}}/>Mutation cues only</label></div>
      <p className={`text-xs ${muted}`}>{c.variants_compared}/{c.unique_variants} variants compared · {c.possible_relationships_returned}/{c.possible_relationships_total} candidates returned. Relationship list uses the full sample, not the replay cutoff.</p>
      {relationships.slice(0,showAll?100:12).map(renderRelation)}
      {relationships.length===0&&<p className={`text-sm ${muted}`}>No relationships match the selected criteria.</p>}
      {relationships.length>12&&<button type="button" className="text-cyan-500 text-sm" onClick={()=>setShowAll(!showAll)}>{showAll?'Show fewer':`Show all ${relationships.length} returned candidates`}</button>}
      <details className={`rounded-lg border p-3 ${inset}`}><summary className="text-sm cursor-pointer">All {report.variants.length} variants, including unlinked observations</summary><div className="space-y-2 mt-2">{[...variantMap.values()].map(v=><button key={v.id} type="button" className="block text-left text-sm w-full border-b border-slate-500/15 pb-2" onClick={()=>{setSelectedVariant(v.id);setMutationOnly(false);}}><span className="text-violet-500">{v.display}</span> · {short(v.text)}<p className={`text-xs mt-1 ${muted}`}>{v.observations} observation(s) · {v.platforms.join(', ')} · First observed: {time(v.first_observed)}{replaying && currentVariants.has(v.id)?' · seen by replay cutoff':''}</p></button>)}</div></details>
    </div>}
    {tab==='references' && <div className="space-y-3">
      <p className={`text-xs ${muted}`}>Reported parent references from the full selected platform sample. Each connection has both endpoints and strictly ordered timestamps; this is not proof of influence.</p>
      {recorded.slice(0,showAll?200:12).map(edge=>{const a=eventMap.get(edge.source);const b=eventMap.get(edge.target);return <div key={edge.source+edge.target} className={`rounded-lg border p-3 ${inset}`}><div className="flex gap-2 items-center mb-2 text-xs text-cyan-500"><GitBranch className="w-4 h-4"/> Recorded reference · {duration(edge.elapsed_seconds)} · {human(edge.variant_relation)}</div><div className="grid sm:grid-cols-[minmax(0,1fr)_24px_minmax(0,1fr)] gap-2 items-center"><button type="button" onClick={()=>selectEvent(edge.source)} className="text-left text-xs"><p className={muted}>{time(a?.timestamp)} · {a?.account_id?a.user_id:'Unknown account'}</p><p className="mt-1">{short(a?.claim_text||'')}</p></button><ArrowRight className="text-cyan-500 w-4 h-4"/><button type="button" onClick={()=>selectEvent(edge.target)} className="text-left text-xs"><p className={muted}>{time(b?.timestamp)} · {b?.account_id?b.user_id:'Unknown account'}</p><p className="mt-1">{short(b?.claim_text||'')}</p></button></div>{edge.mutation_signals.length>0&&<p className="text-xs text-amber-600 mt-2">{edge.mutation_signals.map(human).join(', ')}</p>}</div>})}
      {!recorded.length&&<p className={`text-sm ${muted}`}>No qualifying recorded parent links.</p>}
      {recorded.length>12&&<button type="button" className="text-sm text-cyan-500" onClick={()=>setShowAll(!showAll)}>{showAll?'Show fewer':`Show all ${recorded.length} links`}</button>}
      {c.parent_references_unresolved>0&&<div className="rounded-lg border border-amber-500/25 p-3"><p className="text-sm text-amber-600">Excluded parent references: {c.parent_references_unresolved}</p><ul className={`text-xs mt-2 space-y-1 ${muted}`}>{Object.entries(c.parent_rejection_reasons).map(([reason,n])=><li key={reason}>{human(reason)}: {n}</li>)}</ul></div>}
    </div>}
    {tab==='activity' && <div className="space-y-4">
      <div className={`rounded-xl border p-3 ${inset}`}><h3 className="font-medium text-sm mb-3">Observed platform activity</h3>{report.platforms.filter(p=>platform==='all'||platform===p.platform).map(p=><div key={p.platform} className="flex flex-wrap justify-between gap-2 py-2 border-b border-slate-500/15 text-sm"><span>{p.platform}</span><span className={muted}>{p.observations} observations · {p.unique_accounts} known accounts · {p.variants} variants</span></div>)}</div>
      <div className={`rounded-xl border p-3 ${inset}`}><h3 className="font-medium text-sm">Accounts receiving recorded replies</h3><p className={`text-xs mb-3 ${muted}`}>Displayed up to 20 accounts ({report.reply_activity_total_accounts} total receiving replies). These are interaction counts, not reach, endorsement, bot scores or culpability.</p>{report.reply_activity.filter(a=>platform==='all'||a.platform===platform).map(a=><div key={a.account_id} className="flex flex-wrap justify-between py-2 border-b border-slate-500/15 gap-2 text-sm"><div><p>{a.user_id}</p><p className={`text-xs ${muted}`}>{a.platform}</p></div><div className="text-right"><p>{a.recorded_replies} recorded replies</p><p className={`text-xs ${muted}`}>{a.distinct_other_replying_accounts} distinct other known accounts</p></div></div>)}{!report.reply_activity.some(a=>platform==='all'||a.platform===platform)&&<p className={`text-xs ${muted}`}>No qualifying reply activity.</p>}</div>
    </div>}
    {report.claim_dna.semantic.warning && <p className="text-xs text-amber-600">{report.claim_dna.semantic.warning}</p>}
    {report.claim_dna.semantic.status === 'ready' && <p className="text-xs text-cyan-500">Local semantic model applied · {report.claim_dna.coverage.semantic_pairs_evaluated} pairs scored.</p>}
    <details className={`text-xs ${muted}`}><summary className="font-medium cursor-pointer">Method and limitations</summary><ul className="list-disc ml-5 mt-2 space-y-1">{report.limitations.map(l=><li key={l}>{l}</li>)}</ul></details>
  </section>;
}
