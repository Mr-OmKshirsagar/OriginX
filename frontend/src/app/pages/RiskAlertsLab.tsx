import { useState } from 'react';
import { BellRing, FileJson, FlaskConical, ShieldAlert } from 'lucide-react';
import { Sidebar } from '../components/Sidebar';
import { useDarkMode } from '../components/DarkModeContext';
import { RiskAlertsPanel } from '../components/RiskAlertsPanel';
import { analyzeRiskAlerts, type RiskImport, type RiskReport, type RiskScenario } from '../services/api';

const EXAMPLE: RiskImport = {
  scope:'Example only — replace with your authorized, consistently collected source and query',
  reference_claim:'A fictional service closes for 2 hours.',
  window_minutes:60,
  windows:[
    {start:'2026-06-12T00:00:00Z',coverage:'partial',events:[
      {event_id:'example-1',timestamp:'2026-06-12T00:10:00Z',claim_text:'A fictional service closes for 2 hours.'}
    ]},
    {start:'2026-06-12T01:00:00Z',coverage:'missing',events:[]},
  ]
};
const scenarios: Array<{id:RiskScenario; title:string; description:string}> = [
  {id:'surge',title:'Escalating activity',description:'Replay rising counts, changed wording and a subsequent decline.'},
  {id:'steady',title:'Steady activity',description:'Check that stable counts do not trigger alert rules.'},
  {id:'gap',title:'Collection gap',description:'See why a spike after missing coverage is not assessable.'},
];

export function RiskAlertsLab() {
  const {isDarkMode:dark}=useDarkMode();
  const [mode,setMode]=useState<'synthetic'|'submitted'>('synthetic');
  const [scenario,setScenario]=useState<RiskScenario>('surge');
  const [json,setJson]=useState('');
  const [authorized,setAuthorized]=useState(false);
  const [report,setReport]=useState<RiskReport>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const muted=dark?'text-slate-400':'text-slate-500';
  const panel=`rounded-2xl border p-5 space-y-4 ${dark?'bg-[#111827] border-white/10':'bg-white border-slate-200'}`;
  function clear(){setReport(undefined);setError('');}
  async function run(){
    setBusy(true);clear();
    try {
      if(mode==='synthetic'){
        setReport(await analyzeRiskAlerts({mode,scenario}));
      }else{
        if(!authorized)throw new Error('Confirm authorized use and consistent collection first.');
        if(json.length>1_200_000)throw new Error('JSON exceeds 1.2 million characters.');
        const data=JSON.parse(json);
        if(!data||typeof data!=='object'||Array.isArray(data)||typeof data.scope!=='string'||typeof data.reference_claim!=='string'||![15,30,60].includes(data.window_minutes)||!Array.isArray(data.windows)||data.windows.length<1||data.windows.length>48||data.windows.some((w:unknown)=>!w||typeof w!=='object'||!Array.isArray((w as {events?:unknown}).events)))throw new Error('Provide scope, reference_claim, window_minutes (15, 30 or 60), and 1–48 windows with event arrays.');
        if(data.windows.reduce((sum:number,w:{events:unknown[]})=>sum+w.events.length,0)>200)throw new Error('At most 200 observations across all windows.');
        setReport(await analyzeRiskAlerts({mode,scope:data.scope,reference_claim:data.reference_claim,window_minutes:data.window_minutes,windows:data.windows}));
      }
    }catch(e){setError(e instanceof Error?e.message:'Could not analyze the replay.');}
    finally{setBusy(false);}
  }
  return <div className={`min-h-screen ${dark?'bg-[#0b1120] text-slate-100':'bg-slate-50 text-slate-900'}`}>
    <Sidebar/>
    <main className="ml-64 max-w-[1540px] p-6 lg:p-10 space-y-6">
      <header><div className="flex items-center gap-2 text-cyan-500 text-sm"><BellRing className="w-5 h-5"/> OriginX Intelligence</div><h1 className="text-3xl font-semibold mt-2">Risk Alerts</h1><p className={`mt-2 ${muted}`}>Identify early activity changes against comparable historical windows and inspect why a review was suggested.</p></header>
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 flex items-start gap-3"><ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5"/><p className="text-sm">Historical replay, not a live alert feed. Activity signals do not establish whether a claim is true, false or harmful. Incomplete search results cannot establish a rate baseline.</p></div>
      <section className={panel}>
        <div className="grid sm:grid-cols-2 gap-2">{([['synthetic','Fictional demo',FlaskConical],['submitted','Import monitoring windows',FileJson]] as const).map(([id,label,Icon])=><button type="button" key={id} disabled={busy} aria-pressed={mode===id} onClick={()=>{setMode(id);clear();}} className={`p-3 rounded-lg border text-sm flex items-center justify-center gap-2 ${mode===id?'border-cyan-500 text-cyan-500 bg-cyan-500/10':'border-slate-500/25'}`}><Icon className="w-4 h-4"/>{label}</button>)}</div>
        {mode==='synthetic'?<div className="grid lg:grid-cols-3 gap-3">{scenarios.map(s=><button key={s.id} disabled={busy} aria-pressed={scenario===s.id} onClick={()=>{setScenario(s.id);clear();}} className={`rounded-xl border text-left p-4 space-y-1.5 ${scenario===s.id?'border-cyan-500/60 bg-cyan-500/5':'border-slate-500/20'}`}><p className="text-sm font-semibold">{s.title}</p><p className={`text-xs ${muted}`}>{s.description}</p></button>)}</div>:<div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><label htmlFor="risk-json" className="text-sm font-medium">Monitoring JSON</label><button disabled={busy} onClick={()=>{setJson(JSON.stringify(EXAMPLE,null,2));setAuthorized(false);clear();}} className="text-sm text-cyan-500">Load format example</button></div>
          <label className={`text-xs block ${muted}`}>Choose a JSON file<input type="file" accept=".json,application/json" disabled={busy} className="block mt-1 text-sm max-w-full" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;clear();setAuthorized(false);if(f.size>1_200_000){setError('JSON file exceeds 1.2 MB.');return;}try{setJson(await f.text());}catch{setError('Unable to read JSON file.');}}}/></label>
          <textarea id="risk-json" rows={10} maxLength={1200000} value={json} disabled={busy} onChange={e=>{setJson(e.target.value);setAuthorized(false);clear();}} className={`w-full rounded-lg border p-3 text-xs font-mono ${dark?'bg-[#0b1120] border-slate-700':'bg-slate-50 border-slate-200'}`} placeholder="Paste monitoring-window JSON"/>
          <p className={`text-xs ${muted}`}>1–48 consecutive closed windows; up to 200 records. Use one fixed source, query and collection method. Include explicit missing windows. Complete means all records within that collection scope were captured; partial or missing windows are ineligible. Do not import personal identifiers or bounded Reddit search results as complete data.</p>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={authorized} disabled={busy} onChange={e=>setAuthorized(e.target.checked)} className="accent-cyan-600 mt-0.5"/>I am authorized to analyze these records and have accurately declared the collection scope and coverage.</label>
        </div>}
        <div className="flex justify-end"><button disabled={busy||(mode==='submitted'&&(!json.trim()||!authorized))} onClick={()=>void run()} className="px-5 py-3 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white font-medium text-sm disabled:opacity-40">{busy?'Evaluating windows…':mode==='synthetic'?'Run fictional replay':'Evaluate imported windows'}</button></div>
        {error&&<p role="alert" className="text-sm text-rose-500 break-words">{error}</p>}
      </section>
      {report&&<RiskAlertsPanel report={report} dark={dark}/>}
    </main>
  </div>;
}
