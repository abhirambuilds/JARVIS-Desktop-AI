// Phase 17.06 — Offline AI Web Worker (bounded, deterministic seed, cancellable via reqId).
import { chooseTTTMove, type Difficulty, type TTTCell, type TTTMark } from './tictactoe.ts'
import { chooseC4Move, type C4Cell, type C4Mark } from './connect4.ts'
import { chooseChessMove, fromFEN } from './chess.ts'

type Req =
  | { id: number; game: 'ttt'; board: TTTCell[]; ai: TTTMark; difficulty: Difficulty; seed: number }
  | { id: number; game: 'c4'; board: C4Cell[][]; ai: C4Mark; difficulty: Difficulty; seed: number }
  | { id: number; game: 'chess'; fen: string; difficulty: Difficulty; seed: number }

self.onmessage = (event: MessageEvent<Req>) => {
  const req = event.data
  if (req.game === 'ttt') {
    const move = chooseTTTMove(req.board, req.ai, req.difficulty, req.seed)
    self.postMessage({ id: req.id, game: 'ttt', move })
    return
  }
  if (req.game === 'c4') {
    const move = chooseC4Move(req.board, req.ai, req.difficulty, req.seed)
    self.postMessage({ id: req.id, game: 'c4', move })
    return
  }
  if (req.game === 'chess') {
    const st = fromFEN(req.fen)
    const move = chooseChessMove(st, req.difficulty, req.seed)
    self.postMessage({ id: req.id, game: 'chess', move })
  }
}
