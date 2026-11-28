# Renting In Berlin

## Words on the ads

- **Kaltmiete** (cold rent): the rent without costs. **Warmmiete** / **Gesamtmiete** (warm / total rent): everything
  you pay each month, with service costs (**Nebenkosten**) and heating (**Heizkosten**). "Warm without heating" is
  not warm: ask what heating costs.
- When a site shows only the cold rent, the radar adds about 3 €/m² and marks the warm rent with `~`
  (`SERVICE_COSTS_PER_M2` in `src/listing.ts`).
- **Kaution**: the deposit. **Ablöse** / **Abstand**: a payment to the old tenant for furniture or fittings.
- **WBS** (Wohnberechtigungsschein): a permit for social housing. Flats that need it say "WBS erforderlich".
- **Anmeldung**: registering your address at the city office (**Bürgeramt**). You need it for a bank account, a tax
  id and a SCHUFA. The landlord gives you a form for it, the **Wohnungsgeberbestätigung**. "Ohne Anmeldung" means
  you cannot register there. The radar flags it.
- **SCHUFA**: the German credit report. A newcomer has none: the file starts with the first German contract that
  reports to it, usually a bank account after the Anmeldung. Other proof for landlords: a work contract, recent
  payslips or bank statements, a credit report from your home country, a reference from your current landlord.
- **Zwischenmiete**, **Untermiete**, **befristet**: a sublet, or a lease with an end date. The radar flags it as
  "temporary". When the ad states a limit of a year or more ("Mietdauer: 12 bis 24 Monate", "befristet auf 2
  Jahre"), it shows "fixed term" instead, and that counts as a normal flat.
- **Hauptmietvertrag**: a normal lease with the landlord. **Hauptmieter**: the main tenant who sublets. A sublet
  needs the landlord's OK in writing. **Hausverwaltung**: the company that manages a building.
- **Nachmieter**: a new tenant who takes over a lease when the old tenant leaves early.
- **WG** (Wohngemeinschaft): a shared flat. **Pendlerzimmer**: a room for commuters, weekdays only, rarely with an
  Anmeldung.
- **Tausch** / **Wohnungstausch**: a swap. Only for people who give their own flat in return. The radar flags it.
  Tenants swap to keep their old, cheap rent: at the state housing companies the new tenant takes over the other's
  cold rent, and new contracts cost much more. So swap ads show very low prices.
- **möbliert** / **eingerichtet**: furnished. **teilmöbliert**: partly furnished. **unmöbliert**: not furnished. The
  furnished rule must not match "unmöbliert" (a negative lookbehind in the regex).
- **Erdgeschoss** (EG): the ground floor. **Hochparterre** (raised ground floor) and **Souterrain** (half below the
  street) count as ground floor in the radar.
- **VB** (Verhandlungsbasis): the price is open to offers.
- **frei ab**: free from (date).

## Distance to the office

- The office is the `office` setting in the personal `config.json` (`name`, `lat`, `lon`): the place the user goes
  to most days. All bike and walk times on the dashboard are to that point.
- Distance = straight line × 1.3. Bike at 15 km/h, walk at 5 km/h.
- OpenStreetMap Nominatim ignores a postcode next to a district name: "Kreuzberg, 10997, Berlin" gives the district
  center for every postcode. "10997 Berlin" gives the postcode area. So the radar uses the postcode alone when the
  ad has no street. A flat with only a district and no postcode gets the district center, a guess.
- Some sites write "Kreuzberg" for the whole borough Friedrichshain-Kreuzberg, but postcodes 10243-10249 are in
  Friedrichshain. Trust the postcode, not the district name.

## Scam signs

What the radar flags as "scam risk" (`enrich_listing` in `src/listing.ts`), with the reason as an extra flag:

- Scam lines in the text: landlord abroad, keys by post, deposit before viewing, Western Union.
- A flat on a private site (`PRIVATE_SITES` in `src/listing.ts`) under 10 €/m² warm (the cheapest few percent).
- "new seller account": a seller account on a private site, up to 30 days old, offering a flat under 20 €/m² warm.
- "cheap for furnished": a furnished flat on a private site under 15 €/m² warm, unless it is a temporary sublet.
  Furnished flats from established accounts cost much more. Old accounts can be stolen too.
- "low service costs": the ad's warm minus cold rent is under 2 €/m².

Other signs from the Verbraucherzentrale (consumer office) guides on fake ads, not checked by the
radar: text or photos copied from another ad, poor German or English-only replies, money or an ID copy asked before
a viewing, the deal moved to Airbnb, booking.com or email outside the site, time pressure. Exact photo copies
across ads are mostly one landlord's own ads (same site, near ad ids), so exact file hashes do not find scams.
More signs from replies are in `honesty.md`.
