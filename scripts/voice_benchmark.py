"""Fair randomized paired local ASR, intent, and TTS benchmark.

Replays a held-out command set across both input speakers and addressed agents
in a seeded random order. Separates cache hits, cache misses, failures, decoder
routes, wrong actions, and stop checks. Uses no microphone or real app actions.
"""
import argparse
import asyncio
import io
import json
import math
import os
from pathlib import Path
import random
import re
import statistics
import sys
import tempfile
import time
import wave

import httpx
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))


def nearest_rank_p95(values):
    if not values:
        return None
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, math.ceil(len(ordered) * 0.95) - 1)]


def norm(text):
    return re.sub(r"[^a-z0-9+]+", " ", (text or "").lower()).strip()


def held_out_cases():
    return [
        {"id": "calc", "kind": "command", "template": "Open Calculator.", "expect_tokens": ["open", "calculator"], "hint": ""},
        {"id": "commands", "kind": "command", "template": "Show commands.", "expect_tokens": ["show", "command"], "hint": ""},
        {"id": "halo", "kind": "command", "template": "Activate Halo Desk.", "expect_tokens": ["activate", "halo", "desk"], "hint": ""},
        {"id": "whatsapp", "kind": "command", "template": "Open WhatsApp.", "expect_tokens": ["open", "whatsapp"], "hint": ""},
        {"id": "date", "kind": "clock", "template": "What is today's date?", "expect_tokens": ["today", "da"], "hint": ""},
        {"id": "stop", "kind": "stop", "template": "{agent}, stop.", "expect_tokens": ["stop"], "hint": "stop"},
        {"id": "search_solar", "kind": "search", "template": "Wake up {agent}, search Google for solar energy.", "expect_tokens": ["solar", "energy"], "hint": ""},
    ]


def build_trials(cases, speakers, agents, repeats, seed):
    if not cases:
        raise ValueError("Benchmark sample set is empty.")
    if not speakers or not agents or repeats < 1:
        raise ValueError("Benchmark requires speakers, agents, and repeats >= 1.")
    trials = []
    for rep in range(repeats):
        for case in cases:
            for speaker in speakers:
                for agent in agents:
                    trials.append({
                        "rep": rep,
                        "id": case["id"],
                        "kind": case["kind"],
                        "input_speaker": speaker,
                        "addressed_agent": agent,
                        "text": case["template"].format(agent=agent.capitalize()),
                        "expect_tokens": case["expect_tokens"],
                        "hint": case["hint"],
                    })
    rng = random.Random(seed)
    rng.shuffle(trials)
    return trials


def summarize_ms(values):
    if not values:
        return {"count": 0, "median_ms": None, "p95_ms": None}
    return {
        "count": len(values),
        "median_ms": round(float(statistics.median(values)), 1),
        "p95_ms": round(float(nearest_rank_p95(values)), 1),
    }


def compute_report(rows, tts_rows, seed, repeats):
    by_agent = {}
    for agent in ("jarvis", "friday"):
        subset = [r for r in rows if r["addressed_agent"] == agent]
        ok = [r for r in subset if r["ok"]]
        wrong = [r for r in subset if not r["ok"] and r["heard"]]
        stops = [r["ms"] for r in subset if r["kind"] == "stop" and r["ok"]]
        decoders = {}
        for r in subset:
            decoders[r["decoder"]] = decoders.get(r["decoder"], 0) + 1
        by_agent[agent] = {
            "total": len(subset),
            "passed": len(ok),
            "accuracy": round(len(ok) / len(subset), 4) if subset else 0.0,
            "wrong_actions": len(wrong),
            "asr": summarize_ms([r["ms"] for r in ok]),
            "stop": summarize_ms(stops),
            "decoders": decoders,
        }
    hits = [t["ms"] for t in tts_rows if t["cache"] == "hit"]
    misses = [t["ms"] for t in tts_rows if t["cache"] == "miss"]
    return {
        "seed": seed,
        "repeats": repeats,
        "total_trials": len(rows),
        "passed": sum(1 for r in rows if r["ok"]),
        "wrong_actions": sum(1 for r in rows if not r["ok"] and r["heard"]),
        "asr_overall": summarize_ms([r["ms"] for r in rows if r["ok"]]),
        "by_agent": by_agent,
        "tts_cache_hit": summarize_ms(hits),
        "tts_cache_miss": summarize_ms(misses),
        "rows": rows,
        "tts_rows": tts_rows,
    }


async def run_benchmark(repeats=1, seed=20270102, json_out=None, cases=None):
    selected = held_out_cases() if cases is None else cases
    trials = build_trials(selected, ("jarvis", "friday"), ("jarvis", "friday"), repeats, seed)
    with tempfile.TemporaryDirectory() as tmp:
        os.environ.update(JARVIS_ACTION_PREVIEW="1", JARVIS_INDEX_DB=str(Path(tmp) / "bench.sqlite"))
        import server
        origin = server.origin = "http://127.0.0.1:48283"
        async with httpx.AsyncClient(base_url=origin, transport=httpx.ASGITransport(app=server.app),
                                     headers={"Origin": origin, "Authorization": "Bearer " + server.token}) as client:
            async def synth(text, speaker):
                start = time.perf_counter()
                res = await client.post("/voice/speak", json=dict(text=text, voice=speaker))
                res.raise_for_status()
                ms = round((time.perf_counter() - start) * 1000, 1)
                return res.content, ms, res.headers.get("x-jarvis-cache", "miss"), res.headers.get("x-jarvis-synth-ms")

            (await client.post("/voice/ready")).raise_for_status()
            audio_cache = {}
            for trial in trials:
                key = (trial["text"], trial["input_speaker"])
                if key not in audio_cache:
                    data, _, _, _ = await synth(trial["text"], trial["input_speaker"])
                    with wave.open(io.BytesIO(data)) as f:
                        x = np.frombuffer(f.readframes(f.getnframes()), dtype="<i2")
                        pcm = np.interp(np.arange(0, len(x), f.getframerate() / 16000), np.arange(len(x)), x)
                    audio_cache[key] = np.pad(pcm.astype("<i2"), (2400, 4160)).tobytes()

            rows = []
            for trial in trials:
                pcm = audio_cache[(trial["text"], trial["input_speaker"])]
                qs = f"?hint={trial['hint']}" if trial["hint"] else ""
                t = time.perf_counter()
                res = await client.post("/voice/recognize" + qs, content=pcm,
                                        headers={"Content-Type": "application/octet-stream"})
                res.raise_for_status()
                ms = round((time.perf_counter() - t) * 1000, 1)
                body = res.json()
                heard = body.get("text", "")
                heard_norm = norm(heard)
                ok = all(tok in heard_norm for tok in trial["expect_tokens"]) and (
                    trial["kind"] != "search" or trial["addressed_agent"] in heard_norm or "jervis" in heard_norm or "fri day" in heard_norm
                )
                row = {
                    "id": trial["id"],
                    "kind": trial["kind"],
                    "input_speaker": trial["input_speaker"],
                    "addressed_agent": trial["addressed_agent"],
                    "heard": heard,
                    "ok": ok,
                    "ms": ms,
                    "vad_ms": float(res.headers.get("x-jarvis-vad-ms", "0") or 0),
                    "decode_ms": float(res.headers.get("x-jarvis-decode-ms", "0") or 0),
                    "decoder": res.headers.get("x-jarvis-decoder", body.get("decoder", "unknown")),
                }
                rows.append(row)

            tts_phrases = [
                "Opening Calculator.", "Opening Notepad.", "Closing Notepad.", "Searching YouTube.",
                "The capacitor stores energy in an electric field.",
                "A capacitor stores electrical energy in an electric field between two conducting plates.",
            ]
            tts_plan = [(p, v) for _ in range(max(1, repeats)) for p in tts_phrases for v in ("jarvis", "friday")]
            random.Random(seed + 1).shuffle(tts_plan)
            tts_rows = []
            for text, voice in tts_plan:
                _, ms, cache, synth_ms = await synth(text, voice)
                tts_rows.append({"text": text, "voice": voice, "ms": ms, "cache": cache,
                                 "synth_ms": float(synth_ms or 0)})

    report = compute_report(rows, tts_rows, seed, repeats)
    print(f"PAIRED BENCH seed={seed} repeats={repeats} total={report['total_trials']} passed={report['passed']}/{report['total_trials']} wrong={report['wrong_actions']}")
    print(f"ASR overall: median={report['asr_overall']['median_ms']} ms p95={report['asr_overall']['p95_ms']} ms")
    for agent, stats in report["by_agent"].items():
        print(f"  {agent}: {stats['passed']}/{stats['total']} ({stats['accuracy']*100:.1f}%) asr_med={stats['asr']['median_ms']} ms p95={stats['asr']['p95_ms']} ms stop_med={stats['stop']['median_ms']} ms decoders={stats['decoders']}")
    print(f"TTS cache HIT:  n={report['tts_cache_hit']['count']} median={report['tts_cache_hit']['median_ms']} ms p95={report['tts_cache_hit']['p95_ms']} ms")
    print(f"TTS cache MISS: n={report['tts_cache_miss']['count']} median={report['tts_cache_miss']['median_ms']} ms p95={report['tts_cache_miss']['p95_ms']} ms")
    if json_out:
        out = Path(json_out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(f"Saved JSON report to {out}")
    return report


def main():
    parser = argparse.ArgumentParser(description="Fair randomized paired local voice benchmark")
    parser.add_argument("--repeats", type=int, default=1)
    parser.add_argument("--seed", type=int, default=20270102)
    parser.add_argument("--json", dest="json_out", default=None)
    args = parser.parse_args()
    asyncio.run(run_benchmark(repeats=args.repeats, seed=args.seed, json_out=args.json_out))


if __name__ == "__main__":
    main()
