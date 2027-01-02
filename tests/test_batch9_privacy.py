"""Prompts 086, 088 — Loopback auth, unsigned picker rejection, CRLF/payload validation."""
from pathlib import Path
import sys
import unittest

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import server


class Batch9PrivacyBoundaryTests(unittest.IsolatedAsyncioTestCase):
    async def test_unauthenticated_and_wrong_origin_requests_rejected(self):
        server.origin = "http://127.0.0.1:48999"
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app),
                                     base_url=server.origin) as client:
            for endpoint in ("/voice/command", "/voice/intent", "/voice/vitals", "/voice/review", "/docs/open", "/voice/session"):
                r1 = await client.post(endpoint, json={})
                self.assertEqual(r1.status_code, 403, f"Missing auth accepted on {endpoint}")
                r2 = await client.post(endpoint, json={}, headers={
                    "Origin": "https://evil.example",
                    "Authorization": "Bearer " + server.token,
                })
                self.assertEqual(r2.status_code, 403, f"Wrong origin accepted on {endpoint}")

    async def test_unsigned_picker_crlf_email_and_oversized_tts_rejected(self):
        server.origin = "http://127.0.0.1:48999"
        headers = {"Origin": server.origin, "Authorization": "Bearer " + server.token}
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app),
                                     base_url=server.origin, headers=headers) as client:
            # Unsigned local path ticket must fail cleanly with 422.
            doc = await client.post("/docs/open", json={"path": "C:\\Windows\\win.ini"})
            self.assertEqual(doc.status_code, 422)

            # CRLF header injection in Gmail subject must fail cleanly with 422.
            bad_mail = await client.post("/voice/review", json={
                "service": "Gmail",
                "recipient": "student@example.com",
                "subject": "Hello\r\nBcc:evil@example.com",
                "content": "Hi",
            })
            self.assertEqual(bad_mail.status_code, 422)

            # Oversized speech synthesis payload (>240 chars) must fail cleanly with 422.
            big_tts = await client.post("/voice/speak", json={
                "text": "A" * 241,
                "voice": "jarvis",
            })
            self.assertEqual(big_tts.status_code, 422)

            # Untrusted webpage source passed to /voice/intent must never execute desktop action.
            inj = await client.post("/voice/intent", json={
                "text": "Open Calculator",
                "source": "webpage",
                "execute": True,
                "preview": True,
            })
            self.assertEqual(inj.status_code, 200)
            self.assertEqual(inj.json()["intent"]["intent_type"], "ignored")


if __name__ == "__main__":
    unittest.main()
