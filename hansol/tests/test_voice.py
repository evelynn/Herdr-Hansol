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
    resets = backs = 0

    def __call__(self, block, rest):
        self.rest = rest
        return block == '~', [block] if block not in (None, '~') else []

    def back(self):
        self.backs += 1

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
        self.assertEqual(self.hear('~', '비밀 이야기를 하는 중', '모든 작업 멈춰', '실행'), [])
        self.assertNotIn('비밀', json.dumps(self.files, ensure_ascii=False))
        self.assertEqual(self.hear('모세스 현황', '모세스 현황'), [(True, '현황')])   # (at the short rest, then at the longer one)
        self.assertEqual(self.files[-1]['mode'], 'listen')
        self.assertEqual(self.hear('1번', '그', '', '모 세스'), [(True, '현황'), (False, '1번'), (True, '')])
        self.assertEqual([e['n'] for e in self.files[-1]['events']], [1, 2, 3])

    def test_the_call_answers_at_a_short_rest_an_order_waits_for_a_longer_one(self):
        self.on()
        self.hear('~')
        self.assertEqual(self.v.detect.rest, mod.CALL_REST)
        self.hear('모세스', '~')
        self.assertEqual(self.v.detect.rest, mod.REST)

    def test_an_order_said_with_the_call_is_heard_to_its_end(self):
        self.on()
        self.assertEqual(self.hear('모세스 취소', '~'), [])       # more may come: "취소" alone would clear the order box
        self.assertEqual((self.v.detect.backs, self.v.detect.rest), (1, mod.REST))
        self.assertEqual(self.hear('모세스 취소 버튼을 고쳐줘'), [(True, '취소 버튼을 고쳐줘')])
        self.v.state['mode'] = 'wait'
        self.assertEqual(self.hear('모세스 현황', '무슨 현황 알려줘')[1:], [(True, '무슨 현황 알려줘')])   # (the whole read another way)
        self.v.state['mode'] = 'wait'
        self.hear('모세스')
        self.assertEqual(self.v.detect.backs, 2)

    def test_a_call_not_clear_is_tried_again_in_other_ways(self):
        self.v.again, tried = lambda piece: (tried.append(piece), ['모있지', '모세스', '없는 말'])[1], []
        self.on()
        self.assertEqual(self.hear('커피', '안녕하세요'), [])
        self.assertEqual(tried, [])                     # nothing like it
        self.assertEqual(self.hear('포시지'), [(True, '')])
        self.hear('포시지')                              # called already: what is said is the order
        self.assertEqual((tried, self.v.state['events'][-1]['text']), (['포시지'], '포시지'))

    def test_the_chime_answers_the_call_alone_and_it_goes_on_hearing(self):
        self.v.chime = lambda: self.spoken.append('♪')
        self.on()
        self.hear('커피', '모세스', '테스트를 돌려줘')
        self.assertEqual((self.spoken, self.files[-1]['speaking'], self.v.state['events'][-1]['text']), (['♪'], False, '테스트를 돌려줘'))

    def test_words_before_the_call(self):
        for text, rest in {'어 모세스': '', '저기 모세스': '', '처음 모세스 현황': '현황', '음모세스': '', '잠깐 만 모세스.': '', '그 모시스': '', '모세스 모세스': '', '모세스, 모세스야 현황': '현황'}.items():
            self.assertEqual(mod.wake_rest(text, True), rest, text)
        for text in ['저기 모세 스타일', '모세 스토리는', '모세 스마트폰 샀다고', '그거 모시 스카프예요', '이 프로그램의 이름은 모세스', '저 모레야', '너 무시야', '아무 제스처도 없었어', '이모 새 스웨터 예쁘다', '이모 세 스푼 넣어 줘', '고모 새 스피커 샀어', '너무 세 스트레스야', '그 메시지', '아 못 했어']:
            self.assertIsNone(mod.wake_rest(text, True), text)
        self.assertIsNone(mod.wake_rest('그 모세스 화면을 고쳐줘'))   # an order being said

    def test_the_last_10_not_taken_are_kept_while_on(self):
        self.on()
        self.hear('그', '아주 긴 다른 이야기', *[f'커피{i}' for i in range(12)])
        self.assertEqual([m['text'] for m in self.files[-1]['misses']], [f'커피{i}' for i in range(2, 12)])

    def test_wake_word(self):
        for text, rest in {'모세스': '', '모 세 스': '', '모세습 실행': '실행', '모제스, 취소': '취소', '모세쓰실행해': '실행해', '모세스야 1번': '1번', '모세스야싫은해': '싫은해', '모세스 타일 바꿔줘': '타일 바꿔줘', '모세수야': '', '모시스 현황': '현황', '모세스 야간 작업': '야간 작업',
                           '모세지': '', '모시지': '', '모티즈': '', '모티야': '', '모테스.': '', '뭐 시스': ''}.items():   # (said alone: anything near it)
            self.assertEqual(mod.wake_rest(text), rest, text)
        for text in ['모든 작업 멈춰', '모세관 현상', '모세 혈관', '모세가 바다를', '모습 이 이상해', '모시 시스템', '모 시스템 켜', '모서리', '모스크바 날씨', '모스부호', '모세포 세개', '보세요', '못 했어요', '1번 모세스', '메시지', '', '모레야', '보시지', '모시기', '모집', '모델', '못 써', '뭐야', '버스', '마우스', '테스트', '그', '네', '모시지 않아요 오늘은']:
            self.assertIsNone(mod.wake_rest(text), text)

    def test_a_short_sentence_not_taken_for_the_call_is_shown_for_10_s(self):
        self.on()
        self.hear('그', '포시지')
        self.assertEqual((self.files[-1]['miss'], self.files[-1]['events']), ('포시지', []))
        self.hear('아주 긴 다른 이야기', None, ms=4000)
        self.assertEqual(self.files[-1]['miss'], '포시지')
        self.hear(None, ms=2000)
        self.assertIsNone(self.files[-1]['miss'])
        self.hear('포시지', '모세스', '포시지')
        self.assertEqual((self.files[-1]['miss'], len(self.files[-1]['events'])), (None, 2))

    def test_quiet_while_no_microphone_has_given_a_sound(self):
        self.on()
        self.hear(None, ms=mod.QUIET_MS - 1)
        self.assertEqual((self.files[-1]['mic'], self.files[-1]['quiet']), (None, False))
        self.hear(None)
        self.assertTrue(self.files[-1]['quiet'])
        self.v.picked('마이크')
        self.hear(None)
        self.assertEqual((self.files[-1]['mic'], self.files[-1]['quiet']), ('마이크', False))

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


class ChimeTest(unittest.TestCase):
    def test_it_sounds_once_when_called_and_is_silent_otherwise(self):
        with mock.patch.dict(sys.modules, sounddevice=mock.Mock()):
            chime = mod.Chime()
        block = lambda: (b := bytearray(1000), chime.play(memoryview(b)))[0]
        self.assertFalse(any(block()))
        chime()
        sound = b''.join(block() for _ in range(20))
        self.assertEqual((sound[:13200], any(sound[13200:])), (chime.sound, False))


class PickTest(unittest.TestCase):
    def play(self, **louds):
        """One block of each microphone every 32 ms -> the one chosen, what is heard of it. d: the default."""
        pick, heard = mod.Pick('d'), []
        for i in range(max(map(len, louds.values()))):
            for mic, loud in louds.items():
                if i < len(loud):
                    heard += pick.take(mic, i * 32, f'{mic}{i}', loud[i])
        return pick.mic, [b for _, b in heard]

    def test_an_empty_jack_gives_way_to_the_one_with_sound_and_no_word_is_lost(self):
        mic, heard = self.play(d=[0.00006] * 40, a=[0.0001] * 10 + [0.01] * 30, b=[0.0001] * 10 + [0.004] * 30)
        self.assertEqual((mic, heard), ('a', [f'a{i}' for i in range(40)]))

    def test_the_default_comes_first_while_it_lives(self):
        self.assertEqual(self.play(d=[0.0001] * 12 + [0.003] * 9, a=[0.0001] * 10 + [0.05] * 11)[0], 'd')   # the same sound, a little later
        self.assertEqual(self.play(d=[0.001] * 30, a=[0.005] * 30)[0], 'd')

    def test_the_click_of_a_plug_is_no_sound(self):
        self.assertEqual(self.play(d=[0.00006] * 5 + [0.3, 0.1] + [0.00006] * 40, a=[0.0001] * 20 + [0.01] * 27)[0], 'a')

    def test_nothing_is_chosen_in_silence_and_only_the_last_5_s_are_kept(self):
        self.assertEqual(self.play(d=[0.00006] * 400, a=[0.0005] * 400), (None, []))
        heard = self.play(d=[0.00006] * 400, a=[0.0001] * 385 + [0.01] * 15)[1]
        self.assertEqual((heard[-1], len(heard) <= 5 * mod.RATE // mod.BLOCK + 10), ('a399', True))


class MicrophonesTest(unittest.TestCase):
    def sounddevice(self, default, level, broken=()):
        """A made up sounddevice: level: {device: the loudness of its one block}."""
        names = [(0, 'Sound Mapper - Input', 2), (0, 'Jack (2- Realtek', 2), (0, 'Array (2- Intel', 4), (0, 'Stereo Mix (Re', 2), (0, 'Speakers', 0), (1, 'Array (2- Intel Smart Sound)', 4)]
        devices = [{'hostapi': a, 'name': n, 'max_input_channels': c} for a, n, c in names]
        log = []

        class Block(list):
            def __getitem__(self, _):
                return self

        class Stream:
            def __init__(self, device, callback, **_):
                if device in broken:
                    raise OSError('busy')
                self.device, self.callback = device, callback

            def start(self):
                log.append(('open', self.device))
                self.callback(Block([level.get(self.device, 0)]))

            def close(self):
                log.append(('close', self.device))
        return mock.Mock(default=mock.Mock(device=[default, 4]), query_devices=lambda i=None: devices if i is None else devices[i], InputStream=Stream), log

    def open(self, *args, **more):
        sd, log = self.sounddevice(*args, **more)
        with mock.patch.dict(sys.modules, sounddevice=sd), mock.patch.object(mod.time, 'sleep'), mock.patch.object(mod, 'abs', lambda b: mock.Mock(max=lambda: b[0:][0] if not isinstance(b, list) else list.__getitem__(b, 0)), create=True):
            return mod.Microphones(mod.queue.Queue()), log

    def test_the_others_are_opened_only_when_the_default_is_dead_and_let_go_after(self):
        self.assertEqual(self.open(1, {1: 0.001})[1], [('open', 1)])
        mics, log = self.open(1, {1: 0.00006})
        self.assertEqual(log, [('open', 1), ('open', 2)])   # (not the mapper, the PC's own sound, a loudspeaker, another API's)
        self.assertEqual(mics.name(2), 'Array (2- Intel Smart Sound)')
        mics.keep(2)
        self.assertEqual(log[2:], [('close', 1)])
        mics.close()
        self.assertEqual(log[3:], [('close', 2)])

    def test_a_default_that_does_not_open(self):
        self.assertEqual(self.open(1, {}, broken=[1])[1], [('open', 2)])
        with self.assertRaises(OSError):
            self.open(1, {}, broken=[1, 2])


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
                files = say_wav(['모든 작업 멈춰', '모세스 취소', '오류 고쳐줘', '실행', '취소', '이번', '버튼을 고쳐줘'], Path(tmp))
                for one, rest, two in ((1, 4800, 6), (2, 9600, 3)):   # the call with an order, 0.3 s in it; the order, 0.6 s, "실행"
                    both = samples(files[one]) + array.array('h', [0] * rest) + samples(files[two])
                    with wave.open(str(files[one]), 'wb') as w:
                        w.setnchannels(1), w.setsampwidth(2), w.setframerate(16000)
                        w.writeframes(both.tobytes())
                say = []

                def ctl(**more):
                    (d / 'ctl.tmp').write_text(json.dumps({'token': 'T', 'at': int(time.time() * 1000), 'on': True, 'wait': 0, 'say': say, **more}), encoding='utf-8')
                    for _ in range(50):
                        with contextlib.suppress(PermissionError):
                            return os.replace(d / 'ctl.tmp', d / 'ctl.json')
                        time.sleep(0.01)
                ctl()
                proc = subprocess.Popen([str(d / 'env/Scripts/python.exe'), str(path), 'run', 'T', '--mute', '--wav', *(str(files[i]) for i in (0, 1, 2, 4, 5))], env={**os.environ, 'HERDR_APP_HOME': tmp}, creationflags=mod.NO_WINDOW)
                events, spoke, before, until = [], False, False, time.time() + 60
                while time.time() < until and len(events) < 5 and proc.poll() is None:
                    time.sleep(0.1)
                    ctl()
                    with contextlib.suppress(OSError, ValueError):
                        state = json.loads((d / 'state.json').read_text(encoding='utf-8'))
                        events, spoke = state['events'], spoke or state['speaking']
                        self.assertIsNone(state['error'])
                        before = before or not state['ready']
                self.assertTrue(before)   # (it hears before the models are ready; the first wav, then the call, were said meanwhile)
                heard = [(e['wake'], e['text'].replace(' ', '')) for e in events]
                self.assertEqual([w for w, _ in heard], [True, False, False, False, False], heard)
                self.assertRegex(heard[0][1], '취소.*고쳐')      # (not "취소" by itself)
                self.assertTrue(heard[1][1].startswith('오류고'), heard)
                self.assertEqual((state['mic'], state['quiet']), ('wav', False))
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
                self.assertEqual(json.loads((d / 'state.json').read_text(encoding='utf-8'))['misses'], [])
                self.assertEqual(sorted(f.name for f in d.iterdir()), ['ctl.json', 'env', 'model', 'state.json'])
            finally:
                if proc and proc.poll() is None:
                    proc.kill()
                    proc.wait()
                for name in ('env', 'model'):
                    os.rmdir(d / name)   # (the link, not what it points to)


if __name__ == '__main__':
    unittest.main()
