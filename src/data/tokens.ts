// Runic Tokens: one account-wide currency earned by training. Not an item: it cannot be sold, bought, traded or crafted.
/** Configuration. Every number here is tunable; the tests and the calculator read it from here. */
export const TOKENS = {
  /** Mean eligible training time per token, in seconds (about one token per two hours). */
  meanSeconds: 7200,
  /** Eligible time is rolled in blocks of this many seconds. A block must keep its chance under 1% (see `tokenChance`). */
  rollSeconds: 60,
  /** The longest block permitted, in seconds: the chance of a block must stay under this ceiling. */
  maxChance: 0.01,
};
/** Chance of a token for `seconds` of eligible training: 1 - e^(-t / mean). Splitting a long activity into blocks keeps the same rate,
 *  because each block is an independent draw from this same law (the chance of none in t1 + t2 is the product of the chances of none in each). */
export const tokenChance = (seconds: number) => 1 - Math.exp(-seconds / TOKENS.meanSeconds);
/** Ticks (600 ms) in one block. */
export const tokenRollTicks = (tickMs = 600) => Math.round(TOKENS.rollSeconds * 1000 / tickMs);
/** Expected tokens per hour of eligible training with these blocks. */
export const tokensPerHour = () => 3600 / TOKENS.rollSeconds * tokenChance(TOKENS.rollSeconds);
