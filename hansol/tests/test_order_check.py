import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

path = Path(__file__).resolve().parents[1] / 'mods/hansol/py/order_check.py'
spec = importlib.util.spec_from_file_location('order_check', path)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

T0, T1 = '2026-12-15T10:00:00.000Z', '2026-12-15T11:00:00.000Z'   # before and after the order was sent
SINCE = mod.col.iso_ms('2026-12-15T10:30:00Z')
RULE = '─' * 60


def user(text, at=T1, **more):
    return {'type': 'user', 'timestamp': at, 'message': {'content': text}, **more}


class OrderCheckTest(unittest.TestCase):
    def look(self, *entries, no=7):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / 's.jsonl'
            file.write_text('\n'.join(json.dumps(e, ensure_ascii=False) for e in entries), encoding='utf-8')
            return mod.look(file, no, SINCE)

    def test_submitted_orders_are_found(self):
        self.assertTrue(self.look(user('[기함 지령 #7] 일'))[0])
        self.assertTrue(self.look(user('쓰다 만 글[기함 지령 #7] 일'))[0])   # a draft goes in front of it
        self.assertTrue(self.look(user([{'type': 'text', 'text': '<pasted_content>\n[기함 지령 #7] 일'}]))[0])
        self.assertTrue(self.look({'type': 'queue-operation', 'operation': 'enqueue', 'timestamp': T1, 'content': '[기함 지령 #7] 일'})[0])
        self.assertTrue(self.look({'type': 'attachment', 'timestamp': T1, 'attachment': {'type': 'queued_command', 'prompt': '[기함 지령 #7] 일'}})[0])

    def test_others_are_not(self):
        for entry in [user('[기함 지령 #7] 일', T0), user('[기함 지령 #70] 일'), user([{'type': 'tool_result', 'content': '[기함 지령 #7] 일'}]), user('[기함 지령 #7] 요약', isCompactSummary=True),
                      {'type': 'assistant', 'timestamp': T1, 'message': {'content': [{'type': 'text', 'text': '[기함 지령 #7] 완료'}]}}]:
            self.assertFalse(self.look(entry)[0], entry)

    def test_a_clear_after_the_order(self):
        clear = '<command-name>/clear</command-name>'
        self.assertEqual(self.look(user(clear)), (False, True))
        self.assertEqual(self.look(user(clear, T0)), (False, False))

    def test_a_send_still_running_is_seen_under_both_names(self):
        for exe in ['hc.exe', 'herdr-core.exe']:
            with mock.patch.object(mod, 'command_line', return_value=f'"C:\\x\\{exe}" send t2 "[기함 지령 #7] 일"'), mock.patch.object(mod.os, 'name', 'nt'):
                self.assertTrue(mod.sending({5: (1, exe)}, 7))
                self.assertFalse(mod.sending({5: (1, exe)}, 70))

    # 2026-12-16 the independent review (4 to 7): "not there" only when every look succeeded
    def check(self, *entries, read=None, line='hc attach t1', table=None):
        table = table or {100: (1, 'pwsh.exe'), 200: (100, 'claude.exe'), 5: (1, 'hc.exe')}
        read = read or subprocess.CompletedProcess([], 0, f'{RULE}\n❯\n{RULE}'.encode(), b'')
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / 's.jsonl'
            file.write_text('\n'.join(e if isinstance(e, str) else json.dumps(e, ensure_ascii=False) for e in entries), encoding='utf-8')
            with mock.patch.object(mod.col, 'process_table', return_value=table), mock.patch.object(mod.col, 'run_json', return_value={'state': 'live', 'status': {'state': 'idle'}, 'pid': 100}), \
                 mock.patch.object(mod.col, 'claude_sessions', return_value={200: {'sessionId': 'main', 'cwd': 'c'}}), mock.patch.object(mod.col.Transcripts, 'path', return_value=file), \
                 mock.patch.object(mod.subprocess, 'run', return_value=read), mock.patch.object(mod, 'command_line', **({'side_effect': line} if isinstance(line, Exception) else {'return_value': line})):
                return mod.check('t1', 7, SINCE, '')

    def test_not_there_only_when_every_look_succeeded(self):
        self.assertEqual({k: v for k, v in self.check(user('다른 글')).items() if k in ('known', 'found', 'box', 'sending', 'sid')}, {'known': True, 'found': False, 'box': False, 'sending': False, 'sid': 'main'})
        failed = subprocess.CompletedProcess([], 1, b'', b'err')
        no_box = subprocess.CompletedProcess([], 0, 'Do you want to proceed?'.encode(), b'')
        empty = {'type': 'queue-operation', 'operation': 'enqueue', 'timestamp': T1}
        for name, given in [('hc read failed', lambda: self.check(read=failed)), ('no input box on the screen', lambda: self.check(read=no_box)), ('an enqueue without its text', lambda: self.check(empty)),
                            ('a line cut short', lambda: self.check('{"type":"user","message":{"content":"[기함 지령 #7]')), ('a command line not readable', lambda: self.check(line=OSError('denied'))), ('no process list', lambda: self.check(table={0: (0, '')}))]:
            with self.subTest(name):
                self.assertFalse(given()['known'])
        self.assertTrue(self.check({**empty, 'timestamp': T0})['known'])   # from before the order

    @unittest.skipUnless(sys.platform == 'win32', 'Windows only')
    def test_a_process_that_cannot_be_opened_is_not_one_without_a_command_line(self):
        with self.assertRaises(mod.Unreadable):
            mod.command_line(4)   # System

    def test_a_queued_order_with_a_picture_is_found(self):
        self.assertTrue(self.look({'type': 'queue-operation', 'operation': 'enqueue', 'timestamp': T1, 'content': [{'type': 'text', 'text': '[기함 지령 #7] 일'}, {'type': 'image'}]})[0])

    # 2026-12-16 #58: an order given during a /clear waits in the old session's queue and is taken by the new one
    def test_taken_by_the_old_session_only_when_submitted_there(self):
        queued = {'type': 'queue-operation', 'operation': 'enqueue', 'timestamp': T1, 'content': '[기함 지령 #7] 일'}
        for entries, taken in [((queued,), False), (({**queued, 'content': None},), False), ((user('[기함 지령 #7] 일'),), True)]:
            with tempfile.TemporaryDirectory() as tmp:
                file = Path(tmp) / 's.jsonl'
                file.write_text('\n'.join(json.dumps(e, ensure_ascii=False) for e in entries), encoding='utf-8')
                self.assertEqual(mod.look(file, 7, SINCE, taken=True)[0], taken)

    def test_the_role_and_the_clear_of_a_session(self):
        def facts(*entries):
            with tempfile.TemporaryDirectory() as tmp:
                file = Path(tmp) / 's.jsonl'
                file.write_text('\n'.join(json.dumps(e, ensure_ascii=False) for e in entries), encoding='utf-8')
                return mod.session_facts(file)
        role = '[기함 역할 #7] 다시 ⏎ # 기함 역할 ⏎ hc label t1 mz.done.<번호>=1'
        self.assertEqual(facts(user('[기함 지령 #7] 일')), (False, None))
        self.assertEqual(facts(user('<command-name>/clear</command-name>', T0), user(role)), (True, mod.col.iso_ms(T0)))
        self.assertEqual(facts({'type': 'assistant', 'timestamp': T1, 'message': {'content': [{'type': 'text', 'text': role}]}})[0], False)
        self.assertIsNone(facts({'type': 'user', 'timestamp': T1, 'message': {'content': None}, 'x': 'mz.done.'})[0])

    def test_the_terminal_s_own_claude_not_one_it_started(self):
        table = {100: (1, 'pwsh.exe'), 200: (100, 'claude.exe'), 300: (200, 'bash.exe'), 1000: (300, 'claude.exe')}
        self.assertEqual(mod.col.session_for(100, table, {1000: {'sessionId': 'nested'}, 200: {'sessionId': 'main'}})[1]['sessionId'], 'main')

    def test_only_the_input_box_counts(self):
        screen = f'❯ [기함 지령 #7] 일\n● 답\n{RULE}\n❯ 쓰는 글\n{RULE}\n  auto mode on'
        self.assertEqual(mod.bare(mod.input_box(screen)), '❯쓰는글')
        with self.assertRaises(mod.Unreadable):
            mod.input_box('Do you want to proceed?')


if __name__ == '__main__':
    unittest.main()
