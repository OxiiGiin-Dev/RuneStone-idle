# Saves

| Topic | Rule |
| --- | --- |
| Storage | `localStorage["runestone_save_v2"]`, the JSON of `PlayerState` (`src/engine/core.ts`) |
| Format | `format: "runestone-v2"`, `version: 1` (`SAVE_VERSION`) |
| V1 saves | `runestone_save_v1` is read only to tell a new V2 player it exists; it is never written, changed or removed |
| Loading | `deserialize` parses, migrates version by version, then rebuilds every field on a fresh character: unknown ids dropped, numbers clamped to their ranges, counts never negative, activity progress kept inside the unit |
| Refused | not JSON, not a V2 save, a V1 save, or a newer format: a readable message, never a crash |
| Unreadable on start-up | kept as `runestone_save_v2_unreadable_<time>` and the player is told; a new character starts |
| Quick Save Code | base64 of the same JSON, UTF-8 safe (`toCode` / `fromCode`) |
| Offline | `lastSeen` is written at every save; on return the owed ticks (capped by `rules.offline.capHours`) run through the same `tick`. A clock that moved backwards gives no time |
| Exploits | randomness lives in the save, so reloading cannot re-roll anything; offline time comes only from real elapsed time; inventory changes are atomic |

## Changing the format

Add the field to `PlayerState`, a default in `newPlayer()` and its rebuild in `deserialize()`. That alone keeps old
saves loading. Only when old saves must be converted, bump `SAVE_VERSION` and add `MIGRATIONS[oldVersion]`.
Every change gets a round-trip test in `tools/test/engine.ts` (save → load → save byte-identical).

## Starting V2

V2 starts every player fresh. When V2 replaces V1 on the live site, players see a one-time notice that their V1
character is still stored (untouched) in their browser.
