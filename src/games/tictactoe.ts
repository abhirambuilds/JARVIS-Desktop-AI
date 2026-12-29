// Phase 17.02 — Deterministic Tic-Tac-Toe rules & seeded minimax opponent.

export type TTTMark = 'X' | 'O'
export type TTTCell = TTTMark | null
export type Difficulty = 'easy' | 'medium' | 'hard'

export const TTT_LINES: number[][] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
]

export function emptyTTT(): TTTCell[] { return Array(9).fill(null) }

export function tttWinner(board: TTTCell[]): { winner: TTTMark | 'draw' | null; line: number[] } {
  for (const line of TTT_LINES) {
    const [a, b, c] = line
    if (board[a] && board[a] === board[b] && board[b] === board[c]) {
      return { winner: board[a] as TTTMark, line }
    }
  }
  return { winner: board.every(Boolean) ? 'draw' : null, line: [] }
}

export function tttLegalMoves(board: TTTCell[]): number[] {
  if (tttWinner(board).winner) return []
  const moves: number[] = []
  for (let i = 0; i < 9; i++) if (!board[i]) moves.push(i)
  return moves
}

export function tttMove(board: TTTCell[], idx: number, turn: TTTMark): TTTCell[] | null {
  if (idx < 0 || idx > 8 || board[idx] || tttWinner(board).winner) return null
  const next = board.slice()
  next[idx] = turn
  return next
}

export function parseTTTUtterance(raw: string): number | null {
  const s = raw.toLowerCase().trim()
  const map: Record<string, number> = {
    'top left': 0, 'upper left': 0, '1': 0,
    'top center': 1, 'top middle': 1, '2': 1,
    'top right': 2, 'upper right': 2, '3': 2,
    'middle left': 3, 'center left': 3, '4': 3,
    'center': 4, 'middle': 4, '5': 4,
    'middle right': 5, 'center right': 5, '6': 5,
    'bottom left': 6, 'lower left': 6, '7': 6,
    'bottom center': 7, 'bottom middle': 7, '8': 7,
    'bottom right': 8, 'lower right': 8, '9': 8,
  }
  for (const [k, v] of Object.entries(map)) {
    if (s.includes(k)) return v
  }
  return null
}

function seededRand(seed: number): () => number {
  let x = (seed >>> 0) || 1
  return () => {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5
    return ((x >>> 0) % 10000) / 10000
  }
}

function minimax(board: TTTCell[], turn: TTTMark, ai: TTTMark, depth: number): number {
  const res = tttWinner(board).winner
  if (res === ai) return 10 - depth
  if (res === 'draw') return 0
  if (res) return depth - 10
  const moves = tttLegalMoves(board)
  const opp: TTTMark = turn === 'X' ? 'O' : 'X'
  let best = turn === ai ? -Infinity : Infinity
  for (const m of moves) {
    board[m] = turn
    const sc = minimax(board, opp, ai, depth + 1)
    board[m] = null
    best = turn === ai ? Math.max(best, sc) : Math.min(best, sc)
  }
  return best
}

export function chooseTTTMove(board: TTTCell[], ai: TTTMark, difficulty: Difficulty = 'hard', seed = 1): number | null {
  const moves = tttLegalMoves(board)
  if (!moves.length) return null
  const rng = seededRand(seed)
  if (difficulty === 'easy') return moves[Math.floor(rng() * moves.length)]
  if (difficulty === 'medium' && rng() < 0.35) return moves[Math.floor(rng() * moves.length)]
  const work = board.slice()
  const opp: TTTMark = ai === 'X' ? 'O' : 'X'
  let bestScore = -Infinity
  let bestMoves: number[] = []
  for (const m of moves) {
    work[m] = ai
    const sc = minimax(work, opp, ai, 0)
    work[m] = null
    if (sc > bestScore) { bestScore = sc; bestMoves = [m] }
    else if (sc === bestScore) bestMoves.push(m)
  }
  return bestMoves[Math.floor(rng() * bestMoves.length)]
}
