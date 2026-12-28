import { useState } from 'react';
import { Dna, FlaskConical } from 'lucide-react';
import { Sidebar } from '../components/Sidebar';
import { useDarkMode } from '../components/DarkModeContext';
import { ClaimDnaPanel } from '../components/ClaimDnaPanel';
import { compareClaimDna, type ClaimDna, type ClaimDnaMode } from '../services/api';

const SAMPLE = [
  'Metro service will be suspended for 2 hours tomorrow due to maintenance.',
  'रखरखाव के लिए कल मेट्रो सेवा 2 घंटे बंद रहेगी।',
  'देखभालीसाठी उद्या मेट्रो सेवा २ तास बंद राहील.',
  'Metro service will be suspended for 24 hours tomorrow due to maintenance.',
  'Metro service will not be suspended tomorrow due to maintenance.',
  'The city library will open next Monday.',
].join('\n');

export function ClaimDnaLab() {
  const { isDarkMode } = useDarkMode();
  const [mode, setMode] = useState<ClaimDnaMode>('auto');
  const [input, setInput] = useState('');
  const [source, setSource] = useState('submitted');
  const [result, setResult] = useState<ClaimDna>();
  const [resultSource, setResultSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lines = input.split('\n').map(s => s.trim()).filter(Boolean);
  const analyze = async () => {
    setBusy(true); setError(''); setResult(undefined);
    try { setResult(await compareClaimDna(lines, mode)); setResultSource(source); }
    catch (err) { setError(err instanceof Error ? err.message : 'Variant analysis failed.'); }
    finally { setBusy(false); }
  };
  return <div className={`min-h-screen ${isDarkMode ? 'bg-[#0B1120] text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
    <Sidebar />
    <main className="ml-64 p-6 lg:p-10 max-w-[1400px] space-y-6">
      <header>
        <p className="text-cyan-500 flex items-center gap-2 text-sm"><Dna className="w-5 h-5" /> OriginX Intelligence</p>
        <h1 className="text-3xl font-semibold mt-2">Claim DNA Lab</h1>
        <p className="text-slate-500 mt-2">Compare English, Hindi and Marathi narrative variants using local semantic matching and explainable text signals. No external inference API.</p>
      </header>
      <section className={`rounded-2xl border p-6 space-y-4 ${isDarkMode ? 'bg-[#111827] border-white/10' : 'bg-white border-slate-200'}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label htmlFor="variants" className="font-medium">Narrative variants (one per line)</label>
          <button type="button" disabled={busy} onClick={() => { setInput(SAMPLE); setSource('synthetic demo'); setResult(undefined); setError(''); }} className="flex items-center gap-2 px-3 py-2 rounded-lg border border-cyan-500/30 text-cyan-500"><FlaskConical className="w-4 h-4" /> Load synthetic demo</button>
        </div>
        <textarea id="variants" disabled={busy} value={input} onChange={event => { setInput(event.target.value); setSource('submitted'); setResult(undefined); }} rows={7} placeholder="Paste two or more observed claim versions…" className={`w-full rounded-xl p-4 border focus:border-cyan-500 outline-none ${isDarkMode ? 'bg-[#0B1120] border-slate-700' : 'bg-slate-50 border-slate-200'}`} />
        <div className="flex flex-wrap gap-3 items-center">
          <label htmlFor="dna-mode" className="text-sm font-medium">Comparison engine</label>
          <select id="dna-mode" value={mode} disabled={busy} onChange={e => { setMode(e.target.value as ClaimDnaMode); setResult(undefined); setError(''); }} className={`rounded-lg border p-2 ${isDarkMode ? 'bg-[#0B1120] border-slate-700' : 'bg-white border-slate-200'}`}>
            <option value="auto">Auto — semantic + lexical when available</option>
            <option value="semantic">Semantic — requires local model</option>
            <option value="lexical">Lexical — token overlap only</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">{lines.length} variants · {source === 'synthetic demo' ? 'Fictional demonstration data' : 'User-submitted data; not independently verified'}</p>
          <button disabled={busy || lines.length < 2 || lines.length > 100 || lines.some(line => line.length > 10000)} type="button" onClick={() => void analyze()} className="rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white px-5 py-2.5 font-medium disabled:opacity-50">{busy ? 'Comparing…' : 'Compare variants'}</button>
        </div>
        <p className="text-xs text-slate-500">Maximum 100 variants. Scores suggest related narratives, not fact-checks, translations or proof of causation. Inputs are not persisted by this endpoint.</p>
        {error && <p role="alert" className="text-red-500">{error}</p>}
      </section>
      {result && <><p className="text-sm text-amber-500">Input provenance: {resultSource}</p><ClaimDnaPanel dna={result} isDarkMode={isDarkMode}/></>}
    </main>
  </div>;
}
