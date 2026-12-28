import { useEffect, useId, useMemo, useRef, useState } from 'react';
import cytoscape, { type Core } from 'cytoscape';
import { ArrowDownToLine, ExternalLink, Network, Minus, Plus, Maximize2, Clock3, Link2 } from 'lucide-react';
import type { EvidenceGraph, EvidenceNode, EvidenceSignal } from '../services/api';

const SIGNALS: Record<EvidenceSignal, {label: string; color: string}> = {
  support_cue: {label: 'Support cue', color: '#16a34a'},
  challenge_cue: {label: 'Challenge cue', color: '#e11d48'},
  mixed_cues: {label: 'Mixed cues', color: '#d97706'},
  related: {label: 'Related passage', color: '#0891b2'},
  unmatched: {label: 'No matching passage', color: '#64748b'},
};
const COLORS = {claim: '#2563eb', variant: '#7c3aed', article: '#0891b2', source: '#475569', group: '#d97706'};
const short = (s: string, length = 38) => s.length > length ? s.slice(0, length - 1) + '…' : s;
const dateLabel = (node: EvidenceNode) => node.published_at ? (node.date_precision === 'date' ? `${node.published_at} (date only)` : new Date(node.published_at).toISOString().replace('T', ' ').slice(0, 16) + ' UTC') : 'Publication date unknown';
const readable = (s: string) => s.replaceAll('_', ' ');

function SignalPill({ signal }: {signal: EvidenceSignal}) {
  return <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium" style={{color: SIGNALS[signal].color, background: SIGNALS[signal].color + '18', border: '1px solid ' + SIGNALS[signal].color + '40'}}><span className="h-1.5 w-1.5 rounded-full" style={{background: SIGNALS[signal].color}}/>{SIGNALS[signal].label}</span>;
}

export function EvidenceGraphPanel({ graph, isDarkMode }: {graph: EvidenceGraph; isDarkMode: boolean}) {
  const inspectorId = useId();
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<Core | null>(null);
  const [filter, setFilter] = useState<EvidenceSignal | 'all'>('all');
  const [selected, setSelected] = useState(graph.claim_id);
  const [tab, setTab] = useState<'graph' | 'timeline'>('graph');
  const [showPassages, setShowPassages] = useState(false);
  const dark = isDarkMode;
  const nodes = useMemo(() => new Map(graph.nodes.map(n => [n.id, n])), [graph]);
  const articles = useMemo(() => graph.nodes.filter(n => n.kind === 'article'), [graph]);
  const filtered = useMemo(() => articles.filter(n => filter === 'all' || n.signal === filter), [articles, filter]);
  const current = nodes.get(selected) || nodes.get(graph.claim_id);
  const group = graph.groups.find(g => g.id === (current?.kind === 'group' ? current.id : current?.group_id));
  const currentLinks = graph.edges.filter(e => e.kind === 'narrative_candidate' && (e.source === current?.id || e.target === current?.id));
  const synthetic = graph.provenance === 'synthetic';
  const panel = dark ? 'border-white/10 bg-[#111827] text-slate-100' : 'border-slate-200 bg-white text-slate-900';
  const inset = dark ? 'bg-[#0b1120] border-white/10' : 'bg-slate-50 border-slate-200';
  const muted = dark ? 'text-slate-400' : 'text-slate-500';
  const selectNode = (id: string) => { setSelected(id); setShowPassages(false); };
  useEffect(() => { setSelected(graph.claim_id); setFilter('all'); setShowPassages(false); }, [graph]);
  useEffect(() => {
    if (tab !== 'graph' || !container.current) return;
    const articleIds = new Set(filtered.map(n => n.id));
    const sourceIds = new Set(filtered.map(n => n.source_id));
    const groupIds = new Set(filtered.map(n => n.group_id));
    const visible = graph.nodes.filter(n => n.kind === 'claim' || n.kind === 'variant' || (n.kind === 'article' && articleIds.has(n.id)) || (n.kind === 'source' && sourceIds.has(n.id)) || (n.kind === 'group' && groupIds.has(n.id)));
    const ids = new Set(visible.map(n => n.id));
    const columns = {variant: 0, claim: 1, article: 2, source: 3, group: 4};
    const count: Record<string, number> = {};
    const totals = visible.reduce<Record<string, number>>((acc, n) => ({...acc, [n.kind]: (acc[n.kind] || 0) + 1}), {});
    const graphNodes = visible.map(n => {
      const ordinal = count[n.kind] || 0; count[n.kind] = ordinal + 1;
      return { data: {id: n.id, label: short(n.kind === 'claim' ? 'Investigated claim' : n.label), kind: n.kind, color: n.signal ? SIGNALS[n.signal].color : COLORS[n.kind]}, position: {x: columns[n.kind] * 210 + 80, y: (ordinal - ((totals[n.kind] || 1) - 1) / 2) * 96 + 100} };
    });
    const graphEdges = graph.edges.filter(e => ids.has(e.source) && ids.has(e.target)).map((e, i) => ({
      data: {id: 'edge-' + i, source: e.source, target: e.target, color: e.kind in SIGNALS ? SIGNALS[e.kind as EvidenceSignal].color : e.kind === 'narrative_candidate' ? '#8b5cf6' : e.kind === 'possible_dependence' ? '#d97706' : '#94a3b8', kind: e.kind}
    }));
    const cy = cytoscape({
      container: container.current, elements: [...graphNodes, ...graphEdges], layout: {name: 'preset', fit: true, padding: 30}, minZoom: 0.12, maxZoom: 2.5,
      style: [
        {selector: 'node', style: {'background-color': 'data(color)', 'label': 'data(label)', 'color': dark ? '#e2e8f0' : '#0f172a', 'font-size': 12, 'font-weight': 600, 'text-wrap': 'wrap', 'text-max-width': '145px', 'text-valign': 'bottom', 'text-margin-y': 7, 'width': 27, 'height': 27, 'border-color': dark ? '#334155' : '#cbd5e1', 'border-width': 2}},
        {selector: 'node[kind="claim"]', style: {shape: 'round-rectangle', width: 68, height: 39}},
        {selector: 'node[kind="source"]', style: {shape: 'round-rectangle', width: 33, height: 24}},
        {selector: 'node[kind="group"]', style: {shape: 'diamond', width: 36, height: 36}},
        {selector: 'edge', style: {'line-color': 'data(color)', width: 2, 'curve-style': 'bezier', opacity: 0.85}},
        {selector: 'edge[kind="narrative_candidate"], edge[kind="possible_dependence"]', style: {'line-style': 'dashed'}},
        {selector: 'node:selected', style: {'border-width': 5, 'border-color': '#22d3ee'}},
      ],
    });
    instance.current = cy;
    cy.on('tap', 'node', ev => { setSelected(ev.target.id()); setShowPassages(false); });
    const observer = new ResizeObserver(() => { cy.resize(); });
    observer.observe(container.current);
    return () => { observer.disconnect(); cy.destroy(); instance.current = null; };
  }, [graph, filtered, dark, tab]);
  useEffect(() => {
    const cy = instance.current;
    if (cy) { cy.nodes().unselect(); cy.getElementById(selected).select(); }
  }, [selected, filtered, tab]);
  const exportGraph = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(graph, null, 2)], {type: 'application/json'}));
    const a = document.createElement('a'); a.href = url; a.download = 'originx-evidence-graph.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const zoom = (factor: number) => { const cy = instance.current; if (cy) cy.zoom({level: Math.max(.12, Math.min(2.5, cy.zoom() * factor)), renderedPosition: {x: cy.width() / 2, y: cy.height() / 2}}); };

  return <section className={`rounded-2xl border p-5 space-y-5 ${panel}`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex gap-2 items-center"><Network className="w-5 h-5 text-cyan-500"/><h2 className="text-xl font-semibold">Evidence Intelligence Graph</h2></div><p className={`text-sm mt-1 ${muted}`}>Inspect cited snippets, narrative links and possible shared reporting.</p></div>
      <button type="button" onClick={exportGraph} className="flex gap-2 items-center border border-cyan-500/30 rounded-lg px-3 py-2 text-sm text-cyan-500"><ArrowDownToLine className="w-4 h-4"/> Export JSON</button>
    </div>
    <div role="status" className={`rounded-lg px-4 py-3 border text-sm ${synthetic || graph.provider_status === 'unavailable' ? 'border-amber-500/25 bg-amber-500/10 text-amber-600' : 'border-cyan-500/25 bg-cyan-500/5 text-cyan-600'}`}>
      {synthetic ? 'Fictional demo • All publications, claims and dates are invented. No live search was performed.' : graph.provider_status === 'unavailable' ? 'Evidence provider unavailable. No publications or evidence have been substituted.' : graph.provenance === 'cached_newsapi' ? `Cached provider snippets • Stored at ${graph.retrieved_at || 'unknown time'}` : `NewsAPI retrieved snippets • ${graph.retrieved_at || 'Retrieval time unknown'}`}
    </div>
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
      {[[graph.coverage.unique_articles, 'Unique article records'], [graph.coverage.duplicate_observations, 'Duplicate records collapsed'], [graph.coverage.possible_dependence_groups, 'Possible shared-reporting groups'], [graph.coverage.dated_articles, 'Dated article records']].map(([value, label]) => <div key={label} className={`border rounded-xl p-3 ${inset}`}><p className={`text-xs ${muted}`}>{label}</p><p className="text-2xl font-semibold mt-1 tabular-nums">{value}</p></div>)}
    </div>
    <p className={`text-xs ${muted}`}>{graph.coverage.records_examined}/{graph.coverage.input_records} records examined · {graph.coverage.reported_publishers} reported publishers · {graph.coverage.citable_articles} source links available. Independent corroboration has not been verified.</p>
    <div className={`rounded-xl border p-4 space-y-2 ${inset}`}>
      <p className="font-medium text-sm">{({provider_unavailable: 'Evidence provider unavailable', conflicting_cues: 'Conflicting cues — human review required', one_sided_cues: 'One-sided cues — not confirmation', no_directional_cues: 'No directional cues found'})[graph.review.state]}</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="border border-green-500/20 rounded-lg p-3"><p className="text-xs text-green-600">Groups with support cues</p><p className="text-2xl font-medium">{graph.review.groups_with_support_cues}</p></div>
        <div className="border border-rose-500/20 rounded-lg p-3"><p className="text-xs text-rose-600">Groups with challenge cues</p><p className="text-2xl font-medium">{graph.review.groups_with_challenge_cues}</p></div>
      </div>
      <p className={`text-xs ${muted}`}>{graph.review.groups_with_both > 0 ? `${graph.review.groups_with_both} group(s) contain both cues. ` : ''}Counting groups limits repeated reporting; it does not prove independent corroboration.</p>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" aria-pressed={filter === 'all'} onClick={() => {setFilter('all'); selectNode(graph.claim_id);}} className={`border rounded-lg px-3 py-1.5 text-xs ${filter === 'all' ? 'border-cyan-500 text-cyan-500' : 'border-slate-500/25'}`}>All records ({articles.length})</button>
      {(Object.keys(SIGNALS) as EvidenceSignal[]).map(signal => <button key={signal} type="button" aria-pressed={filter === signal} onClick={() => {setFilter(signal); selectNode(graph.claim_id);}} className={`border rounded-lg px-3 py-1.5 text-xs ${filter === signal ? 'ring-2 ring-cyan-500/40' : ''}`} style={{borderColor: SIGNALS[signal].color + '65', color: SIGNALS[signal].color}}>{SIGNALS[signal].label} ({graph.coverage.signals[signal]})</button>)}
    </div>
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.6fr)_minmax(270px,1fr)] gap-4">
      <div className={`rounded-xl border overflow-hidden ${inset}`}>
        <div className="flex flex-wrap items-center justify-between border-b border-slate-500/15 p-2 gap-2">
          <div className="flex gap-1">{(['graph','timeline'] as const).map(t => <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} className={`capitalize rounded-lg px-3 py-1.5 text-sm ${tab === t ? 'bg-cyan-500/15 text-cyan-500' : muted}`}>{t}</button>)}</div>
          {tab === 'graph' && <div className="flex gap-1">
            <button type="button" className="p-2 rounded hover:bg-slate-500/10" aria-label="Zoom out" onClick={() => zoom(0.8)}><Minus className="w-4 h-4"/></button>
            <button type="button" className="p-2 rounded hover:bg-slate-500/10" aria-label="Zoom in" onClick={() => zoom(1.25)}><Plus className="w-4 h-4"/></button>
            <button type="button" className="p-2 rounded hover:bg-slate-500/10" aria-label="Fit graph" onClick={() => instance.current?.fit(undefined, 30)}><Maximize2 className="w-4 h-4"/></button>
          </div>}
        </div>
        {tab === 'graph' ? <><div ref={container} className="w-full h-[420px]" aria-label="Interactive evidence relationship graph; use selection dropdown for keyboard navigation"/><div className={`border-t border-slate-500/15 p-3 text-xs flex flex-wrap gap-3 ${muted}`}>
          {([['#2563eb','Claim'],['#7c3aed','Variant'],['#475569','Publisher'],['#d97706','Possible shared reporting']] as const).map(([color,label]) => <span key={label} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{background:color}}/>{label}</span>)}<span>Dashed links: candidates, not causal paths</span>
        </div></> : <div className="p-3 h-[454px] overflow-y-auto space-y-2">
          <p className={`text-xs ${muted}`}>Reported publication dates, not the origin of the claim.</p>
          {[...graph.timeline.map(id => nodes.get(id)).filter((n): n is EvidenceNode => !!n), ...articles.filter(n => !n.published_at)].filter(n => filter === 'all' || n.signal === filter).map(n => <button key={n.id} type="button" onClick={() => selectNode(n.id)} className={`w-full text-left p-3 rounded-lg border ${selected === n.id ? 'border-cyan-500' : 'border-slate-500/20'}`}>
            <div className={`text-xs flex items-center gap-1.5 ${muted}`}><Clock3 className="w-3.5 h-3.5"/>{dateLabel(n)}</div><p className="font-medium text-sm my-1">{n.label}</p><p className={`text-xs ${muted}`}>{n.publisher}</p>{n.signal && <div className="mt-2"><SignalPill signal={n.signal}/></div>}
          </button>)}
          {filtered.length === 0 && <p className={`text-sm ${muted}`}>No articles in this view.</p>}
        </div>}
      </div>
      <div className={`rounded-xl border p-4 min-w-0 max-h-[520px] overflow-y-auto ${inset}`}>
        <label htmlFor={inspectorId} className="text-sm font-semibold">Evidence inspector</label>
        <select id={inspectorId} value={current?.id || ''} onChange={e => selectNode(e.target.value)} className={`w-full rounded-lg border border-slate-500/25 text-sm p-2 mt-2 mb-4 ${dark ? 'bg-slate-900' : 'bg-white'}`}>
          {graph.nodes.map(n => <option key={n.id} value={n.id}>{n.kind}: {short(n.label, 65)}</option>)}
        </select>
        {current && <div className="space-y-3 break-words">
          <p className={`text-xs uppercase tracking-wider ${muted}`}>{current.kind}</p><h3 className="font-semibold">{current.label}</h3>
          {current.kind === 'article' && <>
            {current.signal && <SignalPill signal={current.signal}/>}
            <p className={`text-xs ${muted}`}>{current.publisher} · {dateLabel(current)}</p>
            <p className="text-sm">{current.description || 'Description not supplied by provider.'}</p>{current.text_truncated && <p className="text-xs text-amber-600">Snippet or title shortened at the graph's text limit.</p>}
            {current.url && !synthetic ? <a href={current.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-cyan-500 text-sm break-all"><ExternalLink className="w-4 h-4 shrink-0"/>Open provider-reported citation</a> : <p className={`text-xs ${muted}`}>{synthetic ? 'Fictional source — no citation link.' : 'No usable citation URL supplied.'}</p>}
            {(current.duplicate_observations || 0) > 1 && <p className="text-xs text-amber-600">{current.duplicate_observations} identical observations collapsed into this article.</p>}
            <div className="border-t border-slate-500/20 pt-3 space-y-2"><h4 className="font-medium text-sm">Passage-level cues</h4>
              {(current.passages || []).slice(0, showPassages ? 12 : 3).map((p, i) => <div key={i} className="border border-slate-500/20 rounded-lg p-3 space-y-2">
                <p className={`text-xs ${muted}`}>{p.field} · {Math.round(p.lexical_recall * 100)}% claim-term recall</p>
                <p className="text-sm">{p.text}</p>
                {p.support_cues.length > 0 && <p className="text-xs text-green-600">Support words: {p.support_cues.join(', ')}</p>}
                {p.challenge_cues.length > 0 && <p className="text-xs text-rose-600">Challenge words: {p.challenge_cues.join(', ')}</p>}
                {p.mutation_signals.length > 0 && <p className="text-xs text-amber-600">Review: {p.mutation_signals.map(readable).join(', ')}</p>}
                {!p.eligible && <p className={`text-xs ${muted}`}>Insufficient claim-term overlap for a directional cue.</p>}
              </div>)}
              {!current.passages?.length && <p className={`text-xs ${muted}`}>No passages available.</p>}
              {(current.passages?.length || 0) > 3 && <button className="text-cyan-500 text-xs" type="button" onClick={() => setShowPassages(!showPassages)}>{showPassages ? 'Show fewer' : 'Show all returned passages'}</button>}
            </div>
          </>}
          {group && <div className="rounded-lg border border-amber-500/25 p-3 space-y-2"><h4 className="text-sm font-medium text-amber-600 flex gap-1.5 items-center"><Link2 className="w-4 h-4"/>{group.status === 'possible_shared_provenance' ? 'Possible shared reporting' : 'Independence not verified'}</h4>
            {group.links.map((link, i) => <div key={i} className="text-xs space-y-1"><p>{link.reasons.map(readable).join(', ')}</p><button type="button" className="text-cyan-500 text-left" onClick={() => selectNode(link.a)}>{nodes.get(link.a)?.label}</button><p>and</p><button type="button" className="text-cyan-500 text-left" onClick={() => selectNode(link.b)}>{nodes.get(link.b)?.label}</button></div>)}
            {!group.links.length && <p className={`text-xs ${muted}`}>No overlap was detected in this sample. That does not establish independence.</p>}
          </div>}
          {current.kind === 'source' && <div className="space-y-2"><p className={`text-xs ${muted}`}>Provider-reported publisher; ownership and independence not verified.</p>{articles.filter(a => a.source_id === current.id).map(a => <button key={a.id} className="text-cyan-500 text-sm block text-left" type="button" onClick={() => selectNode(a.id)}>{a.label}</button>)}</div>}
          {(current.kind === 'claim' || current.kind === 'variant') && <><p className={`text-xs ${muted}`}>{current.kind === 'variant' ? 'No primary-claim evidence is inherited by a related variant.' : 'Select a source, article or narrative variant to inspect its relationships.'}</p>{currentLinks.map((edge, i) => {const other = edge.source === current.id ? edge.target : edge.source; return <button key={i} type="button" onClick={() => selectNode(other)} className="text-left w-full border border-violet-500/25 rounded-lg p-3"><p className="text-sm text-violet-500">{nodes.get(other)?.label}</p><p className={`text-xs mt-1 ${muted}`}>{edge.semantic_similarity != null ? `Semantic cosine ${edge.semantic_similarity.toFixed(3)} · ` : ''}Token overlap {Math.round((edge.lexical_similarity || 0) * 100)}%</p>{edge.mutation_signals?.length ? <p className="text-xs text-amber-600 mt-1">{edge.mutation_signals.map(readable).join(', ')}</p> : null}</button>;})}</>}
        </div>}
      </div>
    </div>
    {graph.claim_dna?.semantic.warning && <p className="text-xs text-amber-600">{graph.claim_dna.semantic.warning}</p>}
    <details className={`text-xs ${muted}`}><summary className="cursor-pointer font-medium">Method and limitations</summary><ul className="list-disc ml-5 mt-2 space-y-1">{graph.limitations.map(l => <li key={l}>{l}</li>)}</ul></details>
  </section>;
}
