"""Synthetic, in-process ASR and TTS timings. No microphone or app actions."""
import asyncio
import io
import os
from pathlib import Path
import statistics
import sys
import tempfile
import time
import wave

import httpx
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))


async def main():
    with tempfile.TemporaryDirectory() as tmp:
        os.environ.update(JARVIS_ACTION_PREVIEW="1", JARVIS_INDEX_DB=str(Path(tmp)/"demo.sqlite"))
        import server
        origin = server.origin = "http://127.0.0.1:48283"
        async with httpx.AsyncClient(base_url=origin, transport=httpx.ASGITransport(app=server.app),
                                     headers={"Origin": origin, "Authorization": "Bearer " + server.token}) as client:
            async def synth(text, speaker):
                start = time.perf_counter()
                res = await client.post("/voice/speak", json=dict(text=text, voice=speaker))
                res.raise_for_status()
                return res.content, round((time.perf_counter()-start)*1000)

            (await client.post("/voice/ready")).raise_for_status()
            samples = []
            for speaker in ("jarvis", "friday"):
                for text in ("Open Calculator.", "Show commands.", "Activate Halo Desk.", "Open WhatsApp.",
                             speaker + ", stop.", "What is today's date?"):
                    data, _ = await synth(text, speaker)
                    with wave.open(io.BytesIO(data)) as f:
                        x = np.frombuffer(f.readframes(f.getnframes()), dtype="<i2")
                        pcm = np.interp(np.arange(0,len(x),f.getframerate()/16000),np.arange(len(x)),x)
                    samples.append((text, speaker, np.pad(pcm.astype("<i2"),(2400,4160)).tobytes()))
            latencies = []
            for text, speaker, pcm in samples:
                t = time.perf_counter()
                res = await client.post("/voice/recognize"+("?hint=stop" if "stop" in text else ""),
                                        content=pcm, headers={"Content-Type":"application/octet-stream"})
                res.raise_for_status()
                ms = round((time.perf_counter()-t)*1000)
                latencies.append(ms)
                print(speaker, text, res.json().get("text"), ms, flush=True)
            print("ASR median ms", statistics.median(latencies))
            for text in ("Opening Calculator.", "Opening Notepad.", "Closing Notepad.", "Searching YouTube.",
                         "The capacitor stores energy in an electric field.",
                         "A capacitor stores electrical energy in an electric field between two conducting plates."):
                values = [(await synth(text,v))[1] for v in ("jarvis","friday") for _ in range(2)]
                print(text, values, "median ms",statistics.median(values),flush=True)


if __name__ == "__main__":
    asyncio.run(main())
