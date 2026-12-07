import type { Glicko2Rating, RatingCategory } from './types';

/**
 * KapChess Glicko-2 Rating System
 * Implementation of Mark E. Glickman's Glicko-2 algorithm (2012):
 *   - Default initial rating: 1200
 *   - Default initial RD: 350
 *   - Default initial volatility (sigma): 0.06
 *   - System constant tau: 0.5
 *   - Scale factor: 173.7178 (400 / ln(10))
 *   - Minimum RD floor: 30, Maximum RD ceiling: 350
 */

export const GLICKO2_SCALE = 173.7178;
export const GLICKO2_DEFAULT_RATING = 1200;
export const GLICKO2_DEFAULT_RD = 350;
export const GLICKO2_DEFAULT_VOLATILITY = 0.06;
export const GLICKO2_TAU = 0.5;
export const GLICKO2_EPSILON = 0.000001;
export const GLICKO2_MIN_RD = 30;
export const GLICKO2_MAX_RD = 350;
export const GLICKO2_MIN_RATING = 100;
export const GLICKO2_MAX_RATING = 4000;
export const GLICKO2_PERIOD_MS = 7 * 24 * 60 * 60 * 1000; // 1 week inactivity period

export interface Glicko2Input {
  rating: number;
  rd: number;
  volatility: number;
}

export interface Glicko2OpponentResult {
  rating: number;
  rd: number;
  score: 0 | 0.5 | 1;
}

export interface Glicko2Output {
  rating: number;
  rd: number;
  volatility: number;
  delta: number;
}

export function createDefaultRating(category: RatingCategory, now = Date.now()): Glicko2Rating {
  return {
    category,
    rating: GLICKO2_DEFAULT_RATING,
    rd: GLICKO2_DEFAULT_RD,
    volatility: GLICKO2_DEFAULT_VOLATILITY,
    gamesPlayed: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    peakRating: GLICKO2_DEFAULT_RATING,
    lowestRating: GLICKO2_DEFAULT_RATING,
    provisional: true,
    lastUpdatedAt: now,
  };
}

export function isProvisional(gamesPlayed: number, rd: number): boolean {
  return gamesPlayed < 10 || rd > 110;
}

function toMu(rating: number): number {
  return (rating - 1500) / GLICKO2_SCALE;
}

function toPhi(rd: number): number {
  return rd / GLICKO2_SCALE;
}

function g(phi: number): number {
  return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
}

function E(mu: number, muJ: number, phiJ: number): number {
  return 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));
}

/**
 * Apply RD inflation for inactivity periods (if a player hasn't played in a while).
 */
export function applyInactivityDecay(rd: number, volatility: number, elapsedMs: number): number {
  if (elapsedMs <= GLICKO2_PERIOD_MS) return rd;
  const periods = Math.min(52, Math.floor(elapsedMs / GLICKO2_PERIOD_MS));
  if (periods <= 0) return rd;
  const phi = toPhi(rd);
  const inflatedPhi = Math.sqrt(phi * phi + periods * volatility * volatility);
  return Math.min(GLICKO2_MAX_RD, Math.max(GLICKO2_MIN_RD, inflatedPhi * GLICKO2_SCALE));
}

/**
 * Pure Glicko-2 update for one player against 1+ opponents in a rating period.
 */
export function updateGlicko2(
  player: Glicko2Input,
  results: Glicko2OpponentResult[]
): Glicko2Output {
  const mu = toMu(player.rating);
  const phi = toPhi(Math.min(GLICKO2_MAX_RD, Math.max(GLICKO2_MIN_RD, player.rd)));
  const sigma = Math.max(0.01, Math.min(0.25, player.volatility));

  if (results.length === 0) {
    const newPhi = Math.sqrt(phi * phi + sigma * sigma);
    const newRd = Math.min(GLICKO2_MAX_RD, Math.max(GLICKO2_MIN_RD, newPhi * GLICKO2_SCALE));
    return {
      rating: player.rating,
      rd: Math.round(newRd * 100) / 100,
      volatility: sigma,
      delta: 0,
    };
  }

  let vInv = 0;
  let deltaSum = 0;

  for (const opp of results) {
    const muJ = toMu(opp.rating);
    const phiJ = toPhi(Math.min(GLICKO2_MAX_RD, Math.max(GLICKO2_MIN_RD, opp.rd)));
    const gJ = g(phiJ);
    const eJ = E(mu, muJ, phiJ);
    vInv += gJ * gJ * eJ * (1 - eJ);
    deltaSum += gJ * (opp.score - eJ);
  }

  const v = 1 / Math.max(vInv, 1e-12);
  const delta = v * deltaSum;

  // Step 5: Compute new volatility sigma' via Illinois algorithm
  const a = Math.log(sigma * sigma);
  const tauSq = GLICKO2_TAU * GLICKO2_TAU;
  const phiSq = phi * phi;

  const f = (x: number): number => {
    const ex = Math.exp(x);
    const denom = phiSq + v + ex;
    const term1 = (ex * (delta * delta - phiSq - v - ex)) / (2 * denom * denom);
    const term2 = (x - a) / tauSq;
    return term1 - term2;
  };

  let A = a;
  let B: number;
  if (delta * delta > phiSq + v) {
    B = Math.log(delta * delta - phiSq - v);
  } else {
    let k = 1;
    while (f(a - k * GLICKO2_TAU) < 0 && k < 100) {
      k++;
    }
    B = a - k * GLICKO2_TAU;
  }

  let fA = f(A);
  let fB = f(B);
  let iter = 0;

  while (Math.abs(B - A) > GLICKO2_EPSILON && iter < 100) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA = fA / 2;
    }
    B = C;
    fB = fC;
    iter++;
  }

  const sigmaPrime = Math.max(0.01, Math.min(0.25, Math.exp(A / 2)));

  // Step 6 & 7: Update phi and mu
  const phiStar = Math.sqrt(phiSq + sigmaPrime * sigmaPrime);
  const phiPrime = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muPrime = mu + phiPrime * phiPrime * deltaSum;

  const rawRating = GLICKO2_SCALE * muPrime + 1500;
  const clampedRating = Math.round(
    Math.min(GLICKO2_MAX_RATING, Math.max(GLICKO2_MIN_RATING, rawRating))
  );
  const clampedRd =
    Math.round(
      Math.min(GLICKO2_MAX_RD, Math.max(GLICKO2_MIN_RD, GLICKO2_SCALE * phiPrime)) * 100
    ) / 100;

  return {
    rating: clampedRating,
    rd: clampedRd,
    volatility: Math.round(sigmaPrime * 100000) / 100000,
    delta: clampedRating - Math.round(player.rating),
  };
}

/**
 * Convenience helper for a head-to-head rated match between White and Black.
 */
export function calculateMatchRatingUpdate(
  white: Glicko2Rating,
  black: Glicko2Rating,
  whiteScore: 0 | 0.5 | 1,
  now = Date.now()
): { white: Glicko2Rating; black: Glicko2Rating; whiteDelta: number; blackDelta: number } {
  const whiteDecayedRd = applyInactivityDecay(white.rd, white.volatility, now - white.lastUpdatedAt);
  const blackDecayedRd = applyInactivityDecay(black.rd, black.volatility, now - black.lastUpdatedAt);

  const whiteRes = updateGlicko2(
    { rating: white.rating, rd: whiteDecayedRd, volatility: white.volatility },
    [{ rating: black.rating, rd: blackDecayedRd, score: whiteScore }]
  );
  const blackScore = (1 - whiteScore) as 0 | 0.5 | 1;
  const blackRes = updateGlicko2(
    { rating: black.rating, rd: blackDecayedRd, volatility: black.volatility },
    [{ rating: white.rating, rd: whiteDecayedRd, score: blackScore }]
  );

  const wGames = white.gamesPlayed + 1;
  const bGames = black.gamesPlayed + 1;

  const nextWhite: Glicko2Rating = {
    ...white,
    rating: whiteRes.rating,
    rd: whiteRes.rd,
    volatility: whiteRes.volatility,
    gamesPlayed: wGames,
    wins: white.wins + (whiteScore === 1 ? 1 : 0),
    draws: white.draws + (whiteScore === 0.5 ? 1 : 0),
    losses: white.losses + (whiteScore === 0 ? 1 : 0),
    peakRating: Math.max(white.peakRating, whiteRes.rating),
    lowestRating: white.gamesPlayed === 0 ? whiteRes.rating : Math.min(white.lowestRating, whiteRes.rating),
    provisional: isProvisional(wGames, whiteRes.rd),
    lastUpdatedAt: now,
  };

  const nextBlack: Glicko2Rating = {
    ...black,
    rating: blackRes.rating,
    rd: blackRes.rd,
    volatility: blackRes.volatility,
    gamesPlayed: bGames,
    wins: black.wins + (blackScore === 1 ? 1 : 0),
    draws: black.draws + (blackScore === 0.5 ? 1 : 0),
    losses: black.losses + (blackScore === 0 ? 1 : 0),
    peakRating: Math.max(black.peakRating, blackRes.rating),
    lowestRating: black.gamesPlayed === 0 ? blackRes.rating : Math.min(black.lowestRating, blackRes.rating),
    provisional: isProvisional(bGames, blackRes.rd),
    lastUpdatedAt: now,
  };

  return {
    white: nextWhite,
    black: nextBlack,
    whiteDelta: whiteRes.delta,
    blackDelta: blackRes.delta,
  };
}

/**
 * Expected win probability between two ratings (for UI preview & anti-farming).
 */
export function expectedScore(ratingA: number, rdA: number, ratingB: number, rdB: number): number {
  const phiCombined = Math.sqrt(toPhi(rdA) ** 2 + toPhi(rdB) ** 2);
  return E(toMu(ratingA), toMu(ratingB), phiCombined);
}
