// Phase 17 — Original Offline Game Room (Tic-Tac-Toe, Four-in-a-Row, Chess).
// Completely offline; never interacts with Chess.com or live online matches.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Flag, Pause, Play, RotateCcw, Shuffle, Trash2, Undo2, X } from 'lucide-react'
import { chooseTTTMove, emptyTTT, parseTTTUtterance, tttMove, tttWinner, type Difficulty, type TTTCell, type TTTMark } from './games/tictactoe'
import { C4_COLS, C4_ROWS, c4Drop, c4Winner, chooseC4Move, emptyC4, parseC4Column, type C4Cell, type C4Mark } from './games/connect4'
import {
  START_FEN, applyMoveUnchecked, chooseChessMove, fromFEN, gameStatus, inCheck,
  legalMoves, parseSpokenChessMove, sqName, toFEN, type ChessState, type PieceType,
} from './games/chess'
import type {VoiceController} from './voice'
import './game-room.css'

type GameKind = 'ttt' | 'c4' | 'chess'
type OpponentMode = 'ai' | 'local'

const GLYPHS: Record<PieceType, string> = {
  k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟',
}
const STATS_KEY = 'jarvis-p17-game-stats'
const SAVE_KEY = 'jarvis-p17-chess-save'

export function GameRoom({
  voice, onSpeak,
  onClose,
}: {
  voice:VoiceController
  onSpeak?: (text: string) => void
  onClose: () => void
}) {
  const [game, setGame] = useState<GameKind>(voice.gameChoice)
  const [mode, setMode] = useState<OpponentMode>(voice.sharedGame?'local':'ai')
  const [diff, setDiff] = useState<Difficulty>('medium')
  const [paused, setPaused] = useState(false)
  const [spoken, setSpoken] = useState('')
  const [msg, setMsg] = useState('Offline Game Room · OS gesture shortcuts suspended while playing.')
  const [flipped, setFlipped] = useState(false)
  const [fenInput, setFenInput] = useState(START_FEN)
  const [stats, setStats] = useState<{ wins: number; losses: number; draws: number }>(() => {
    try { return JSON.parse(localStorage.getItem(STATS_KEY) || '{"wins":0,"losses":0,"draws":0}') }
    catch { return { wins: 0, losses: 0, draws: 0 } }
  })

  // Tic-Tac-Toe state
  const [ttt, setTtt] = useState<TTTCell[]>(emptyTTT)
  const [tttTurn, setTttTurn] = useState<TTTMark>('X')
  // Connect-4 state
  const [c4, setC4] = useState<C4Cell[][]>(emptyC4)
  const [c4Turn, setC4Turn] = useState<C4Mark>('R')
  // Chess state
  const [chess, setChess] = useState<ChessState>(() => {
    try { const s = localStorage.getItem(SAVE_KEY); return s ? fromFEN(s) : fromFEN() }
    catch { return fromFEN() }
  })
  const [chessUndo, setChessUndo] = useState<ChessState[]>([])
  const [selectedSq, setSelectedSq] = useState<number | null>(null)
  const [moveList, setMoveList] = useState<string[]>([])
  const [clockSec, setClockSec] = useState(300)
  const workerReqRef = useRef(0)
  const workerRef = useRef<Worker | null>(null)
  const tttRef = useRef(ttt)
  const c4Ref = useRef(c4)
  const chessRef = useRef(chess)
  tttRef.current = ttt
  c4Ref.current = c4
  chessRef.current = chess

  useEffect(() => {
    try {
      const w = new Worker(new URL('./games/game-worker.ts', import.meta.url), { type: 'module' })
      workerRef.current = w
      w.onmessage = (ev: MessageEvent<{ id: number; game: GameKind; move: unknown }>) => {
        if (ev.data.id !== workerReqRef.current) return
        if (ev.data.game === 'ttt' && typeof ev.data.move === 'number') {
          const next = tttMove(tttRef.current, ev.data.move, 'O')
          if (next) { setTtt(next); setTttTurn('X'); say(`AI played square ${ev.data.move + 1}.`) }
        } else if (ev.data.game === 'c4' && typeof ev.data.move === 'number') {
          const res = c4Drop(c4Ref.current, ev.data.move, 'Y')
          if (res) { setC4(res.board); setC4Turn('R'); say(`AI dropped in column ${ev.data.move + 1}.`) }
        } else if (ev.data.game === 'chess' && ev.data.move && typeof ev.data.move === 'object') {
          const mv = ev.data.move as { from: number; to: number; promotion?: 'q' | 'r' | 'b' | 'n'; castle?: 'K' | 'Q'; ep?: boolean }
          if(!legalMoves(chessRef.current).some(m=>m.from===mv.from&&m.to===mv.to&&m.promotion===mv.promotion))return
          const next = applyMoveUnchecked(chessRef.current, mv)
          commitChess(next, `${sqName(mv.from)}→${sqName(mv.to)}`)
        }
      }
    } catch {
      workerRef.current = null
    }
    return () => { workerReqRef.current++; workerRef.current?.terminate(); workerRef.current = null }
  }, [])

  const chessLegal = useMemo(() => legalMoves(chess), [chess])
  const chessEnd = useMemo(() => gameStatus(chess), [chess])
  const tttRes = useMemo(() => tttWinner(ttt), [ttt])
  const c4Res = useMemo(() => c4Winner(c4), [c4])

  useEffect(() => {
    if (paused || game !== 'chess' || chessEnd !== 'playing') return
    const t = window.setInterval(() => setClockSec(s => Math.max(0, s - 1)), 1000)
    return () => window.clearInterval(t)
  }, [paused, game, chessEnd])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function bumpStat(kind: 'wins' | 'losses' | 'draws') {
    const next = { ...stats, [kind]: stats[kind] + 1 }
    setStats(next)
    try { localStorage.setItem(STATS_KEY, JSON.stringify(next)) } catch {}
  }

  function say(text: string) {
    setMsg(text)
    onSpeak?.(text)
  }

  function commitChess(next: ChessState, label: string, fromUndo = true) {
    if (fromUndo) setChessUndo(u => [...u.slice(-20), chessRef.current])
    setChess(next)
    setMoveList(ml => [...ml, label])
    setSelectedSq(null)
    try { localStorage.setItem(SAVE_KEY, toFEN(next)) } catch {}
    const st = gameStatus(next)
    if (st === 'checkmate') { say(`Checkmate! ${next.turn === 'w' ? 'Black' : 'White'} wins.`); bumpStat(next.turn === 'b' ? 'wins' : 'losses') }
    else if (st !== 'playing') { say(`Game drawn (${st}).`); bumpStat('draws') }
    else if (inCheck(next)) say(`${label}. Check!`)
    else say(`${label}.`)
  }

  function triggerAi(kind: GameKind, state: unknown) {
    if (mode !== 'ai' || paused) return
    const reqId = ++workerReqRef.current
    const seed = Date.now()
    if (workerRef.current) {
      if (kind === 'ttt') workerRef.current.postMessage({ id: reqId, game: 'ttt', board: state, ai: 'O', difficulty: diff, seed })
      else if (kind === 'c4') workerRef.current.postMessage({ id: reqId, game: 'c4', board: state, ai: 'Y', difficulty: diff, seed })
      else workerRef.current.postMessage({ id: reqId, game: 'chess', fen: toFEN(state as ChessState), difficulty: diff, seed })
      return
    }
    window.setTimeout(() => {
      if (workerReqRef.current !== reqId) return
      if (kind === 'ttt') {
        const mv = chooseTTTMove(state as TTTCell[], 'O', diff, seed)
        if (mv !== null) {
          const next = tttMove(state as TTTCell[], mv, 'O')
          if (next) { setTtt(next); setTttTurn('X'); say(`AI played square ${mv + 1}.`) }
        }
      } else if (kind === 'c4') {
        const col = chooseC4Move(state as C4Cell[][], 'Y', diff, seed)
        if (col !== null) {
          const res = c4Drop(state as C4Cell[][], col, 'Y')
          if (res) { setC4(res.board); setC4Turn('R'); say(`AI dropped in column ${col + 1}.`) }
        }
      } else if (kind === 'chess') {
        const st = state as ChessState
        const mv = chooseChessMove(st, diff, seed)
        if (mv) {
          const next = applyMoveUnchecked(st, mv)
          commitChess(next, `${sqName(mv.from)}→${sqName(mv.to)}`)
        }
      }
    }, 80)
  }

  useEffect(()=>{
    if(mode==='ai'&&!paused){
      if(game==='ttt'&&tttTurn==='O'&&!tttRes.winner)triggerAi('ttt',ttt)
      if(game==='c4'&&c4Turn==='Y'&&!c4Res.winner)triggerAi('c4',c4)
      if(game==='chess'&&chess.turn==='b'&&chessEnd==='playing')triggerAi('chess',chess)
    }
    return ()=>{workerReqRef.current++}
  },[game,paused,mode,diff,ttt,c4,chess,tttTurn,c4Turn])

  const aiTurn=mode==='ai'&&(game==='chess'?chess.turn==='b':game==='ttt'?tttTurn==='O':c4Turn==='Y')
  function handleTTT(idx: number) {
    if (paused || aiTurn || tttRes.winner) return
    const next = tttMove(ttt, idx, tttTurn)
    if (!next) { say('That square is unavailable.'); return }
    setTtt(next)
    const w = tttWinner(next).winner
    if (w) { say(w === 'draw' ? 'Tic-Tac-Toe draw.' : `${w} wins!`); bumpStat(w === 'draw' ? 'draws' : w === 'X' ? 'wins' : 'losses'); return }
    const nextTurn: TTTMark = tttTurn === 'X' ? 'O' : 'X'
    setTttTurn(nextTurn)
  }

  function handleC4(col: number) {
    if (paused || aiTurn || c4Res.winner) return
    const res = c4Drop(c4, col, c4Turn)
    if (!res) { say(`Column ${col + 1} is full or invalid.`); return }
    setC4(res.board)
    const w = c4Winner(res.board).winner
    if (w) { say(w === 'draw' ? 'Four-in-a-Row draw.' : `${w === 'R' ? 'Red' : 'Yellow'} wins!`); bumpStat(w === 'draw' ? 'draws' : w === 'R' ? 'wins' : 'losses'); return }
    const nextTurn: C4Mark = c4Turn === 'R' ? 'Y' : 'R'
    setC4Turn(nextTurn)
  }

  function handleChessSq(sq: number) {
    if (paused || aiTurn || chessEnd !== 'playing') return
    if (selectedSq === null) {
      const p = chess.board[sq]
      if (p && p.color === chess.turn) setSelectedSq(sq)
      return
    }
    const mv = chessLegal.find(m => m.from === selectedSq && m.to === sq && (!m.promotion || m.promotion === 'q'))
    if (!mv) {
      const p = chess.board[sq]
      setSelectedSq(p && p.color === chess.turn ? sq : null)
      return
    }
    const next = applyMoveUnchecked(chess, mv)
    commitChess(next, `${sqName(mv.from)}→${sqName(mv.to)}`)
  }

  useEffect(()=>{
    voice.gameInput=(words)=>{
      if(/^(close|exit|leave) (the )?game( room)?$/.test(words)){onClose();return true}
      if(/^(pause|resume)( game)?$/.test(words)){setPaused(words.startsWith('pause'));return true}
      if(/^(play |start )?(tic tac toe|four in a row|offline chess)$/.test(words)){
        setGame(words.includes('tic')?'ttt':words.includes('four')?'c4':'chess');return true
      }
      if(/^(rematch|reset game)$/.test(words)){resetGame();return true}
      if(/^(easy|medium|hard)$/.test(words)){setDiff(words as Difficulty);return true}
      if(/^(shared device|two players|play against me)$/.test(words)){setMode(words==='play against me'?'ai':'local');return true}
      if(!/^(?:show legal moves|why (?:is|was) that illegal|column |top |bottom |middle|cent(?:er|re)|square |[1-9]$|castle|[a-h] ?[1-8]|(?:move )?(?:knight|rook|bishop|queen|king|pawn)\b)/.test(words))return false
      submitSpokenMove(words)
      return true
    }
    return ()=>{voice.gameInput=null}
  })
  function submitSpokenMove(input=spoken) {
    const q = input.trim().replace(/\b([a-h]) ([1-8])\b/gi,'$1$2')
    if(/^why /.test(q)){say(msg+' Try a free square or ask for legal moves.');return}
    if(paused||aiTurn){say(paused?'Resume the game first.':'Wait for the computer move.');return}
    if(game==='chess'&&chessEnd!=='playing'){say('Game over. Say rematch.');return}
    setSpoken('')
    if (!q) return
    if (/show legal moves/i.test(q)) {
      if (game === 'chess') say(`${chessLegal.length} legal moves. Example: ${chessLegal.slice(0, 4).map(m => `${sqName(m.from)} to ${sqName(m.to)}`).join(', ')}.`)
      return
    }
    if (game === 'ttt') {
      const sq = parseTTTUtterance(q)
      if (sq === null) { say('Say "top left", "center", or a square 1–9.'); return }
      handleTTT(sq)
    } else if (game === 'c4') {
      const col = parseC4Column(q)
      if (col === null) { say('Say "column one" through "column seven".'); return }
      handleC4(col)
    } else {
      const parsed = parseSpokenChessMove(chess, q)
      if (parsed.error || !parsed.move) { say(parsed.error || 'Could not parse move.'); return }
      const next = applyMoveUnchecked(chess, parsed.move)
      commitChess(next, `${sqName(parsed.move.from)}→${sqName(parsed.move.to)}`)
    }
  }

  function resetGame() {
    workerReqRef.current++
    if (game === 'ttt') { setTtt(emptyTTT()); setTttTurn('X') }
    else if (game === 'c4') { setC4(emptyC4()); setC4Turn('R') }
    else { setChess(fromFEN()); setChessUndo([]); setMoveList([]); setSelectedSq(null); setClockSec(300); localStorage.removeItem(SAVE_KEY) }
    setPaused(false)
    say('Game reset.')
  }

  const squares = useMemo(() => {
    const arr = Array.from({ length: 64 }, (_, i) => i)
    return flipped ? arr.reverse() : arr
  }, [flipped])

  return <div className="gr-mask" role="dialog" aria-label="Offline Game Room">
    <div className="gr-shell">
      <header className="gr-head">
        <strong>Offline Game Room</strong>
        <div className="gr-tabs">
          <button aria-pressed={game === 'chess'} onClick={() => setGame('chess')}>Chess</button>
          <button aria-pressed={game === 'c4'} onClick={() => setGame('c4')}>Four-in-a-Row</button>
          <button aria-pressed={game === 'ttt'} onClick={() => setGame('ttt')}>Tic-Tac-Toe</button>
        </div>
        <select aria-label="Opponent mode" value={mode} onChange={e => setMode(e.target.value as OpponentMode)}>
          <option value="ai">vs Local AI</option>
          <option value="local">Shared Device</option>
        </select>
        <select aria-label="Difficulty" value={diff} onChange={e => setDiff(e.target.value as Difficulty)}>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
        <button onClick={() => setPaused(p => !p)}>{paused ? <><Play size={12} /> Resume</> : <><Pause size={12} /> Pause</>}</button>
        <button onClick={resetGame}><RotateCcw size={12} /> Reset</button>
        <button aria-label="Close Game Room" onClick={onClose}><X size={15} /></button>
      </header>

      <div className="gr-body">
        <div className="gr-board-col">
          {game === 'ttt' && <div className="gr-ttt" role="grid" aria-label="Tic-Tac-Toe board">
            {ttt.map((cell, i) => <button
              key={i}
              className={tttRes.line.includes(i) ? 'win' : ''}
              aria-label={`Square ${i + 1} ${cell || 'empty'}`}
              onClick={() => handleTTT(i)}
            >{cell}</button>)}
          </div>}

          {game === 'c4' && <div className="gr-c4">
            <div className="gr-c4-drop">
              {Array.from({ length: C4_COLS }, (_, c) => <button key={c} onClick={() => handleC4(c)}>↓ {c + 1}</button>)}
            </div>
            <div className="gr-c4-grid">
              {Array.from({ length: C4_ROWS }, (_, r) => c4[r].map((cell, c) => <div key={`${r}-${c}`} className={`gr-c4-cell ${cell || ''}`} />))}
            </div>
          </div>}

          {game === 'chess' && <div className="gr-chess" role="grid" aria-label="Offline Chess board">
            {squares.map(sq => {
              const r = Math.floor(sq / 8), f = sq % 8
              const dark = (r + f) % 2 === 1
              const p = chess.board[sq]
              const isSel = selectedSq === sq
              const isTarget = selectedSq !== null && chessLegal.some(m => m.from === selectedSq && m.to === sq)
              return <button
                key={sq}
                className={`gr-sq ${dark ? 'dark' : 'light'} ${p ? (p.color === 'w' ? 'piece-w' : 'piece-b') : ''} ${isSel ? 'sel' : ''} ${isTarget ? 'tgt' : ''}`}
                aria-label={`${sqName(sq)} ${p ? `${p.color === 'w' ? 'white' : 'black'} ${p.type}` : 'empty'}`}
                onClick={() => handleChessSq(sq)}
              >
                {p ? GLYPHS[p.type] : ''}
                {f === (flipped ? 7 : 0) && <span className="coord-r">{8 - r}</span>}
                {r === (flipped ? 0 : 7) && <span className="coord-f">{'abcdefgh'[f]}</span>}
              </button>
            })}
          </div>}
        </div>

        <aside className="gr-side">
          <p className="gr-status">{msg}</p>
          <p>Turn: <b>{game === 'ttt' ? tttTurn : game === 'c4' ? (c4Turn === 'R' ? 'Red' : 'Yellow') : (chess.turn === 'w' ? 'White' : 'Black')}</b>
            {game === 'chess' && ` · Clock ${Math.floor(clockSec / 60)}:${String(clockSec % 60).padStart(2, '0')}`}</p>
          <form className="gr-row" onSubmit={e => { e.preventDefault(); submitSpokenMove() }}>
            <input value={spoken} onChange={e => setSpoken(e.target.value)} placeholder={game === 'chess' ? 'knight from G1 to F3' : game === 'c4' ? 'column four' : 'top left'} />
            <button type="submit">Play</button>
          </form>
          {game === 'chess' && <>
            <div className="gr-row">
              <button onClick={() => setFlipped(f => !f)}><Shuffle size={12} /> Flip</button>
              <button disabled={!chessUndo.length} onClick={() => { const n=mode==='ai'&&chess.turn==='w'&&chessUndo.length>=2?2:1
                const prior=chessUndo[chessUndo.length-n]
                workerReqRef.current++;setChess(prior);setSelectedSq(null);setMoveList(v=>v.slice(0,-n));setChessUndo(u=>u.slice(0,-n))
                localStorage.setItem(SAVE_KEY,toFEN(prior)) }}><Undo2 size={12} /> Undo</button>
              <button onClick={() => { if(!window.confirm('Resign this game?'))return; say('Resigned.'); bumpStat('losses'); resetGame() }}><Flag size={12} /> Resign</button>
            </div>
            <div className="gr-row">
              <input value={fenInput} onChange={e => setFenInput(e.target.value)} aria-label="FEN string" />
              <button onClick={() => { try { const pos=fromFEN(fenInput);workerReqRef.current++;setChess(pos);setSelectedSq(null);setChessUndo([]);setMoveList([]);localStorage.setItem(SAVE_KEY,toFEN(pos)); say('FEN loaded.') } catch (e) { say(e instanceof Error ? e.message : 'Invalid FEN.') } }}>Load FEN</button>
              <button onClick={() => setFenInput(toFEN(chess))}>Export FEN</button>
            </div>
            <div className="gr-moves">{moveList.join(' · ') || 'No moves yet.'}</div>
          </>}
          <div className="gr-stats">
            <span>W {stats.wins} / L {stats.losses} / D {stats.draws}</span>
            <button onClick={() => { setStats({ wins: 0, losses: 0, draws: 0 }); localStorage.removeItem(STATS_KEY) }}><Trash2 size={11} /> Clear stats</button>
          </div>
          <small>Local offline engine only — never drives Chess.com or online matches.</small>
        </aside>
      </div>
    </div>
  </div>
}
