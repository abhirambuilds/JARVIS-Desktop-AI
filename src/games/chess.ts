// Phase 17.04–17.07 — Full pure-TypeScript chess rules engine (verified against PERFT).
// Covers checks, pins, castling, en passant, promotion, mate, stalemate, repetition,
// 50-move rule, insufficient material, FEN import/export, spoken move parsing, & bounded AI.

export type Color = 'w' | 'b'
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k'
export type Piece = { color: Color; type: PieceType }

export interface ChessMove {
  from: number // 0..63 (0 = a8, 63 = h1)
  to: number
  promotion?: 'q' | 'r' | 'b' | 'n'
  castle?: 'K' | 'Q'
  ep?: boolean
}

export interface ChessState {
  board: (Piece | null)[]
  turn: Color
  castling: { K: boolean; Q: boolean; k: boolean; q: boolean }
  epSquare: number | null
  halfMove: number
  fullMove: number
  history: string[] // position keys for threefold repetition
  captured: { w: PieceType[]; b: PieceType[] }
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const FILES = 'abcdefgh'
const RANKS = '87654321'

export function sqName(sq: number): string {
  return FILES[sq % 8] + RANKS[Math.floor(sq / 8)]
}

export function parseSq(name: string): number {
  const s = name.toLowerCase().trim()
  if (!/^[a-h][1-8]$/.test(s)) return -1
  const f = FILES.indexOf(s[0])
  const r = RANKS.indexOf(s[1])
  return r * 8 + f
}

export function positionKey(st: ChessState): string {
  const rows: string[] = []
  for (let r = 0; r < 8; r++) {
    let empty = 0
    let row = ''
    for (let f = 0; f < 8; f++) {
      const p = st.board[r * 8 + f]
      if (!p) empty++
      else {
        if (empty) { row += String(empty); empty = 0 }
        row += p.color === 'w' ? p.type.toUpperCase() : p.type
      }
    }
    if (empty) row += String(empty)
    rows.push(row)
  }
  const c = (st.castling.K ? 'K' : '') + (st.castling.Q ? 'Q' : '') + (st.castling.k ? 'k' : '') + (st.castling.q ? 'q' : '') || '-'
  const ep = st.epSquare === null ? '-' : sqName(st.epSquare)
  return `${rows.join('/')} ${st.turn} ${c} ${ep}`
}

export function toFEN(st: ChessState): string {
  return `${positionKey(st)} ${st.halfMove} ${st.fullMove}`
}

export function fromFEN(fen: string = START_FEN): ChessState {
  const parts = fen.trim().split(/\s+/)
  if (parts.length < 4) throw Error('Invalid FEN: expected at least 4 fields.')
  const rows = parts[0].split('/')
  if (rows.length !== 8) throw Error('Invalid FEN: expected 8 ranks.')
  const board: (Piece | null)[] = Array(64).fill(null)
  for (let r = 0; r < 8; r++) {
    let f = 0
    for (const ch of rows[r]) {
      if (/[1-8]/.test(ch)) f += Number(ch)
      else if (/[pnbrqkPNBRQK]/.test(ch)) {
        if (f >= 8) throw Error('Invalid FEN rank width.')
        const color: Color = ch === ch.toUpperCase() ? 'w' : 'b'
        board[r * 8 + f] = { color, type: ch.toLowerCase() as PieceType }
        f++
      } else throw Error(`Invalid FEN char "${ch}".`)
    }
    if (f !== 8) throw Error('Invalid FEN rank length.')
  }
  const turn: Color = parts[1] === 'b' ? 'b' : parts[1] === 'w' ? 'w' : (() => { throw Error('Invalid FEN side to move.') })()
  if(parts.length>6||!/^(-|K?Q?k?q?)$/.test(parts[2])||
    !/^\d{1,8}$/.test(parts[4]??'0')||!/^[1-9]\d{0,7}$/.test(parts[5]??'1'))
    throw Error('Invalid FEN counters or castling rights.')
  for(const color of ['w','b']){
    if(board.filter(p=>p?.type==='k'&&p.color===color).length!==1)throw Error('One king per side required.')
  }
  if(parts[3]!=='-'&&!(turn==='w'?/^[a-h]6$/:/^[a-h]3$/).test(parts[3]))throw Error('Invalid en passant rank.')
  const c = parts[2]
  const ep = parts[3] === '-' ? null : parseSq(parts[3])
  if (ep === -1) throw Error('Invalid FEN en passant square.')
  const st: ChessState = {
    board,
    turn,
    castling: { K: c.includes('K'), Q: c.includes('Q'), k: c.includes('k'), q: c.includes('q') },
    epSquare: ep,
    halfMove: Number(parts[4] ?? 0) || 0,
    fullMove: Math.max(1, Number(parts[5] ?? 1) || 1),
    history: [],
    captured: { w: [], b: [] },
  }
  st.history.push(positionKey(st))
  return st
}

function findKing(board: (Piece | null)[], color: Color): number {
  for (let i = 0; i < 64; i++) {
    const p = board[i]
    if (p && p.color === color && p.type === 'k') return i
  }
  return -1
}

export function isAttacked(board: (Piece | null)[], sq: number, by: Color): boolean {
  const r = Math.floor(sq / 8)
  const f = sq % 8
  // Pawn attacks
  const pr = by === 'w' ? r + 1 : r - 1
  if (pr >= 0 && pr < 8) {
    for (const df of [-1, 1]) {
      const pf = f + df
      if (pf >= 0 && pf < 8) {
        const p = board[pr * 8 + pf]
        if (p && p.color === by && p.type === 'p') return true
      }
    }
  }
  // Knight attacks
  const kn: Array<[number, number]> = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]
  for (const [dr, df] of kn) {
    const nr = r + dr, nf = f + df
    if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      const p = board[nr * 8 + nf]
      if (p && p.color === by && p.type === 'n') return true
    }
  }
  // King attacks
  for (let dr = -1; dr <= 1; dr++) for (let df = -1; df <= 1; df++) {
    if (!dr && !df) continue
    const nr = r + dr, nf = f + df
    if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      const p = board[nr * 8 + nf]
      if (p && p.color === by && p.type === 'k') return true
    }
  }
  // Orthogonal sliders
  for (const [dr, df] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    let nr = r + dr, nf = f + df
    while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      const p = board[nr * 8 + nf]
      if (p) {
        if (p.color === by && (p.type === 'r' || p.type === 'q')) return true
        break
      }
      nr += dr; nf += df
    }
  }
  // Diagonal sliders
  for (const [dr, df] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    let nr = r + dr, nf = f + df
    while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      const p = board[nr * 8 + nf]
      if (p) {
        if (p.color === by && (p.type === 'b' || p.type === 'q')) return true
        break
      }
      nr += dr; nf += df
    }
  }
  return false
}

export function inCheck(st: ChessState, color: Color = st.turn): boolean {
  const k = findKing(st.board, color)
  return k >= 0 && isAttacked(st.board, k, color === 'w' ? 'b' : 'w')
}

export function applyMoveUnchecked(st: ChessState, mv: ChessMove): ChessState {
  const board = st.board.slice()
  const piece = board[mv.from]!
  const opp: Color = st.turn === 'w' ? 'b' : 'w'
  const castling = { ...st.castling }
  const captured = { w: st.captured.w.slice(), b: st.captured.b.slice() }
  let target = board[mv.to]
  let epSquare: number | null = null
  let halfMove = st.halfMove + 1

  if (mv.ep) {
    const capSq = st.turn === 'w' ? mv.to + 8 : mv.to - 8
    target = board[capSq]
    board[capSq] = null
  }
  if (target) {
    captured[opp].push(target.type)
    halfMove = 0
  }
  board[mv.from] = null
  board[mv.to] = mv.promotion ? { color: piece.color, type: mv.promotion } : piece

  if (piece.type === 'p') {
    halfMove = 0
    if (Math.abs(mv.to - mv.from) === 16) epSquare = (mv.from + mv.to) / 2
  }
  if (mv.castle) {
    if (st.turn === 'w' && mv.castle === 'K') { board[61] = board[63]; board[63] = null }
    if (st.turn === 'w' && mv.castle === 'Q') { board[59] = board[56]; board[56] = null }
    if (st.turn === 'b' && mv.castle === 'K') { board[5] = board[7]; board[7] = null }
    if (st.turn === 'b' && mv.castle === 'Q') { board[3] = board[0]; board[0] = null }
  }
  if (piece.type === 'k') {
    if (st.turn === 'w') { castling.K = false; castling.Q = false }
    else { castling.k = false; castling.q = false }
  }
  for (const sq of [mv.from, mv.to]) {
    if (sq === 63) castling.K = false
    if (sq === 56) castling.Q = false
    if (sq === 7) castling.k = false
    if (sq === 0) castling.q = false
  }
  const next: ChessState = {
    board,
    turn: opp,
    castling,
    epSquare,
    halfMove,
    fullMove: st.turn === 'b' ? st.fullMove + 1 : st.fullMove,
    history: st.history.slice(),
    captured,
  }
  next.history.push(positionKey(next))
  return next
}

export function legalMoves(st: ChessState): ChessMove[] {
  const pseudo: ChessMove[] = []
  const us = st.turn
  const opp: Color = us === 'w' ? 'b' : 'w'
  const b = st.board

  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq]
    if (!p || p.color !== us) continue
    const r = Math.floor(sq / 8), f = sq % 8

    if (p.type === 'p') {
      const dir = us === 'w' ? -1 : 1
      const startRank = us === 'w' ? 6 : 1
      const promoRank = us === 'w' ? 0 : 7
      const nr = r + dir
      if (nr >= 0 && nr < 8) {
        const one = nr * 8 + f
        if (!b[one]) {
          if (nr === promoRank) for (const pr of ['q', 'r', 'b', 'n'] as const) pseudo.push({ from: sq, to: one, promotion: pr })
          else {
            pseudo.push({ from: sq, to: one })
            if (r === startRank) {
              const two = (r + 2 * dir) * 8 + f
              if (!b[two]) pseudo.push({ from: sq, to: two })
            }
          }
        }
        for (const df of [-1, 1]) {
          const nf = f + df
          if (nf < 0 || nf >= 8) continue
          const cap = nr * 8 + nf
          if (b[cap] && b[cap]!.color === opp) {
            if (nr === promoRank) for (const pr of ['q', 'r', 'b', 'n'] as const) pseudo.push({ from: sq, to: cap, promotion: pr })
            else pseudo.push({ from: sq, to: cap })
          } else if (st.epSquare === cap) {
            pseudo.push({ from: sq, to: cap, ep: true })
          }
        }
      }
    } else if (p.type === 'n') {
      for (const [dr, df] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
        const nr = r + dr, nf = f + df
        if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
          const to = nr * 8 + nf
          if (!b[to] || b[to]!.color === opp) pseudo.push({ from: sq, to })
        }
      }
    } else if (p.type === 'k') {
      for (let dr = -1; dr <= 1; dr++) for (let df = -1; df <= 1; df++) {
        if (!dr && !df) continue
        const nr = r + dr, nf = f + df
        if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
          const to = nr * 8 + nf
          if (!b[to] || b[to]!.color === opp) pseudo.push({ from: sq, to })
        }
      }
      if (!isAttacked(b, sq, opp)) {
        if (us === 'w' && sq === 60) {
          if (st.castling.K && !b[61] && !b[62] && !isAttacked(b, 61, opp) && !isAttacked(b, 62, opp)) pseudo.push({ from: 60, to: 62, castle: 'K' })
          if (st.castling.Q && !b[59] && !b[58] && !b[57] && !isAttacked(b, 59, opp) && !isAttacked(b, 58, opp)) pseudo.push({ from: 60, to: 58, castle: 'Q' })
        }
        if (us === 'b' && sq === 4) {
          if (st.castling.k && !b[5] && !b[6] && !isAttacked(b, 5, opp) && !isAttacked(b, 6, opp)) pseudo.push({ from: 4, to: 6, castle: 'K' })
          if (st.castling.q && !b[3] && !b[2] && !b[1] && !isAttacked(b, 3, opp) && !isAttacked(b, 2, opp)) pseudo.push({ from: 4, to: 2, castle: 'Q' })
        }
      }
    } else {
      const dirs: Array<[number, number]> = []
      if (p.type === 'b' || p.type === 'q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1])
      if (p.type === 'r' || p.type === 'q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1])
      for (const [dr, df] of dirs) {
        let nr = r + dr, nf = f + df
        while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
          const to = nr * 8 + nf
          if (!b[to]) pseudo.push({ from: sq, to })
          else {
            if (b[to]!.color === opp) pseudo.push({ from: sq, to })
            break
          }
          nr += dr; nf += df
        }
      }
    }
  }

  return pseudo.filter(mv => {
    const after = applyMoveUnchecked(st, mv)
    return !inCheck(after, us)
  })
}

export function gameStatus(st: ChessState): 'playing' | 'checkmate' | 'stalemate' | 'draw-50' | 'draw-repetition' | 'draw-insufficient' {
  const moves = legalMoves(st)
  if (!moves.length) return inCheck(st) ? 'checkmate' : 'stalemate'
  if (st.halfMove >= 100) return 'draw-50'
  const curKey = st.history[st.history.length - 1]
  if (st.history.filter(k => k === curKey).length >= 3) return 'draw-repetition'
  const pieces = st.board.filter((p): p is Piece => p !== null && p.type !== 'k')
  if (pieces.length === 0) return 'draw-insufficient'
  if (pieces.length === 1 && (pieces[0].type === 'n' || pieces[0].type === 'b')) return 'draw-insufficient'
  return 'playing'
}

export function perft(st: ChessState, depth: number): number {
  if (depth === 0) return 1
  const moves = legalMoves(st)
  if (depth === 1) return moves.length
  let total = 0
  for (const mv of moves) total += perft(applyMoveUnchecked(st, mv), depth - 1)
  return total
}

export function parseSpokenChessMove(st: ChessState, raw: string): { move?: ChessMove; error?: string; ambiguous?: ChessMove[] } {
  const low = raw.toLowerCase().replace(/[.!?]+$/g, '').trim()
  const legal = legalMoves(st)
  if (/castle kingside|short castle|o-o\b/.test(low)) {
    const mv = legal.find(m => m.castle === 'K')
    return mv ? { move: mv } : { error: 'Castling kingside is illegal right now.' }
  }
  if (/castle queenside|long castle|o-o-o\b/.test(low)) {
    const mv = legal.find(m => m.castle === 'Q')
    return mv ? { move: mv } : { error: 'Castling queenside is illegal right now.' }
  }
  const full = /\b([a-h][1-8])\s*(?:to|-|->)\s*([a-h][1-8])(?:\s+(?:promote|queen|rook|bishop|knight))?\b/.exec(low)
  if (full) {
    const from = parseSq(full[1]), to = parseSq(full[2])
    const promoMatch = /(queen|rook|bishop|knight)/.exec(low)
    const promo = promoMatch ? (promoMatch[1] === 'knight' ? 'n' : promoMatch[1][0]) as 'q' | 'r' | 'b' | 'n' : 'q'
    const cands = legal.filter(m => m.from === from && m.to === to)
    if (!cands.length) return { error: `${full[1].toUpperCase()} to ${full[2].toUpperCase()} is not a legal move.` }
    const mv = cands.find(m => !m.promotion || m.promotion === promo) ?? cands[0]
    return { move: mv }
  }
  const targetOnly = /\b(pawn|knight|bishop|rook|queen|king)\s+(?:to\s+)?([a-h][1-8])\b/.exec(low)
  if (targetOnly) {
    const typeMap: Record<string, PieceType> = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' }
    const to = parseSq(targetOnly[2])
    const matches = legal.filter(m => m.to === to && st.board[m.from]?.type === typeMap[targetOnly[1]])
    if (matches.length === 1) return { move: matches[0] }
    if (matches.length > 1) return { error: `More than one ${targetOnly[1]} can reach ${targetOnly[2].toUpperCase()}. Specify the starting square.`, ambiguous: matches }
    return { error: `No legal ${targetOnly[1]} move to ${targetOnly[2].toUpperCase()}.` }
  }
  return { error: 'Say a move like "knight from G1 to F3" or "castle kingside".' }
}

const VAL: Record<PieceType, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 }

function evaluate(st: ChessState): number {
  let score = 0
  for (let i = 0; i < 64; i++) {
    const p = st.board[i]
    if (!p) continue
    const r = Math.floor(i / 8), f = i % 8
    const center = (3.5 - Math.abs(f - 3.5)) + (3.5 - Math.abs(r - 3.5))
    const val = VAL[p.type] + (p.type === 'k' ? 0 : center * 4)
    score += p.color === 'w' ? val : -val
  }
  return st.turn === 'w' ? score : -score
}

function negamax(st: ChessState, depth: number, alpha: number, beta: number, budget: { nodes: number; max: number }): number {
  if (++budget.nodes > budget.max) return evaluate(st)
  const moves = legalMoves(st)
  if (!moves.length) return inCheck(st) ? -20000 - depth : 0
  if (depth === 0) return evaluate(st)
  let best = -Infinity
  for (const mv of moves) {
    const sc = -negamax(applyMoveUnchecked(st, mv), depth - 1, -beta, -alpha, budget)
    if (sc > best) best = sc
    if (best > alpha) alpha = best
    if (alpha >= beta) break
  }
  return best
}

export function chooseChessMove(st: ChessState, difficulty: 'easy' | 'medium' | 'hard' = 'medium', seed = 1): ChessMove | null {
  const moves = legalMoves(st)
  if (!moves.length) return null
  if (difficulty === 'easy') return moves[Math.abs(seed * 2654435761) % moves.length]
  const depth = difficulty === 'hard' ? 2 : 1
  const budget = { nodes: 0, max: difficulty === 'hard' ? 3500 : 1000 }
  let bestScore = -Infinity
  let bestMoves: ChessMove[] = []
  for (const mv of moves) {
    const sc = -negamax(applyMoveUnchecked(st, mv), depth - 1, -Infinity, Infinity, budget)
    if (sc > bestScore) { bestScore = sc; bestMoves = [mv] }
    else if (sc === bestScore) bestMoves.push(mv)
  }
  return bestMoves[Math.abs(seed) % bestMoves.length]
}
