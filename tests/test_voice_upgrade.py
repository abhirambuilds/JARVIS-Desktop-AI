import unittest
from unittest.mock import Mock, patch
import httpx
import server
import numpy as np
from command_speech import detect_and_prepare
from server import early_command
from voice import CUES


class LongerQuery(unittest.IsolatedAsyncioTestCase):
    async def test_recognizer_agreement_and_draft_isolation(self):
        origin = 'http://127.0.0.1:45987'
        phrase = 'Wake up Friday, search Google for solar energy'
        small, fast, ctc = Mock(), Mock(), Mock()
        small.recognize_audio.return_value = 'Full decoder result'
        ctc.recognize_audio.return_value = phrase
        fast.recognize_audio.return_value = 'Wake up, Friday. Search Google for solar energy.'
        with patch.object(server, 'origin', origin, create=True), patch.multiple(server, quick_input=fast, voice_input=small,
                            command_input=ctc, detect_and_prepare=lambda *args: np.ones(1200)):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app),
                                         base_url=origin, headers={'Origin': origin,
                                         'Authorization': 'Bearer ' + server.token,
                                         'Content-Type': 'application/octet-stream'}) as client:
                async def listen(hint):
                    result = await client.post('/voice/recognize?hint=' + hint, content=bytes(144000))
                    return result.raise_for_status().json()['text']

                self.assertEqual(await listen('name'), fast.recognize_audio.return_value)
                small.recognize_audio.assert_not_called()
                self.assertEqual(await listen('draft'), 'Full decoder result')
                fast.recognize_audio.return_value = phrase + ' storage'
                self.assertEqual(await listen('name'), 'Full decoder result')
                for sensitive in ('Yes confirm', 'Search Google for 12 volts', 'Close Calculator'):
                    ctc.recognize_audio.return_value = fast.recognize_audio.return_value = sensitive
                    self.assertEqual(await listen('name'), 'Full decoder result')
                self.assertEqual(fast.recognize_audio.call_count, 2)

    def test_query_identity(self):
        query = server.query_key
        self.assertNotEqual(query("Jarvis, search Google for C++"), query("Jarvis, search Google for C"))
        self.assertNotEqual(query("Friday, search Google for C"), query("Jarvis, search Google for C"))


class QuickVoice(unittest.TestCase):
    def test_early_scope(self):
        for text in ("Jarvis show commands", "Open Calculator", "Friday wake up", "time"):
            self.assertTrue(early_command(text), text)
        for text in ("Confirm", "Yes confirm", "Close Calculator", "Open Calculator and close Notepad",
                     "Open Calculator tomorrow", "Send this", "Type a message", "Search Google for circuits"):
            self.assertFalse(early_command(text), text)
        self.assertFalse(early_command("Open Calculator", True))
        for text in ("Friday stop", "Jarvis stop", "stop talking"):
            self.assertTrue(early_command(text, True))

    def test_modulated_tone_and_silence(self):
        t = np.arange(22400) / 16000
        pcm = (3100*np.sin(960*t)*(.7+.3*np.sin(21*t))).astype("<i2")
        self.assertIsNone(detect_and_prepare(np.pad(pcm,(4800,4160)).tobytes()))
        self.assertIsNone(detect_and_prepare(bytes(32000)))

    def test_cue_keys_are_stable(self):
        self.assertEqual(len(set(CUES)),len(CUES))
        self.assertEqual(CUES[5], "Opening Calculator.")
        self.assertIn("Closing Notepad.", CUES)
        self.assertIn("Searching YouTube.", CUES)
        self.assertIn("Good afternoon. Friday online and listening.", CUES)
        self.assertIn("Working late. Jarvis online and listening.", CUES)
        self.assertIn("Preview only.", CUES)
