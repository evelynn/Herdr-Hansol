"""The ears and the mouth of MOSSES (the meaning of a command is decided in mz-voice.js). Nothing leaves this PC; no sound and no unheeded sentence is kept.

usage: voice.py setup                                  its own Python (env) and the models, once; downloads are checked
       voice.py start <token>                          runs "run" on its own and ends; the last line: {"ok": true} | {"ok": false, "error": "setup"}
       voice.py run <token> [--wav file...] [--mute]   --wav: these instead of the microphone, --mute: speaks without a sound (both for tests)

In D = <the App's folder>/data/hansol-voice:
 ctl.json    MOSSES writes: {token, at, on, wait, say: [{n, text}]}. Another token, on = false, or nothing new for 15 s: the microphone is let go and this ends
 state.json  this writes: {token, at, ready, mode: "wait" | "listen", speaking, hearing, error, mic, quiet, miss, events: [{n, at, wake, text}]}. speaking: it hears nothing now (its own voice and a moment after);
             mic: the one in use (null: none has given a sound yet), quiet: that for 3 s; miss: a short sentence (6 letters) not taken for the call, for 10 s
"""
import ctypes
import hashlib
import json
import os
import queue
import re
import subprocess
import sys
import threading
import time
import urllib.request
import wave
from pathlib import Path
from xml.sax.saxutils import escape

D = Path(os.environ.get('HERDR_APP_HOME') or Path.home() / '.config' / 'herdr-app') / 'data' / 'hansol-voice'
NO_WINDOW = 0x08000000   # CREATE_NO_WINDOW
PACKAGES = ['sherpa-onnx==2.0.4', 'sounddevice==0.5.6', 'numpy==2.4.6']
HF = 'https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/2365baeacb507f821a0c8120fcee3d484dba7a07/'
MODELS = {   # name: (from, size, sha256)
    'model.int8.onnx': (HF + 'model.int8.onnx', 239233841, 'c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51'),
    'tokens.txt': (HF + 'tokens.txt', 315894, 'f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc'),
    'silero_vad.onnx': ('https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx', 643854, '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6'),
}


# ---- setup and start

def env_python(name='python.exe'):
    return D / 'env' / 'Scripts' / name


def installed():
    try:
        return (D / 'env' / 'done.txt').read_text(encoding='utf-8') == ' '.join(PACKAGES) and all((D / 'model' / n).stat().st_size == size for n, (_, size, _) in MODELS.items())
    except OSError:
        return False


def fetch(name, url, size, sha):
    path = D / 'model' / name
    digest = lambda p: hashlib.file_digest(p.open('rb'), 'sha256').hexdigest()
    if path.exists() and path.stat().st_size == size and digest(path) == sha:
        return print(name, 'already here', flush=True)
    print(name, f'{size / 1e6:.0f} MB', flush=True)
    part, got = path.with_name(name + '.part'), hashlib.sha256()
    with urllib.request.urlopen(url, timeout=60) as src, part.open('wb') as out:
        while block := src.read(1 << 20):
            out.write(block)
            got.update(block)
    if part.stat().st_size != size or got.hexdigest() != sha:
        part.unlink()
        raise RuntimeError(f'{name}: not the expected file')
    os.replace(part, path)


def setup():
    (D / 'model').mkdir(parents=True, exist_ok=True)
    done, probe = D / 'env' / 'done.txt', [str(env_python()), '-c', 'import sherpa_onnx, sounddevice, numpy']
    try:
        here = done.read_text(encoding='utf-8') == ' '.join(PACKAGES) and not subprocess.run(probe, capture_output=True, creationflags=NO_WINDOW).returncode
    except OSError:
        here = False
    if not here:
        done.unlink(missing_ok=True)
        for argv in ([sys.executable.replace('pythonw', 'python'), '-m', 'venv', '--clear', str(D / 'env')], [str(env_python()), '-m', 'pip', 'install', '--disable-pip-version-check', *PACKAGES], probe):
            r = subprocess.run(argv, capture_output=True, text=True, encoding='utf-8', errors='replace', creationflags=NO_WINDOW)
            if r.returncode:
                raise RuntimeError((r.stderr or r.stdout).strip()[-400:])
        done.write_text(' '.join(PACKAGES), encoding='utf-8')
    for name, spec in MODELS.items():
        fetch(name, *spec)



def start(token):
    ok = installed()
    if ok:
        try:
            subprocess.Popen([str(env_python('pythonw.exe')), str(Path(__file__).resolve()), 'run', token], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             cwd=str(D), creationflags=NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP)
        except OSError:   # (its Python is gone or broken: setup makes it again)
            ok = False
    print(json.dumps({'ok': True} if ok else {'ok': False, 'error': 'setup'}), flush=True)


# ---- what was heard

# "모세스" as the recognizer writes it (measured with Heami, also in noise), spaces anywhere in it, "야" after it. Not "모든", "모습", "모세관", "뭐 시스템".
# shortcut: "모세 스타일" is taken for it, as "모세스 타일" reads the same; a wake model of its own when that happens in use.
WAKE = re.compile(r'\s*(?:[모못]\s*[세제셰쉐새재쎄]\s*[스쓰습즈슨]|보\s*세\s*[스쓰]|모\s*[시티스]\s*스(?!\s*템)|모\s*세\s*수(?=\s*야))(?:야|\s+야(?![가-힣]))?[\s,.!?]*')


# Said alone, anything that sounds near it will do (2026-12-17 the user: "비슷한 음성이라도 반응하게"): how far its letters are from these.
CALLS = ['모세스', '모세스야', '모세야']
NEAR = ['ㅁㅂㅃㅍ', 'ㅅㅆㅈㅉㅊㄷㄸㅌ', 'ㅗㅓㅜㅛㅝ', 'ㅔㅐㅣㅖㅒㅢㅚㅞㅙ', 'ㅡㅣㅜ']


def jamo(text):
    """Its sounds: [(letter, what it costs to leave it out)]; a silent ㅇ is none."""
    out = []
    for ch in text:
        k = ord(ch) - 0xAC00
        if not 0 <= k < 11172:
            out.append((ch, 1))
            continue
        first, vowel, last = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[k // 588], 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'[k % 588 // 28], ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'[k % 28]
        out += [(first, 0.7)] * (first != 'ㅇ') + [(vowel, 0.8)] + [(last, 0.4)] * (last != ' ')
    return out


def far(a, b):
    """The edit distance of two texts by sound; letters that sound alike count 0.3."""
    a, b = jamo(a), jamo(b)
    row = [sum(c for _, c in b[:j]) for j in range(len(b) + 1)]
    for x, cx in a:
        new = [row[0] + cx]
        for j, (y, cy) in enumerate(b):
            same = 0 if x == y else 0.3 if any(x in n and y in n for n in NEAR) else 1
            new.append(min(row[j] + same, row[j + 1] + cx, new[j] + cy))
        row = new
    return row[-1]


def bare(text):
    return re.sub(r'[\W_]', '', text)


def wake_rest(text):
    """What follows the wake word; None: it is not called."""
    m = WAKE.match(text)
    if m:
        return text[m.end():].strip()
    return '' if 2 <= len(bare(text)) <= 5 and min(far(bare(text), c) for c in CALLS) < 1 else None


# ---- the part without sound or models: the clock, the voice detector, the recognizer and the voice are given (the tests give their own)

RATE, BLOCK = 16000, 512            # what the detector takes at a time (32 ms)
PRE = int(0.5 * RATE)               # the sound before a piece goes along with it: the detector starts late, and "실행" without its first sound is not understood
QUIET_MS, MISS_MS = 3000, 10000
LISTEN_MS, TAIL_MS, STALE_MS, BEAT_MS, HOLD_MS = 60000, 200, 15000, 2000, 30000   # (TAIL: Heami ends with 0.75 s of silence of its own)
SOUND, ALIVE = 0.001, 0.0005        # a block's loudest point: something is heard; less than ALIVE: nothing at all (an empty jack: 0.00006. The built-in one gives no more in a quiet room, so only a sound tells them apart)


class Pick:
    """Which microphone: Windows' default while it gives any sound, else the loudest other one. Until that is clear nothing is dropped: the first words come out of the one chosen."""

    def __init__(self, default):
        self.default, self.mic, self.kept, self.since = default, None, {}, None

    def take(self, mic, at, block, loud):
        """-> the blocks to hear now: [(at, block)]."""
        if self.mic is not None:
            return [(at, block)] if mic == self.mic else []
        kept = self.kept.setdefault(mic, [])
        kept.append((at, block, loud))
        del kept[:-5 * RATE // BLOCK]
        top = {m: sorted([0, 0, 0, *(b[2] for b in k)])[-3] for m, k in self.kept.items()}   # (the third loudest: the click of a plug is no sound)
        own, best = top.get(self.default, 0), max(top, key=top.get)
        if own >= SOUND:
            self.mic = self.default
        elif top[best] >= SOUND:   # (0.3 s more: the default may give the same sound a little later)
            self.since = self.since or at
            if at - self.since >= 300:
                self.mic = self.default if own >= ALIVE and own >= top[best] / 10 else best
        return [b[:2] for b in self.kept[self.mic]] if self.mic is not None else []


class Voice:
    """detect(block) -> (someone speaks now, [pieces that ended]); detect.reset(). recognize(piece) -> text. speak(text) -> returns when said (called in a thread). save(state), load() -> ctl."""

    def __init__(self, token, detect, recognize, speak, save, load, clock=lambda: int(time.time() * 1000), spawn=lambda f: threading.Thread(target=f, daemon=True).start()):
        self.token, self.detect, self.recognize, self.speak, self.save, self.load, self.clock, self.spawn = token, detect, recognize, speak, save, load, clock, spawn
        self.state = {'token': token, 'at': 0, 'ready': False, 'mode': 'wait', 'speaking': False, 'hearing': False, 'error': None, 'mic': None, 'quiet': False, 'miss': None, 'events': []}
        self.born = clock()
        self.seen = False            # its own ctl.json was there
        self.waits = None            # ctl.wait as last seen
        self.said, self.say, self.talking, self.talk_end, self.deaf_until = -1, [], False, 0, 0
        self.n, self.quiet_at, self.hear_at = 0, self.born, 0   # the last event; since when nobody speaks; since when someone does
        self.ready_at = self.miss_at = 0
        self.shown = None

    def over(self, ctl):
        return not ctl or ctl.get('token') != self.token or not ctl.get('on') or self.clock() - (ctl.get('at') or 0) > STALE_MS

    def control(self):
        """Reads ctl.json. False: end now."""
        ctl = self.load()
        if not ctl or ctl.get('token') != self.token:
            return not self.seen and self.clock() - self.born < STALE_MS   # (at the start it may not be written yet)
        if self.over(ctl):
            return False
        self.seen = True
        wait = ctl.get('wait') or 0
        if self.waits is not None and wait > self.waits:
            self.state['mode'] = 'wait'
        self.waits = wait
        for item in sorted(ctl.get('say') or [], key=lambda i: i['n']):
            if item['n'] > self.said:
                self.said = item['n']
                self.say.append(str(item.get('text') or ''))
        return True

    def ready(self):
        self.state['ready'], self.quiet_at = True, self.clock()
        self.ready_at = self.quiet_at

    def picked(self, mic):
        self.state['mic'] = mic

    def tick(self):
        """Its own voice, the 60 s and the file."""
        now, s = self.clock(), self.state
        if s['ready'] and self.say and not self.talking and not (s['hearing'] and now - self.hear_at < HOLD_MS):   # (not into the person's words: they would be lost; a piece is 28 s at most)
            self.talking = s['speaking'] = True
            text = self.say.pop(0)
            self.talk_end = now + 20000 + 500 * len(text)

            def run():
                try:
                    self.speak(text)
                    s['error'] = None
                except Exception as e:   # (no voice: what was to be said is lost, the ears go on)
                    s['error'] = f'speak: {e}'[:200]
                self.deaf_until, self.talking = self.clock() + TAIL_MS, False
            self.spawn(run)
        if self.talking and now > self.talk_end:
            raise RuntimeError('speak: it does not end')   # (it would stay deaf)
        if s['speaking']:
            s['hearing'] = False
            if not self.talking and not self.say and now >= self.deaf_until:
                s['speaking'], self.quiet_at = False, now
                self.detect.reset()
        if s['mode'] == 'listen' and not s['speaking'] and not s['hearing'] and now - self.quiet_at >= LISTEN_MS:
            s['mode'] = 'wait'
        s['quiet'] = s['ready'] and not s['mic'] and now - self.ready_at >= QUIET_MS
        if s['miss'] and now - self.miss_at >= MISS_MS:
            s['miss'] = None
        shown = json.dumps({k: v for k, v in s.items() if k != 'at'})
        if self.seen and (shown != self.shown or abs(now - s['at']) >= BEAT_MS):   # (not seen: the one before may still be writing its own)
            s['at'], self.shown = now, shown
            self.save(s)

    def sound(self, block, at):
        """One block, and when it was taken."""
        s = self.state
        if s['speaking'] or at < self.deaf_until:
            return
        hearing, pieces = self.detect(block)
        if hearing and not s['hearing']:
            self.hear_at = self.clock()
        if s['hearing'] and not hearing:
            self.quiet_at = self.clock()
        s['hearing'] = hearing
        for piece in pieces:
            self.heard(self.recognize(piece).strip())

    def heard(self, text):
        s, rest = self.state, wake_rest(text)
        if rest is None and text in ('', '그', '그.'):   # ("그": what the model makes of a noise)
            return
        if rest is None and s['mode'] == 'wait':
            if len(bare(text)) <= 6:   # (the person sees what was understood instead of the call; a longer sentence is not theirs to show)
                s['miss'], self.miss_at = text, self.clock()
            return
        s['miss'] = None
        self.n, self.quiet_at = self.n + 1, self.clock()
        s['mode'] = 'listen'
        s['events'] = [*s['events'], {'n': self.n, 'at': self.clock(), 'wake': rest is not None, 'text': text if rest is None else rest}][-20:]


# ---- the real ones

def save(state):
    """Replaces state.json. The reader may hold it open for a moment: tried again, then left to the next time (2 s)."""
    tmp = D / f'state.{os.getpid()}.tmp'
    tmp.write_text(json.dumps(state, ensure_ascii=False), encoding='utf-8')
    for _ in range(10):
        try:
            return os.replace(tmp, D / 'state.json')
        except PermissionError:
            time.sleep(0.02)


def load():
    """ctl.json; the last one read when it can't be read right now (gone for good: it gets too old)."""
    try:
        load.last = json.loads((D / 'ctl.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        pass
    return load.last


load.last = None


class Detect:
    def __init__(self):
        import numpy as np
        import sherpa_onnx
        c = sherpa_onnx.VadModelConfig()
        c.silero_vad.model = str(D / 'model' / 'silero_vad.onnx')
        c.silero_vad.min_silence_duration = 0.5   # a rest of 0.6 s parts two commands
        c.silero_vad.min_speech_duration = 0.1    # "취소" said quickly counts
        c.silero_vad.max_speech_duration = 20
        c.sample_rate, c.num_threads = RATE, 1
        self.np, self.vad = np, sherpa_onnx.VoiceActivityDetector(c, buffer_size_in_seconds=60)
        self.reset()

    def reset(self):
        self.vad.reset()
        self.past, self.end, self.cut, self.since = self.np.zeros(0, self.np.float32), 0, 0, 0   # the last 30 s, where they end in the detector's count, the end of the last piece, the last silence

    def __call__(self, block):
        np = self.np
        self.vad.accept_waveform(block)
        self.past, self.end, out = np.concatenate([self.past, block])[-30 * RATE:], self.end + len(block), []
        if not self.vad.is_speech_detected():
            self.since = self.end
        elif self.end - self.since > 28 * RATE:   # (past max_speech_duration it only looks harder for a pause: without one, cut here)
            self.vad.flush()
            self.since = self.end
        while not self.vad.empty():
            a, n = self.vad.front.start, len(self.vad.front.samples)
            self.vad.pop()
            base = self.end - len(self.past)
            out.append(self.past[max(0, max(a - PRE, self.cut) - base):a + n - base].copy())
            self.cut = a + n
        return self.vad.is_speech_detected(), out


class Recognize:
    def __init__(self):
        import sherpa_onnx
        self.r = sherpa_onnx.OfflineRecognizer.from_sense_voice(model=str(D / 'model' / 'model.int8.onnx'), tokens=str(D / 'model' / 'tokens.txt'), num_threads=2, language='ko')

    def __call__(self, piece):
        s = self.r.create_stream()
        s.accept_waveform(RATE, piece)
        self.r.decode_stream(s)
        return s.result.text


def speak(text):
    """Windows' own Korean voice (Heami), through SAPI's ISpVoice; returns when it has been said."""
    ole, HR = ctypes.windll.ole32, ctypes.HRESULT
    guid = lambda t: (ctypes.c_byte * 16).from_buffer_copy(__import__('uuid').UUID(t).bytes_le)
    ole.CoInitializeEx(None, 0)
    voice = ctypes.c_void_p()
    ole.CoCreateInstance.restype = HR
    ole.CoCreateInstance(guid('96749377-3391-11D2-9EE3-00C04F797396'), None, 23, guid('6C44DF74-72B9-4992-A1EC-EF996E0422D4'), ctypes.byref(voice))
    call = lambda i, result, *types: ctypes.WINFUNCTYPE(result, ctypes.c_void_p, *types)(ctypes.cast(ctypes.cast(voice, ctypes.POINTER(ctypes.c_void_p))[0], ctypes.POINTER(ctypes.c_void_p))[i])
    try:
        clean = escape(re.sub(r'[\x00-\x1f]+', ' ', text))
        call(20, HR, ctypes.c_wchar_p, ctypes.c_ulong, ctypes.c_void_p)(voice, f'<voice required="Language=412">{clean}</voice>', 8, None)   # ISpVoice::Speak, SPF_IS_XML
    finally:
        call(2, ctypes.c_ulong)(voice)   # Release
        ole.CoUninitialize()


def watch(voice, sleep=time.sleep, leave=lambda: os._exit(1)):
    """The microphone is let go even when the work hangs (a thread of its own): 5 s after it should have ended."""
    late = 0
    while late < 5:
        sleep(1)
        late = late + 1 if voice.seen and voice.over(voice.load()) else 0
    leave()


def run(token, wavs=(), mute=False):
    blocks, mics, pick = queue.Queue(), None, None
    now = lambda: int(time.monotonic() * 1000)
    parts = []                          # the detector and the recognizer, or what went wrong

    def prepare():
        try:
            parts.extend([Detect(), Recognize()])
        except Exception as e:
            parts.append(e)
    voice = Voice(token, None, None, (lambda t: time.sleep(0.3 + 0.13 * len(t))) if mute else speak, save, load)
    threading.Thread(target=prepare, daemon=True).start()
    threading.Thread(target=watch, args=(voice,), daemon=True).start()
    last = now()                        # when sound last came
    looked = -1000
    try:
        while True:
            if now() - looked >= 200:
                looked = now()
                if not voice.control():
                    break
            if voice.seen and parts and isinstance(parts[-1], Exception):
                raise parts[-1]
            if not voice.state['ready'] and len(parts) == 2 and voice.seen:
                voice.detect, voice.recognize = parts
                mics = Feed(wavs, blocks) if wavs else Microphones(blocks)
                pick = Pick(mics.default)
                last = now()
                voice.ready()
            try:
                got = blocks.get(timeout=0.1)
                last, chosen = now(), pick.mic
                hear = pick.take(*got)
                if pick.mic != chosen:
                    mics.keep(pick.mic)
                    voice.picked(mics.name(pick.mic))
                for at, block in hear:
                    voice.sound(block, at)
            except queue.Empty:
                if voice.state['ready'] and now() - last > 5000:
                    raise RuntimeError('microphone: no sound comes any more')
            voice.tick()
    except Exception as e:
        voice.state['error'] = f'{e.__class__.__name__}: {e}'[:200]
    if mics:
        mics.close()
    if voice.seen and (load() or {}).get('token') == token:   # (else another one has taken over: the file is its)
        voice.state.update(at=voice.clock(), ready=False, speaking=False, hearing=False, quiet=False, miss=None, events=[])   # (nothing heard stays behind)
        save(voice.state)
    os._exit(1 if voice.state['error'] else 0)             # (a voice still speaking stops here)


class Microphones:
    """The default one; when half a second of it holds no sound at all, the others too, till Pick has chosen: then the rest are let go."""

    def __init__(self, blocks):
        import sounddevice
        self.sd, self.blocks, self.open, self.error, self.top = sounddevice, blocks, {}, None, 0
        self.default = sounddevice.default.device[0]
        self.add(self.default)
        time.sleep(0.5 if self.open else 0)
        if self.top < ALIVE:
            api = sounddevice.query_devices(self.default)['hostapi'] if self.default >= 0 else 0
            for i, d in enumerate(sounddevice.query_devices()):   # (not the mapper, which is the default again, nor what the PC itself plays)
                if d['hostapi'] == api and d['max_input_channels'] and i != self.default and not re.search(r'(?i)mapper|매퍼|stereo mix|스테레오 믹스', d['name']):
                    self.add(i)
        if not self.open:
            raise self.error or RuntimeError('no microphone')

    def add(self, i):
        def heard(data, *_):
            loud = float(abs(data).max())
            self.top = max(self.top, loud)
            self.blocks.put((i, int(time.time() * 1000), data[:, 0].copy(), loud))
        try:
            stream = self.sd.InputStream(device=i, samplerate=RATE, blocksize=BLOCK, channels=1, dtype='float32', callback=heard)
            stream.start()
            self.open[i] = stream
        except Exception as e:
            self.error = e

    def keep(self, i):
        for other in [o for o in self.open if o != i]:
            self.open.pop(other).close()

    def name(self, i):
        """In full (the API used cuts it at 31 letters)."""
        cut = self.sd.query_devices(i)['name']
        return max((d['name'] for d in self.sd.query_devices() if d['name'].startswith(cut)), key=len)

    def close(self):
        self.keep(None)


class Feed:
    """The files as if spoken now, a second of silence round each, then silence."""
    default = 0

    def __init__(self, wavs, blocks):
        import numpy as np
        gap, sounds = np.zeros(RATE, np.float32), []
        for path in wavs:
            with wave.open(path) as w:
                x, rate = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, w.getnchannels())[:, 0].astype(np.float32) / 32768, w.getframerate()
            sounds += [gap, np.interp(np.arange(0, len(x), rate / RATE), np.arange(len(x)), x).astype(np.float32)]
        self.np, self.sound, self.blocks, self.open = np, np.concatenate([*sounds, gap]), blocks, True
        threading.Thread(target=self.go, daemon=True).start()

    def go(self):
        t0, i = time.time(), 0
        while self.open:
            time.sleep(max(0, t0 + (i + BLOCK) / RATE - time.time()))
            block = self.sound[i:i + BLOCK]
            block = self.np.pad(block, (0, BLOCK - len(block)))
            self.blocks.put((0, int(time.time() * 1000), block, float(abs(block).max())))
            i += BLOCK

    def keep(self, i):
        pass

    def name(self, i):
        return 'wav'

    def close(self):
        self.open = False


if __name__ == '__main__':
    what, *rest = sys.argv[1:] or ['']
    if what == 'setup':
        try:
            setup()
            print(json.dumps({'ok': True}))
        except Exception as e:
            print(json.dumps({'ok': False, 'error': str(e)[-400:]}))
            sys.exit(1)
    elif what == 'start' and rest:
        start(rest[0])
    elif what == 'run' and rest:
        run(rest[0], [a for a in rest[1:] if a != '--wav' and a != '--mute'], '--mute' in rest)
    else:
        sys.exit(__doc__)
