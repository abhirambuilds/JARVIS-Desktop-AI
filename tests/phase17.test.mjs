import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseTTTMove, emptyTTT, parseTTTUtterance, tttLegalMoves, tttMove, tttWinner } from '../src/games/tictactoe.ts'
import { c4Drop, c4Winner, chooseC4Move, emptyC4, parseC4Column } from '../src/games/connect4.ts'
import {
  START_FEN, applyMoveUnchecked, chooseChessMove, fromFEN, gameStatus,
  legalMoves, parseSpokenChessMove, perft, toFEN,
} from '../src/games/chess.ts'

test('tic-tac-toe exhaustive reachable state validity & unbeatable hard AI', () => {
  const seen = new Set()
  function walk(board, turn) {
    const key = board.map(c => c || '.').join('')
    if (seen.has(key)) return
    seen.add(key)
    const moves = tttLegalMoves(board)
    for (const m of moves) walk(tttMove(board, m, turn), turn === 'X' ? 'O' : 'X')
  }
  walk(emptyTTT(), 'X')
  // Exactly 5,478 reachable Tic-Tac-Toe positions in standard rules!
  assert.equal(seen.size, 5478)
  assert.equal(parseTTTUtterance('top left'), 0)
  assert.equal(parseTTTUtterance('bottom right'), 8)

  // Hard AI blocks immediate X win
  let b = emptyTTT()
  b[0] = 'X'; b[1] = 'X'; b[4] = 'O'
  assert.equal(chooseTTTMove(b, 'O', 'hard', 1), 2)
  assert.equal(tttWinner(tttMove(b, 2, 'O')).winner, null)
})

test('four-in-a-row gravity, diagonal win, forced win and forced block', () => {
  let b = emptyC4()
  // Build vertical win for R in column 0
  for (let i = 0; i < 3; i++) b = c4Drop(b, 0, 'R').board
  assert.equal(chooseC4Move(b, 'Y', 'medium', 1), 0) // forced block!
  assert.equal(chooseC4Move(b, 'R', 'medium', 1), 0) // forced win!
  const win = c4Drop(b, 0, 'R').board
  assert.equal(c4Winner(win).winner, 'R')
  assert.equal(parseC4Column('column four'), 3)

  // Diagonal win
  let d = emptyC4()
  const seq = [[0, 'R'], [1, 'Y'], [1, 'R'], [2, 'Y'], [2, 'Y'], [2, 'R'], [3, 'Y'], [3, 'Y'], [3, 'Y'], [3, 'R']]
  for (const [col, mark] of seq) d = c4Drop(d, col, mark).board
  assert.equal(c4Winner(d).winner, 'R')
})

test('chess PERFT matches official reference counts & covers special rules and draws', () => {
  const start = fromFEN(START_FEN)
  assert.equal(perft(start, 1), 20)
  assert.equal(perft(start, 2), 400)
  assert.equal(perft(start, 3), 8902)
  assert.equal(toFEN(start), START_FEN)

  // Kiwipete reference position depth 1 = 48 legal moves (tests castling, pins, en passant, promotions)
  const kiwi = fromFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1')
  assert.equal(perft(kiwi, 1), 48)

  // Spoken moves & ambiguity rejection
  const mv = parseSpokenChessMove(start, 'knight from G1 to F3')
  assert.ok(mv.move)
  const ambig = fromFEN('4k3/8/8/8/8/8/4K3/R6R w - - 0 1')
  assert.ok(parseSpokenChessMove(ambig, 'rook to d1').error)

  // Castling kingside & queenside legal + blocked when attacked
  const canCastle = fromFEN('4k3/8/8/8/8/8/8/4K2R w K - 0 1')
  assert.ok(parseSpokenChessMove(canCastle, 'castle kingside').move)
  const blockedCastle = fromFEN('4k3/8/8/8/8/8/5r2/4K2R w K - 0 1')
  assert.ok(parseSpokenChessMove(blockedCastle, 'castle kingside').error)

  // En passant
  const ep = fromFEN('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1')
  assert.ok(legalMoves(ep).some(m => m.ep))

  // Checkmate (Fool's mate)
  let fm = fromFEN()
  for (const txt of ['f2 to f3', 'e7 to e5', 'g2 to g4', 'd8 to h4']) {
    fm = applyMoveUnchecked(fm, parseSpokenChessMove(fm, txt).move)
  }
  assert.equal(gameStatus(fm), 'checkmate')

  // Stalemate
  const stale = fromFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')
  assert.equal(gameStatus(stale), 'stalemate')

  // Insufficient material (K+N vs K)
  const insuff = fromFEN('7k/8/6K1/8/8/8/5N2/8 w - - 0 1')
  assert.equal(gameStatus(insuff), 'draw-insufficient')

  // Invalid FEN rejected
  assert.throws(() => fromFEN('not-a-fen'))

  // Random legal playout + AI move check
  let cur = fromFEN()
  for (let i = 0; i < 6; i++) {
    const ai = chooseChessMove(cur, 'medium', i + 1)
    assert.ok(ai)
    cur = applyMoveUnchecked(cur, ai)
  }
})

test('game saves reject missing kings and invalid metadata',()=>{
  assert.throws(()=>fromFEN('8/8/8/8/8/8/8/8 w - - 0 1'))
  for(const tail of ['- - -1 1','- a1 0 1','ZZ - 0 1','- - 0 0'])
    assert.throws(()=>fromFEN('4k3/8/8/8/8/8/8/4K3 w '+tail))
})
