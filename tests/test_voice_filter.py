import re
import unittest
from pathlib import Path
import numpy as np

from command_speech import (
    CommandSpeech,
    collapse_repetitions,
    contains_speech,
    greeting,
    is_phantom,
    normalize_speech,
    remove_rumble,
    repair_transcript,
    suppress_stationary_noise,
)
from server import is_destructive_command, quick_command
from voice import VOICE_HOME, VOICES
from workload import HOME, Speech


def _make_fan_noise(n, amp=0.025, seed=42):
    rng = np.random.default_rng(seed)
    white = rng.normal(0, 1, n)
    out = np.zeros(n, dtype=np.float32)
    y = 0.0
    for i, x in enumerate(white):
        y = 0.92 * y + 0.08 * x
        out[i] = y
    t = np.arange(n) / 16000
    hum = 0.25 * np.sin(2 * np.pi * 120 * t) + 0.12 * np.sin(2 * np.pi * 240 * t)
    sig = out / (np.std(out) + 1e-6) * 0.8 + hum
    return (sig / (np.std(sig) + 1e-6) * amp).astype(np.float32)


def _make_keyboard_bursts(n, amp=0.35, seed=7):
    rng = np.random.default_rng(seed)
    sig = np.zeros(n, dtype=np.float32)
    for pos in range(1600, n - 1200, 3200):
        burst_len = 400
        env = np.exp(-np.arange(burst_len) / 65)
        sig[pos:pos + burst_len] += rng.normal(0, amp, burst_len) * env
    return sig


def _make_chime(n=16000):
    t = np.arange(n) / 16000
    dur = 0.08
    mask = t < dur
    freq = 640 * (2 ** (np.minimum(t, dur) / 0.066))
    phase = 2 * np.pi * np.cumsum(freq) / 16000
    env = np.where(mask, np.minimum(1, t / 0.008) * np.exp(-np.maximum(0, t - 0.008) / 0.015), 0)
    return (0.15 * np.sin(phase) * env).astype(np.float32)


def _to_pcm(audio):
    return (np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes()


class VoiceFilterTests(unittest.TestCase):
    def test_no_speech_in_background(self):
        n = 24000
        t = np.arange(n) / 16000
        noise = np.random.default_rng(5).normal(0, .025, n)
        clap = np.pad(np.random.default_rng(9).normal(0, .5, 400) * np.exp(-np.arange(400) / 74), (2000, n - 2400))
        double_clap = np.clip(clap + np.roll(clap, 4000), -1, 1)
        clips = {
            "silence": t * 0,
            "white_0.025": noise,
            "white_0.08": np.random.default_rng(6).normal(0, .08, n),
            "fan_0.015": _make_fan_noise(n, .015),
            "fan_0.04": _make_fan_noise(n, .04),
            "fan_0.10": _make_fan_noise(n, .10),
            "dc_plus_fan": .05 + _make_fan_noise(n, .02),
            "keyboard_bursts": _make_keyboard_bursts(n, .35),
            "keyboard_on_fan": _make_keyboard_bursts(n, .25) + _make_fan_noise(n, .02),
            "chime_640_1280": _make_chime(n),
            "tone_100hz": .15 * np.sin(2 * np.pi * 100 * t),
            "tone_440hz": .15 * np.sin(2 * np.pi * 440 * t),
            "tone_770hz_noise": .08 * np.sin(2 * np.pi * 770 * t) + noise,
            "fm_warble": .1 * np.sin(2 * np.pi * 960 * t) * (.7 + .3 * np.sin(2 * np.pi * 21 * t)),
            "impulse": np.where(t < .025, noise * 8, 0),
            "clap": clap,
            "double_clap": double_clap,
        }
        for name, clip in clips.items():
            with self.subTest(clip=name):
                self.assertFalse(contains_speech(_to_pcm(clip)))

    def test_greetings_do_not_match_longer_commands(self):
        self.assertTrue(greeting('Hello!'))
        self.assertTrue(greeting('Hey, there!'))
        self.assertTrue(greeting('hi.'))
        self.assertFalse(greeting('Hello, Jarvis.'))
        self.assertFalse(greeting('Open WhatsApp'))

    def test_phantom_and_repetition_guards(self):
        for bad in ('', '...', 'you', 'Thank you.', 'Thanks for watching!', '[Music]', '(applause)', 'Subtitles by the Amara.org community'):
            with self.subTest(bad=bad):
                self.assertTrue(is_phantom(bad))
        for good in ('Open WhatsApp', 'Stop', 'What is 2.5 plus 1?', 'Thank you for explaining Ohm law', 'Yes, confirm'):
            with self.subTest(good=good):
                self.assertFalse(is_phantom(good))
        collapsed, looped = collapse_repetitions('Friday, ' * 12 + 'Friday')
        self.assertTrue(looped)
        self.assertEqual(collapsed, 'Friday,')
        clean, clean_looped = collapse_repetitions('What is 2.5 plus 1?')
        self.assertFalse(clean_looped)
        self.assertEqual(clean, 'What is 2.5 plus 1?')

    def test_signal_conditioning_helpers(self):
        t = np.arange(16000) / 16000
        # 50 Hz hum + DC offset should be attenuated far more than 1 kHz speech band.
        hum = 0.2 + 0.3 * np.sin(2 * np.pi * 50 * t)
        filtered_hum = remove_rumble(hum, cutoff=90.0)
        self.assertLess(float(np.abs(np.mean(filtered_hum))), 1e-4)
        self.assertLess(float(np.std(filtered_hum)), float(np.std(hum)) * 0.3)

        tone = 0.2 * np.sin(2 * np.pi * 1000 * t)
        filtered_tone = remove_rumble(tone, cutoff=90.0)
        self.assertGreater(float(np.std(filtered_tone)), float(np.std(tone)) * 0.98)

        # Clean signal with silent margins should be left untouched by denoiser.
        padded_tone = np.pad(tone, (4000, 4000)).astype(np.float32)
        self.assertTrue(np.allclose(suppress_stationary_noise(padded_tone), padded_tone))

        # Quiet speech gets boosted safely without clipping.
        quiet = 0.01 * np.sin(2 * np.pi * 440 * t).astype(np.float32)
        boosted = normalize_speech(quiet, target=0.10)
        self.assertGreater(float(np.max(np.abs(boosted))), 0.08)
        self.assertLessEqual(float(np.max(np.abs(boosted))), 1.0)

    def test_quick_command_and_destructive_classification(self):
        for phrase in (
            'Jarvis', 'Friday', 'Wake up Jarvis', 'Jarvis wake up', 'Hello Jarvis',
            'Hi Friday', 'Jarvis, wake up, open WhatsApp', 'Show commands', 'So command',
            'Open WhatsApp', 'Close Calculator', 'Activate Halo Desk', 'Normal mode',
            'Background mode', 'Stop', 'Stop speaking', 'Go to sleep', 'Yes, confirm',
        ):
            with self.subTest(phrase=phrase):
                self.assertTrue(quick_command(phrase))

        # Questions with numbers and searches must stay on the full recognizer.
        for phrase in (
            'What is 2.5 plus 1?',
            "Search Google for Kirchhoff's laws",
            'Why does the moon have phases?',
            'Ask ChatGPT to build a timer',
        ):
            with self.subTest(phrase=phrase):
                self.assertFalse(quick_command(phrase))

        for destructive in ('Close Calculator', 'Jarvis, switch off', 'Mute microphone', 'Background mode', 'Yes, confirm'):
            with self.subTest(destructive=destructive):
                self.assertTrue(is_destructive_command(destructive))
        for safe in ('Open WhatsApp', 'Show commands', 'Activate Halo Desk', 'What time is it?', 'Jarvis'):
            with self.subTest(safe=safe):
                self.assertFalse(is_destructive_command(safe))

    def test_repair_transcript_handles_indian_english_asr_splits(self):
        cases = {
            'Open whats up': 'Open WhatsApp',
            'Open you tube': 'Open YouTube',
            'Open g mail': 'Open Gmail',
            'Open chat gbt': 'Open ChatGPT',
            'Open vs court': 'Open VS Code',
            'Open calculate her': 'Open Calculator',
            'Open note pad': 'Open Notepad',
            'Open power point': 'Open PowerPoint',
            'Open spot if i': 'Open Spotify',
            'Activate hallow desk': 'Activate Halo desk',
            'make up jarvis': 'wake up jarvis',
            'makeup Jarvis': 'wake up Jarvis',
            'jarvis make up': 'jarvis wake up',
            'make up your mind': 'make up your mind',
            'hallow mode': 'Halo mode',
            'So, preview.': 'Show preview.',
            'So preview': 'Show preview',
            'ask cloud to explain ohms law': 'ask Claude to explain ohms law',
            # Ordinary speech must remain untouched.
            'Whats up my friend': 'Whats up my friend',
            'What is the weather in the cloud': 'What is the weather in the cloud',
        }
        for raw, expected in cases.items():
            with self.subTest(raw=raw):
                self.assertEqual(repair_transcript(raw), expected)

    def test_local_kokoro_speech_end_to_end(self):
        kokoro_onnx_path = VOICE_HOME / 'kokoro-v1.0.int8.onnx'
        voices_path = VOICE_HOME / 'voices-v1.0.bin'
        if not (kokoro_onnx_path.is_file() and voices_path.is_file() and (VOICE_HOME / 'parakeet' / 'model.int8.onnx').is_file()):
            self.skipTest('Local speech models are not installed')
        import kokoro_onnx
        kokoro = kokoro_onnx.Kokoro(str(kokoro_onnx_path), str(voices_path))
        cmd = CommandSpeech(VOICE_HOME / 'parakeet')
        tiny = Speech(HOME / 'tiny.en', cpu_threads=4)

        def speak(text, voice):
            spk, lang, speed = VOICES[voice]
            samples, rate = kokoro.create(text, voice=spk, speed=speed, lang=lang)
            n = int(round(len(samples) * 16000 / rate))
            audio = np.interp(np.linspace(0, 1, n, endpoint=False),
                              np.linspace(0, 1, len(samples), endpoint=False), samples).astype(np.float32)
            active = np.flatnonzero(np.abs(audio) > 0.005)
            if active.size:
                audio = audio[max(0, active[0] - 800):active[-1] + 800]
            pad = np.zeros(int(16000 * 0.26), dtype=np.float32)
            return np.concatenate([pad, audio, pad])

        def norm(text):
            return re.sub(r'[^\w]+', ' ', text.lower()).strip()

        def recognize(audio, name_hint=False):
            pcm = _to_pcm(audio)
            self.assertTrue(contains_speech(pcm))
            first = cmd.recognize(pcm)
            if quick_command(first) and not is_phantom(first):
                return first
            return tiny.recognize(pcm + bytes(8320), name_hint=name_hint)

        for voice in ('jarvis', 'friday'):
            for phrase, expected in (
                ('Jarvis', 'jarvis'),
                ('Friday', 'friday'),
                ('Wake up Jarvis', 'jarvis'),
                ('Jarvis wake up', 'jarvis'),
                ('Open WhatsApp', 'whatsapp'),
                ('Close Calculator', 'calculator'),
                ('Activate Halo Desk', 'halo'),
                ('Show commands', 'command'),
                ('Stop', 'stop'),
            ):
                with self.subTest(voice=voice, phrase=phrase, cond='clean'):
                    out = norm(recognize(speak(phrase, voice), name_hint=phrase in ('Jarvis', 'Friday', 'Wake up Jarvis', 'Jarvis wake up')))
                    self.assertIn(expected, out.replace(' ', ''), f'{voice} clean {phrase!r} -> {out!r}')
            # Verify fan-noise robustness on both voices for wake + launch.
            for phrase, accepted in (('Jarvis', ('jarvis', 'jarvous', 'jarves', 'jervis')), ('Open WhatsApp', ('whatsapp',))):
                with self.subTest(voice=voice, phrase=phrase, cond='fan_0.025'):
                    clean = speak(phrase, voice)
                    noisy = np.clip(clean + _make_fan_noise(len(clean), 0.025), -1, 1)
                    out = norm(recognize(noisy, name_hint=(phrase == 'Jarvis')))
                    compact = out.replace(' ', '')
                    self.assertTrue(any(token in compact for token in accepted), f'{voice} fan {phrase!r} -> {out!r}')
