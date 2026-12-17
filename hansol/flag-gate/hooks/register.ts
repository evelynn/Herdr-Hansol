// A short note beside an order to a flagship (2026-12-17, user: whether to do it itself or hand it out is the flagship's to judge).
// The one thing refused (2026-12-18 #157, user: "내부적 서브 에이전트는 기함이 아니라 승무원만"): a flagship starts no subagent of its own; its crew may.
// The order's number is n of "[기함 지령 #n]", or u + the time for one typed into its terminal. The flagship records who does it, and its end, with labels on its own terminal:
//   hc label <flagship> mz.plan.<id>=<self or crew addresses, by commas>        mz.done.<id>=1
// 2026-12-18 (#152, a flagship gave its orders to its own subagents, beside three idle crew): its role and how to add crew are in every new conversation of it, so a /clear or a compaction leaves it ready at once.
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

/** This session's terminal; null outside the app, and in a claude -p started in a flagship's terminal (it has its HC_TERMINAL_ID too; its entry point is "sdk-cli"). */
const terminal = async ($: EngineInterface) => ((await $.env.get('CLAUDE_CODE_ENTRYPOINT')) ?? 'cli') === 'cli' ? (await $.env.get('HC_TERMINAL_ID')) || null : null
const appHome = async ($: EngineInterface) => ((await $.env.get('USERPROFILE')) || (await $.env.get('HOME')) || '').replaceAll('\\', '/') + '/.config/herdr-app'

/** The flagship's crew as "t68 idle", the free ones first; null when the terminal is no flagship. */
async function crewOf($: EngineInterface, term: string): Promise<string[] | null> {
  const shared = JSON.parse(await $.fs.read((await $.env.get('FLAG_GATE_SHARED')) || (await appHome($)) + '/shared.json')) // (FLAG_GATE_SHARED: a trial's)
  const key = Object.entries(shared['hansol.mzFlag'] ?? {}).find(([, v]) => v === 'app:' + term)?.[0]
  if (key === undefined) return null
  const busy = (r: { st?: string }) => Number(r.st === 'working' || r.st === 'blocked')
  const rows: { space?: string; flag?: boolean; address?: string; st?: string }[] = shared['hansol.mzBoard']?.rows ?? []
  return rows.filter(r => 'app:' + r.space === key && !r.flag && r.address && r.address !== term).sort((a, b) => busy(a) - busy(b)).map(r => r.address + ' ' + (r.st || '?'))
}

const own = async ($: EngineInterface, term: string): Promise<{ cwd?: string; labels: Record<string, string> }> => JSON.parse((await $.process.run(['hc', 'get', term], { timeoutMs: 5000 })).stdout)

/** How a flagship adds crew (as mz-command.js briefing gives it with the first order); '' when hc does not tell its space. */
async function addCrew($: EngineInterface, term: string): Promise<string> {
  const me = await own($, term).catch(() => null), space = me?.labels['herdr.space']
  return space ? '증원(최대 4명): hc run --bg --name <영문 소문자 이름> ' + (me?.cwd ? '--cwd "' + me.cwd + '" ' : '') + '--label herdr.space=' + space + " claude '--allowedTools=Bash(hc:*)' --append-system-prompt-file \"" + (await appHome($)) + '/mods/hansol/crew-role.md" "<승무원에게 시킬 일>" (이 명령의 마지막 인자로 줌: 시동 중인 승무원에게 hc send 로 보낸 글은 사라질 수 있음)' : ''
}

/** What a flagship's conversation starts with: its role, and how to add crew; null: no flagship. */
async function roleOf($: EngineInterface): Promise<string | null> {
  const term = await terminal($)
  if (!term || !(await crewOf($, term))) return null
  const add = await addCrew($, term)
  return '(기함 터미널 ' + term + '의 주 세션에게만 해당. 서브에이전트는 무시할 것.)\n' + (await $.fs.read((await appHome($)) + '/mods/hansol/flagship-role.md')).trim()
    + (add && '\n- ' + add)
}

export const register: Register = on => {
  // (the engine asks for these blocks anew after a /clear and a compaction)
  on('prompt.context', async ($, e, next) => {
    const role = next.origin?.agentId ? null : await roleOf($).catch(() => null)
    return next(role ? { ...e, blocks: [...e.blocks, { name: 'flagshipRole', text: role }] } : e)
  })
  // (a fork with no tool call is the person's own: /subtask, /btw)
  on('agent.spawn', async ($, e, next) => {
    const term = e.fork && !e.tool_use_id ? null : await terminal($)
    const crew = term && (await crewOf($, term))
    if (!term || !crew) return next(e)
    return { deny: '기함은 서브에이전트를 쓰지 않음(사용자 지시 #157). 조사·검토·개발 모두 승무원에게 맡길 것: hc send <주소> "<목적·범위·완료 기준>". 승무원: ' + (crew.slice(0, 8).join(', ') || '없음') + '. 쉬는 승무원이 없으면 증원. ' + (await addCrew($, term)) }
  })
  on('prompt.submit', async ($, e, next) => {
    const came = PERSON.has(e.origin.kind) ? orderOf(e.text) : []
    const term = came.length ? await terminal($) : null
    const crew = term && (await crewOf($, term))
    if (!term || !crew) return next(e)
    const marks = (await read($, open)).length ? await own($, term).then(o => o.labels).catch(() => ({}) as Record<string, string>) : {}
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
      '오케스트레이션을 활용: 본 작업은 쉬는 승무원에게(없으면 증원) 맡기고 차례를 끝내 다음 지령을 받음. 기함은 서브에이전트를 쓸 수 없음(승무원만 가능). 금방 끝나는 일은 직접. 판단은 스스로.',
      '승무원: ' + (crew.slice(0, 8).join(', ') || '없음(필요하면 증원)')]
    if (rest.length) lines.push('끝나지 않은 다른 지시: ' + rest.slice(-5).map(o => name(o) + ' ' + o.text + ' (' + (o.plan || '담당 없음') + ')').join(', '))
    return next({ ...e, context: [...(e.context ?? []), lines.join('\n')] })
  })
}
