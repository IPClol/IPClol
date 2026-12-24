import type { Advice, Coach, Facts } from './chess/coach'
import { llmKey, type Settings } from './store'

/**
 * Optional: lets a language model rephrase the coach's explanation. It only receives facts that
 * were already verified by the engine, and the built-in explanation always stays available.
 */
export async function rephrase(cfg: Settings['llm'], coach: Coach, f: Facts, advice: Advice, signal?: AbortSignal): Promise<string> {
  const system = `You are ${coach.name}, a chess coach. Personality: ${coach.blurb} Explain one move in at most 110 words of plain prose. `
    + 'Use ONLY the facts provided; they come from Stockfish. Never add moves, squares, evaluations or threats that are not in them. If the facts do not say why, say so.'
  const user = JSON.stringify({
    move: f.move.san, side: f.move.color === 'w' ? 'White' : 'Black', verdict: f.move.cls, phase: f.move.phase, theme: f.move.theme,
    winChanceBefore: Math.round(f.move.winBefore), winChanceAfter: Math.round(f.move.winAfter), evalBefore: f.scoreBefore, evalAfter: f.scoreAfter,
    moveDoes: f.does, engineBest: f.best, opponentBestReply: f.reply, explanation: advice.sections,
  })
  const ollama = cfg.kind === 'ollama'
  const base = (cfg.url || (ollama ? 'http://localhost:11434' : 'https://api.openai.com/v1')).replace(/\/+$/, '')
  const messages = [{ role: 'system', content: system }, { role: 'user', content: user }]
  const key = llmKey.get()
  let r: Response
  try {
    r = await fetch(ollama ? `${base}/api/chat` : `${base}/chat/completions`, {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', ...(!ollama && key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model: cfg.model || (ollama ? 'llama3.2' : ''), messages, stream: false }),
    })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new Error(ollama ? `Ollama did not answer at ${base}. Start it with OLLAMA_ORIGINS set to this page's address.` : `No answer from ${base}. The service may not allow requests from a browser.`)
  }
  if (!r.ok) throw new Error(r.status === 401 ? 'The API key was rejected.' : r.status === 404 ? 'Model or address not found. Check both in Settings.' : `The model service answered with an error (${r.status}).`)
  const j = await r.json()
  const text = (ollama ? j.message?.content : j.choices?.[0]?.message?.content) as string | undefined
  if (!text?.trim()) throw new Error('The model returned an empty answer.')
  return text.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
}
