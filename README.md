# Rubik's Cube Solver

A deterministic Rubik's Cube solver for the make.fun bounty
[Build the best Rubik's Cube solver, 6 December 2026](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206).

## How it works

`main.ts` is a from-scratch implementation of Kociemba's two-phase algorithm
(plain JavaScript in a `.ts` file, Node 22, no dependencies):

- Cubie model (corner/edge permutation + orientation) with move tables and
  pruning tables built at startup by breadth-first search.
- Phase 1 (IDA*) reaches the G1 subgroup; phase 2 (IDA*) solves within it.
- Phase-1 prefixes are enumerated by increasing depth, sorted by
  `depth + phase-2 heuristic`, and reused for every target length.
- The search is repeated on three U/D axes (identity, R becomes U, F becomes U)
  and the shortest solution is kept.
- Fully deterministic: fixed node budgets, no clock, no randomness, no network.
  The same input always produces byte-identical output.

## Usage

Reads `/input/<id>/cube.txt` (54-letter facelet string, Kociemba order
U,R,F,D,L,B) and writes `/output/<id>/solution.txt` (moves separated by
spaces, half-turn metric). Run with `node main.ts`.

## Validation

Scored with the kit's scorer on fresh 10-cube sets generated from the kit's
own generator distribution (not just the practice set):

| set | solver | house baseline |
|-----|--------|----------------|
| practice | 658,232 (19.9 moves) | 585,405 (21.8) |
| fresh seed 1 | 639,623 (19.9) | 572,238 (21.6) |
| fresh seed 2 | 665,699 (19.5) | 566,134 (21.9) |
| fresh seed 3 | 704,118 (19.2) | 577,355 (22.0) |
| fresh seed 4 | 703,033 (19.9) | 611,395 (21.9) |
| fresh seed 5 | 666,512 (19.6) | 579,478 (21.7) |

Wall time per 10-cube set: 5–9 s (limit 60 s). Output verified
byte-identical across two runs.

## License

MIT — see `LICENSE`.
