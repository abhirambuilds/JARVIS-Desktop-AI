# Phase 17 · Game room and offline opponents

**Status:** Implemented and verified offline with exhaustive Tic-Tac-Toe, Connect-4 tactical checks, and exact Chess PERFT reference counts; live voice + Halo dwell play checks remain owner tests.

## Summary of implemented behavior

- **17.01 Offline Game Room UI (`src/game-room.tsx`, `src/game-room.css`, `src/reveal.tsx`):** Accessible, responsive dialog opened from **Games** in the top bar (separate from `"Open Chess.com"`). Supports shared-device or local AI play, difficulty selection (`easy`/`medium`/`hard`), pause/resume, reset, resign, flip, undo, clock, FEN load/export, stats clear, and `Escape` close.
- **17.02 Tic-Tac-Toe (`src/games/tictactoe.ts`):** Deterministic win/draw/legal rules, spoken square phrases (`"top left"`, `"bottom right"`), seeded minimax opponent. Exhaustively verified across all **5,478** reachable positions.
- **17.03 Four-in-a-Row (`src/games/connect4.ts`):** 7×6 gravity grid, horizontal/vertical/diagonal win detection, spoken columns (`"column four"`), bounded alpha-beta AI with immediate forced-win and forced-block checks.
- **17.04–17.05 Full Chess Rules Engine (`src/games/chess.ts`):** Pure TypeScript engine covering legal moves, pins, checks, castling (forbidding castling through check), en passant, promotions, checkmate, stalemate, 50-move draw, threefold repetition, insufficient material, and FEN import/export with validation. Verified exact PERFT counts: startpos depth 1 = `20`, depth 2 = `400`, depth 3 = `8,902`; Kiwipete depth 1 = `48`.
- **17.06 Off-thread AI (`src/games/game-worker.ts`):** Web Worker adapter with `reqId` cancellation guard so late replies after reset never mutate state.
- **17.07 Spoken move parser & ambiguity guard:** Parses `"knight from G1 to F3"`, `"castle kingside"`, `"column four"`, `"top left"`, `"show legal moves"`, and rejects ambiguous moves (e.g. two rooks able to reach `d1`).
- **17.08–17.09 Isolation & persistence:** Completely offline; never interacts with Chess.com or live online matches. Local save (`localStorage`) + clearable win/loss/draw stats.

## Dependencies

No new npm or Python dependencies added (pure TypeScript chess, Connect-4, and Tic-Tac-Toe engines).

### Independent follow-up · 17

Game Room accepts spoken moves, game choice, pause, resume, shared device, difficulty and exit through the common voice controller. Computer turns block player moves. Undo restores the board and local save. Imported positions require both kings and valid counters. Test microphone accuracy, delayed opponent moves, all endings and Halo interaction on hardware. Dedicated dwell selection and full match history across restarts remain open.
