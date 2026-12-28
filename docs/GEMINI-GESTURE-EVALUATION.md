# Phase 08 · Held-Out Gesture Evaluation Report

Independent synthetic holdout evaluation of [features.ts](../src/phase08/features.ts), [classifier.ts](../src/phase08/classifier.ts), and [storage.ts](../src/phase08/storage.ts), checked against `docs/ROADMAP.md`. No application source files were edited.

## Files Created
- [gesture-holdout.test.mjs](../tests/gesture-holdout.test.mjs)
- [GEMINI-GESTURE-EVALUATION.md](GEMINI-GESTURE-EVALUATION.md)

## Measured Synthetic Results (`node --test tests/gesture-holdout.test.mjs`)

**2 / 2 PASS**. Training sessions: `s1` (`scale 0.11–0.20, jitter 0.009`) + `s2` (`scale 0.12–0.23, jitter 0.011`). Held-out session: `s3` (`scale 0.09–0.24, jitter 0.015`, personalized L-shape `tools` pose, open-palm `pause`, plus ordinary movement `fist`, `point`, `wave`).

| Metric | Rules Baseline | Local Learned (Softmax) |
| --- | ---: | ---: |
| Overall accuracy | `67.6%` | `100.0%` |
| `tools` accuracy | `0.0%` | `100.0%` |
| `pause` accuracy | `100.0%` | `100.0%` |
| `no-action` accuracy | `81.7%` | `100.0%` |
| False triggers / min (debounced) | `0.0` | `0.0` |
| Inference latency (avg) | `0.003 ms` | `0.008 ms` |
| Inference latency (p95) | `0.005 ms` | `0.013 ms` |
| Promotion decision | — | **Promoted (`useLearned = true`)** |

**Time to trigger (from onset of valid pose, 100 ms sample step, `holdMs=420 ms`):**
- Learned `tools` (clean): **`500 ms`**
- Learned `pause` (clean): **`500 ms`**
- Rules `pause` (clean): **`500 ms`**
- Learned `tools` with **missing frame every 4th sample**: **`null` (safely did not emit)** — confirms dropout-tolerant non-triggering, though real jittery cameras that drop >1 frame every 400 ms may feel hard to trigger.

**Promotion-gate rejection check (corrupted/flipped labels on `v-sign` vs clean holdout):**
- Rules: **`89.8%`** vs Learned (flipped labels): **`55.6%`** → **`useLearned = false`** (`Kept rules: learned (55.6%) did not beat rules (89.8%).`)
- High-accuracy noisy-veto check (`99.0%` with `6.0 fp/min` vs `85.0%` with `0.0 fp/min`) → **`promote: false`**.

## Gaps Noted (Synthetic vs Real World)
- These `100.0%` synthetic scores reflect cleanly separated parametric poses and **must NOT be treated as real-webcam accuracy**.
- Real-camera 3D wrist tilt, finger occlusion behind the palm, left/right handedness swap, and fast waving transitions are not fully captured by synthetic 2D+jitter landmarks.
- With `holdMs = 420 ms` and `GestureGate` resetting on any single `null` frame, frequent brief dropouts (e.g., 25% frame loss) prevent legitimate holds from completing. Consider testing a 1-frame grace buffer in a separate review if real-world triggering feels too strict.

## Procedure for Recording a Real Next-Day Session
1. Mount `Trainer` in Halo Desk under your normal camera lighting, grant consent for local feature collection, and create **Day 1 Session A** (e.g., `"Day 1 · desk lamp"`).
2. Record **~20–30 samples each** of:
   - Your intended **`Tools`** pose (slightly vary distance and angle).
   - Your **`Pause`** pose (open palm, relaxed variations).
   - **`No action`** with ordinary movement: waving, adjusting glasses, pointing, resting fist, reaching for mouse/keyboard, and brief transitions between poses.
3. Later the same day (different seating/lighting), create **Day 1 Session B** and repeat Step 2.
4. The **next day**, create **Day 2 Holdout** under natural lighting without changing your pose intentionally, and record all 3 classes plus 60 seconds of ordinary `no-action` movement.
5. Select **Day 2 Holdout** as the holdout session and press **Train & evaluate**.
6. Review per-class accuracy, debounced **False/min**, and avg/p95 latency. Keep **Learned** active only if the promotion gate reports it beat Rules with zero added false triggers. Delete any noisy session immediately if needed, or click **Delete all data** to wipe features and revoke consent.
