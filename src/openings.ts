/**
 * Local opening book.
 *
 * Each entry is a UCI move sequence (space separated) naming a family or a
 * well-known line. `openingForMoves` performs a longest-prefix match against
 * the current mainline, so specific lines win over their parents
 * ("Italian Game: Two Knights Defense" beats "Italian Game").
 *
 * Coverage is the common corpus, not the full ECO encyclopedia: it exists so
 * the board can name the opening being played without network access. ECO
 * codes follow the usual conventions but are indicative, not authoritative.
 * All move sequences are legal chess (verified by scripts/logic-check.ts).
 */

export interface OpeningMatch {
  eco: string;
  name: string;
}

interface BookEntry extends OpeningMatch {
  ucis: string[];
}

const BOOK: Array<[string, string, string]> = [
  // --- 1-move anchors
  ['B00', "King's Pawn Opening", 'e2e4'],
  ['D00', "Queen's Pawn Game", 'd2d4'],
  ['A04', 'Réti Opening', 'g1f3'],
  ['A10', 'English Opening', 'c2c4'],
  ['A00', "Bird's Opening", 'f2f4'],
  ['A01', 'Nimzo-Larsen Attack', 'b2b3'],
  ['A00', "King's Fianchetto Opening", 'g2g3'],

  // --- 1. e4 e5 (open games)
  ['C20', 'Open Game', 'e2e4 e7e5'],
  ['C40', "King's Knight Opening", 'e2e4 e7e5 g1f3'],
  ['C21', 'Center Game', 'e2e4 e7e5 d2d4'],
  ['C21', 'Center Game: Danish Gambit', 'e2e4 e7e5 d2d4 e5d4 c2c3'],
  ['C23', "Bishop's Opening", 'e2e4 e7e5 f1c4'],
  ['C25', 'Vienna Game', 'e2e4 e7e5 b1c3'],
  ['C30', "King's Gambit", 'e2e4 e7e5 f2f4'],
  ['C33', "King's Gambit Accepted", 'e2e4 e7e5 f2f4 e5f4'],
  ['C39', "King's Gambit Accepted: Kieseritzky Gambit", 'e2e4 e7e5 f2f4 e5f4 g1f3 g7g5 h2h4 g5g4 f3e5'],
  ['C41', "Philidor's Defense", 'e2e4 e7e5 g1f3 d7d6'],
  ['C42', "Petroff's Defense", 'e2e4 e7e5 g1f3 g8f6'],
  ['C42', "Petroff's Defense: Classical Attack", 'e2e4 e7e5 g1f3 g8f6 f3e5 d7d6'],
  ['C44', 'Ponziani Opening', 'e2e4 e7e5 g1f3 b8c6 c2c3'],
  ['C46', 'Three Knights Opening', 'e2e4 e7e5 g1f3 b8c6 b1c3'],
  ['C47', 'Four Knights Game', 'e2e4 e7e5 g1f3 b8c6 b1c3 g8f6'],
  ['C45', 'Scotch Game', 'e2e4 e7e5 g1f3 b8c6 d2d4'],
  ['C45', 'Scotch Game: Classical Variation', 'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4'],
  ['C48', 'Three Knights Opening: Four Knights Game', 'e2e4 e7e5 g1f3 b8c6 b1c3 g8f6 f1b5'],
  ['C50', 'Italian Game', 'e2e4 e7e5 g1f3 b8c6 f1c4'],
  ['C51', 'Italian Game: Evans Gambit', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b2b4'],
  ['C53', 'Italian Game: Classical Variation', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3'],
  ['C54', 'Italian Game: Giuoco Piano', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6'],
  ['C55', 'Italian Game: Two Knights Defense', 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6'],
  ['C57', 'Two Knights Defense: Fried Liver Attack', 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d5 e4d5 f6d5 g5f7'],
  ['C60', 'Ruy Lopez', 'e2e4 e7e5 g1f3 b8c6 f1b5'],
  ['C63', 'Ruy Lopez: Schliemann Defense', 'e2e4 e7e5 g1f3 b8c6 f1b5 f7f5'],
  ['C67', 'Ruy Lopez: Berlin Defense', 'e2e4 e7e5 g1f3 b8c6 f1b5 g8f6'],
  ['C70', 'Ruy Lopez: Modern Steinitz Defense', 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 d7d6'],
  ['C78', 'Ruy Lopez: Archangelsk Defense', 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 b7b5 a4b3 c8b7'],
  ['C84', 'Ruy Lopez: Closed Defense', 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 d7d6 c2c3 e8g8'],
  ['C89', 'Ruy Lopez: Marshall Attack', 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 e8g8 c2c3 d7d5'],

  // --- 1. e4 vs ... (semi-open)
  ['B01', 'Scandinavian Defense', 'e2e4 d7d5'],
  ['B01', 'Scandinavian Defense: Main Line', 'e2e4 d7d5 e4d5 d8d5'],
  ['B02', 'Alekhine Defense', 'e2e4 g8f6'],
  ['B06', 'Modern Defense', 'e2e4 g7g6'],
  ['B07', 'Pirc Defense', 'e2e4 d7d6'],
  ['B00', 'Nimzowitsch Defense', 'e2e4 b8c6'],
  ['B10', 'Caro-Kann Defense', 'e2e4 c7c6'],
  ['B12', 'Caro-Kann Defense: Advance Variation', 'e2e4 c7c6 d2d4 d7d5 e4e5'],
  ['B13', 'Caro-Kann Defense: Exchange Variation', 'e2e4 c7c6 d2d4 d7d5 e4d5'],
  ['B18', 'Caro-Kann Defense: Classical Variation', 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5'],
  ['C00', 'French Defense', 'e2e4 e7e6'],
  ['C02', 'French Defense: Advance Variation', 'e2e4 e7e6 d2d4 d7d5 e4e5'],
  ['C03', 'French Defense: Tarrasch Variation', 'e2e4 e7e6 d2d4 d7d5 b1d2'],
  ['C11', 'French Defense: Classical Variation', 'e2e4 e7e6 d2d4 d7d5 b1c3 g8f6'],
  ['C15', 'French Defense: Winawer Variation', 'e2e4 e7e6 d2d4 d7d5 b1c3 f8b4'],

  // --- Sicilian
  ['B20', 'Sicilian Defense', 'e2e4 c7c5'],
  ['B21', 'Sicilian Defense: Smith-Morra Gambit', 'e2e4 c7c5 d2d4 c5d4 c2c3'],
  ['B22', 'Sicilian Defense: Alapin Variation', 'e2e4 c7c5 c2c3'],
  ['B23', 'Sicilian Defense: Closed Variation', 'e2e4 c7c5 b1c3'],
  ['B30', 'Sicilian Defense: Rossolimo Variation', 'e2e4 c7c5 g1f3 b8c6 f1b5'],
  ['B33', 'Sicilian Defense: Sveshnikov Variation', 'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3 e7e5'],
  ['B34', 'Sicilian Defense: Accelerated Dragon', 'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g7g6'],
  ['B41', 'Sicilian Defense: Kan Variation', 'e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 a7a6'],
  ['B46', 'Sicilian Defense: Taimanov Variation', 'e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 b8c6'],
  ['B51', 'Sicilian Defense: Moscow Variation', 'e2e4 c7c5 g1f3 d7d6 f1b5'],
  ['B56', 'Sicilian Defense: Open Variation', 'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4'],
  ['B57', 'Sicilian Defense: Classical Variation', 'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3 e7e6'],
  ['B70', 'Sicilian Defense: Dragon Variation', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 g7g6'],
  ['B80', 'Sicilian Defense: Scheveningen Variation', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 e7e6'],
  ['B90', 'Sicilian Defense: Najdorf Variation', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6'],

  // --- 1. d4 openings
  ['D06', "Queen's Gambit", 'd2d4 d7d5 c2c4'],
  ['D07', 'Chigorin Defense', 'd2d4 d7d5 c2c4 b8c6'],
  ['D08', 'Albin Countergambit', 'd2d4 d7d5 c2c4 e7e5'],
  ['D10', 'Slav Defense', 'd2d4 d7d5 c2c4 c7c6'],
  ['D20', "Queen's Gambit Accepted", 'd2d4 d7d5 c2c4 d5c4'],
  ['D30', "Queen's Gambit Declined", 'd2d4 d7d5 c2c4 e7e6'],
  ['D35', "Queen's Gambit Declined: Exchange Variation", 'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c4d5 e6d5'],
  ['D43', 'Semi-Slav Defense', 'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 e7e6'],
  ['A51', 'Budapest Gambit', 'd2d4 g8f6 c2c4 e7e5'],
  ['D02', 'London System', 'd2d4 d7d5 g1f3 g8f6 c1f4'],
  ['D02', 'London System', 'd2d4 g8f6 g1f3 e7e6 c1f4'],
  ['D05', 'Colle System', 'd2d4 d7d5 g1f3 g8f6 e2e3 e7e6 b1d2'],
  ['A45', 'Trompowsky Attack', 'd2d4 g8f6 c1g5'],
  ['A46', 'Torre Attack', 'd2d4 g8f6 g1f3 e7e6 c1g5'],

  // --- Indian defenses
  ['E04', 'Catalan Opening', 'd2d4 g8f6 c2c4 e7e6 g2g3'],
  ['E04', 'Catalan Opening: Open Variation', 'd2d4 g8f6 c2c4 e7e6 g2g3 d7d5 f1g2'],
  ['E11', 'Bogo-Indian Defense', 'd2d4 g8f6 c2c4 e7e6 g1f3 f8b4'],
  ['E12', "Queen's Indian Defense", 'd2d4 g8f6 c2c4 e7e6 g1f3 b7b6'],
  ['E20', 'Nimzo-Indian Defense', 'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4'],
  ['E90', "King's Indian Defense", 'd2d4 g8f6 c2c4 g7g6'],
  ['E62', "King's Indian Defense: Fianchetto Variation", 'd2d4 g8f6 c2c4 g7g6 g1f3 f8g7 g2g3 e8g8 f1g2'],
  ['D80', 'Grünfeld Defense', 'd2d4 g8f6 c2c4 g7g6 b1c3 d7d5'],
  ['A57', 'Benko Gambit', 'd2d4 g8f6 c2c4 c7c5 d4d5 b7b5'],
  ['A60', 'Modern Benoni', 'd2d4 g8f6 c2c4 c7c5 d4d5 e7e6'],
  ['A80', 'Dutch Defense', 'd2d4 f7f5'],

  // --- English / Réti and flank
  ['A20', "English Opening: King's English Variation", 'c2c4 e7e5'],
  ['A30', 'English Opening: Symmetrical Variation', 'c2c4 c7c5'],
  ['A07', "King's Indian Attack", 'g1f3 d7d5 g2g3'],
];

const book: BookEntry[] = BOOK.map(([eco, name, moves]) => ({
  eco,
  name,
  ucis: moves.split(' '),
}));

export function openingForMoves(mainlineUci: string[]): OpeningMatch | null {
  let best: BookEntry | null = null;
  for (const entry of book) {
    if (entry.ucis.length > mainlineUci.length) continue;
    let ok = true;
    for (let i = 0; i < entry.ucis.length; i += 1) {
      if (entry.ucis[i] !== mainlineUci[i]) {
        ok = false;
        break;
      }
    }
    if (ok && (!best || entry.ucis.length > best.ucis.length)) best = entry;
  }
  return best ? { eco: best.eco, name: best.name } : null;
}

export const OPENING_BOOK_SIZE = book.length;

/** All move sequences in the book; used by the unit suite to prove they are legal. */
export const OPENING_LINES: string[][] = book.map(entry => entry.ucis);
