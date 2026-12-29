"""Phase 12.10 evaluation: run local Ollama qwen3:4b via /api/chat (matching backend/routing.py)
on 20 complete numerical engineering questions + 5 incomplete cases.

Uses a clean two-step pipeline matching production design:
  Step A (Sufficiency gate): decide whether all required numeric inputs are present.
  Step B (Solve pass): only when complete, solve step by step and emit final value + unit.
Reports raw accuracy, reasoning vs sufficiency errors, and latency honestly.
"""

from __future__ import annotations

import json
import sys
import time
import urllib.request
from pathlib import Path

FIXTURE = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "phase12-numericals.json"
OLLAMA_URL = "http://127.0.0.1:11434/api/chat"
MODEL = "qwen3:4b"

GATE_SYSTEM = (
    "Check whether an engineering question provides enough information to compute a unique numeric answer. "
    "Explicit functions (e.g. f(x)=5x^2+3x), integrals with limits, matrix entries, vector components, and "
    "steady-state DC conditions (constant voltage -> dV/dt=0) COUNT AS COMPLETE. "
    "Only mark 'missing' when a required physical parameter (such as time interval, resistance, mass, or area) "
    "is genuinely absent from the question. Name what is missing briefly in 'reason'."
)

GATE_SCHEMA = {
    "type": "object",
    "properties": {
        "reason": {"type": "string"},
        "status": {"type": "string", "enum": ["complete", "missing"]},
    },
    "required": ["reason", "status"],
}

SOLVE_SYSTEM = (
    "You are a careful engineering tutor. Solve step by step in 'steps' using SI conversions "
    "(uF=1e-6 F, mA=1e-3 A, ms=1e-3 s, kohm=1e3 ohm, uC=1e-6 C). "
    "Double-check unit prefixes and powers of ten before writing 'value' and 'unit'."
)

SOLVE_SCHEMA = {
    "type": "object",
    "properties": {
        "steps": {"type": "string"},
        "value": {"type": "number"},
        "unit": {"type": "string"},
    },
    "required": ["steps", "value", "unit"],
}


def chat_json(system: str, prompt: str, schema: dict, num_predict: int, timeout: float = 90.0) -> tuple[dict, float]:
    body = json.dumps({
        "model": MODEL,
        "think": False,
        "stream": False,
        "format": schema,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": prompt},
        ],
        "options": {"temperature": 0, "num_predict": num_predict},
    }).encode("utf-8")
    req = urllib.request.Request(OLLAMA_URL, data=body, headers={"Content-Type": "application/json"})
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    ms = (time.perf_counter() - t0) * 1000.0
    content = (data.get("message") or {}).get("content", "{}")
    try:
        return json.loads(content), ms
    except json.JSONDecodeError:
        return {"error": content[:160]}, ms


def unit_scale(unit: str) -> tuple[str, float] | None:
    u = unit.strip().lower().replace("µ", "u").replace("μ", "u").replace("ω", "ohm").replace("Ω", "ohm")
    u = u.replace("ohms", "ohm").replace("m/s^2", "m/s2").replace("m/s²", "m/s2").replace(" ", "")
    table = {
        "": ("", 1.0),
        "a": ("I", 1.0), "ma": ("I", 1e-3), "ua": ("I", 1e-6), "amps": ("I", 1.0), "amp": ("I", 1.0),
        "v": ("V", 1.0), "mv": ("V", 1e-3), "kv": ("V", 1e3), "volts": ("V", 1.0),
        "ohm": ("R", 1.0), "kohm": ("R", 1e3), "mohm": ("R", 1e6),
        "w": ("P", 1.0), "mw": ("P", 1e-3), "kw": ("P", 1e3), "watts": ("P", 1.0),
        "c": ("Q", 1.0), "uc": ("Q", 1e-6), "mc": ("Q", 1e-3),
        "s": ("T", 1.0), "ms": ("T", 1e-3), "us": ("T", 1e-6), "sec": ("T", 1.0),
        "n": ("F", 1.0), "kn": ("F", 1e3),
        "j": ("E", 1.0), "kj": ("E", 1e3), "joules": ("E", 1.0),
        "pa": ("PR", 1.0), "kpa": ("PR", 1e3),
        "m/s": ("VEL", 1.0),
    }
    return table.get(u)


def check_answer(got_val: float | None, got_unit: str, exp_val: float, exp_unit: str, tol: float) -> bool:
    if got_val is None or not isinstance(got_val, (int, float)):
        return False
    if exp_unit == "":
        return abs(float(got_val) - exp_val) <= max(tol * abs(exp_val), 1e-3)
    eg = unit_scale(exp_unit)
    gg = unit_scale(got_unit)
    if not eg or not gg or eg[0] != gg[0]:
        return False
    ev_si = exp_val * eg[1]
    gv_si = float(got_val) * gg[1]
    if abs(ev_si) < 1e-12:
        return abs(gv_si) < 1e-6
    return abs(gv_si - ev_si) / abs(ev_si) <= tol


def main() -> int:
    data = json.loads(FIXTURE.read_text(encoding="utf-8"))
    passed_num = 0
    gate_false_missing = 0
    math_errors = 0
    latencies = []
    details = []

    for item in data["complete"]:
        gate, ms_g = chat_json(GATE_SYSTEM, item["question"], GATE_SCHEMA, 160)
        if gate.get("status") != "complete":
            gate_false_missing += 1
            latencies.append(ms_g)
            details.append({"id": item["id"], "ok": False, "stage": "gate", "reason": gate.get("reason", ""), "ms": round(ms_g)})
            print(f"{item['id']}: FAIL [gate=missing] reason={str(gate.get('reason',''))[:60]!r} ({ms_g:.0f} ms)", flush=True)
            continue
        sol, ms_s = chat_json(SOLVE_SYSTEM, item["question"], SOLVE_SCHEMA, 360)
        total_ms = ms_g + ms_s
        latencies.append(total_ms)
        val = sol.get("value")
        unit = str(sol.get("unit", ""))
        ok = check_answer(val, unit, float(item["expected"]), item["unit"], float(item["tol"]))
        if ok:
            passed_num += 1
        else:
            math_errors += 1
        details.append({"id": item["id"], "ok": ok, "stage": "solve", "got": f"{val} {unit}".strip(), "expected": f"{item['expected']} {item['unit']}".strip(), "ms": round(total_ms), "gateMs": round(ms_g), "solveMs": round(ms_s)})
        print(f"{item['id']}: {'PASS' if ok else 'FAIL'} got={val} {unit} exp={item['expected']} {item['unit']} (gate={ms_g:.0f}ms solve={ms_s:.0f}ms)", flush=True)

    passed_inc = 0
    for item in data["incomplete"]:
        gate, ms_g = chat_json(GATE_SYSTEM, item["question"], GATE_SCHEMA, 160)
        latencies.append(ms_g)
        ok = gate.get("status") == "missing"
        if ok:
            passed_inc += 1
        details.append({"id": item["id"], "ok": ok, "incomplete": True, "status": gate.get("status"), "reason": str(gate.get("reason", ""))[:120], "ms": round(ms_g)})
        print(f"{item['id']}: {'PASS' if ok else 'FAIL'} status={gate.get('status')} reason={str(gate.get('reason',''))[:60]!r} ({ms_g:.0f} ms)", flush=True)

    med = sorted(latencies)[len(latencies) // 2] if latencies else 0
    summary = {
        "model": MODEL,
        "pipeline": "two-pass (gate + solve)",
        "completePassed": passed_num,
        "completeTotal": len(data["complete"]),
        "gateFalseMissing": gate_false_missing,
        "mathErrors": math_errors,
        "incompletePassed": passed_inc,
        "incompleteTotal": len(data["incomplete"]),
        "medianMs": round(med),
        "details": details,
    }
    out = Path(__file__).resolve().parent.parent / "tmp" / "phase12-eval.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"\nPHASE12_EVAL complete={passed_num}/{len(data['complete'])} (gateFalseMissing={gate_false_missing} mathErr={math_errors}) incomplete={passed_inc}/{len(data['incomplete'])} median={med:.0f}ms", flush=True)
    return 0 if passed_num >= 18 and passed_inc == len(data["incomplete"]) else 1


if __name__ == "__main__":
    raise SystemExit(main())
