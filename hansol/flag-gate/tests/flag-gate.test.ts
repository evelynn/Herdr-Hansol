// claude plugin test hansol/flag-gate   (a short note beside an order to a flagship)
import { expect, mock, test } from 'claude-code/testing'

const SHARED = { 'hansol.mzFlag': { 'app:One': 'app:t1', 'app:Two': 'app:t9' }, 'hansol.mzBoard': { rows: [
  { space: 'One', address: 't1', st: 'working', flag: true }, { space: 'One', flag: false, address: 't2', st: 'working' }, { space: 'One', flag: false, address: 't3', st: 'idle' }, { space: 'Two', flag: false, address: 't8', st: 'idle' }] } }
const SPAWN = { tool_use_id: 'tu', prompt: 'p', description: 'd', subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm', background: false, fork: false } as const

/** A flagship's session (t1) with the app's file and hc answered here. marks: the labels on its terminal, null: hc does not answer. say: the note that went with the prompt, or null. */
function flagship($: any, on: any, env: Record<string, string> = {}) {
  const s = { marks: {} as Record<string, string> | null, reads: 0, shared: JSON.stringify(SHARED), path: '', sent: [] as any[] }
  mock.env(on, { HC_TERMINAL_ID: 't1', CLAUDE_CODE_ENTRYPOINT: 'cli', USERPROFILE: 'C:/Users/me', ...env })
  on('clock.now', () => ({ value: Date.parse('2026-12-17T01:02:03') }))
  on('fs.read', (_: any, e: any) => { s.path = e.path; return { value: s.shared } })
  on('process.run', (_: any, e: any) => { s.reads++; expect(e.argv).toEqual(['hc', 'get', 't1']); return s.marks ? { value: { exitCode: 0, stdout: JSON.stringify({ labels: s.marks }), stderr: '' } } : { deny: 'no hc' } })
  on('prompt.submit', (_: any, e: any) => { s.sent.push(e); return { text: e.text } })
  return Object.assign(s, {
    say: async (text: string, kind = 'composer'): Promise<string | null> => { const n = s.sent.length; await $.prompt.submit({ text, origin: { kind }, wait: false }); expect(s.sent.length).toBe(n + 1); expect(s.sent[n].text).toBe(text); return s.sent[n].context?.join('\n') ?? null },
  })
}

test('an order gets a note, the prompt itself stays', async ($, on) => {
  const f = flagship($, on)
  expect(await f.say('[기함 지령 #12] 로그인 오류를 고쳐줘')).toBe('[지시 번호 #12] 담당 기록: hc label t1 mz.plan.12=<담당> (self 또는 승무원 주소, 쉼표로 여럿). 끝나거나 앞 지시에 이어진 말이면 mz.done.<번호>=1.\n'
    + '오케스트레이션을 활용: 본 작업은 쉬는 승무원에게(없으면 증원) 맡기고 차례를 끝내 다음 지령을 받음. 기함은 서브에이전트를 쓸 수 없음(승무원만 가능). 금방 끝나는 일은 직접. 판단은 스스로.\n승무원: t3 idle, t2 working') // the free one first; not the flagship, not another space's
  expect(f.path.replaceAll('\\', '/')).toBe('C:/Users/me/.config/herdr-app/shared.json')
  expect(f.reads).toBe(0)
})

test('what is no order', async ($, on) => {
  const f = flagship($, on)
  for (const text of ['<hc from="t2">끝남</hc>', '<pasted_content id="a1">\n<hc from="t2">\n끝남 [기함 지령 #3]\n</hc>\n</pasted_content id="a1">', '<hc>t2 is blocked</hc>', '[기함 역할 #5] 세션이 초기화되어 …\n지령',
    '/compact', '/dev 로그인', '<agent-message from="x">\n보고\n</agent-message>', '  '])
    expect(await f.say(text)).toBe(null)
  const end = '[SYSTEM NOTIFICATION - NOT USER INPUT]\nThis is an automated background-task event, NOT a message from the user.\n\n<task-notification>\n<task-id>1</task-id>\n</task-notification>'
  for (const kind of ['task-notification', 'scheduled-trigger', 'auto-continuation', 'peer', 'peer-send-message', 'plugin', 'sdk', 'unclassified']) expect(await f.say(end, kind)).toBe(null)
  expect(await f.say('일', 'bridge')).toContain('[지시 번호 u010203]')
})

test('orders in a paste, beside an answer, two at once, sent again', async ($, on) => {
  const f = flagship($, on)
  expect(await f.say('<pasted_content id="a1">\n[기함 지령 #7] 화면 고쳐줘\n행성계: One\n</pasted_content id="a1">')).toContain('[지시 번호 #7]')
  expect(await f.say('<hc from="t2">끝남</hc>\n이제 배포해줘')).toContain('[지시 번호 u010203]')
  const two = (await f.say('[기함 지령 #8] 하나\n[기함 지령 #9] 둘'))!
  expect(two).toContain('[지시 번호 #8, #9]')
  expect(two).toContain('mz.plan.8=<담당> · hc label t1 mz.plan.9=<담당>')
  expect((await f.say('[기함 지령 #8] 하나'))!.split('\n').at(-1)).toBe('끝나지 않은 다른 지시: #7 화면 고쳐줘 행성계: One (담당 없음), #9 둘 (담당 없음)')
})

test('the open orders: as recorded on the terminal, the ended ones gone, talk never listed', async ($, on) => {
  const f = flagship($, on)
  await f.say('[기함 지령 #1] 하나')
  await f.say('안녕')
  f.marks = { 'mz.plan.1': 'self,t2' }
  expect((await f.say('로그도 봐줘'))!.split('\n').at(-1)).toBe('끝나지 않은 다른 지시: #1 하나 (self,t2)')
  f.marks = { 'mz.plan.1': 'self,t2', 'mz.done.1': '1', 'mz.plan.u010204': 't3' }
  expect((await f.say('[기함 지령 #2] 둘'))!.split('\n').at(-1)).toBe('끝나지 않은 다른 지시: u010204 로그도 봐줘 (t3)') // typed in the same second: the next number
  f.marks = null // hc does not answer: as known so far
  expect((await f.say('[기함 지령 #3] 셋'))!.split('\n').at(-1)).toBe('끝나지 않은 다른 지시: u010204 로그도 봐줘 (t3), #2 둘 (담당 없음)')
  f.marks = { 'mz.done.2': '1', 'mz.done.3': '1', 'mz.done.u010204': '1' }
  expect((await f.say('[기함 지령 #4] 넷'))!.split('\n').length).toBe(3)
})

for (const [who, env] of [['a crew', { HC_TERMINAL_ID: 't2' }], ['a session outside the app', { HC_TERMINAL_ID: '' }], ["a claude -p in the flagship's terminal", { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }]] as const)
  test(who + ' gets no note', async ($, on) => {
    const f = flagship($, on, env)
    expect(await f.say('[기함 지령 #12] 고쳐줘')).toBe(null)
    expect(f.reads).toBe(0)
  })

test('a new conversation of a flagship starts with its role and how to add crew', async ($, on) => {
  mock.env(on, { HC_TERMINAL_ID: 't1', USERPROFILE: 'C:\\Users\\me' })
  on('fs.read', (_: any, e: any) => ({ value: e.path.replaceAll('\\', '/').endsWith('/mods/hansol/flagship-role.md') ? '# 기함 역할\n' : JSON.stringify(SHARED) }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify({ cwd: 'D:\\w', labels: { 'herdr.space': 'sp1' } }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('prompt.context', (_: any, e: any) => ({ blocks: e.blocks }))
  const { blocks } = await $.prompt.context({ blocks: [{ name: 'claudeMd', text: 'x' }] })
  expect(blocks.map((b: any) => b.name)).toEqual(['claudeMd', 'flagshipRole'])
  expect(blocks[1]!.text).toContain('# 기함 역할\n- 증원(최대 4명): hc run --bg --name <영문 소문자 이름> --cwd "D:\\w" --label herdr.space=sp1 claude \'--allowedTools=Bash(hc:*)\' --append-system-prompt-file "C:/Users/me/.config/herdr-app/mods/hansol/crew-role.md"')
})

test('a flagship starts no subagent: told to hand it to its crew', async ($, on) => {
  mock.env(on, { HC_TERMINAL_ID: 't1', USERPROFILE: 'C:/Users/me' })
  on('fs.read', () => ({ value: JSON.stringify(SHARED) }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify({ cwd: 'D:/w', labels: { 'herdr.space': 'sp1' } }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('agent.spawn', () => ({ model: 'm' }))
  const no = (await $.agent.spawn(SPAWN)) as { deny?: string }
  expect(no.deny).toContain('승무원: t3 idle, t2 working')
  expect(no.deny).toContain('hc run --bg')
})

test('a crew may start a subagent', async ($, on) => {
  mock.env(on, { HC_TERMINAL_ID: 't2', USERPROFILE: 'C:/Users/me' })
  on('fs.read', () => ({ value: JSON.stringify(SHARED) }))
  on('agent.spawn', () => ({ model: 'm' }))
  expect(await $.agent.spawn(SPAWN)).toEqual({ model: 'm' })
})

test('a crew\'s conversation starts without it', async ($, on) => {
  mock.env(on, { HC_TERMINAL_ID: 't2', USERPROFILE: 'C:/Users/me' })
  on('fs.read', () => ({ value: JSON.stringify(SHARED) }))
  on('prompt.context', (_: any, e: any) => ({ blocks: e.blocks }))
  expect((await $.prompt.context({ blocks: [] })).blocks).toEqual([])
})

test('trouble: the order goes in without a note', async ($, on) => {
  const f = flagship($, on)
  f.shared = '{'
  expect(await f.say('[기함 지령 #12] 고쳐줘')).toBe(null)
})
