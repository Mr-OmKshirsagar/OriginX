import { useState } from 'react';
import { Link } from 'react-router';
import { Activity, FlaskConical, Search, FileJson } from 'lucide-react';
import { Sidebar } from '../components/Sidebar';
import { useDarkMode } from '../components/DarkModeContext';
import { NarrativeEvolutionPanel } from '../components/NarrativeEvolutionPanel';
import { analyzeNarrativeEvolution, type ClaimDnaMode, type NarrativeEvolution, type NarrativeObservation } from '../services/api';

const TEMPLATE = JSON.stringify([
  {platform:'your-source',event_id:'observation-1',user_id:'pseudonym-A',claim_text:'A fictional service closes for 2 hours.',timestamp:'2026-06-12T08:00:00+05:30'},
  {platform:'your-source',event_id:'observation-2',parent_event_id:'observation-1',user_id:'pseudonym-B',claim_text:'A fictional service closes for 24 hours.',timestamp:'2026-06-12T09:00:00+05:30'},
],null,2);

export function NarrativeEvolutionLab() {
  const {isDarkMode: dark} = useDarkMode();
  const [mode,setMode] = useState<'synthetic'|'reddit'|'submitted'>('synthetic');
  const [comparison,setComparison] = useState<ClaimDnaMode>('auto');
  const [query,setQuery] = useState('');
  const [json,setJson] = useState('');
  const [postLimit,setPostLimit] = useState(8);
  const [comments,setComments] = useState(5);
  const [timeFilter,setTimeFilter] = useState('week');
  const [report,setReport] = useState<NarrativeEvolution>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const input = `w-full rounded-lg border p-3 text-sm focus:outline-none focus:border-cyan-500 ${dark?'bg-[#0b1120] border-slate-700':'bg-slate-50 border-slate-200'}`;
  async function run() {
    setBusy(true);setError('');setReport(undefined);
    try {
      let events: NarrativeObservation[]|undefined;
      if(mode==='submitted') {
        if(json.length>2_200_000) throw new Error('The submitted file exceeds the size limit.');
        const data = JSON.parse(json);
        if(!Array.isArray(data)||data.length<1||data.length>200||data.some(v=>!v||typeof v!=='object'||typeof v.claim_text!=='string'||!v.claim_text.trim()||v.claim_text.length>10000)) throw new Error('Provide a JSON array of 1–200 observations with non-empty claim_text of at most 10,000 characters.');
        events=data;
      }
      setReport(await analyzeNarrativeEvolution({mode,comparison,...(mode==='reddit'?{query:query.trim(),post_limit:postLimit,comments_per_post:comments,time_filter:timeFilter}:mode==='submitted'?{events}:{})}));
    } catch(e) {setError(e instanceof Error?e.message:'Narrative analysis failed.');}
    finally {setBusy(false);}
  }
  return <div className={`min-h-screen ${dark?'bg-[#0b1120] text-slate-100':'bg-slate-50 text-slate-900'}`}>
    <Sidebar/>
    <main className="ml-64 max-w-[1540px] p-6 lg:p-10 space-y-6">
      <header><div className="flex gap-2 items-center text-cyan-500 text-sm"><Activity className="w-5 h-5"/> OriginX Intelligence</div><h1 className="text-3xl font-semibold mt-2">Narrative Evolution</h1><p className="mt-2 text-slate-500">Replay observed narratives, examine changes in wording, and inspect recorded interactions without inferring the true origin.</p></header>
      <section className={`rounded-2xl border p-5 space-y-4 ${dark?'bg-[#111827] border-white/10':'bg-white border-slate-200'}`}>
        <div className="grid sm:grid-cols-3 gap-2">
          {([['synthetic','Fictional demo',FlaskConical],['reddit','Live Reddit sample',Search],['submitted','Import JSON',FileJson]] as const).map(([key,label,Icon])=><button key={key} type="button" disabled={busy} aria-pressed={mode===key} onClick={()=>{setMode(key);setReport(undefined);setError('')}} className={`rounded-lg p-3 text-sm border flex gap-2 items-center justify-center ${mode===key?'border-cyan-500/50 text-cyan-500 bg-cyan-500/10':'border-slate-500/20'}`}><Icon className="w-4 h-4"/>{label}</button>)}
        </div>
        {mode==='synthetic'&&<p className="text-sm text-slate-500">A fictional metro-service narrative with multilingual variants, duplicated records, documented reply references and incomplete metadata. No external provider required.</p>}
        {mode==='reddit'&&<div className="space-y-3">
          <label htmlFor="narrative-query" className="font-medium text-sm">Search query</label>
          <input id="narrative-query" value={query} maxLength={500} disabled={busy} onChange={e=>setQuery(e.target.value)} placeholder="A claim or topic to investigate" className={input}/>
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="text-sm">Posts (1–10)<input type="number" min={1} max={10} value={postLimit} disabled={busy} onChange={e=>setPostLimit(Math.max(1,Math.min(10,Number(e.target.value)||1)))} className={input}/></label>
            <label className="text-sm">Comments per post (0–10)<input type="number" min={0} max={10} value={comments} disabled={busy} onChange={e=>setComments(Math.max(0,Math.min(10,Number(e.target.value)||0)))} className={input}/></label>
            <label className="text-sm">Search time filter<select value={timeFilter} disabled={busy} onChange={e=>setTimeFilter(e.target.value)} className={input}>{['hour','day','week','month','year','all'].map(t=><option key={t} value={t}>{t}</option>)}</select></label>
          </div>
          <p className="text-xs text-slate-500">Sends your query to Reddit's search endpoint. Availability is not guaranteed; post and top-level comment results are bounded, not an exhaustive collection.</p>
        </div>}
        {mode==='submitted'&&<div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2"><label htmlFor="narrative-json" className="font-medium text-sm">Observation JSON (up to 200 records)</label><button type="button" disabled={busy} onClick={()=>setJson(TEMPLATE)} className="text-cyan-500 text-sm">Load example format</button></div>
          <label className="block text-xs text-slate-500">Choose a local JSON file<input type="file" accept=".json,application/json" disabled={busy} className="block w-full mt-1 text-sm" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>2200000){setError('The submitted file exceeds the size limit.');return;}try{setJson(await f.text());setError('');setReport(undefined);}catch{setError('Could not read the selected file.');}}}/></label>
          <textarea rows={9} id="narrative-json" value={json} disabled={busy} maxLength={2200000} onChange={e=>setJson(e.target.value)} placeholder='[{"claim_text":"...","timestamp":"...","platform":"..."}]' className={`${input} font-mono`}/>
          <p className="text-xs text-slate-500">Only submit observations you are authorized to analyze. Use pseudonyms for account identifiers; the endpoint does not persist your input or send imported observations to external inference services. Missing IDs and timestamps remain unknown.</p>
        </div>}
        <div className="flex flex-wrap justify-between gap-3 items-end">
          <label className="text-sm">Claim comparison<select value={comparison} disabled={busy} onChange={e=>setComparison(e.target.value as ClaimDnaMode)} className={input}><option value="auto">Auto — semantic when configured</option><option value="semantic">Semantic — requires local model</option><option value="lexical">Lexical only</option></select></label>
          <button type="button" onClick={()=>void run()} disabled={busy||(mode==='reddit'&&!query.trim())||(mode==='submitted'&&!json.trim())} className="bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 rounded-lg px-5 py-3 text-white text-sm font-medium">{busy?'Analyzing observations…':mode==='synthetic'?'Run fictional demo':mode==='reddit'?'Collect and analyze sample':'Analyze imported observations'}</button>
        </div>
        {error&&<p role="alert" className="text-sm text-red-500 break-words">{error}</p>}
        {busy&&<p role="status" className="text-xs text-cyan-500">Building a timestamped report. A live sample or the first local AI request may take longer.</p>}
      </section>
      {report&&<div className="rounded-xl border border-cyan-500/25 p-4 text-sm flex flex-wrap justify-between items-center gap-2"><span>Sample replay cannot establish complete monitoring windows. Use Risk Alerts with separately collected, comparable data.</span><Link to="/risk-alerts" className="text-cyan-500 font-medium">Open Risk Alerts</Link></div>}
      {report&&<NarrativeEvolutionPanel report={report} isDarkMode={dark}/>}
    </main>
  </div>;
}
