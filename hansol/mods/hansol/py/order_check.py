"""Did an order reach its flagship? One JSON line, for mz-deliver.js (2026-12-16). Run only after a send that did not end well, never on a timer of its own.

usage: order_check.py <terminal> <order number> <sent at, ms> [--tail <the sent text's last characters>] [--was <an earlier session's id>]
 found    the order's head "[기함 지령 #n]" is in what was submitted to the terminal's own Claude session since then (its transcript: a turn, or one queued while it works)
 cleared  that session had a /clear since then, so an order before it may be gone with the old one
 sending  an hc send of this order, or of the role after it, is still running (a reload of the mod leaves it running)
 box      the order's text is in the input box, not submitted
 sid      the session's id
 was      the order was submitted in the earlier session (one given during a /clear waits in that one's queue and is taken by the new one: queued there says nothing)
 role     the session was given the flagship's role as a text (None: can't tell); clear_at: its last /clear
 gone     the terminal has ended
 state    what its program reports (idle, working, blocked, done)
 known    every one of these looks succeeded: only then does "not found" mean it did not arrive
Nothing of a transcript is printed.
"""
import importlib.util
import json
import os
import re
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True   # (a __pycache__ written into the mod's folder makes the App reload the mod)
spec = importlib.util.spec_from_file_location('hansol_collector', Path(__file__).with_name('hansol-collector.py'))
col = importlib.util.module_from_spec(spec)
spec.loader.exec_module(col)


class Unreadable(Exception):
    """Something could not be read. check() then leaves known false: "not found" says nothing."""


def words(content):
    """A message's text: itself, or its text parts."""
    if isinstance(content, list):
        return '\n'.join(p.get('text') or '' for p in content if isinstance(p, dict) and p.get('type') == 'text')
    if not isinstance(content, str):
        raise Unreadable('an entry without its text')
    return content


def submitted(entry):
    """The text a transcript line says was submitted to the session, or None (an answer, a tool's result, a summary)."""
    if entry.get('type') == 'queue-operation':
        return words(entry.get('content')) if entry.get('operation') == 'enqueue' else None
    if entry.get('type') == 'attachment':
        a = entry.get('attachment') or {}
        return words(a.get('prompt')) if a.get('type') == 'queued_command' else None
    if entry.get('type') != 'user' or entry.get('isCompactSummary') or entry.get('isSidechain'):
        return None
    return words((entry.get('message') or {}).get('content'))


def look(path, no, since, taken=False):
    """(found, cleared) in the transcript's lines since then. A line that cannot be read counts only when the order is not in another. taken: one only queued there is not found."""
    head, found, cleared, unread = f'[기함 지령 #{no}]', False, False, None
    with Path(path).open('rb') as f:
        for raw in f:
            if b'#%d]' % int(no) not in raw and b'/clear' not in raw and b'"enqueue"' not in raw:
                continue
            try:
                entry = json.loads(raw)
                at = col.iso_ms(entry.get('timestamp'))
                if at is not None and at < since or taken and entry.get('type') == 'queue-operation':
                    continue
                text = submitted(entry)
                if text and at is None:
                    raise Unreadable('an entry without its time')
            except (ValueError, Unreadable) as exc:
                unread = exc
                continue
            found = found or head in (text or '')
            cleared = cleared or '<command-name>/clear</command-name>' in (text or '')
    if unread and not found:
        raise Unreadable(f'transcript: {unread}')
    return found, cleared


def session_facts(path):
    """(role, when its last /clear was, ms) of a whole session."""
    role, clear_at, unread = False, None, False
    with Path(path).open('rb') as f:
        for raw in f:
            if b'mz.done.' not in raw and b'<command-name>/clear' not in raw:
                continue
            try:
                entry = json.loads(raw)
                text = submitted(entry) or ''
            except (ValueError, Unreadable):
                unread = True
                continue
            role = role or '# 기함 역할' in text
            if '<command-name>/clear</command-name>' in text:
                clear_at = col.iso_ms(entry.get('timestamp'))
    return (None if unread and not role else role), clear_at


def command_line(pid):
    """A process's command line (Windows 8.1 on); '' when it has ended."""
    import ctypes
    k32, nt = ctypes.WinDLL('kernel32', use_last_error=True), ctypes.WinDLL('ntdll')
    k32.OpenProcess.restype = ctypes.c_void_p
    handle = k32.OpenProcess(0x1000, False, pid)   # PROCESS_QUERY_LIMITED_INFORMATION
    if not handle:
        if ctypes.get_last_error() == 87:   # ERROR_INVALID_PARAMETER: no such process any more
            return ''
        raise Unreadable(f'process {pid}')
    try:
        buf, size = ctypes.create_string_buffer(70000), ctypes.c_ulong()
        if nt.NtQueryInformationProcess(ctypes.c_void_p(handle), 60, buf, len(buf), ctypes.byref(size)):   # ProcessCommandLineInformation
            raise Unreadable(f'process {pid}')
        length = int.from_bytes(buf.raw[:2], 'little')
        start = ctypes.sizeof(ctypes.c_void_p) * 2
        return buf.raw[start:start + length].decode('utf-16-le', 'replace')
    finally:
        k32.CloseHandle(ctypes.c_void_p(handle))


def run(argv):
    result = subprocess.run(argv, capture_output=True, timeout=25, creationflags=col.NO_WINDOW if os.name == 'nt' else 0)
    if result.returncode:
        raise Unreadable(f'{argv[0]} {argv[1]}: exit {result.returncode}')
    return result.stdout.decode('utf-8', 'replace')


def sending(table, no):
    if os.name != 'nt':
        lines = run(['ps', '-axo', 'args']).splitlines()
    elif not table:
        raise Unreadable('the process list')
    else:
        lines = [command_line(pid) for pid, (_, exe) in table.items() if exe in ('hc.exe', 'herdr-core.exe')]   # (the App runs "hc" as herdr-core.exe)
    return any((f'[기함 지령 #{no}]' in line or f'[기함 역할 #{no}]' in line) and ' send ' in line.replace('"', ' ') for line in lines)


def input_box(screen):
    """Claude's input box, between the last two long rules on its screen."""
    lines = screen.splitlines()
    rules = [i for i, line in enumerate(lines) if re.match(r'\s*─{20,}', line)]
    if len(rules) < 2:
        raise Unreadable('no input box on the screen')   # (a dialog over it)
    return '\n'.join(lines[rules[-2] + 1:rules[-1]])


def bare(text):
    return re.sub(r'\s+', '', text or '')


def check(address, no, since, tail='', was=None):
    out = {'was': False, 'role': None, 'clear_at': None, 'found': False, 'cleared': False, 'sending': False, 'box': False, 'gone': False, 'state': None, 'sid': None, 'known': False}
    try:
        table = col.process_table()
        out['sending'] = sending(table, no)
        info = col.run_json(['hc', 'get', address, '--json'], 25)
        out['gone'] = info.get('state') != 'live'
        out['state'] = (info.get('status') or {}).get('state')
        _, session = col.session_for(info.get('pid'), table, col.claude_sessions(table))
        if not session:
            raise Unreadable('no Claude session')
        out['sid'] = session.get('sessionId')
        old = was and col.Transcripts({}).path(was, session.get('cwd'))
        out['was'] = bool(old) and look(old, no, since, taken=True)[0]
        path = col.Transcripts({}).path(out['sid'], session.get('cwd'))
        if not path:
            raise Unreadable('no transcript')
        out['role'], out['clear_at'] = session_facts(path)
        out['found'], out['cleared'] = look(path, no, since)
        box = bare(input_box(run(['hc', 'read', address])))
        out['box'] = bare(f'[기함 지령 #{no}]') in box or (len(bare(tail)) >= 8 and bare(tail) in box) or '[Pastedtext' in box
        out['known'] = True   # the one place: every look above succeeded
    except Exception as exc:
        out['gone'] = out['gone'] or 'not_found' in str(exc)
        out['error'] = f'{type(exc).__name__}: {exc}'
    return out


if __name__ == '__main__':
    args = sys.argv[1:]
    tail, was = (args[args.index(x) + 1] if x in args else '' for x in ('--tail', '--was'))
    sys.stdout.reconfigure(encoding='utf-8')
    print(json.dumps(check(args[0], int(args[1]), int(args[2]), tail, was), ensure_ascii=False))
