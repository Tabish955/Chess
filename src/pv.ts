import { Chess, parseUci } from 'chessops';
import { parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';

export function uciLineToSan(fen: string, ucis: string[], limit = 12): string[] {
  const setup = parseFen(fen);
  if (setup.isErr) return [];
  const pos = Chess.fromSetup(setup.value);
  if (pos.isErr) return [];
  const out: string[] = [];
  for (const uci of ucis.slice(0, limit)) {
    const move = parseUci(uci);
    if (!move || !pos.value.isLegal(move)) break;
    out.push(makeSan(pos.value, move));
    pos.value.play(move);
  }
  return out;
}
