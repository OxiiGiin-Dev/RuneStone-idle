# Angling

Angling is a cast → bite → land model with a 12-upgrade Runic Token shop (the Tidekeeper's Guild), Feeding Frenzies, finds, and Tackle Rigging.
Code: `src/data/angling.ts` (shared pure formulas and tables), `src/engine/angling.ts` (the tick), `src/data/shops.ts` (`TIDEKEEPERS_GUILD`),
`src/data/content.ts` (spots, bait, rigs, Tide Pearls). Checks: `tools/balance/angling.ts` (calculator), `tools/balance/angling-runtime.ts` (real ticks against it).

## The tick
Cast progress `min(2, 1 + speed%/100)` per tick; a cast at 4. Then:
1. **Bite**: `b = min(0.95, 0.5 · (1 + (bite% + bait% · (1 + Baitkeeper potency)) / 100))`. A seized Frenzy skips this roll.
2. **Which fish**: bycatch (the spot's next lower fish) on 20% of bites; a Trolling Rig moves 3 / 6 / 10 points to the spot's own fish.
3. **Land**: `ℓ = slip(W, S) / (1 + (F / P)^2)`, `P = (level + tool power)(1 + power%)`, `S = tool strength + Heavy Line`. A Steady Rig gives a lost fish a second roll with probability 10 / 20 / 30%.
4. A landed fish pays the spot's XP, an extra fish (Double Haul, Silvered Spinner, cape), the finds, one bait (spared by Bait Saver and a Baitkeeper Rig), and a Tide Pearl roll.

## Feeding Frenzy
Rolled once per **free** cast with chance 1/30 × (1 + Brass Astrolabe + cape + Shoal Sense); open for 20 ticks. Seizing it makes the next 5 (+ Frenzy Mastery) casts bites.
Never rolled while one is open or running; never saved; an unseized one lapses (so offline play, which never seizes, is exactly the unattended rate).

## Tackle Rigging
One rig slot. Rigs are reusable and swappable; the next tier consumes the one below from the vault, so an equipped rig is taken off the belt first (`unequipRig`, a click on the rig cell). Tool gating: tier I from tool level 30, II from 54, III from 72.

| Family | I | II | III |
| --- | --- | --- | --- |
| Steady | 10% second landing roll | 20% | 30% |
| Trolling | +2% bite, 3 points of bycatch to own fish | +4%, 6 | +6%, 10 |
| Baitkeeper | bait 20% stronger, used 10% less | 35%, 20% | 50%, 30% |
| Glimmer | finds ×1.15 (not Tide Pearls) | ×1.30 | ×1.50 |

Cost per tier: 3 / 6 / 12 Tide Pearls (21 per family, 84 for all four), plus Artificing 45 (Gloomweave, Mithryl Bar), 68 (Rimesilk, Runesteel Bar), 88 (Rimesilk, Aetherium Bar).
Spare Tide Pearls grind one way into 5 Pearl Fragments (Artificing 60). Tide Pearls and rigs can never be bought or sold.

## Skillcape of Angling
+50% Frenzy frequency and +5% extra fish (replaces the old speed / double / free-bait perks). Angling has no 25/50/75 milestones; the Guild replaces them.

## Progression (live engine, `tools/balance/angling-progress.ts`, 16 Dec 2026)

No milestones, XP not retuned. Hours 1 to 99, best spot at every level:

| Profile | 1→99 | XP/h at 99 |
| --- | --- | --- |
| Casual idle, no rigs | 490 h | 31.6k |
| Casual idle, Steady rig earned as Tide Pearls come | 446 h | 35.6k |
| Geared idle (half the Guild, natural Steady rig) | 337 h | 47.8k |
| Fully optimized idle (Sanctum 5, Haste, full Guild, Steady III, Pearl Lure) | 132 h | 121.5k |
| Fully optimized active (every Frenzy seized) | 112 h | 150.5k |
| Optimized active + Brass Astrolabe | 103 h | 160.5k |

Without the rig and the lure the calculator's strongest idle is 164 h, level with Quarrying (166 h). The 99-only cape perks are not in these rows.

## Collection Log

The 11 Prize catches are Collection Log entries, so they count toward the Trimmed Completionist Cape's log requirement (already-earned capes are unaffected). Tide Pearl: 300 GC nominal value, `noSell`, not buyable (a value of 1 made the Pearl Fragment grind an Exchange flip).
