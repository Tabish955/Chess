/**
 * Regenerate src/openings.generated.ts from the CC0 chess-openings dataset.
 * Usage:
 *   git clone --depth 1 https://github.com/lichess-org/chess-openings /tmp/chess-openings
 *   npx tsx scripts/generate-openings.mts /tmp/chess-openings
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess, makeUci } from 'chessops';
import { parseFen, makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { parsePgn } from 'chessops/pgn';

const sourceDir = process.argv[2] ?? '/tmp/chess-openings';
const outFile = process.argv[3] ?? 'src/openings.generated.ts';
const files = ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv'];
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function startPosition(): Chess {
  const setup = parseFen(START);
  if (setup.isErr) throw new Error('invalid start fen');
  const pos = Chess.fromSetup(setup.value);
  if (pos.isErr) throw new Error('invalid start position');
  return pos.value;
}

function pgnToUcis(pgn: string): string[] {
  const games = parsePgn(pgn);
  if (games.length !== 1 || !games[0].moves) throw new Error(`expected one game with moves: ${pgn}`);
  const pos = startPosition();
  const ucis: string[] = [];
  const walk = (node: typeof games[number]['moves']): void => {
    if (!node) return;
    for (const child of node.children) {
      const move = parseSan(pos, child.data.san);
      if (!move || !pos.isLegal(move)) {
        throw new Error(`illegal SAN ${child.data.san} in ${pgn} at ply ${ucis.length + 1} (${makeFen(pos.toSetup())})`);
      }
      ucis.push(makeUci(move));
      pos.play(move);
      walk(child); // variations are not part of the opening line, but reject malformed branches loudly
      return; // opening lines are mainlines only
    }
  };
  walk(games[0].moves);
  return ucis;
}

const rows: Array<[string, string, string]> = [];
for (const file of files) {
  const text = readFileSync(join(sourceDir, file), 'utf8');
  const lines = text.trim().split('\n');
  const header = lines.shift();
  if (header !== 'eco\tname\tpgn') throw new Error(`unexpected header in ${file}: ${header}`);
  for (const [index, line] of lines.entries()) {
    const [eco, name, pgn] = line.split('\t');
    if (!eco || !name || !pgn) throw new Error(`bad row ${file}:${index + 2}: ${line}`);
    const ucis = pgnToUcis(pgn);
    if (ucis.length === 0) throw new Error(`empty line ${file}:${index + 2}`);
    rows.push([eco, name, ucis.join(' ')]);
  }
}

const header = `// Generated from the lichess-org/chess-openings dataset (CC0, public domain).
// Do not hand-edit. Regenerate with: npx tsx scripts/generate-openings.mts /path/to/chess-openings
export const OPENING_BOOK_GENERATED: ReadonlyArray<readonly [eco: string, name: string, ucis: string]> = [
`;
const body = rows.map(([eco, name, ucis]) => `  [${JSON.stringify(eco)}, ${JSON.stringify(name)}, ${JSON.stringify(ucis)}],`).join('\n');
const footer = `\n];\n`;
writeFileSync(outFile, header + body + footer);
console.log(`wrote ${outFile}: ${rows.length} opening lines`);
