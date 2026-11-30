# What The User Looks For

The search rules belong to the user. They are not in this file: they live in the personal folder
(`../<repo folder name>-personal/`), mostly in `config.json`. This file says which kinds of rules a search has,
where each one lives, and how the lead agent turns a user decision into a rule.

An ad that meets every rule is **ideal**. Only ideal ads get a message on their own (from the instant sender or a
scan). Unknown facts (warm rent, size, street, move-in date, floor) never block: the message asks about them.

## Where each rule lives

| Rule | Where | Example (`personal-template/config.json`) |
| --- | --- | --- |
| The place you go to most days | `office` {name, lat, lon} | Alexanderplatz, 52.5219, 13.4132 |
| Ads the radar keeps at all | `keepMaxRentWarm` (€ warm per month) | 1500 |
| First and last move-in day | `ideal.moveInEarliest`, `ideal.moveInLatest` | 2027-03-01, 2027-04-01 |
| Whole flat (long lease) | `ideal.flat` {maxRentWarm, minSizeM2, maxBikeMin, groundFloorOk} | 1300 €, 40 m², 30 min, false |
| Short let | `ideal.shortLet` {maxRentWarm, maxBikeMin, minMonths} | 1200 €, 25 min, 3 months |
| Room in a shared flat (WG) | `ideal.room` {maxRentWarm, maxWalkMin, minMonths} | 700 €, 40 min on foot, 2 months |
| Households that rule the user out | `ideal.householdBlocks` | women only, two persons only |
| First message within minutes | `instantSender` {enabled, provider, model, fromHour, toHour} | off, claude, 8 to 23 |
| Sites where anyone can post (scam price checks) | `privateSites` | [] |
| Try it with fake ads | `demoSite` {enabled, port} | off, 4480 |
| Flags that always block | `BLOCKING_FLAGS` in `src/ideal.ts` | see below |
| Facts the agents may share | `profile.md` | name, phone, household, documents |

`src/settings.ts` reads `config.json` and gives a default for each missing value. `src/ideal.ts` (`ideal_misses`)
applies the rules and says in words what keeps an ad from being ideal; the dashboard shows those words.
The dashboard filters (for example "Min size") only change the view. They are not rules.

## The kinds of rules

- **Budget.** Always the warm rent (everything per month, see `berlin.md`). When a site shows only the cold rent,
  the radar estimates the warm rent, and the estimate counts. Each kind of place has its own limit. A far place
  that is worth it only when it is cheap needs a new kind of rule (code, see below).
- **Size.** `ideal.flat.minSizeM2`, for flats only. Rooms have no size rule.
- **Distance to the office.** Flats by bike (`maxBikeMin`), rooms on foot (`maxWalkMin`), to the `office` point
  (`berlin.md`, "Distance to the office"). An ad with only a district gets the district center, a guess: the
  message asks for the street.
- **Move-in dates.** An ad free after `moveInLatest` is not ideal, and one free before `moveInEarliest` is not
  either. If a flat free a bit earlier is fine (you start paying earlier), move `moveInEarliest` back and let the
  message ask for your start date.
- **Short lets and long leases.** The radar flags a sublet or a lease with an end date as `temporary`, and a stay
  limited to a year or more as `fixed term` (`berlin.md`). `fixed term` counts as a normal flat. A `temporary` flat
  uses the `shortLet` limits and must last at least `minMonths`, counted from `moveInLatest` (a known end date is
  checked against that day).
- **WG rooms.** `room` limits, plus the flag `commuter room` (a Pendlerzimmer, weekdays only, rarely an
  Anmeldung). Set `room.maxRentWarm` to 0 to never write to rooms.
- **Household.** `ideal.householdBlocks` lists the household flags that rule the user out, from `single only`,
  `women only` and `two persons only` (default `["women only", "two persons only"]`). A flat or room with a listed
  flag is never ideal. A couple adds `single only` and removes `two persons only`; a woman removes `women only`.
- **Ground floor.** `groundFloorOk: false` blocks the ground floor. Hochparterre and Souterrain count as ground
  floor. When the ad text says nothing, a scan agent looks at the photos; a ground floor seen there is not written to.
- **Anmeldung.** You need it for a main home (`berlin.md`). The flag `no Anmeldung` blocks. When an ad does not
  say, the message asks.
- **No WBS.** The flag `WBS needed` blocks, because most newcomers do not have this permit. A user who has one
  needs a code change (remove the flag from `BLOCKING_FLAGS`, with a test).
- **Other blocking flags:** `swap only` (a Tausch), `scam risk`, `ad deleted`, `wanted ad` (someone looking, not
  offering), `Ablöse` (a payment for furniture or fittings; "keine Ablöse" and "ablösefrei" are not flagged),
  `needs renovation` (such flats are empty, so they never fit a furnished search), and a flat
  the user hid.
- **Only recent ads.** The radar keeps ads from the last 7 days. Saved (★) and contacted (✉) flats stay.
- **Wishes only an agent can judge**, for example "furnished: at least a bed and a kitchen" or "a live video call
  before any promise". The radar cannot check them. Write them as short lines under "Search wishes" in
  `profile.md`; the agents judge them from the ad text and photos before they write, and ask when it is unclear.

## A plan that works for newcomers

Without an Anmeldung and a SCHUFA (`berlin.md`), most landlords do not give a newcomer a long lease. A common plan:

1. A short let or sublet first, as long as possible, where the Anmeldung is allowed.
2. The Bürgeramt appointment for the Anmeldung, booked early: the free dates are weeks away.
3. A German bank account after the Anmeldung, then a SCHUFA, then a long lease.

Keep writing to long leases too: some landlords accept other proof. Senders write to short lets first, the longest
stay first. Agents never order a SCHUFA report.

## How the lead agent turns a decision into a rule

Every wish or decision the user writes is a rule for all flats, at once, without being asked. A "too far",
"too expensive" or "good as a first place" about one flat is a rule for every flat.

1. **Find the place.** A new number for a rule that exists goes in `config.json` (for "too far" about a flat at
   35 min by bike, set `maxBikeMin` under 35). A new kind of rule goes in `src/ideal.ts`, or as a new flag in
   `src/listing.ts`, always with a test (`src/ideal.test.ts`, `src/listing.test.ts`). If it needs a number, add the
   field to `src/settings.ts` and `personal-template/config.json` too. A wish only an agent can judge goes in
   `profile.md`.
2. **No number given?** Pick one from the user's examples, say which, and ask once.
3. **Restart the radar.** It reads `config.json` only at start (`operations.md`).
4. **Check the effect.** Compare the ideal flats on the dashboard before and after (in `/api/state`, an ideal flat
   has an empty `idealMisses`). More ideal flats than the senders can write to in a day: suggest tighter limits.
   None for a week: suggest looser ones.
5. **Tell the user** in one line what changed.

Never commit the personal folder. The rules in `config.json` stay private; only code and these instructions are
committed.
