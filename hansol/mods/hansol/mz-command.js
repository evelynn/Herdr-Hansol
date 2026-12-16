// hansol MOSSES mothership (2026-12-11): the orders the carrier sends to the satellites of one system (work space), and the briefing a flagship gets.
// Pure (no herdr calls): the UI is mosses.js mzOrderView (the 기함 지령 window). Test: tests/mz_command.test.mjs. Design: docs/mosses-theme.md "기함 지령·메인시스템".

/** An agent the carrier can reach: a terminal of the App (hc send needs its address). */
export const reachable = (a) => a?.source === "app" && !!a.address;

/**
 * units: the entered system's agents ({ id, address, source, status, name, task }); picks: Set of the chosen ids; flagId: the system's flagship or null;
 * text: the order; title: the system's name. With a flagship the order goes to it alone: it splits the work among its crew
 * (the picks other than itself, 2026-12-12) and directs them with hc.
 * no: the order's number.
 * -> { sends: [{ id, address, text }], held: [agent] (waiting for approval: not sent, a typed Enter could answer its dialog), error }
 */
export function orderPlan(units, picks, flagId, text, title, told, no) {
  const order = String(text ?? "").trim();
  if (!order) return { sends: [], held: [], error: "지령을 입력하세요" };
  const fleet = (units ?? []).filter(reachable), flag = flagId ? fleet.find((a) => a.id === flagId) : null;
  const to = flag ? [flag] : fleet.filter((a) => picks?.has(a.id));
  if (!to.length) return { sends: [], held: [], error: "대상을 고르세요" };
  const crew = flag ? fleet.filter((a) => picks?.has(a.id) && a.id !== flag.id) : [];
  const body = flag ? followUp(crew, order, told, no) : order; // (its role is not in it: flagship-role.md)
  return { sends: to.filter((a) => a.status !== "blocked").map((a) => ({ id: a.id, address: a.address, text: body })), held: to.filter((a) => a.status === "blocked"), error: null, crew: crew.map((a) => a.address), body };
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
export const DONE_LABEL = "mz.done.", PLAN_LABEL = "mz.plan."; // (2026-12-16 the plan: who does the order, "self" or crew addresses, by commas)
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

/** The first order to a flagship: the order and what differs by work space (how to add crew, the crew). Its role is apart, flagship-role.md (a system prompt given at launch, #46; after a /clear mosses.js mzOrderAnew puts it behind this, #54).
 *  home: { space, folder, crewRole } of the flagship's space, and the crew's role file (crew-role.md: a system prompt of the crew it adds, #106), filled by the carrier (the flagship does not guess them). */
export function briefing(flag, fleet, order, title, home, no) {
  const crew = (fleet ?? []).filter((a) => a.id !== flag.id);
  return [
    headed(order, no),
    `행성계: ${title ?? ""}`,
    home?.space ? `증원(최대 ${ADD_CAP}명): hc run --bg --name <영문 소문자 이름> ${home.folder ? `--cwd "${home.folder}" ` : ""}--label herdr.space=${home.space} claude '--allowedTools=Bash(hc:*)' ${home.crewRole ? `--append-system-prompt-file "${home.crewRole}" ` : ""}"<승무원에게 시킬 일>" (이 명령의 마지막 인자로 줌: 시동 중인 승무원에게 hc send 로 보낸 글은 사라질 수 있음)` : "증원: 작업공간 정보가 없어 승무원을 추가하지 마십시오.",
    "승무원 (주소 · 이름 · 상태 · 하는 일):",
    ...(crew.length ? crew.map((a) => `- ${a.address} · ${a.name || "-"} · ${a.status || "-"}${a.task ? ` · ${String(a.task).slice(0, 60)}` : ""}`) : [home?.space ? "- 없음: 맡길 일이 있으면 증원하십시오" : "- 없음"]),
  ].join("\n");
}

/** 2026-12-15 (#39) the command that launches a flagship. Its role is a system prompt (it outlives /clear), and the first order is claude's last argument: an hc send to a claude
 *  still starting can be lost. hc without asking. "=": a "--allowedTools X" would take the next word too. first: null = sent once it is ready (over LONG_ORDER).
 *  PowerShell, which the App starts it through, ends a '…' string at a curly single quote as well: those go as plain ones. */
export const flagArgv = (role, first) => ["claude", "--allowedTools=Bash(hc:*)", "--append-system-prompt-file", role, ...(first == null ? [] : [oneLine(first).replace(/[‘’‚‛]/g, "'")])];

/** Why an hc send did not arrive, or null: its exit code, or an answer saying it did not start. */
export function sendFailed(r) {
  if (r?.code) return String(r.stderr || r.code);
  try { return JSON.parse(String(r?.stdout ?? "")).started === false ? "받은 쪽이 시작하지 않음" : null; } catch { return null; }
}
