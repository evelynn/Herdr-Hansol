// A short note beside an order to a flagship (2026-12-17, user: guide only, nothing is refused or counted; whether to do it itself or hand it out is the flagship's to judge).
// The order's number is n of "[기함 지령 #n]", or u + the time for one typed into its terminal. The flagship records who does it, and its end, with labels on its own terminal:
//   hc label <flagship> mz.plan.<id>=<self or crew addresses, by commas>        mz.done.<id>=1
// It is loaded in every Claude session: one that is no flagship passes its prompts on as they are. A hook that throws before next() is skipped by the engine, so trouble never holds an order.
// $.state is the session's: a /clear forgets the orders.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import type { Order } from '../types'

// a person's own words (an hc send comes in as typed too); not a background task's end, a schedule, another session
const PERSON = new Set(['composer', 'bridge'])
// what comes in as typed but is no order: a crew's answer, the harness's own notes
const NOTE = /<(hc|event|agent-message|task-notification|teammate-message|cross-session-message|system-reminder|local-command-[a-z]+|command-[a-z]+|bash-[a-z]+)\b[^>]*>[^]*?<\/\1\s*>/g
const open = atom({ plugin: 'flag-gate', key: 'orders' } as const, [] as Order[])

const words = (text: string) => { const t = text.trim().split(/\s+/).join(' '); return t.length > 30 ? t.slice(0, 30) + '…' : t }
const numbered = (o: Order) => /^\d+$/.test(o.id)
const name = (o: Order) => (numbered(o) ? '#' : '') + o.id

/** [id or null, its first words] of each order the prompt gives; null: no number yet (typed into the terminal). */
function orderOf(prompt: string): [string | null, string][] {
  const text = prompt.replace(/<\/?pasted_content\b[^>]*>/g, '').replace(NOTE, '').trim()
  if (!text || text.startsWith('[기함 역할 #') || /^\/[\w:-]+(\s|$)/.test(text)) return []
  const nos = [...text.matchAll(/^\s*\[기함 지령 #(\d+)\]/gm)]
  return nos.length ? nos.map(m => [m[1]!, words(text.slice(m.index + m[0].length))]) : [[null, words(text)]]
}

/** The flagship's crew as "t68 idle", the free ones first; null when the terminal is no flagship. */
async function crewOf($: EngineInterface, term: string): Promise<string[] | null> {
  const home = (await $.env.get('USERPROFILE')) || (await $.env.get('HOME'))
  const shared = JSON.parse(await $.fs.read((await $.env.get('FLAG_GATE_SHARED')) || home + '/.config/herdr-app/shared.json')) // (FLAG_GATE_SHARED: a trial's)
  const key = Object.entries(shared['hansol.mzFlag'] ?? {}).find(([, v]) => v === 'app:' + term)?.[0]
  if (key === undefined) return null
  const busy = (r: { st?: string }) => Number(r.st === 'working' || r.st === 'blocked')
  const rows: { space?: string; flag?: boolean; address?: string; st?: string }[] = shared['hansol.mzBoard']?.rows ?? []
  return rows.filter(r => 'app:' + r.space === key && !r.flag && r.address && r.address !== term).sort((a, b) => busy(a) - busy(b)).map(r => r.address + ' ' + (r.st || '?'))
}

const labels = async ($: EngineInterface, term: string): Promise<Record<string, string>> => JSON.parse((await $.process.run(['hc', 'get', term], { timeoutMs: 5000 })).stdout).labels

export const register: Register = on => {
  on('prompt.submit', async ($, e, next) => {
    const came = PERSON.has(e.origin.kind) ? orderOf(e.text) : []
    const term = came.length && (await $.env.get('HC_TERMINAL_ID'))
    // (a claude -p started in the flagship's terminal has its HC_TERMINAL_ID too; its entry point is "sdk-cli")
    const crew = term && ((await $.env.get('CLAUDE_CODE_ENTRYPOINT')) ?? 'cli') === 'cli' && (await crewOf($, term))
    if (!term || !crew) return next(e)
    const marks = (await read($, open)).length ? await labels($, term).catch(() => ({}) as Record<string, string>) : {}
    const now = await $.clock.now()
    let fresh: Order[] = []
    const orders = await update($, open, was => {
      const all = was.map(o => ({ ...o, plan: marks['mz.plan.' + o.id] || o.plan })).filter(o => marks['mz.done.' + o.id] !== '1').slice(-20)
      fresh = []
      let at = now
      for (let [id, text] of came) {
        while (id === null) {
          const u = 'u' + new Date(at).toTimeString().slice(0, 8).replaceAll(':', '')
          id = all.some(o => o.id === u) ? null : u
          at += 1000
        }
        let o = all.find(o => o.id === id)
        if (!o) all.push(o = { id, text, plan: null })
        fresh.push(o)
      }
      return all
    })
    // (one typed and never recorded was talk, not work left open)
    const rest = orders.filter(o => !fresh.some(f => f.id === o.id) && (numbered(o) || o.plan))
    const lines = ['[지시 번호 ' + fresh.map(name).join(', ') + '] 담당 기록: ' + fresh.map(o => 'hc label ' + term + ' mz.plan.' + o.id + '=<담당>').join(' · ') + ' (self 또는 승무원 주소, 쉼표로 여럿). 끝나거나 앞 지시에 이어진 말이면 mz.done.<번호>=1.',
      '오케스트레이션을 활용하되 직접 할지 맡길지는 스스로 판단.',
      '승무원: ' + (crew.slice(0, 8).join(', ') || '없음(필요하면 증원)')]
    if (rest.length) lines.push('끝나지 않은 다른 지시: ' + rest.slice(-5).map(o => name(o) + ' ' + o.text + ' (' + (o.plan || '담당 없음') + ')').join(', '))
    return next({ ...e, context: [...(e.context ?? []), lines.join('\n')] })
  })
}
