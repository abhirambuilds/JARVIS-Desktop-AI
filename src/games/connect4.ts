// Phase 17.03 — Four-in-a-Row (Connect-4) gravity rules & bounded alpha-beta search.

export type C4Mark = 'R' | 'Y'
export type C4Cell = C4Mark | null
export type C4Difficulty = 'easy' | 'medium' | 'hard'
export const C4_ROWS = 6
export const C4_COLS = 7

export function emptyC4(): C4Cell[][] {
  return Array.from({ length: C4_ROWS }, () => Array(C4_COLS).fill(null))
}

export function c4LegalCols(board: C4Cell[][]): number[] {
  const cols: number[] = []
  for (let c = 0; c < C4_COLS; c++) if (board[0][c] === null) cols.push(c)
  return cols
}

export function c4Drop(board: C4Cell[][], col: number, turn: C4Mark): { board: C4Cell[][]; row: number } | null {
  if (col < 0 || col >= C4_COLS || board[0][col] !== null || c4Winner(board).winner) return null
  for (let r = C4_ROWS - 1; r >= 0; r--) {
    if (board[r][col] === null) {
      const next = board.map(row => row.slice())
      next[r][col] = turn
      return { board: next, row: r }
    }
  }
  return null
}

export function c4Winner(board: C4Cell[][]): { winner: C4Mark | 'draw' | null; cells: Array<[number, number]> } {
  const dirs: Array<[number, number]> = [[0, 1], [1, 0], [1, 1], [1, -1]]
  for (let r = 0; r < C4_ROWS; r++) {
    for (let c = 0; c < C4_COLS; c++) {
      const m = board[r][c]
      if (!m) continue
      for (const [dr, dc] of dirs) {
        const cells: Array<[number, number]> = [[r, c]]
        let ok = true
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k
          const nc = c + dc * k
          if (nr < 0 || nr >= C4_ROWS || nc < 0 || nc >= C4_COLS || board[nr][nc] !== m) {
            ok = false
            break
          }
          cells.push([nr, nc])
        }
        if (ok) return { winner: m, cells }
      }
    }
  }
  return { winner: c4LegalCols(board).length === 0 ? 'draw' : null, cells: [] }
}

export function parseC4Column(raw: string): number | null {
  const low = raw.toLowerCase()
  const words: Record<string, number> = { one: 0, two: 1, three: 2, four: 3, five: 4, six: 5, seven: 6 }
  const m = /\b(?:column|col)\s*([1-7]|one|two|three|four|five|six|seven)\b/.exec(low)
  if (!m) return null
  const tok = m[1]
  return words[tok] !== undefined ? words[tok] : Number(tok) - 1
}

function evalBoard(board: C4Cell[][], ai: C4Mark): number {
  const opp: C4Mark = ai === 'R' ? 'Y' : 'R'
  let score = 0
  for (let r = 0; r < C4_ROWS; r++) if (board[r][3] === ai) score += 3
  const dirs: Array<[number, number]> = [[0, 1], [1, 0], [1, 1], [1, -1]]
  for (let r = 0; r < C4_ROWS; r++) {
    for (let c = 0; c < C4_COLS; c++) {
      for (const [dr, dc] of dirs) {
        if (r + dr * 3 < 0 || r + dr * 3 >= C4_ROWS || c + dc * 3 < 0 || c + dc * 3 >= C4_COLS) continue
        let aiC = 0, opC = 0
        for (let k = 0; k < 4; k++) {
          const v = board[r + dr * k][c + dc * k]
          if (v === ai) aiC++
          else if (v === opp) opC++
        }
        if (aiC && !opC) score += aiC === 3 ? 20 : aiC === 2 ? 4 : 1
        if (opC && !aiC) score -= opC === 3 ? 22 : opC === 2 ? 4 : 1
      }
    }
  }
  return score
}

function search(board: C4Cell[][], depth: number, alpha: number, beta: number, turn: C4Mark, ai: C4Mark): number {
  const w = c4Winner(board).winner
  if (w === ai) return 10000 + depth
  if (w === 'draw') return 0
  if (w) return -10000 - depth
  if (depth === 0) return evalBoard(board, ai)
  const cols = c4LegalCols(board).sort((a, b) => Math.abs(a - 3) - Math.abs(b - 3))
  const opp: C4Mark = turn === 'R' ? 'Y' : 'R'
  if (turn === ai) {
    let val = -Infinity
    for (const c of cols) {
      const next = c4Drop(board, c, turn)!.board
      val = Math.max(val, search(next, depth - 1, alpha, beta, opp, ai))
      alpha = Math.max(alpha, val)
      if (alpha >= beta) break
    }
    return val
  }
  let val = Infinity
  for (const c of cols) {
    const next = c4Drop(board, c, turn)!.board
    val = Math.min(val, search(next, depth - 1, alpha, beta, opp, ai))
    beta = Math.min(beta, val)
    if (alpha >= beta) break
  }
  return val
}

export function chooseC4Move(board: C4Cell[][], ai: C4Mark, difficulty: C4Difficulty = 'medium', seed = 1): number | null {
  const cols = c4LegalCols(board)
  if (!cols.length) return null
  // Always check immediate win or forced block first on medium/hard!
  const opp: C4Mark = ai === 'R' ? 'Y' : 'R'
  if (difficulty !== 'easy') {
    for (const c of cols) if (c4Winner(c4Drop(board, c, ai)!.board).winner === ai) return c
    for (const c of cols) if (c4Winner(c4Drop(board, c, opp)!.board).winner === opp) return c
  }
  if (difficulty === 'easy') return cols[Math.abs(seed * 2654435761) % cols.length]
  const depth = difficulty === 'hard' ? 4 : 2
  let best = -Infinity
  let chosen = cols[0]
  for (const c of cols) {
    const sc = search(c4Drop(board, c, ai)!.board, depth - 1, -Infinity, Infinity, opp, ai)
    if (sc > best) { best = sc; chosen = c }
  }
  return chosen
}
