// Safe deterministic arithmetic (recursive descent, no eval/Function) and honest live-data guard.

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return 'That is undefined.'
  if (Math.abs(value) < 1e-12) return '0'
  const rounded = Number(value.toPrecision(12))
  return String(Object.is(rounded, -0) ? 0 : rounded)
}

function normalizeMathExpression(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/[?!.]+$/g, '')
    .replace(/^(?:(?:can|could|would) you )?(?:please )?(?:tell me |calculate |compute |evaluate |solve |what(?:'s|’s|s| is| equals)? )/i, '')
    .replace(/\s+equals?\??$/i, '')
    .replace(/[×xX](?=\s*[\d(])/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\bmultiplied by\b/gi, '*')
    .replace(/\bdivided by\b/gi, '/')
    .replace(/\b(?:plus|add)\b/gi, '+')
    .replace(/\b(?:minus|subtract)\b/gi, '-')
    .replace(/\btimes\b/gi, '*')
    .replace(/\bmod(?:ulo)?\b/gi, '%')
    .replace(/\b(?:to the power of|raised to(?: the power of)?)\b/gi, '^')
    .replace(/(\d+(?:\.\d+)?)\s*\bpercent of\b\s*(\d+(?:\.\d+)?)/gi, '($1 / 100) * $2')
    .replace(/(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)/gi, '($1 / 100) * $2')
    .replace(/(\d+(?:\.\d+)?)\s*\bsquared\b/gi, '($1 ^ 2)')
    .replace(/(\d+(?:\.\d+)?)\s*\bcubed\b/gi, '($1 ^ 3)')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned || cleaned.length > 80) return null
  if (!/^[\d+\-*/%^().\s]+$/.test(cleaned)) return null
  if (!/\d/.test(cleaned) || !/[+\-*/%^]/.test(cleaned)) return null
  return cleaned
}

function evalArithmetic(expr: string): number | null {
  const tokens = expr.match(/\d+(?:\.\d+)?|[+\-*/%^()]/g)
  if (!tokens || tokens.join('') !== expr.replace(/\s+/g, '')) return null
  let pos = 0
  let depth = 0

  const peek = () => tokens[pos]
  const consume = () => tokens[pos++]

  function parseExpression(): number | null {
    let left = parseTerm()
    if (left === null) return null
    while (peek() === '+' || peek() === '-') {
      const op = consume()
      const right = parseTerm()
      if (right === null) return null
      left = op === '+' ? left + right : left - right
    }
    return left
  }

  function parseTerm(): number | null {
    let left = parsePower()
    if (left === null) return null
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = consume()
      const right = parsePower()
      if (right === null) return null
      if ((op === '/' || op === '%') && right === 0) return NaN
      left = op === '*' ? left * right : op === '/' ? left / right : left % right
    }
    return left
  }

  function parsePower(): number | null {
    const base = parseUnary()
    if (base === null) return null
    if (peek() === '^') {
      consume()
      const exponent = parsePower()
      if (exponent === null || Math.abs(exponent) > 20) return null
      return Math.pow(base, exponent)
    }
    return base
  }

  function parseUnary(): number | null {
    if (peek() === '+') {
      consume()
      return parseUnary()
    }
    if (peek() === '-') {
      consume()
      const value = parseUnary()
      return value === null ? null : -value
    }
    return parsePrimary()
  }

  function parsePrimary(): number | null {
    const token = peek()
    if (token === undefined) return null
    if (token === '(') {
      if (++depth > 12) return null
      consume()
      const inner = parseExpression()
      depth--
      if (inner === null || consume() !== ')') return null
      return inner
    }
    if (/^\d+(?:\.\d+)?$/.test(token)) {
      consume()
      const num = Number(token)
      return Number.isFinite(num) ? num : null
    }
    return null
  }

  const result = parseExpression()
  if (result === null || pos !== tokens.length) return null
  if (Number.isNaN(result)) return NaN
  return Math.abs(result) > 1e15 ? null : result
}

export function safeMathReply(raw: string): string | null {
  const sqrtMatch = raw
    .trim()
    .replace(/[?!.]+$/g, '')
    .match(/^(?:what(?:'s|’s|s| is) )?(?:the )?square root of (\d+(?:\.\d+)?)$/i)
  if (sqrtMatch) {
    const value = Number(sqrtMatch[1])
    return Number.isFinite(value) && value >= 0
      ? `The square root of ${sqrtMatch[1]} is ${formatNumber(Math.sqrt(value))}.`
      : null
  }
  const expr = normalizeMathExpression(raw)
  if (!expr) return null
  const value = evalArithmetic(expr)
  if (value === null) return null
  if (Number.isNaN(value)) return 'Division by zero is undefined.'
  return `${expr} equals ${formatNumber(value)}.`
}

const realtimePattern =
  /\b(?:current weather|weather (?:today|now|right now|tomorrow|forecast|outside|in )|temperature (?:today|now|right now|outside|in )|(?:latest|breaking|today(?: s|s)?) news|stock price|share price|crypto price|bitcoin price|ethereum price|exchange rate|live score|score (?:right now|today)|who won (?:today|yesterday|last night|the match|the game)|traffic (?:now|right now|today)|flight status|trending (?:now|today))\b/

export function unsupportedRealtimeReply(words: string): string | null {
  if (!realtimePattern.test(words)) return null
  // Do not intercept explicit search commands.
  if (/^(?:search|google|open|launch|go to)\b/.test(words)) return null
  return "I don't have access to live internet data for that right now. You can ask me to search Google for it instead."
}
