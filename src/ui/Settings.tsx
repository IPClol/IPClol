import { useState, type ReactNode } from 'react'
import { COACHES } from '../chess/coach'
import { fullEngineAvailable } from '../chess/engine'
import { cores, evalCache, llmKey, setSettings, useSettings, type Settings as S } from '../store'
import { THEMES } from './Board'
import { Portrait } from './Portrait'
import { useAsync } from './bits'

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="grid gap-4 border-t border-line py-7 md:grid-cols-[14rem_1fr]"><h2 className="h2">{title}</h2><div className="grid gap-5">{children}</div></section>
)
const Toggle = ({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) => (
  <label className="flex cursor-pointer items-center gap-3"><input type="checkbox" className="size-5 accent-[#4a7d58]" checked={on} onChange={e => set(e.target.checked)} />{label}</label>
)

export function Settings() {
  const s = useSettings(), full = useAsync(fullEngineAvailable, [])
  const [cleared, setCleared] = useState(0), cached = useAsync(() => evalCache.size(), [cleared])
  const [key, setKey] = useState(llmKey.get)
  const llm = (p: Partial<S['llm']>) => setSettings({ llm: { ...s.llm, ...p } })
  const me = (p: Partial<S['me']>) => setSettings({ me: { ...s.me, ...p } })
  return (
    <div className="page max-w-4xl">
      <h1 className="title mb-6">Settings</h1>
      <Section title="You">
        <p className="text-soft">Used to put your side at the bottom and to follow your progress. Stays on this device.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <label><span className="label">Chess.com username</span><input className="field" autoCapitalize="none" value={s.me.chesscom} onChange={e => me({ chesscom: e.target.value })} /></label>
          <label><span className="label">Lichess username</span><input className="field" autoCapitalize="none" value={s.me.lichess} onChange={e => me({ lichess: e.target.value })} /></label>
          <label><span className="label">Name in PGN files</span><input className="field" value={s.me.other} onChange={e => me({ other: e.target.value })} /></label>
        </div>
      </Section>
      <Section title="Coach">
        <div className="grid gap-2 sm:grid-cols-2">{COACHES.map(c => (
          <button key={c.id} aria-pressed={s.coach === c.id} onClick={() => setSettings({ coach: c.id })} className={`flex items-center gap-3 rounded-lg p-3 text-left transition-colors ${s.coach === c.id ? 'bg-raised outline-2 -outline-offset-2 outline-green' : 'bg-panel hover:bg-raised'}`}>
            <Portrait id={c.id} /><span><b className="font-medium">{c.name}</b><span className="block text-sm text-dim">{c.role}</span><span className="block text-sm text-soft">{c.blurb}</span></span></button>
        ))}</div>
      </Section>
      <Section title="Engine">
        <label><span className="label">Depth: <b className="num text-ink">{s.depth}</b> {s.depth <= 12 ? '(quick)' : s.depth <= 16 ? '(balanced)' : s.depth <= 20 ? '(thorough)' : '(slow, for deep study)'}</span><input type="range" className="w-full" min={10} max={24} step={1} value={s.depth} onChange={e => setSettings({ depth: +e.target.value })} /></label>
        <label><span className="label">Processor cores: <b className="num text-ink">{s.workers}</b> of {cores()}. Fewer cores keep the device cooler.</span><input type="range" className="w-full" min={1} max={Math.min(8, cores())} step={1} value={s.workers} onChange={e => setSettings({ workers: +e.target.value })} /></label>
        <label><span className="label">Network</span><select className="field max-w-md" value={s.engine} onChange={e => setSettings({ engine: e.target.value as S['engine'] })}><option value="lite">Compact network (1.8 MB)</option><option value="full" disabled={!full}>Full network (95 MB{full ? '' : ', not installed'})</option></select>
          <span className="mt-1.5 block text-sm text-dim">The compact network is already far stronger than any human player. {full === false && 'To add the full one, run npm run engine:full and rebuild.'}</span></label>
        <div className="flex flex-wrap items-center gap-3"><button className="btn" onClick={() => void evalCache.clear().then(() => setCleared(cleared + 1))} disabled={!cached}>Clear saved positions</button><span className="num text-sm text-dim">{cached ?? 0} positions saved. Your games are not affected.</span></div>
      </Section>
      <Section title="Board">
        <div className="flex flex-wrap gap-3">{Object.entries(THEMES).map(([k, t]) => (
          <button key={k} aria-pressed={s.theme === k} onClick={() => setSettings({ theme: k })} className={`rounded-lg p-2 text-sm ${s.theme === k ? 'bg-raised outline-2 -outline-offset-2 outline-green' : 'hover:bg-panel'}`}>
            <svg viewBox="0 0 4 4" className="mb-1.5 block size-20 rounded" aria-hidden>{Array.from({ length: 16 }, (_, i) => <rect key={i} x={i % 4} y={i >> 2} width="1.01" height="1.01" fill={(i + (i >> 2)) % 2 ? t.dark : t.light} />)}</svg>{t.name}</button>
        ))}</div>
        <Toggle label="Arrows for the engine’s choice" on={s.arrows} set={arrows => setSettings({ arrows })} />
        <Toggle label="Move sounds" on={s.sound} set={sound => setSettings({ sound })} />
        <label><span className="label">Playback speed</span><select className="field max-w-xs" value={s.speed} onChange={e => setSettings({ speed: +e.target.value })}><option value={2200}>Slow</option><option value={1200}>Normal</option><option value={600}>Fast</option></select></label>
      </Section>
      <Section title="AI wording">
        <p className="text-soft">Optional. A language model can rephrase the coach’s explanation. It gets only facts the engine has already checked. Everything works without it.</p>
        <label><span className="label">Model provider</span><select className="field max-w-md" value={s.llm.kind} onChange={e => llm({ kind: e.target.value as S['llm']['kind'], url: '', model: '' })}><option value="off">Off</option><option value="ollama">Ollama on this computer</option><option value="openai">OpenAI-compatible service with my own key</option></select></label>
        {s.llm.kind !== 'off' && <div className="fade grid gap-4 sm:grid-cols-2">
          <label><span className="label">Address</span><input className="field" value={s.llm.url} placeholder={s.llm.kind === 'ollama' ? 'http://localhost:11434' : 'https://api.openai.com/v1'} onChange={e => llm({ url: e.target.value })} /></label>
          <label><span className="label">Model</span><input className="field" value={s.llm.model} placeholder={s.llm.kind === 'ollama' ? 'llama3.2' : 'Model name'} onChange={e => llm({ model: e.target.value })} /></label>
        </div>}
        {s.llm.kind === 'openai' && <div className="fade grid gap-3">
          <label><span className="label">API key</span><input type="password" autoComplete="off" className="field max-w-md" value={key} onChange={e => { setKey(e.target.value); llmKey.set(e.target.value.trim(), s.llm.remember) }} /></label>
          <Toggle label="Keep the key after I close this tab" on={s.llm.remember} set={remember => { llm({ remember }); llmKey.set(key.trim(), remember) }} />
          <p className="text-sm text-dim">The key is sent only to the address above. When kept, it is stored unencrypted in this browser, so don’t do that on a shared computer.</p>
        </div>}
      </Section>
    </div>
  )
}
