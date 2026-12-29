import { useState } from 'react';
import { Activity, ArrowDownToLine, ArrowLeft, ArrowRight, BellRing, Clock3, Gauge, ShieldAlert } from 'lucide-react';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { RiskReport, RiskState } from '../services/api';

const states: Record<RiskState, {label: string; color: string; dot: string}> = {
  insufficient: {label:'Insufficient coverage',color:'text-slate-500 bg-slate-500/10 border-slate-500/25',dot:'bg-slate-400'},
  routine: {label:'No rule triggered',color:'text-cyan-600 bg-cyan-500/10 border-cyan-500/25',dot:'bg-cyan-500'},
  watch: {label:'Watch',color:'text-amber-600 bg-amber-500/10 border-amber-500/25',dot:'bg-amber-500'},
  review_now: {label:'Review now',color:'text-rose-600 bg-rose-500/10 border-rose-500/25',dot:'bg-rose-500'},
};
const time = (stamp: string) => stamp.replace('T',' ').replace('Z',' UTC');
const slot = (stamp: string) => stamp.slice(5,16).replace('T',' ');
const human = (s: string) => s.replaceAll('_',' ');
const number = (n: number|null|undefined) => n == null ? '—' : n.toLocaleString();

export function RiskAlertsPanel({report, dark}: {report: RiskReport; dark: boolean}) {
  const [cursor,setCursor] = useState(() => {
    const first = report.windows.findIndex(w=>w.state==='watch'||w.state==='review_now');
    return first<0 ? report.windows.length-1 : first;
  });
  const windows = report.windows.slice(0,cursor+1);
  const active = windows[windows.length-1];
  const status = states[active.state];
  const final = cursor===report.windows.length-1;
  const panel = `rounded-2xl border p-5 ${dark?'border-white/10 bg-[#111827]':'border-slate-200 bg-white'}`;
  const inset = `rounded-xl border p-4 ${dark?'border-white/10 bg-[#0b1120]':'border-slate-200 bg-slate-50'}`;
  const muted = dark?'text-slate-400':'text-slate-500';
  const chart = windows.map(w=>({time:slot(w.start),records:w.comparable_count,partial:!w.eligible&&w.declared_coverage!=='missing'?w.observed_records:null,threshold:w.baseline?.surge_threshold??null,projection:null as number|null}));
  if(active.projection) chart.push({time:slot(active.projection.target_start),records:null,partial:null,threshold:active.projection.reference_threshold,projection:active.projection.projected_count});
  const backtest = report.backtest;
  const errorComparison = backtest.projection_mae == null || backtest.persistence_mae == null ? '' : backtest.projection_mae < backtest.persistence_mae ? 'Projection has lower error than persistence in this replay.' : backtest.projection_mae > backtest.persistence_mae ? 'Projection performed worse than persistence in this replay.' : 'Projection tied persistence in this replay.';
  function download() {
    const blob = new Blob([JSON.stringify(report,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download='originx-risk-alerts.json';a.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="space-y-5">
    <div className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-cyan-500">{report.provenance==='synthetic'?'FICTIONAL REPLAY':'SUBMITTED HISTORICAL REPLAY'}</p>
          <h2 className="text-xl font-semibold mt-1 break-words">{report.scope}</h2>
          <p className={`text-sm mt-1 ${muted}`}>{report.window_minutes}-minute windows · Coverage: {report.coverage_authority}</p>
          <p className={`text-sm mt-2 break-words ${muted}`}>Reference: {report.reference_claim}</p>
        </div>
        <button onClick={download} className="flex items-center gap-2 border border-slate-500/30 rounded-lg px-3 py-2 text-sm"><ArrowDownToLine className="w-4 h-4"/> Export full report</button>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
        {[
          {label:'Observed windows',value:windows.length,detail:`${windows.filter(w=>w.eligible).length} comparable`,Icon:Clock3},
          {label:'Watch windows',value:windows.filter(w=>w.state==='watch').length,detail:'Review early signals',Icon:BellRing},
          {label:'Surge windows',value:windows.filter(w=>w.state==='review_now').length,detail:'Threshold met',Icon:Activity},
          {label:'Unassessed windows',value:windows.filter(w=>w.state==='insufficient').length,detail:'Coverage or baseline',Icon:ShieldAlert}
        ].map(({label,value,detail,Icon})=><div key={label} className={inset}><div className={`flex items-center gap-2 text-xs ${muted}`}><Icon className="w-4 h-4 shrink-0"/>{label}</div><div className="text-2xl font-semibold tabular-nums mt-2">{value}</div><div className={`text-xs mt-1 ${muted}`}>{detail}</div></div>)}
      </div>
    </div>
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-semibold text-lg">Activity replay</h2><p className={`text-xs mt-1 ${muted}`}>Decision at {time(active.end_exclusive)} · Window {cursor+1}/{report.windows.length}</p></div>
        <div className="flex gap-2 items-center">
          <button aria-label="Previous window" disabled={cursor===0} onClick={()=>setCursor(n=>n-1)} className="border border-slate-500/30 rounded-lg p-2 disabled:opacity-30"><ArrowLeft className="w-4 h-4"/></button>
          <button aria-label="Next window" disabled={final} onClick={()=>setCursor(n=>n+1)} className="border border-slate-500/30 rounded-lg p-2 disabled:opacity-30"><ArrowRight className="w-4 h-4"/></button>
          <button onClick={()=>setCursor(report.windows.length-1)} className="rounded-lg px-3 py-2 bg-cyan-600 text-white text-sm">End replay</button>
        </div>
      </div>
      <div className="h-72 mt-4" role="img" aria-label="Comparable record counts, partial observed records, historical surge threshold and optional conditional next-window projection">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chart} margin={{top:8,right:12,bottom:8,left:0}}>
            <CartesianGrid strokeDasharray="3 3" stroke={dark?'#334155':'#e2e8f0'}/>
            <XAxis dataKey="time" tick={{fontSize:10,fill:dark?'#94a3b8':'#64748b'}} minTickGap={20}/>
            <YAxis allowDecimals={false} tick={{fontSize:11,fill:dark?'#94a3b8':'#64748b'}} width={36}/>
            <Tooltip contentStyle={{background:dark?'#111827':'#fff',borderColor:dark?'#334155':'#e2e8f0',color:dark?'#f1f5f9':'#0f172a'}}/>
            <Legend wrapperStyle={{fontSize:11}}/>
            <Bar name="Comparable records" dataKey="records" fill="#0891b2" radius={[4,4,0,0]}/>
            <Bar name="Incomplete sample" dataKey="partial" fill="#94a3b8" radius={[4,4,0,0]}/>
            <Bar name="Conditional projection" dataKey="projection" fill="#a78bfa" radius={[4,4,0,0]}/>
            <Line name="Surge threshold" type="stepAfter" dataKey="threshold" stroke="#f59e0b" strokeDasharray="5 4" dot={false} connectNulls={false}/>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <label className={`text-xs ${muted}`}>Replay position<input className="w-full mt-2 accent-cyan-600" aria-label="Replay position" type="range" min={0} max={report.windows.length-1} value={cursor} onChange={e=>setCursor(Number(e.target.value))} disabled={report.windows.length<2}/></label>
      <p className={`text-xs mt-2 ${muted}`}>UTC · Empty or partial windows are not zero-activity baselines. Future observations are hidden until you advance replay.</p>
      <div className="flex flex-wrap gap-1.5 mt-3">
        {report.windows.map((w,i)=><button key={w.start} title={i<=cursor?`${time(w.start)} · ${states[w.state].label}`:time(w.start)} aria-label={`Window ${i+1}, ${time(w.start)}`} aria-current={i===cursor?'step':undefined} onClick={()=>setCursor(i)} className={`h-8 min-w-8 rounded-md border text-xs px-2 flex items-center gap-1.5 ${i===cursor?'border-cyan-500':'border-slate-500/25'}`}><span className={`w-2 h-2 rounded-full ${i<=cursor?states[w.state].dot:'bg-slate-500/20'}`}/>{i+1}</button>)}
      </div>
    </section>
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-lg flex gap-2 items-center"><Gauge className="w-5 h-5 text-cyan-500"/> Window assessment</h2>
        <span className={`rounded-full px-3 py-1 text-xs border font-semibold ${status.color}`}>{status.label}</span>
      </div>
      <p className={`text-xs mt-2 ${muted}`}>{time(active.start)} — {time(active.end_exclusive)} · Declared {active.declared_coverage}{!active.eligible?' · Not comparable':''}</p>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mt-4">
        {[
          ['Observed records',number(active.declared_coverage==='missing'?null:active.observed_records)],['Baseline median',number(active.baseline?.median)],
          ['Surge threshold',number(active.baseline?.surge_threshold)],['New wording candidates',number(active.new_mutation_candidates.length)]
        ].map(([label,value])=><div key={label} className={inset}><p className={`text-xs ${muted}`}>{label}</p><p className="text-2xl font-semibold mt-1 tabular-nums">{value}</p></div>)}
      </div>
      <ul className="space-y-2 mt-4 text-sm">{active.reasons.map(reason=><li key={reason} className="flex items-start gap-2"><span className={`w-2 h-2 shrink-0 rounded-full mt-1.5 ${status.dot}`}/>{reason}</li>)}</ul>
      {active.baseline&&<div className={`${inset} mt-4`}><p className="text-sm font-medium">Baseline audit</p><p className={`text-sm mt-2 ${muted}`}>Previous 6 complete counts: {active.baseline.counts.join(' · ')}. Median {active.baseline.median}, MAD {active.baseline.mad}, total {active.baseline.total}.</p><p className={`text-xs mt-1 ${muted}`}>Surge threshold = max(8, ceil(2 × median), ceil(median + 4.4478 × MAD)).</p></div>}
      {active.projection&&<div className="rounded-xl border border-violet-500/30 bg-violet-500/5 mt-3 p-4">
        <p className="text-sm font-medium text-violet-500">Conditional next-window projection</p>
        <div className="flex items-baseline gap-3 mt-1"><span className="text-3xl font-semibold tabular-nums">{active.projection.projected_count}</span><span className={`text-sm ${muted}`}>records if recent increases continue</span></div>
        <p className={`text-xs mt-2 ${muted}`}>Target: {time(active.projection.target_start)} to {time(active.projection.target_end_exclusive)}. Recent increments: {active.projection.recent_increments.join(', ')}. Reference threshold: {active.projection.reference_threshold}. {active.projection.crosses_threshold?'Projected threshold crossing.':'Below the reference threshold.'} Not a probability or a calibrated forecast.</p>
      </div>}
      {active.new_mutation_candidates.length>0&&<div className="mt-4 space-y-2"><h3 className="text-sm font-medium">Reference-relative wording cues</h3>{active.new_mutation_candidates.map(v=><div key={v.variant_id} className={inset}><p className="text-sm break-words">{v.text}</p><p className={`text-xs mt-2 ${muted}`}>{Math.round(v.similarity*100)}% lexical overlap · {v.signals.map(human).join(' · ')} · {v.event_ids.length} records</p><p className={`text-xs mt-1 break-all ${muted}`}>Record IDs: {v.event_ids.join(', ')}</p></div>)}</div>}
      <details className="mt-4 text-xs"><summary className="cursor-pointer font-medium">Inspect collection and record IDs</summary><p className={`mt-2 ${muted}`}>Input: {active.input_records} · Exact duplicates collapsed: {active.duplicates_collapsed} · Invalid metadata: {active.invalid_rows} · Conflicting ID rows: {active.conflicting_rows} · Reused IDs: {active.reused_rows}. Exclusion categories may overlap.</p><p className={`mt-2 break-all ${muted}`}>{active.event_ids.length?active.event_ids.join(', '):'No retained records.'}</p></details>
    </section>
    <section className={panel}>
      <h2 className="font-semibold text-lg">Walk-forward evaluation</h2>
      <p className={`text-xs mt-1 ${muted}`}>Compare conditional projections with simply repeating the latest count on the same valid next windows.</p>
      {!final?<div className="flex flex-wrap items-center gap-3 mt-4"><p className={`text-sm ${muted}`}>Results are hidden to keep future outcomes out of the replay.</p><button className="text-cyan-600 text-sm font-medium" onClick={()=>setCursor(report.windows.length-1)}>Reveal completed replay</button></div>:<>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mt-4">{[
          ['Evaluated / issued',`${backtest.evaluated} / ${backtest.issued}`],['Projection MAE',number(backtest.projection_mae)],['Persistence MAE',number(backtest.persistence_mae)],['False crossing alerts',number(backtest.false_crossing_alerts)]
        ].map(([label,value])=><div key={label} className={inset}><p className={`text-xs ${muted}`}>{label}</p><p className="font-semibold text-2xl mt-1 tabular-nums">{value}</p></div>)}</div>
        {backtest.evaluated===0?<p className={`text-sm mt-4 ${muted}`}>No issued projection had an eligible next window. No forecast accuracy is available.</p>:<p className={`text-sm mt-3 ${muted}`}>{errorComparison} MAE = average absolute count error. {backtest.crossing_hits} crossing hits, {backtest.missed_crossings} missed crossings among evaluated projections.</p>}
        <p className={`text-xs mt-2 ${muted}`}>{backtest.skipped_incomplete_next_window} skipped because the next window was incomplete; {backtest.pending} pending a next window. Not an overall alert precision or recall estimate.</p>
        {backtest.evaluations.length>0&&<div className="overflow-x-auto mt-4"><table className="w-full text-xs text-left"><thead><tr className={`border-b border-slate-500/20 ${muted}`}>{['Target UTC','Projection','Persistence','Actual','Threshold','Crossing outcome'].map(v=><th key={v} className="p-2 whitespace-nowrap">{v}</th>)}</tr></thead><tbody>{backtest.evaluations.map(r=><tr key={r.target_start} className="border-b border-slate-500/15"><td className="p-2 whitespace-nowrap">{slot(r.target_start)}</td><td className="p-2">{r.projected_count}</td><td className="p-2">{r.persistence_count}</td><td className="p-2">{r.actual_count}</td><td className="p-2">{r.reference_threshold}</td><td className="p-2">{r.projected_crossing?r.observed_crossing?'Hit':'False alert':r.observed_crossing?'Miss':'No crossing'}</td></tr>)}</tbody></table></div>}
      </>}
    </section>
    <details className={panel}><summary className="cursor-pointer font-medium">Method and limitations</summary><ul className={`mt-3 space-y-2 text-sm list-disc pl-5 ${muted}`}>{report.limitations.map(s=><li key={s}>{s}</li>)}</ul></details>
  </div>;
}
