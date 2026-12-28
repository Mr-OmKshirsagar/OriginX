import { useState } from 'react';
import { FlaskConical, Search, Network } from 'lucide-react';
import { Sidebar } from '../components/Sidebar';
import { useDarkMode } from '../components/DarkModeContext';
import { lazy, Suspense } from "react";
import { investigateEvidence, type EvidenceGraph } from '../services/api';
const EvidenceGraphPanel = lazy(() => import("../components/EvidenceGraphPanel").then(m => ({default: m.EvidenceGraphPanel})));

export function EvidenceGraphLab() {
  const {isDarkMode: dark} = useDarkMode();
  const [claim, setClaim] = useState('');
  const [variants, setVariants] = useState('');
  const [result, setResult] = useState<EvidenceGraph>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lines = variants.split('\n').map(v => v.trim()).filter(Boolean);
  const invalid = !claim.trim() || claim.length > 5000 || lines.length > 12 || lines.some(v => v.length > 5000);
  async function run(mode: 'live' | 'synthetic') {
    setBusy(true); setError(''); setResult(undefined);
    try {
      const data = await investigateEvidence(mode === 'live' ? {mode, claim: claim.trim(), variants: lines} : {mode});
      setResult(data);
    } catch (e) { setError(e instanceof Error ? e.message : 'Evidence graph could not be generated.'); }
    finally { setBusy(false); }
  }
  return <div className={`min-h-screen ${dark ? 'bg-[#0b1120] text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
    <Sidebar/>
    <main className="ml-64 max-w-[1540px] p-6 lg:p-10 space-y-6">
      <header><div className="flex items-center gap-2 text-sm text-cyan-500"><Network className="w-5 h-5"/> OriginX Intelligence</div><h1 className="text-3xl font-semibold mt-2">Evidence Intelligence</h1><p className="text-slate-500 mt-2">Investigate a claim through source passages, published dates and possible shared reporting.</p></header>
      <section className={`rounded-2xl border p-5 space-y-4 ${dark ? 'bg-[#111827] border-white/10' : 'bg-white border-slate-200'}`}>
        <div className="flex flex-wrap items-start justify-between gap-3"><label htmlFor="investigation-claim" className="font-medium">Primary claim</label><button type="button" disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/30 text-cyan-500 px-3 py-2 text-sm disabled:opacity-50" onClick={() => void run('synthetic')}><FlaskConical className="w-4 h-4"/> Run fictional demo</button></div>
        <textarea id="investigation-claim" disabled={busy} rows={3} value={claim} maxLength={5000} onChange={e => {setClaim(e.target.value);setError('');setResult(undefined);}} placeholder="Enter a claim you want to investigate" className={`w-full rounded-xl border p-3 focus:outline-none focus:border-cyan-500 ${dark ? 'bg-[#0b1120] border-slate-700' : 'bg-slate-50 border-slate-200'}`}/>
        <label htmlFor="investigation-variants" className="text-sm font-medium">Related narrative variants (optional)</label>
        <textarea id="investigation-variants" disabled={busy} rows={3} value={variants} onChange={e => {setVariants(e.target.value);setError('');setResult(undefined);}} placeholder="One variant per line — up to 12" className={`w-full rounded-xl border p-3 focus:outline-none focus:border-cyan-500 ${dark ? 'bg-[#0b1120] border-slate-700' : 'bg-slate-50 border-slate-200'}`}/>
        <div className="flex flex-wrap justify-between items-center gap-3"><p className="text-xs text-slate-500 max-w-xl">Live search sends the primary claim to configured NewsAPI (English results). Variants are compared locally and not sent to NewsAPI. The lab does not persist your inputs.</p><button type="button" onClick={() => void run('live')} disabled={busy || invalid} className="inline-flex items-center gap-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg px-4 py-2.5 text-sm disabled:opacity-50"><Search className="w-4 h-4"/>{busy ? 'Investigating…' : 'Investigate live evidence'}</button></div>
        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
        {busy && <p role="status" className="text-sm text-cyan-500">Building the evidence graph…</p>}
      </section>
      {result && <Suspense fallback={<p className="text-sm text-slate-500">Loading graph…</p>}><EvidenceGraphPanel graph={result} isDarkMode={dark}/></Suspense>}
    </main>
  </div>;
}
