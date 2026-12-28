// Procedural WebGL shader replicating the deep cobalt/cyan volumetric AI iris ("The Entity").
// Tuned for dark cinematic exposure (zero white blowout), dense multi-ring dotted bokeh,
// delicate counter-swirling vortex filaments, gossamer plasma wisps, telemetry HUD nodes,
// and live audio-reactive vibrations + harmonic ripples.

export const entityVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

export const entityFragment = /* glsl */ `
uniform vec2 resolution;
uniform float time;
uniform float voiceLevel;
uniform float micLevel;
uniform float mode;
uniform vec4 pulseAge;
uniform vec4 pulseStrength;
uniform vec2 tilt;
uniform float seed;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amp * noise(p);
    p *= 2.09;
    amp *= 0.5;
  }
  return value;
}

vec2 rot(vec2 p, float a) {
  float s = sin(a), c = cos(a);
  return mat2(c, -s, s, c) * p;
}

float ringLine(float d, float w) {
  return 1.0 - smoothstep(w * 0.4, w + 0.0028, abs(d));
}

// Orbiting 3D-tilted dotted bokeh matrix ring (matches deep sapphire concentric rings in refs).
float dotRing(vec2 p, float radius, float squash, float angle, float count, float t, float speed, float jitter, float soft) {
  vec2 q = rot(p, angle);
  q.y *= squash;
  float r = length(q);
  float a = atan(q.y, q.x) + t * speed;
  float stepA = 6.2831853 / count;
  float cellA = (fract(a / stepA) - 0.5) * stepA * radius;
  float idx = floor(a / stepA);
  float h = hash(vec2(idx, radius * 53.0 + seed));
  float mask = smoothstep(0.18, 0.72, h);
  float radialJitter = (hash(vec2(idx * 1.9, count)) - 0.5) * jitter;
  float dotD = length(vec2(cellA, r - radius - radialJitter));
  float dotSize = mix(0.0042, 0.0115 * soft, hash(vec2(idx, 19.3)));
  float core = exp(-dotD * dotD / max(dotSize * dotSize, 1e-6));
  float depthFade = 0.36 + 0.64 * smoothstep(-radius, radius, q.y);
  return core * mask * depthFade;
}

// Crisp faint rectangular HUD nodes & micro-data glyphs drifting across the outer abyss.
float telemetryBlocks(vec2 p, float t) {
  vec2 g = p * vec2(8.5, 11.5) + vec2(t * 0.025, -t * 0.012);
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = hash(id + seed * 3.7);
  float show = step(0.76, h);
  float w = 0.14 + 0.24 * hash(id + 9.2);
  float bh = 0.06 + 0.13 * hash(id + 4.7);
  float fill = (1.0 - smoothstep(w, w + 0.03, abs(f.x))) * (1.0 - smoothstep(bh, bh + 0.03, abs(f.y)));
  // Thin hairline frame on select telemetry nodes.
  float edge = max(
    (1.0 - smoothstep(0.0, 0.025, abs(abs(f.x) - w))) * step(abs(f.y), bh + 0.02),
    (1.0 - smoothstep(0.0, 0.025, abs(abs(f.y) - bh))) * step(abs(f.x), w + 0.02)
  ) * step(0.84, h);
  float bars = step(0.25, fract(f.y * 14.0 + hash(id) * 6.0));
  float fade = smoothstep(0.55, 1.05, length(p)) * (1.0 - smoothstep(1.55, 2.35, length(p)));
  float blink = 0.52 + 0.48 * sin(t * 1.4 + h * 18.0);
  return (fill * bars * 0.58 + edge * 0.85) * show * fade * blink;
}

void main() {
  float minRes = min(resolution.x, resolution.y);
  vec2 uv = (vUv - 0.5) * 2.0 * resolution / minRes;

  // Speaking drives delicate harmonic micro-vibrations rather than harsh jitter.
  float energy = max(voiceLevel, micLevel * 0.80);
  float vibe = voiceLevel * 0.016;
  vec2 shake = vec2(
    sin(time * 49.0) * 0.55 + sin(time * 89.0) * 0.45,
    cos(time * 43.0) * 0.55 + sin(time * 79.0) * 0.45
  ) * vibe;

  vec2 p = uv + shake;
  p = rot(p, tilt.x * 0.11);
  p.y *= 1.0 + abs(tilt.y) * 0.06;

  float r = length(p);
  float a = atan(p.y, p.x);

  // Deep cinematic sapphire / cobalt / ocean-cyan palette (jewel-bright, zero white blowout).
  vec3 deepAbyss = vec3(0.008, 0.09, 0.30);
  vec3 cobalt = vec3(0.02, 0.38, 1.00);
  vec3 coreCyan = vec3(0.07, 0.78, 1.00);
  vec3 glint = vec3(0.46, 0.92, 1.00);
  if (mode > 0.5 && mode < 1.5) { // Listening: deep ocean-aqua
    cobalt = vec3(0.015, 0.44, 0.84);
    coreCyan = vec3(0.08, 0.88, 0.92);
    glint = vec3(0.48, 0.98, 0.94);
  } else if (mode > 1.5 && mode < 2.5) { // Thinking: deep royal sapphire-indigo
    cobalt = vec3(0.12, 0.24, 0.98);
    coreCyan = vec3(0.28, 0.62, 1.00);
    glint = vec3(0.64, 0.82, 1.00);
  } else if (mode > 3.5) { // Interrupted / error: muted crimson-amber accent
    cobalt = vec3(0.55, 0.14, 0.12);
    coreCyan = vec3(0.95, 0.36, 0.26);
    glint = vec3(1.00, 0.66, 0.48);
  }

  float breath = 1.0 + sin(time * 1.45) * 0.014 + voiceLevel * 0.055 + micLevel * 0.03;
  // Smaller, denser black singularity eye matching the film stills.
  float pupilR = 0.068 * (1.0 - voiceLevel * 0.16 + sin(time * 2.1) * 0.045);
  float innerRimR = 0.23 * breath;
  float outerIrisR = 0.46 * breath;

  float freqWave =
    sin(a * 16.0 + time * 8.2) * 0.45 +
    sin(a * 31.0 - time * 12.5) * 0.35 +
    sin(a * 53.0 + time * 18.0) * 0.20;
  float radialDistort = freqWave * (0.0035 + voiceLevel * 0.040 + micLevel * 0.015);
  float rd = r + radialDistort;

  vec3 col = vec3(0.0);

  // 1. Moody deep midnight cobalt ambient wash.
  col += deepAbyss * exp(-r * r * 1.05) * (0.95 + energy * 0.45);
  col += cobalt * exp(-r * r * 4.2) * (0.18 + energy * 0.20);

  // 2. Delicate pinwheel vortex fibers spiraling cleanly into the black void.
  float vortexSpeed = mode > 1.5 && mode < 2.5 ? 1.55 : (0.38 + voiceLevel * 1.35);
  float swirlA = a + 2.55 * log(max(r, 0.018)) + time * vortexSpeed * 0.34;
  float swirlB = a - 1.75 * log(max(r, 0.018)) - time * vortexSpeed * 0.26;
  float fiberMaskA = 0.45 + 0.55 * noise(vec2(a * 12.0, r * 18.0 - time * 0.25));
  float fibersA = pow(0.5 + 0.5 * sin(swirlA * 34.0), 7.0) * fiberMaskA;
  float fibersB = pow(0.5 + 0.5 * sin(swirlB * 26.0), 8.0) * (1.0 - fiberMaskA * 0.35);
  // Dark interior cavity keeps high cinematic contrast (never washes to solid cyan).
  float vortexMask = smoothstep(pupilR * 0.85, pupilR * 1.38, r) * (1.0 - smoothstep(innerRimR * 0.90, innerRimR * 1.15, r));
  col += mix(cobalt, coreCyan, 0.64) * (fibersA * 1.15 + fibersB * 0.78) * vortexMask * (0.95 + energy * 0.95);
  col += glint * pow(fibersA * fibersB, 1.5) * vortexMask * (0.58 + voiceLevel * 0.72);

  // 3. Gossamer organic plasma tendrils with dark cobalt negative space between wisps.
  float irisNorm = clamp((rd - innerRimR * 0.84) / max(outerIrisR - innerRimR * 0.84, 0.001), 0.0, 1.0);
  float n1 = fbm(vec2(a * 7.2 + sin(time * 0.45) * 0.3, irisNorm * 4.8 - time * (0.35 + energy * 1.1)));
  float n2 = fbm(vec2(a * 19.0 - time * 0.22, rd * 13.0 - time * 0.55));
  float spokes = pow(0.5 + 0.5 * sin(a * 19.0 + n1 * 7.2 - time * 0.22), 3.4);
  float wispy = smoothstep(0.28, 0.86, n1) * (0.50 + 0.50 * n2);
  float irisMask = smoothstep(innerRimR * 0.82, innerRimR * 1.04, rd) * (1.0 - smoothstep(outerIrisR * 0.80, outerIrisR * 1.05, rd));
  float plasma = (spokes * 0.88 + wispy * 0.72) * irisMask * (0.62 + 0.48 * sin(irisNorm * 3.14159));
  col += mix(cobalt, coreCyan, smoothstep(0.24, 0.84, n1)) * plasma * (1.28 + voiceLevel * 1.05);
  col += glint * smoothstep(0.60, 1.06, plasma) * (0.48 + voiceLevel * 0.65);

  // 4. Razor-thin fractured optical rings (NO thick bright white donut!).
  float innerHair = exp(-abs(rd - innerRimR) * 58.0) * 0.42 + ringLine(rd - innerRimR, 0.0022) * 0.72;
  float outerBreak = smoothstep(-0.35, 0.35, sin(a * 4.0 + n1 * 2.2 - time * 0.2));
  float outerHair = exp(-abs(rd - outerIrisR) * 46.0) * 0.46 + ringLine(rd - outerIrisR, 0.0026) * (0.48 + 0.52 * outerBreak);
  float arcA = smoothstep(0.15, 0.72, sin(a * 3.0 + time * 0.42));
  float arcB = smoothstep(0.22, 0.80, cos(a * 5.0 - time * 0.32));
  float outerThin1 = ringLine(r - (outerIrisR * 1.15 + voiceLevel * 0.025), 0.0018) * (0.24 + 0.52 * arcA);
  float outerThin2 = ringLine(r - (outerIrisR * 1.46 + voiceLevel * 0.038), 0.0014) * (0.14 + 0.42 * arcB);
  float ticks = step(0.93, sin(a * 112.0 + time * 0.12)) * ringLine(r - (outerIrisR * 1.29), 0.0085);

  col += mix(coreCyan, glint, 0.32) * (innerHair + outerHair * 0.88) * (0.88 + energy * 0.62);
  col += coreCyan * (outerThin1 * 0.56 + outerThin2 * 0.38 + ticks * 0.32);

  // 5. Dense multi-layer concentric tilted dotted bokeh matrix rings (key signature from all 3 refs).
  float dots = 0.0;
  dots += dotRing(p, 0.50 * breath, 1.02,  0.11,  96.0, time,  0.09, 0.026, 0.90);
  dots += dotRing(p, 0.56 * breath, 1.06, -0.22, 112.0, time, -0.07, 0.042, 0.95);
  dots += dotRing(p, 0.63 * breath, 1.04,  0.34, 126.0, time,  0.055, 0.056, 1.02);
  dots += dotRing(p, 0.71 * breath, 1.12, -0.14, 140.0, time, -0.045, 0.072, 1.08);
  dots += dotRing(p, 0.80 * breath, 1.08,  0.25, 152.0, time,  0.032, 0.090, 1.15);
  dots += dotRing(p, 0.91 * breath, 1.15, -0.08, 166.0, time, -0.024, 0.112, 1.25);
  dots += dotRing(p, 1.04 * breath, 1.10,  0.19, 176.0, time,  0.018, 0.135, 1.35);
  dots += dotRing(p, 1.19 * breath, 1.17, -0.29, 184.0, time, -0.014, 0.16, 1.45);
  dots += dotRing(p, 1.36 * breath, 1.13,  0.08, 192.0, time,  0.011, 0.19, 1.55);

  // Subtle ambient out-of-focus deep cobalt bokeh speckles far outside the core.
  float outerScatter = fbm(vec2(a * 10.0 + time * 0.04, r * 6.5));
  vec2 sg = p * 22.0;
  vec2 sid = floor(sg);
  vec2 sf = fract(sg) - 0.5;
  float sDot = exp(-dot(sf, sf) * 20.0) * step(0.77, hash(sid + 17.3));
  float sRing = smoothstep(0.45, 0.72, r) * (1.0 - smoothstep(1.22, 1.92, r));
  col += mix(cobalt, coreCyan, 0.58) * (dots * 1.85 + sDot * sRing * outerScatter * 0.95) * (0.95 + energy * 0.85);
  col += glint * dots * 0.36 * (0.45 + energy);

  // 6. Expanding delicate audio-triggered shockwave ripples (never flash bright white).
  for (int i = 0; i < 4; i++) {
    float age = pulseAge[i];
    float st = pulseStrength[i];
    if (st <= 0.01 || age > 1.45) continue;
    float waveR = outerIrisR * 0.90 + age * 1.16;
    float waveDist = r - waveR + freqWave * 0.014 * st;
    float crest = ringLine(waveDist, 0.0028 + st * 0.0045) + exp(-abs(waveDist) * 44.0) * 0.24;
    float fade = smoothstep(0.0, 0.07, age) * (1.0 - smoothstep(0.42, 1.45, age));
    col += mix(cobalt, glint, 0.55) * crest * fade * st * 0.55;
  }

  // 7. Drifting dark-cyber telemetry HUD blocks & ultra-subtle scanlines.
  col += mix(cobalt, coreCyan, 0.42) * telemetryBlocks(p, time) * 0.92;
  col *= 0.94 + 0.06 * sin(vUv.y * resolution.y * 1.05);

  // 8. Pure black singularity void punched cleanly into center with crisp cobalt rim.
  float pupilEdge = smoothstep(pupilR * 0.76, pupilR * 1.18, r);
  col *= pupilEdge;
  col += mix(cobalt, glint, 0.52) * exp(-abs(r - pupilR * 1.04) * 155.0) * (0.48 + voiceLevel * 0.58);

  // Cinematic edge vignette keeps focus hypnotic and restful on the eyes.
  col *= 1.0 - smoothstep(1.05, 2.15, r) * 0.56;

  // Filmic shoulder tone-mapping eliminates blown-out white peaks — stays jewel-like sapphire/cyan.
  col = col / (1.0 + col * 0.68);
  col *= 0.96;

  float alpha = clamp(max(max(col.r, col.g), col.b) * 1.85 + (1.0 - pupilEdge) * 0.96, 0.0, 1.0);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), alpha);
}
`
