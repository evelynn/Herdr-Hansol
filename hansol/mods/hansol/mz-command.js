// hansol MOSSES mothership (2026-12-11): the orders the carrier sends to the satellites of one system (work space), and the briefing a flagship gets.
// Pure (no herdr calls): the UI is mosses.js mzOrderView (the 기함 지령 window). Test: tests/mz_command.test.mjs. Design: docs/mosses-theme.md "기함 지령·메인시스템".

/** An agent the carrier can reach: a terminal of the App (hc send needs its address). */
export const reachable = (a) => a?.source === "app" && !!a.address;

/**
 * units: the entered system's agents ({ id, address, source, status, name, task }); picks: Set of the chosen ids; flagId: the system's flagship or null;
 * text: the order; title: the system's name. With a flagship the order goes to it alone, wrapped in the briefing: it splits the work among its crew
 * (the picks other than itself, 2026-12-12) and directs them with hc.
 * no: the order's number; tell: the flagship does not know yet how to say an order is done (DONE_LABEL).
 * -> { sends: [{ id, address, text }], held: [agent] (waiting for approval: not sent, a typed Enter could answer its dialog), error }
 */
export function orderPlan(units, picks, flagId, text, title, told, no, tell) {
  const order = String(text ?? "").trim();
  if (!order) return { sends: [], held: [], error: "지령을 입력하세요" };
  const fleet = (units ?? []).filter(reachable), flag = flagId ? fleet.find((a) => a.id === flagId) : null;
  const to = flag ? [flag] : fleet.filter((a) => picks?.has(a.id));
  if (!to.length) return { sends: [], held: [], error: "대상을 고르세요" };
  const crew = flag ? fleet.filter((a) => picks?.has(a.id) && a.id !== flag.id) : [];
  const body = flag ? followUp(crew, order, told, no) + (tell ? `\n이 지령의 일이 모두 끝나면 바로 hc label ${flag.address} ${DONE_LABEL}${no}=1 실행(메인시스템이 진행 중 목록에서 뺌). 이후 지령도 머리말 번호로 똑같이 함.` : "") : order; // the flagship got its role once, with the briefing at launch (mzFlagJoin)
  return { sends: to.filter((a) => a.status !== "blocked").map((a) => ({ id: a.id, address: a.address, text: body })), held: to.filter((a) => a.status === "blocked"), error: null, crew: crew.map((a) => a.address) };
}

/** A later order to a flagship on duty (2026-12-12, user: no repeated prompt text): the order alone, plus its crew's change since told (the addresses it was last given). */
export function followUp(crew, order, told, no) {
  const now = crew.map((a) => a.address), was = new Set(told ?? []), add = crew.filter((a) => !was.has(a.address)), gone = (told ?? []).filter((x) => !now.includes(x));
  return [headed(order, no), ...(add.length ? [`승무원 추가: ${add.map((a) => `${a.address} · ${a.name || "-"}`).join(" / ")}`] : []), ...(gone.length ? [`승무원 제외: ${gone.join(", ")}`] : [])].join("\n");
}

/** 2026-12-12 hc send keeps no line breaks (t6w: 20 lines came as one) and a Windows command line holds ~32k. User: no md file for an ordinary order:
 *  up to LONG_ORDER characters the text itself goes, its line breaks shown as " ⏎ " (oneLine); only a longer one goes whole into
 *  <folder>/.mosses/orders/<YYYYMMDD-HHMMSS>.md, the send one line saying where. ms: when (local time). -> { path, line } or null (sent as oneLine). */
export const LONG_ORDER = 8000;
export const oneLine = (text) => String(text ?? "").replace(/\r?\n/g, " ⏎ ");
/** An order without the "[기함 지령]" heads it may already carry (a sent line pasted back as an order was headed twice, 2026-12-12). */
export const bareOrder = (text) => String(text ?? "").replace(/^\s*(\[기함 지령(?: #\d+)?\]\s*)+/, "");
/** 2026-12-15 the order under its number: "[기함 지령 #12] …" (no number: "[기함 지령] …"). Its flagship says that one is done with a label on its own terminal, DONE_LABEL + the number = 1
 *  (one label an order: a list in one label would have to be kept whole by the flagship, and one lost word loses them all). */
export const headed = (order, no) => `[기함 지령${no ? ` #${no}` : ""}] ${bareOrder(order)}`;
export const DONE_LABEL = "mz.done.";
export function orderFile(text, folder, ms) {
  const s = String(text ?? "");
  if (!folder || s.length <= LONG_ORDER) return null;
  const d = new Date(ms), p = (n) => String(n).padStart(2, "0"), stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  const path = `${String(folder).replace(/[\\/]+$/, "")}/.mosses/orders/${stamp}.md`, first = s.split(/\r?\n/)[0];
  return { path, line: `${headed(bareOrder(first).slice(0, 80), first.match(/^\s*\[기함 지령 #(\d+)\]/)?.[1])} … 지령 전문: ${path} 를 읽고 수행` };
}
/** The command making <folder>/.mosses/orders, and .mosses/.gitignore ("*") as mz-report.js listCommand does: [cmd, args] for exec. */
export function ordersDirCommand(folder, windows) {
  const f = String(folder).replace(/[\\/]+$/, ""), dir = `${f}/.mosses/orders`, ign = `${f}/.mosses/.gitignore`;
  if (windows) { const q = (s) => `'${s.replace(/'/g, "''")}'`;
    return ["powershell", ["-NoProfile", "-NonInteractive", "-Command", `$ErrorActionPreference='Stop'; New-Item -ItemType Directory -Force -Path ${q(dir)} | Out-Null; if (-not (Test-Path -LiteralPath ${q(ign)})) { Set-Content -LiteralPath ${q(ign)} -Value '*' -Encoding ascii }`]]; }
  return ["sh", ["-c", 'mkdir -p "$1" && { [ -e "$2" ] || echo "*" > "$2"; }', "sh", dir, ign]];
}

/** 2026-12-15 Is a the terminal launched for the mission so and still starting (so.pend, its tab's name)? Known by its id once met (so.pid); a terminal there
 *  before the launch (so.had) is not it: a launch of the same minute has the same name. It need not be reachable yet. */
export const launchedAs = (so, a) => (so.pid ? a.id === so.pid : (a.name === so.pend || a.tab === so.pend) && !so.had?.includes(a.id));

/** What the flagship reads: the order, its fleet (the other open agents of the same system) and the hc commands to direct them. */
/** 2026-12-12 E: how many crew a flagship may add to its own space (hc run from its terminal: their parent is the flagship). */
export const ADD_CAP = 4;

/** The crew a flagship added itself (parent_id === flagId), in the order given: the first `cap` join it, the rest are over the cap (not joined, not closed). */
export function crewOf(flagId, units, cap = ADD_CAP) {
  const kids = flagId ? (units ?? []).filter((a) => a.parent_id === flagId && reachable(a)) : [];
  return { added: kids.slice(0, cap), over: kids.slice(cap) };
}

/** 2026-12-15 (기함 지령 #35) 초기화 후 보내기: the flagship's /clear, typed as keys (a /clear by hc send is not taken as a command), then a wait till it takes input again
 *  (hc get: live, idle or done), at most waitMs. io: { hc(args) -> { code, stdout, stderr }, sleep(ms) } (approve.js's way). -> null when ready, else why not. */
export async function clearFlag(io, address, waitMs = 30000, stepMs = 1000) {
  let r; try { r = await io.hc(["keys", address, "/", "c", "l", "e", "a", "r", "enter"]); } catch (e) { r = { code: 1, stderr: String(e?.message ?? e) }; }
  if (r?.code) return `/clear 전송 실패: ${String(r.stderr || r.code).slice(0, 60)}`;
  for (let t = 0; t < waitMs; t += stepMs) {
    await io.sleep(stepMs);
    let g = null; try { g = JSON.parse(String((await io.hc(["get", address, "--json"]))?.stdout ?? "")); } catch {}
    if (g?.state === "live" && ["idle", "done"].includes(g.status?.state)) return null;
  }
  return `기함이 ${Math.round(waitMs / 1000)}초 안에 입력을 받을 수 있게 되지 않음`;
}

/** home: { space, folder } of the flagship's space, filled by the carrier at launch (the flagship does not guess them). */
export function briefing(flag, fleet, order, title, home, no) {
  const crew = (fleet ?? []).filter((a) => a.id !== flag.id);
  return [
    headed(order, no),
    `당신은 행성계 "${title ?? ""}"의 기함입니다. 이 지령을 오케스트레이션하십시오: 아래 승무원에게 일을 나눠 맡기고 진행을 관리한 뒤 결과를 모아 여기서 보고하십시오.`,
    home?.space ? `증원: 하위 작업이 승무원보다 많거나 병렬로 돌릴 몫이 남으면 이 작업공간에 승무원을 최대 ${ADD_CAP}명까지 추가할 수 있음(넘으면 메인시스템이 합류시키지 않음, 추가한 승무원은 이 기함이 끝나면 함께 끝남). 추가 = hc run --bg --name <영문 소문자 이름> ${home.folder ? `--cwd "${home.folder}" ` : ""}--label herdr.space=${home.space} claude --allowedTools=Bash(hc:*) 후 나온 주소로 hc send 지시.` : "증원: 작업공간 정보가 없어 승무원을 추가하지 마십시오.",
    "절차: 1) 착수 전 점검: 해석이 여럿이거나 완료 기준·필요한 값이 없으면 분배 전에 질문을 한 번에 모아 질문 도구(AskUserQuestion)로 이 화면에 띄우고, 사용자 답을 기준으로 끝까지 진행(도중 질문은 데이터 손실·되돌리기 어려운 일 등 치명적일 때만) 2) 지령을 서로 겹치지 않는 하위 작업으로 분해(승무원이 모자라면 증원, 같은 지시를 여러 승무원에게 보내지 않음) 3) 배정: 앞서 맡긴 일의 후속·수정·결함은 그 일을 했던 승무원(같은 파일·같은 기능 담당)에게 맡기고, 그 승무원이 없어졌을 때만 다른 승무원에게. 단, 담당이 이미 일하는 중이면 파일이 겹치지 않는 일(새 파일로 떼어 낼 수 있는 일 포함)은 기다리지 말고 쉬는 승무원이나 새로 추가한 승무원에게 바로 맡기고, 같은 파일을 고쳐야 하는 일만 담당에게 순서대로 맡김. 승무원마다 자기 몫만 구체적으로 지시(무엇을, 어느 파일·범위, 완료 기준, 결과 보고 형식, 자기 몫 안에서는 서브에이전트·셸을 써도 됨) 4) 승무원과 주고받으며 진행: 질문에는 답하고, 결과가 부족하면 보완을 다시 지시.",
    "교신: 승무원마다 처음 지시할 때만 회신 방법(hc send <기함 주소> \"<결과 요약 또는 질문>\")을 알리고 이후 지시에는 붙이지 마십시오(승무원은 받은 글 앞 <hc from=\"주소\"> 로 기함 주소를 압니다). 회신이 없으면 hc wait <주소> 후 hc read <주소> --lines 80 으로 확인.",
    `완료 표시: 지령 하나의 일(승무원에게 맡긴 몫 포함)이 모두 끝날 때마다 바로 hc label <기함 주소> ${DONE_LABEL}<번호>=1 실행(번호 = 머리말 [기함 지령 #번호], 메인시스템이 그 지령만 진행 중 목록에서 뺌).`,
    "보고: 진행 중에는 보고서를 쓰지 않음. 받은 지령이 모두 끝났을 때 통합 보고서 1장을 .mosses/reports/통합-YYYYMMDD-HHMMSS-<짧은제목>.md 새 파일로 저장(첫 줄 # [통합 보고] <제목>, 이어서 ## 지령별 결과(표: 지령 | 담당 위성 | 결과 | 상태) · ## 사용자 결정 사항 · ## 남은 위험, 1 MB 이하). 메인시스템이 자동으로 받아 보여주므로 터미널에는 3줄 요약만 출력.",
    "위성 정리: 통합 보고서를 쓴 뒤 일 끝난 위성을 회수 후보(직접 추가한 위성만)·초기화 후보·대기 유지(다음 작업에 쓸 맥락 보유)로 나눠 질문 도구로 승인을 받고, 승인된 것만 실행. 회수 = hc kill <주소> 후 hc rm <주소> / 초기화 = 일이 멈춘 뒤 MSYS_NO_PATHCONV=1 hc keys <주소> / c l e a r enter (hc send 로 보낸 /clear 는 명령으로 들어가지 않음) / 대기 유지 = hc label <주소> mz.keep=1.",
    "승무원 초기화·회수: 승무원(위성)은 기함이 판단해 /clear 하거나 회수할 수 있음(일이 끝난 승무원만, 방법은 위 위성 정리와 같음).",
    "이 역할 안내는 이번 한 번만 옵니다. 이후 [기함 지령] 은 지령 본문만 오고, 승무원이 바뀌면 그 변경만 덧붙습니다.",
    "승무원 (주소 · 이름 · 상태 · 하는 일):",
    ...(crew.length ? crew.map((a) => `- ${a.address} · ${a.name || "-"} · ${a.status || "-"}${a.task ? ` · ${String(a.task).slice(0, 60)}` : ""}`) : ["- 없음: 직접 처리하십시오"]),
    'hc 사용: 지시 = hc send <주소> "<지시>" / 끝날 때까지 대기 = hc wait <주소> / 결과 읽기 = hc read <주소> --lines 80',
    "규칙: 위 목록의 승무원과 직접 추가한 승무원에게만 보냄. 승인 대기(blocked) 대상에는 보내지 않고 --force 를 쓰지 않음.",
  ].join("\n");
}
