import array
import base64
import contextlib
import hashlib
import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
import wave
from pathlib import Path
from unittest import mock

path = Path(__file__).resolve().parents[1] / 'mods/hansol/py/voice.py'
sys.dont_write_bytecode = True   # (a __pycache__ written into the mod's folder makes the App reload the mod)
spec = importlib.util.spec_from_file_location('voice', path)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


class Detect:
    """Blocks of the tests: None (silence), '~' (speech goes on), any other text (a piece ended with it)."""
    resets = 0

    def __call__(self, block):
        return block == '~', [block] if block not in (None, '~') else []

    def reset(self):
        self.resets += 1


class VoiceTest(unittest.TestCase):
    def setUp(self):
        self.now, self.ctl, self.files, self.spoken, self.jobs = 1_000_000, None, [], [], []
        self.v = mod.Voice('T', Detect(), lambda piece: piece, self.spoken.append, lambda s: self.files.append(json.loads(json.dumps(s))), lambda: self.ctl, lambda: self.now, self.jobs.append)

    def on(self, **more):
        self.ctl = {'token': 'T', 'at': self.now, 'on': True, 'wait': 0, 'say': [], **more}
        self.assertTrue(self.v.control())
        self.v.state['ready'] or self.v.ready()
        self.v.tick()

    def hear(self, *blocks, ms=32):
        for b in blocks:
            self.now += ms
            self.v.sound(b, self.now)
            self.v.tick()
        return [(e['wake'], e['text']) for e in self.v.state['events']]

    def test_it_waits_for_its_own_ctl_then_ends_without_it(self):
        self.assertTrue(self.v.control())
        self.ctl = {'token': 'old', 'at': self.now, 'on': True}
        self.now += 14_000
        self.assertTrue(self.v.control())
        self.now += 1_000
        self.assertFalse(self.v.control())

    def test_off_another_token_or_nothing_new_ends_it(self):
        for change in ({'on': False}, {'token': 'next'}, {'at': self.now - 15_001}):
            self.on()
            self.ctl.update(change)
            self.assertFalse(self.v.control(), change)

    def test_only_the_wake_word_counts_while_waiting(self):
        self.on()
        self.assertEqual(self.hear('~', '비밀 이야기', '모든 작업 멈춰', '실행'), [])
        self.assertNotIn('비밀', json.dumps(self.files, ensure_ascii=False))
        self.assertEqual(self.hear('모세스 현황'), [(True, '현황')])
        self.assertEqual(self.files[-1]['mode'], 'listen')
        self.assertEqual(self.hear('1번', '그', '', '모 세스'), [(True, '현황'), (False, '1번'), (True, '')])
        self.assertEqual([e['n'] for e in self.files[-1]['events']], [1, 2, 3])

    def test_wake_word(self):
        for text, rest in {'모세스': '', '모 세 스': '', '모세습 실행': '실행', '모제스, 취소': '취소', '모세쓰실행해': '실행해', '모세스야 1번': '1번', '모세스야싫은해': '싫은해', '모세수야': '', '모시스 현황': '현황', '모세스 야간 작업': '야간 작업'}.items():
            self.assertEqual(mod.wake_rest(text), rest, text)
        for text in ['모든 작업 멈춰', '모세관 현상', '모세 혈관', '모세가 바다를', '모습 이 이상해', '모시 시스템', '모 시스템 켜', '모서리', '모스크바 날씨', '모스부호', '모세포 세개', '보세요', '못 했어요', '1번 모세스', '메시지', '']:
            self.assertIsNone(mod.wake_rest(text), text)

    def test_back_to_waiting_after_60_s_or_when_told(self):
        self.on()
        self.hear('모세스')
        self.hear(*[None] * 59, ms=1000)
        self.assertEqual(self.v.state['mode'], 'listen')
        self.hear('~', ms=900)                          # someone speaks: not while they do, and 60 s more after it
        self.hear(*['~'] * 10, '1번', *[None] * 59, ms=1000)
        self.assertEqual(self.v.state['mode'], 'listen')
        self.hear(None, None, ms=1000)
        self.assertEqual(self.v.state['mode'], 'wait')
        self.hear('모세스')
        self.on(wait=1)
        self.assertEqual(self.v.state['mode'], 'wait')
        self.hear('모세스')
        self.on(wait=1)
        self.assertEqual(self.v.state['mode'], 'listen')

    def test_each_text_is_said_once_in_order_and_not_heard(self):
        self.on()
        self.hear('모세스')
        self.on(say=[{'n': 2, 'text': '둘'}, {'n': 1, 'text': '하나'}])
        self.on(say=[{'n': 1, 'text': '하나'}, {'n': 2, 'text': '둘'}])
        self.assertTrue(self.files[-1]['speaking'])
        self.hear('자기 목소리')
        self.jobs.pop()()
        self.hear(None, '자기 목소리')
        self.jobs.pop()()
        self.assertEqual(self.spoken, ['하나', '둘'])
        self.hear('메아리', ms=mod.TAIL_MS - 10)
        self.assertTrue(self.v.state['speaking'])
        self.hear(None, None)
        self.assertFalse(self.files[-1]['speaking'])
        self.v.sound('쌓여 있던 메아리', self.v.deaf_until - 1)   # taken before it was quiet, looked at after
        self.assertEqual(self.hear('취소'), [(True, ''), (False, '취소')])
        self.assertEqual((self.jobs, self.v.detect.resets), ([], 1))

    def test_it_does_not_speak_into_the_persons_words(self):
        self.on()
        self.hear('모세스', '~')
        self.on(say=[{'n': 1, 'text': '답'}])
        self.assertEqual(self.jobs, [])
        self.assertEqual(self.hear('실행')[-1], (False, '실행'))
        self.assertEqual(len(self.jobs), 1)
        self.jobs.pop()()
        self.hear(None, None, '~', ms=mod.TAIL_MS)
        self.on(say=[{'n': 2, 'text': '답'}])
        self.hear(*['~'] * 28, ms=1000)
        self.assertEqual(self.jobs, [])
        self.assertEqual(self.hear('아주 긴 지령')[-1], (False, '아주 긴 지령'))
        self.assertEqual(len(self.jobs), 1)

    def test_speaking_that_never_ends_is_an_error(self):
        self.on()
        self.on(say=[{'n': 1, 'text': '답'}])
        self.hear(None, ms=20_000)
        with self.assertRaises(RuntimeError):
            self.hear(None, ms=1_000)

    def test_it_writes_nothing_before_its_own_ctl(self):
        self.ctl = {'token': 'other', 'at': self.now, 'on': True}
        self.v.control()
        self.v.tick()
        self.assertEqual(self.files, [])

    def test_a_clock_set_back_does_not_stop_the_sign_of_life(self):
        self.on()
        n = len(self.files)
        self.hear(None, ms=-8000)
        self.assertEqual(len(self.files), n + 1)

    def test_it_is_ended_from_outside_when_the_work_hangs(self):
        self.on()
        left, naps = [], []

        def sleep(s):
            naps.append(s)
            if len(naps) == 3:
                self.ctl['on'] = False
        mod.watch(self.v, sleep, lambda: left.append(len(naps)))
        self.assertEqual(left, [7])

    def test_no_voice_is_an_error_but_it_hears_on(self):
        self.on()
        self.v.speak = mock.Mock(side_effect=OSError('no voice'))
        self.on(say=[{'n': 1, 'text': '답'}])
        self.jobs.pop()()
        self.hear(None, None, ms=mod.TAIL_MS)
        self.assertIn('no voice', self.files[-1]['error'])
        self.assertEqual(self.hear('모세스'), [(True, '')])

    def test_the_last_20_and_a_sign_of_life_every_2_s(self):
        self.on()
        self.hear('모세스', *map(str, range(25)))
        self.assertEqual([e['n'] for e in self.files[-1]['events']], list(range(7, 27)))
        n = len(self.files)
        self.hear(*[None] * 19, ms=100)
        self.assertEqual(len(self.files), n)
        self.hear(None, ms=100)
        self.assertEqual(len(self.files), n + 1)


class FilesTest(unittest.TestCase):
    def test_a_download_is_kept_only_when_it_is_the_expected_one(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(mod, 'D', Path(tmp)), contextlib.redirect_stdout(io.StringIO()):
            (Path(tmp) / 'model').mkdir()
            src = Path(tmp) / 'src'
            src.write_bytes(b'model')
            good = hashlib.sha256(b'model').hexdigest()
            with self.assertRaises(RuntimeError):
                mod.fetch('m', src.as_uri(), 5, good[::-1])
            self.assertEqual(list((Path(tmp) / 'model').iterdir()), [])
            mod.fetch('m', src.as_uri(), 5, good)
            src.unlink()
            mod.fetch('m', src.as_uri(), 5, good)   # there already: not asked for again
            self.assertFalse(mod.installed())

    def test_start_without_setup_or_with_a_broken_one(self):
        with tempfile.TemporaryDirectory() as tmp:
            r = subprocess.run([sys.executable, str(path), 'start', 'T'], capture_output=True, env={**os.environ, 'HERDR_APP_HOME': tmp}, creationflags=mod.NO_WINDOW)
            self.assertEqual(json.loads(r.stdout.splitlines()[-1]), {'ok': False, 'error': 'setup'})
            with mock.patch.object(mod, 'D', Path(tmp)), mock.patch.object(mod, 'installed', lambda: True), contextlib.redirect_stdout(io.StringIO()) as out:
                mod.start('T')   # (its files are said to be there, its Python is not)
            self.assertEqual(json.loads(out.getvalue()), {'ok': False, 'error': 'setup'})


def say_wav(texts, folder):
    """Heami's wav files, 16 kHz."""
    script = 'Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SelectVoice("Microsoft Heami Desktop"); $f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, "Sixteen", "Mono");'
    for i, text in enumerate(texts):
        script += f'$s.SetOutputToWaveFile("{folder / f"{i}.wav"}", $f); $s.Speak("{text}");'
    subprocess.run(['powershell', '-NoProfile', '-EncodedCommand', base64.b64encode((script + '$s.Dispose()').encode('utf-16-le')).decode()], check=True, capture_output=True, creationflags=mod.NO_WINDOW)
    return [folder / f'{i}.wav' for i in range(len(texts))]


def samples(file):
    with wave.open(str(file)) as w:
        x = array.array('h', w.readframes(w.getnframes()))
    loud = [i for i, v in enumerate(x) if abs(v) > 200]
    return x[loud[0]:loud[-1] + 1]


@unittest.skipUnless(mod.installed(), 'voice.py setup has not been run')
class WholeTest(unittest.TestCase):
    """The program itself with the real models: Heami's wav files in, state.json out."""

    def test_from_sound_to_events(self):
        real = mod.D
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp) / 'data' / 'hansol-voice'
            d.mkdir(parents=True)
            for name in ('env', 'model'):
                subprocess.run(['cmd', '/c', 'mklink', '/J', str(d / name), str(real / name)], check=True, capture_output=True, creationflags=mod.NO_WINDOW)
            proc = None
            try:
                files = say_wav(['모든 작업 멈춰', '모세스 현황', '오류 고쳐줘', '실행', '취소', '이번'], Path(tmp))
                order, go = samples(files[2]), samples(files[3])
                with wave.open(str(files[2]), 'wb') as w:   # the order, 0.6 s, "실행"
                    w.setnchannels(1), w.setsampwidth(2), w.setframerate(16000)
                    w.writeframes((order + array.array('h', [0] * 9600) + go).tobytes())
                say = []

                def ctl(**more):
                    (d / 'ctl.tmp').write_text(json.dumps({'token': 'T', 'at': int(time.time() * 1000), 'on': True, 'wait': 0, 'say': say, **more}), encoding='utf-8')
                    for _ in range(50):
                        with contextlib.suppress(PermissionError):
                            return os.replace(d / 'ctl.tmp', d / 'ctl.json')
                        time.sleep(0.01)
                ctl()
                proc = subprocess.Popen([str(d / 'env/Scripts/python.exe'), str(path), 'run', 'T', '--mute', '--wav', *(str(files[i]) for i in (0, 1, 2, 4, 5))], env={**os.environ, 'HERDR_APP_HOME': tmp}, creationflags=mod.NO_WINDOW)
                events, spoke, until = [], False, time.time() + 60
                while time.time() < until and len(events) < 5 and proc.poll() is None:
                    time.sleep(0.1)
                    ctl()
                    with contextlib.suppress(OSError, ValueError):
                        state = json.loads((d / 'state.json').read_text(encoding='utf-8'))
                        events, spoke = state['events'], spoke or state['speaking']
                        self.assertIsNone(state['error'])
                heard = [(e['wake'], e['text'].replace(' ', '')) for e in events]
                self.assertEqual([w for w, _ in heard], [True, False, False, False, False], heard)
                self.assertTrue(heard[1][1].startswith('오류고쳐'), heard)
                self.assertEqual([t for _, t in heard[2:]], ['실행', '취소', '2번'])
                say.append({'n': 1, 'text': '알겠습니다'})
                ctl()
                until = time.time() + 5
                while time.time() < until and not spoke:
                    time.sleep(0.05)
                    with contextlib.suppress(OSError, ValueError):
                        spoke = json.loads((d / 'state.json').read_text(encoding='utf-8'))['speaking']
                self.assertTrue(spoke)
                ctl(on=False)
                self.assertEqual(proc.wait(5), 0)
                self.assertEqual(json.loads((d / 'state.json').read_text(encoding='utf-8'))['events'], [])
                self.assertEqual(sorted(f.name for f in d.iterdir()), ['ctl.json', 'env', 'model', 'state.json'])
            finally:
                if proc and proc.poll() is None:
                    proc.kill()
                    proc.wait()
                for name in ('env', 'model'):
                    os.rmdir(d / name)   # (the link, not what it points to)


if __name__ == '__main__':
    unittest.main()
