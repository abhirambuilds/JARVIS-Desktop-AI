"""Regression cases independent of the original benchmark."""
import unittest
from unittest.mock import Mock, patch

import httpx
import numpy as np
import server


class ReviewSpeech(unittest.IsolatedAsyncioTestCase):
    async def test_short_turns_keep_symbols_and_do_not_double_decode(self):
        origin = 'http://127.0.0.1:45983'
        small, fast, ctc = Mock(), Mock(), Mock()
        small.recognize_audio.return_value = 'Careful decoding'
        with patch.object(server, 'origin', origin, create=True), patch.multiple(
            server, quick_input=fast, voice_input=small, command_input=ctc,
            detect_and_prepare=lambda *args: np.ones(1200),
        ):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app),
                                         base_url=origin, headers={'Origin': origin,
                                         'Authorization': 'Bearer ' + server.token,
                                         'Content-Type': 'application/octet-stream'}) as client:
                for first, other, seconds in [
                    ('Search Google for C++', 'Search Google for C', 2),
                    ('What is x+y', 'What is x-y', 2),
                    ('Search Google for marine biology', 'Search Google for marine geology', 3.5),
                    ('Search Google for thermal power', 'Search Google for thermal tower', 4.1),
                ]:
                    with self.subTest(first=first):
                        fast.reset_mock()
                        ctc.recognize_audio.return_value = first
                        fast.recognize_audio.return_value = other
                        r = await client.post('/voice/recognize', content=bytes(int(32000 * seconds)))
                        self.assertEqual(r.raise_for_status().json()['text'], 'Careful decoding')
                        fast.recognize_audio.assert_called_once()
                ctc.recognize_audio.return_value = 'Close Calculator'
                fast.recognize_audio.return_value = 'Open Calculator'
                r = await client.post('/voice/recognize?hint=draft', content=bytes(64000))
                self.assertEqual(r.raise_for_status().json()['text'], 'Careful decoding')
