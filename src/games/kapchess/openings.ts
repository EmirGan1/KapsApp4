import { Chess } from 'chess.js';
import type { OpeningEntry, PieceColor } from './types';

interface RawOpeningDef {
  eco: string;
  name: string;
  moves: string[];
  family: string;
  ideas: string;
  trap?: string;
  forColor: PieceColor;
}

const RAW_OPENINGS: RawOpeningDef[] = [
  // A00-A99: Flank Openings
  { eco: 'A00', name: 'Polish (Orangutan) Opening', moves: ['b4'], family: 'Flank', ideas: 'Seize queenside space immediately and prepare Bb2.', forColor: 'w' },
  { eco: 'A01', name: 'Nimzo-Larsen Attack', moves: ['b3'], family: 'Flank', ideas: 'Hypermodern control of e5 via fianchettoed dark-squared bishop.', forColor: 'w' },
  { eco: 'A02', name: 'Bird’s Opening', moves: ['f4'], family: 'Flank', ideas: 'Claim e5 directly and aim for a kingside attack.', forColor: 'w' },
  { eco: 'A04', name: 'Réti Opening', moves: ['Nf3'], family: 'Flank', ideas: 'Flexible knight development keeping central pawn tension.', forColor: 'w' },
  { eco: 'A06', name: 'Réti Opening: Classical', moves: ['Nf3', 'd5', 'c4'], family: 'Flank', ideas: 'Undermine Black’s d5 center from the flank.', forColor: 'w' },
  { eco: 'A07', name: 'King’s Indian Attack', moves: ['Nf3', 'd5', 'g3'], family: 'Flank', ideas: 'Universal setup with Bg2, O-O, d3, and e4 kingside storm.', forColor: 'w' },
  { eco: 'A10', name: 'English Opening', moves: ['c4'], family: 'English', ideas: 'Fight for d5 from the flank and play a reversed Sicilian.', forColor: 'w' },
  { eco: 'A20', name: 'English Opening: Reversed Sicilian', moves: ['c4', 'e5'], family: 'English', ideas: 'Asymmetrical central fight with Nc3 and g3.', forColor: 'w' },
  { eco: 'A30', name: 'English Opening: Symmetrical', moves: ['c4', 'c5'], family: 'English', ideas: 'Balanced pawn tension with key breaks on d4 or b4.', forColor: 'b' },
  { eco: 'A40', name: 'Queen’s Pawn Game', moves: ['d4'], family: 'Closed', ideas: 'Stake a classical central claim protected by the queen.', forColor: 'w' },
  { eco: 'A45', name: 'Trompowsky Attack', moves: ['d4', 'Nf6', 'Bg5'], family: 'Indian', ideas: 'Bypass main Indian theory by threatening to double Black’s pawns.', forColor: 'w' },
  { eco: 'A46', name: 'Torre Attack', moves: ['d4', 'Nf6', 'Nf3', 'e6', 'Bg5'], family: 'Indian', ideas: 'Solid pin on the f6 knight with comfortable piece play.', forColor: 'w' },
  { eco: 'A57', name: 'Benko Gambit', moves: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'b5'], family: 'Benoni', ideas: 'Sacrifice a pawn for lasting pressure on the a- and b-files.', forColor: 'b' },
  { eco: 'A80', name: 'Dutch Defense', moves: ['d4', 'f5'], family: 'Dutch', ideas: 'Immediately contest e4 and build a kingside offensive.', forColor: 'b' },

  // B00-B99: Semi-Open Games
  { eco: 'B00', name: 'King’s Pawn Opening', moves: ['e4'], family: 'Open', ideas: 'Control d5 and f5 while freeing queen and king’s bishop.', forColor: 'w' },
  { eco: 'B01', name: 'Scandinavian Defense', moves: ['e4', 'd5'], family: 'Semi-Open', ideas: 'Challenge White’s e4 pawn on move 1 for rapid piece development.', forColor: 'b' },
  { eco: 'B02', name: 'Alekhine’s Defense', moves: ['e4', 'Nf6'], family: 'Semi-Open', ideas: 'Provoke White’s pawns forward to attack them later.', forColor: 'b' },
  { eco: 'B06', name: 'Modern Defense', moves: ['e4', 'g6'], family: 'Semi-Open', ideas: 'Fianchetto on g7 and strike White’s broad center dynamically.', forColor: 'b' },
  { eco: 'B07', name: 'Pirc Defense', moves: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6'], family: 'Semi-Open', ideas: 'Hypermodern counterattack targeting White’s central pawns.', forColor: 'b' },
  { eco: 'B10', name: 'Caro-Kann Defense', moves: ['e4', 'c6'], family: 'Caro-Kann', ideas: 'Prepare d5 with rock-solid pawn structure and active light bishop.', forColor: 'b' },
  { eco: 'B12', name: 'Caro-Kann: Advance Variation', moves: ['e4', 'c6', 'd4', 'd5', 'e5'], family: 'Caro-Kann', ideas: 'White grabs space; Black develops Bf5 and attacks the chain with c5.', forColor: 'b' },
  { eco: 'B13', name: 'Caro-Kann: Exchange Variation', moves: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5'], family: 'Caro-Kann', ideas: 'Open e-file and minority attack plans for both sides.', forColor: 'w' },
  { eco: 'B20', name: 'Sicilian Defense', moves: ['e4', 'c5'], family: 'Sicilian', ideas: 'Unbalanced fight for d4; Black trades flank c-pawn for central d-pawn.', forColor: 'b' },
  { eco: 'B21', name: 'Sicilian: Smith-Morra Gambit', moves: ['e4', 'c5', 'd4', 'cxd4', 'c3'], family: 'Sicilian', ideas: 'Sacrifice a pawn for rapid open-file development and tactical shots.', trap: 'Beware Bc4 and Nd5 sacrifices on e6/f7.', forColor: 'w' },
  { eco: 'B22', name: 'Sicilian: Alapin Variation', moves: ['e4', 'c5', 'c3'], family: 'Sicilian', ideas: 'Build a full pawn center with d4 while sidestepping sharp Open Sicilian theory.', forColor: 'w' },
  { eco: 'B23', name: 'Sicilian: Closed Variation', moves: ['e4', 'c5', 'Nc3'], family: 'Sicilian', ideas: 'Avoid d4 early and build a slow kingside pawn storm.', forColor: 'w' },
  { eco: 'B30', name: 'Sicilian: Rossolimo Variation', moves: ['e4', 'c5', 'Nf3', 'Nc6', 'Bb5'], family: 'Sicilian', ideas: 'Damage Black’s queenside structure or seize dark squares.', forColor: 'w' },
  { eco: 'B33', name: 'Sicilian: Sveshnikov', moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e5'], family: 'Sicilian', ideas: 'Accept a backward d6 pawn for fierce active piece play.', forColor: 'b' },
  { eco: 'B70', name: 'Sicilian: Dragon Variation', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'], family: 'Sicilian', ideas: 'Razor-sharp opposite-side castling race along the g7 diagonal.', forColor: 'b' },
  { eco: 'B90', name: 'Sicilian: Najdorf Variation', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'], family: 'Sicilian', ideas: 'Control b5, prepare e5 or b5, and fight for the full point.', forColor: 'b' },

  // C00-C99: Open Games & French
  { eco: 'C00', name: 'French Defense', moves: ['e4', 'e6'], family: 'French', ideas: 'Solid d5 counterstrike with rich pawn-chain battles.', forColor: 'b' },
  { eco: 'C02', name: 'French: Advance Variation', moves: ['e4', 'e6', 'd4', 'd5', 'e5'], family: 'French', ideas: 'Black attacks the d4 base immediately with c5 and Qb6.', forColor: 'b' },
  { eco: 'C11', name: 'French: Classical Variation', moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6'], family: 'French', ideas: 'Direct tension against e4 leading to dynamic middlegames.', forColor: 'b' },
  { eco: 'C20', name: 'King’s Pawn Game: Open', moves: ['e4', 'e5'], family: 'Open', ideas: 'Classical symmetrical battle for central squares.', forColor: 'w' },
  { eco: 'C25', name: 'Vienna Game', moves: ['e4', 'e5', 'Nc3'], family: 'Open', ideas: 'Flexible setup preparing f4 or g3 without blocking the f-pawn.', forColor: 'w' },
  { eco: 'C30', name: 'King’s Gambit', moves: ['e4', 'e5', 'f4'], family: 'Open', ideas: 'Romantic gambit deflecting e5 to build a crushing center and open f-file.', forColor: 'w' },
  { eco: 'C41', name: 'Philidor Defense', moves: ['e4', 'e5', 'Nf3', 'd6'], family: 'Open', ideas: 'Solid defense supporting e5, though slightly passive.', trap: 'Watch out for Legal’s Mate if Black pins prematurely with Bg4!', forColor: 'b' },
  { eco: 'C42', name: 'Petrov’s Defense', moves: ['e4', 'e5', 'Nf3', 'Nf6'], family: 'Open', ideas: 'Counterattack e4 immediately for an ultra-solid symmetrical game.', trap: 'After Nxe5 Nxe4?? Qe2 wins material!', forColor: 'b' },
  { eco: 'C45', name: 'Scotch Game', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4'], family: 'Open', ideas: 'Open the center early to claim space and active minor pieces.', forColor: 'w' },
  { eco: 'C47', name: 'Four Knights Game', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6'], family: 'Open', ideas: 'Rapid harmonious development of all four knights.', forColor: 'w' },
  { eco: 'C50', name: 'Italian Game', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'], family: 'Italian', ideas: 'Aim directly at f7 and prepare c3-d4 or castling.', forColor: 'w' },
  { eco: 'C51', name: 'Evans Gambit', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4'], family: 'Italian', ideas: 'Sacrifice the b-pawn to gain tempos for c3, d4, and a ferocious attack.', forColor: 'w' },
  { eco: 'C54', name: 'Italian: Giuoco Piano', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3'], family: 'Italian', ideas: 'Classical buildup with d3/d4 and long-term maneuvering.', forColor: 'w' },
  { eco: 'C57', name: 'Italian: Fried Liver / Two Knights', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5'], family: 'Italian', ideas: 'Immediate tactical assault on f7.', trap: 'After d5 exd5 Nxd5?? Nxf7! Kxf7 Qf3+ launches the Fried Liver Attack.', forColor: 'w' },
  { eco: 'C60', name: 'Ruy Lopez (Spanish Game)', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'], family: 'Ruy Lopez', ideas: 'Put indirect pressure on e5 and build enduring strategic initiative.', forColor: 'w' },
  { eco: 'C65', name: 'Ruy Lopez: Berlin Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6'], family: 'Ruy Lopez', ideas: 'Iron-solid defense favored at World Championship level.', forColor: 'b' },
  { eco: 'C70', name: 'Ruy Lopez: Morphy Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4'], family: 'Ruy Lopez', ideas: 'Put the question to White’s bishop and keep b5 in reserve.', trap: 'Watch for Noah’s Ark Trap trapping the light bishop on b3!', forColor: 'b' },

  // D00-D99: Closed & Semi-Closed
  { eco: 'D00', name: 'London System', moves: ['d4', 'd5', 'Bf4'], family: 'London', ideas: 'Reliable triangle structure (d4, e3, c3) with active dark bishop.', forColor: 'w' },
  { eco: 'D02', name: 'London System (Nf3 first)', moves: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4'], family: 'London', ideas: 'Flexible London setup controlling e5.', forColor: 'w' },
  { eco: 'D06', name: 'Queen’s Gambit', moves: ['d4', 'd5', 'c4'], family: 'Queen’s Gambit', ideas: 'Offer the wing c-pawn to deflect Black’s d5 central pawn.', forColor: 'w' },
  { eco: 'D10', name: 'Slav Defense', moves: ['d4', 'd5', 'c4', 'c6'], family: 'Queen’s Gambit', ideas: 'Defend d5 while keeping the c8-bishop diagonal open.', forColor: 'b' },
  { eco: 'D20', name: 'Queen’s Gambit Accepted', moves: ['d4', 'd5', 'c4', 'dxc4'], family: 'Queen’s Gambit', ideas: 'Give up the center temporarily to gain free piece development and c5.', forColor: 'b' },
  { eco: 'D30', name: 'Queen’s Gambit Declined', moves: ['d4', 'd5', 'c4', 'e6'], family: 'Queen’s Gambit', ideas: 'Classical solid defense fighting for central equality.', forColor: 'b' },
  { eco: 'D35', name: 'QGD: Exchange Variation', moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5'], family: 'Queen’s Gambit', ideas: 'Carlsbad structure with minority attack (b4-b5) or central e4 break.', forColor: 'w' },
  { eco: 'D80', name: 'Grünfeld Defense', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5'], family: 'Grünfeld', ideas: 'Let White build a big center, then demolish it with Bg7 and c5.', forColor: 'b' },

  // E00-E99: Indian Defenses
  { eco: 'E00', name: 'Catalan Opening', moves: ['d4', 'Nf6', 'c4', 'e6', 'g3'], family: 'Catalan', ideas: 'Combine Queen’s Gambit pressure with a powerful g2 fianchetto bishop.', forColor: 'w' },
  { eco: 'E12', name: 'Queen’s Indian Defense', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6'], family: 'Indian', ideas: 'Control e4 with Bb7 and maintain flexible pawn structure.', forColor: 'b' },
  { eco: 'E20', name: 'Nimzo-Indian Defense', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'], family: 'Nimzo-Indian', ideas: 'Pin the c3 knight to control e4 and threaten doubled c-pawns.', forColor: 'b' },
  { eco: 'E60', name: 'King’s Indian Defense', moves: ['d4', 'Nf6', 'c4', 'g6'], family: 'King’s Indian', ideas: 'Dynamic counterattack preparing e5 and a fierce kingside pawn storm.', forColor: 'b' },
  { eco: 'E70', name: 'King’s Indian: Classical', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6'], family: 'King’s Indian', ideas: 'White expands on the queenside while Black storms with f5-f4.', forColor: 'b' },
  { eco: 'E80', name: 'King’s Indian: Sämisch', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'f3'], family: 'King’s Indian', ideas: 'Fortify e4 and prepare Be3, Qd2, and a kingside attack.', forColor: 'w' },
];

function computeFen(moves: string[]): string {
  const c = new Chess();
  for (const m of moves) {
    c.move(m);
  }
  return c.fen();
}

export const OPENING_BOOK: OpeningEntry[] = RAW_OPENINGS.map((o) => ({
  eco: o.eco,
  name: o.name,
  movesSan: o.moves,
  fen: computeFen(o.moves),
  family: o.family,
  ideas: o.ideas,
  trap: o.trap,
  forColor: o.forColor,
}));

/**
 * Detect the deepest matching ECO opening from a sequence of SAN moves.
 */
export function detectOpening(movesSan: string[]): { eco: string; name: string; matchedPlies: number } {
  let best: OpeningEntry | null = null;
  let bestLen = 0;

  for (const entry of OPENING_BOOK) {
    if (entry.movesSan.length > movesSan.length) continue;
    let matches = true;
    for (let i = 0; i < entry.movesSan.length; i++) {
      if (entry.movesSan[i] !== movesSan[i]) {
        matches = false;
        break;
      }
    }
    if (matches && entry.movesSan.length > bestLen) {
      best = entry;
      bestLen = entry.movesSan.length;
    }
  }

  if (!best) {
    return { eco: 'A00', name: 'Unclassified Opening', matchedPlies: 0 };
  }
  return { eco: best.eco, name: best.name, matchedPlies: bestLen };
}

/**
 * Get known book continuations from a given SAN move prefix.
 */
export function getOpeningContinuations(prefixSan: string[]): Array<{
  san: string;
  eco: string;
  name: string;
  family: string;
  ideas: string;
}> {
  const map = new Map<string, { san: string; eco: string; name: string; family: string; ideas: string }>();

  for (const entry of OPENING_BOOK) {
    if (entry.movesSan.length <= prefixSan.length) continue;
    let ok = true;
    for (let i = 0; i < prefixSan.length; i++) {
      if (entry.movesSan[i] !== prefixSan[i]) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const nextSan = entry.movesSan[prefixSan.length];
    if (!map.has(nextSan)) {
      map.set(nextSan, {
        san: nextSan,
        eco: entry.eco,
        name: entry.name,
        family: entry.family,
        ideas: entry.ideas,
      });
    }
  }

  return Array.from(map.values());
}
