const UNIT_TOKEN_RE = /^(?:[a-zA-ZµμΩ°%]+(?:[/*·^]-?[a-zA-Z0-9]+)*|[kKmMuUnNpPgG]?(?:ohm|ohms|Ω|V|A|W|F|H|Hz|s|ms|us|ns|m|cm|mm|km|kg|g|N|J|C|T|Pa|kPa|MPa|dB|deg|rad|kW|MW|mW|mA|uA|kV|mV|uV|kOhm|MOhm|uF|nF|pF|mF|mH|uH|nH|dB\/dec|N\*m|N·m|m\/s\^2|m\/s2|V\/s|A\/s|ohm-m))\b/

const PHYSICAL_VAR_RE = /\b(R(?:_[a-zA-Z0-9]+)?|C(?:_[a-zA-Z0-9]+)?|L(?:_[a-zA-Z0-9]+)?|V(?:_[a-zA-Z0-9]+)?|I(?:_[a-zA-Z0-9]+)?|P(?:_[a-zA-Z0-9]+)?|f(?:_[a-zA-Z0-9]+)?|m(?:_[a-zA-Z0-9]+)?|tau)\s*=\s*(-?\d+(?:\.\d+)?)(?!\s*(?:e[+-]?\d+|×|\*|\/|\^))/g

const DANGLING_END_RE = /(?:\.{3}|…|[=+\-*\/^(,;:]|\b(?:equals|equal|is|are|was|were|and|or|but|with|where|given|of|to|the|an|if|then|than|from|into|plus|minus|times|over|per))\s*$/i

const DANGLING_LOWER_A_RE = /\ba\s*$/

const MATH_CONTEXT_RE = /[=+\-*\/^()]|\b(?:f|g|h)\s*\([a-z]\)|derivative|integral|equation|formula|solve/i

const DIAGRAM_PLACEHOLDER_RE = /\[[^\]]*(?:diagram|schematic|figure|graph|plot|cropped|no readable|unreadable|image|chart)[^\]]*\]/i

const PROBLEM_CUE_RE = /[=+\-*\/^]|\b(?:find|calculate|derive|solve|determine|compute|slope|gain|reaction|acceleration|output|transfer|cut-?off|corner|cropped|missing|uncertain)\b/i

const TOPOLOGY_CONTEXT_RE = /\b(?:series|parallel|shunt|grounded|ground|feedback|inverting terminal|non-?inverting|connected to|from support|placed \d|at x\s*=|distance \d|across|in series|in parallel)\b/i

const MOTION_CONTEXT_RE = /\b(?:sliding down|moving down|sliding up|moving up|going down|going up|at rest|stationary|static|frictionless|smooth incline|no friction|down the incline|up the incline)\b/i

const AXIS_SCALE_RE = /\b(?:x-?axis|y-?axis|frequency scale|pole at|\d+(?:\.\d+)?\s*(?:Hz|kHz|MHz|rad\/s))\b/i

const GATE_TYPE_RE = /\b(?:AND|OR|NAND|NOR|XOR|XNOR|NOT|inverter)\b/

const GATE_BUBBLE_RESOLVED_RE = /\b(?:no (?:inversion )?bubble|without (?:an? )?(?:inversion )?bubble|has (?:an? )?(?:inversion )?bubble|with (?:an? )?(?:inversion )?bubble|confirmed (?:OR|NOR|AND|NAND))\b/i

function addUnique(out: string[], message: string): void {
  if (!out.includes(message)) out.push(message)
}

function hasMissingPhysicalUnit(source: string): string[] {
  const missing: string[] = []
  PHYSICAL_VAR_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = PHYSICAL_VAR_RE.exec(source)) !== null) {
    const symbol = match[1]
    const value = match[2]
    const after = source.slice(match.index + match[0].length)
    // Skip trailing comma/semicolon/period/EOL/closing paren after verifying no unit follows
    const trimmedAfter = after.replace(/^\s+/, '')
    if (trimmedAfter.length > 0 && UNIT_TOKEN_RE.test(trimmedAfter)) continue
    // Allow dimensionless normalized ratios or plain single-letter loop/index markers only when not electrical/mechanical standard tokens
    if (/^[mP]$/.test(symbol) && value === '0') continue
    if (/[=,]/.test(trimmedAfter.slice(0, 1)) || trimmedAfter.length === 0 || /^[\s).;!?]/.test(after)) {
      // Distinguish e.g. "R_L = 150" (unitless) from "V = 5 V" (has unit) or "R_th = 150 O" (caught by O glyph rule)
      if (!/^\s*O\b/.test(after)) {
        missing.push(`${symbol} = ${value}`)
      }
    }
  }
  return missing
}

function checkOcrSigns(text: string, out: string[]): void {
  // Em-dash or en-dash inside a mathematical expression (ignore prose placeholders inside [...])
  const withoutPlaceholders = text.replace(/\[[^\]]*\]/g, ' ')
  if (MATH_CONTEXT_RE.test(withoutPlaceholders) && /(?:(?:\d|\b[a-zA-Z]\b|[)\]])\s*[—–]\s*(?:\d|\b[a-zA-Z]\b|[(\[])|[=+\-*\/(]\s*[—–]\s*[\da-zA-Z])/.test(withoutPlaceholders)) {
    addUnique(out, 'Verify whether the dash (— or –) in the expression should be a minus sign (−).')
  }
  // Positive exponential in a step/decay/charging pattern like (1 - e^(t/tau)) or e^(+t/RC)
  if (/(?:1\s*[-−—–]\s*e\s*\^\s*\(\s*\+?\s*t\s*\/|e\s*\^\s*\(\s*\+\s*t\s*\/|\bexp\s*\(\s*\+?\s*t\s*\/\s*(?:tau|RC|T)\b)/i.test(text)) {
    addUnique(out, 'The exponential term has no minus sign — should the exponent be negative (e^(−t/…))?')
  }
  // Double/extra gap immediately after "=" before a number may indicate a dropped unary minus sign from OCR
  if (/=\s{2,}\d/.test(withoutPlaceholders)) {
    addUnique(out, 'There is an extra gap after "=" before the value — verify whether a minus sign (−) was dropped.')
  }
}

function checkSimilarGlyphs(text: string, context: string, out: string[]): void {
  // Capital O confused with digit 0 in V0 / VO
  if (/\bV\s*O\b/.test(text) && MATH_CONTEXT_RE.test(text)) {
    addUnique(out, 'Did the source mean initial voltage V₀ (zero) instead of the letter O in "VO"?')
  }
  // Digit 0 confused with theta inside trig functions
  if (/\b(?:sin|cos|tan|cot|sec|csc)\s*\(\s*0\s*\)/i.test(text)) {
    addUnique(out, 'The trig function shows (0) — should that be an angle symbol such as sin(θ) or cos(θ)?')
  }
  // Capital O confused with Greek Omega unit after a number
  const ohmMatch = /\b(\d+(?:\.\d+)?)\s*O\b(?!\s*[a-zA-Z])/.exec(text)
  if (ohmMatch) {
    addUnique(out, `Confirm whether "${ohmMatch[1]} O" means ${ohmMatch[1]} Ω (ohms) rather than the letter O.`)
  }
  // Digit 1 confused with inductance L in reactance formula
  if (/(?:2\s*\*?\s*(?:pi|π)\s*\*?\s*f\s*\*?\s*1\b|X_?[lL]\s*=[^,\n]*\*\s*1\b|\b[ωw]\s*\*?\s*1\b)/i.test(text)) {
    addUnique(out, 'The reactance formula ends with "1" — should that symbol be inductance L?')
  }
  // Digit 1 confused with current I in Ohm's law
  if (/\b[Vv]\s*=\s*1\s*\*\s*[Rr]\b/.test(text)) {
    addUnique(out, 'Check whether "1" in "V = 1 * R" should be current I.')
  }
  // Letter p confused with resistivity rho in R = p * L / A
  if (/\b[Rr]\s*=\s*p\s*(?:\*|·)?\s*[Ll]\s*\/\s*[Aa]\b/.test(text)) {
    addUnique(out, 'Confirm whether "p" means resistivity ρ (ohm-m) rather than power P or pressure.')
  }
  // ASCII 'u' prefix for micro symbol in SI electrical units when context has not confirmed micro/mu
  const microMatch = /\b\d+(?:\.\d+)?\s*(u(?:F|H|A|V|W|s|m|C|ohm))\b/.exec(text)
  if (microMatch && !/(?:μ|µ|\bmicro\b|10\s*\^\s*-6|e-6)/i.test(`${text} ${context}`)) {
    addUnique(out, `Confirm "${microMatch[1]}" uses the micro prefix (μ, 10⁻⁶).`)
  }
}

function checkLostSuperscripts(text: string, out: string[]): void {
  if (!MATH_CONTEXT_RE.test(text)) return
  // Variable followed immediately by digit exponent in polynomial/equation form, e.g. "3x2", "x2 + y2"
  const flatVarExp = /\b(?:\d+)?([xyzntXYZ])\s*([2-9])\b/.exec(text)
  if (flatVarExp && !/[_a-zA-Z]/.test(text.charAt(flatVarExp.index + flatVarExp[0].length))) {
    // Avoid catching simple labels like "T2" / "M1" / "X1" unless paired with an algebraic operator or lowercase variable
    const token = flatVarExp[0]
    if (/[xyznt]/.test(flatVarExp[1]) || /[+\-^]/.test(text)) {
      addUnique(out, `Did "${token}" lose a superscript exponent (for example ${token.slice(0, -1)}^${flatVarExp[2]})?`)
    }
  }
  // Flattened area/volume unit such as mm2, cm2, m3 without ^ or superscript
  const flatUnit = /\b\d+(?:\.\d+)?\s*(mm|cm|km|m|in|ft)([23])\b/.exec(text)
  if (flatUnit) {
    addUnique(out, `Verify whether "${flatUnit[1]}${flatUnit[2]}" should be ${flatUnit[1]}^${flatUnit[2]}.`)
  }
}

function checkUnits(text: string, context: string, out: string[]): void {
  const combinedMissing = [...hasMissingPhysicalUnit(text), ...hasMissingPhysicalUnit(context)]
  const seen = new Set<string>()
  for (const item of combinedMissing) {
    if (seen.has(item)) continue
    seen.add(item)
    const symbol = item.split('=')[0].trim()
    // Skip if context explicitly supplies a unit for the same symbol
    const resolvedRe = new RegExp(`\\b${symbol}\\s*=\\s*-?\\d+(?:\\.\\d+)?\\s*(?:ohm|ohms|Ω|V|A|W|F|H|Hz|s|ms|uF|mA|kOhm|kg|N)\\b`, 'i')
    if (resolvedRe.test(text) || resolvedRe.test(context)) continue
    addUnique(out, `What unit applies to "${item}"?`)
  }
}

function checkDiagramDetails(text: string, context: string, out: string[]): void {
  const combined = `${text} ${context}`
  // Explicit placeholder or unreadable crop
  if (DIAGRAM_PLACEHOLDER_RE.test(text) && (!TOPOLOGY_CONTEXT_RE.test(context) || /\b(?:must describe|unclear|unreadable|not visible)\b/i.test(context))) {
    addUnique(out, 'No readable labels were captured from the diagram. Describe the components, labels, and how they are connected.')
    return
  }
  if (!PROBLEM_CUE_RE.test(text) && !/\b(?:cropped|missing|uncertain)\b/i.test(combined)) return

  // Plot/Bode curve missing axis or corner frequency
  if (/\b(?:bode|dB\/dec|magnitude plot|phase plot|frequency plot)\b/i.test(text) && !AXIS_SCALE_RE.test(combined)) {
    addUnique(out, 'The plot is missing an axis scale or corner frequency — please share the x-axis range or zoom out.')
  }
  if (/\b(?:corner|cut-?off)\s+frequency\s+(?:is\s+)?(?:cropped|missing|cut off|hidden)\b/i.test(combined) && !/\b\d+(?:\.\d+)?\s*(?:Hz|kHz|MHz|rad\/s)\b/i.test(combined)) {
    addUnique(out, 'The plot is missing an axis scale or corner frequency — please share the x-axis range or zoom out.')
  }
  // Inclined plane / free-body problem missing motion direction for friction
  if (/\b(?:incline|inclined plane|free-body|fbd)\b/i.test(text) && !MOTION_CONTEXT_RE.test(combined)) {
    addUnique(out, 'Which way is the object moving (sliding down, moving up, at rest, or frictionless)?')
  }
  // Beam / support reaction missing load position
  if (/\b(?:reaction at support|simply supported|beam)\b/i.test(text) && !/\b\d+(?:\.\d+)?\s*(?:mm|cm|m|ft|in)\s+from\b/i.test(combined)) {
    addUnique(out, 'Where is the load located along the beam (distance from each support)?')
  }
  // Circuit/op-amp diagram asking for gain or transfer function without topology description
  if (/\b(?:op-?amp|circuit|schematic|diagram)\b/i.test(combined) && /\b(?:gain|transfer function|v_?out\s*\/\s*v_?in|cut-?off)\b/i.test(text) && !TOPOLOGY_CONTEXT_RE.test(combined)) {
    addUnique(out, 'Describe how the components and terminals are connected before I derive the gain or transfer function.')
  }
  // Logic gate missing inversion bubble / gate identity
  if ((/->\s*gate\b/i.test(text) || /\blogic gate\b/i.test(combined)) && (!GATE_TYPE_RE.test(combined) || (/\bbubble\b/i.test(combined) && /\b(?:uncertain|unclear|tiny|missing|possible)\b/i.test(combined) && !GATE_BUBBLE_RESOLVED_RE.test(context)))) {
    addUnique(out, 'Is there an inversion bubble at the gate output (e.g., NOR/NAND) or not (OR/AND)?')
  }
}

function checkPartialSelection(text: string, context: string, out: string[]): void {
  const trimmed = text.trim()
  if (!trimmed) {
    addUnique(out, 'No text was captured. Select a clearer region or describe the problem.')
    return
  }
  const startsEllipsis = /^(?:\.{3}|…)/.test(trimmed)
  const endsDangling = DANGLING_END_RE.test(trimmed) || DANGLING_LOWER_A_RE.test(trimmed)
  if (startsEllipsis || endsDangling) {
    addUnique(out, 'The selection appears incomplete or cut off — include the rest of the line or specify what to explain.')
    return
  }
  // Bare symbolic formula with no digits and no disambiguating slide/branch/assumption context
  const looksLikeBareFormula = /^[a-zA-Z_][a-zA-Z0-9_()]*\s*=\s*[a-zA-Z0-9_()\s+\-*\/^·.]+$/.test(trimmed) && !/\d/.test(trimmed)
  const contextHasAnchor = /\b(?:slide|branch|problem|example|given|assume|constant|with|where|\d+)\b/i.test(context)
  const multipleSources = /\b(?:ambiguous|appears in both|which branch|which slide)\b/i.test(context)
  if (looksLikeBareFormula && (!contextHasAnchor || multipleSources) && !out.length) {
    addUnique(out, `Which slide, branch, or set of values should I apply to "${trimmed}"?`)
  }
}

export function studyWarnings(text: string, context = ''): string[] {
  const source = String(text ?? '')
  const extra = String(context ?? '')
  const warnings: string[] = []

  checkOcrSigns(source, warnings)
  checkSimilarGlyphs(source, extra, warnings)
  checkLostSuperscripts(source, warnings)
  checkUnits(source, extra, warnings)
  checkDiagramDetails(source, extra, warnings)
  checkPartialSelection(source, extra, warnings)

  return warnings
}
