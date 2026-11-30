# Checking That People Are Honest

Agents learn and use ways to check that landlords, brokers and posters are honest, and write what they learn here.
The base line: we never pay anything unless it is official. This file is the playbook for replies; the scam signs
in ads are in `berlin.md`.

## The approach: friendly, open, and ask for proof

Do not refuse at the first odd sign: an honest person may just write badly, and a refusal ends the chance.
Stay friendly, say a condition is "kein Problem" in principle, and ask for facts that only an honest offer can
give. Promise nothing that costs money, and send nothing (money, ID, documents) until the facts check out.

Example: a private ad answers that there is a broker fee (Maklergebühr) and that you can move in earlier than you
asked. A good reply: the fee is no problem in principle, but is there a
normal rent contract with the landlord, which broker office is it, and how much is the fee exactly? Plus a viewing
date.

## Questions that show if an offer is real

Ask two or three of these, the ones that fit; never all at once:

- Who signs the rent contract (the owner, a Hausverwaltung, a company)? Is it a normal Hauptmietvertrag or a
  sublet (then: does the main landlord agree in writing)? **Only on a real red flag** (money or documents before a
  viewing, owner abroad, nobody can show the flat): people rarely ask this, so in a normal chat it reads as distrust.
- The full address with house number, and the floor.
- Which broker office (a company name we can look up), when a broker is named.
- The exact amounts: warm rent, deposit, any fee, and what each is for.
- A viewing in person, or a live video call where they walk through the flat (not sent videos or photos).
- Is an Anmeldung possible (the landlord gives the Wohnungsgeberbestätigung)?

## Check the answers

- **Broker:** a real broker has a company with an Impressum (the legal contact page) and a trade permit
  (§ 34c GewO). Search the name.
- **Photos:** a reverse image search (Google Lens) that finds the same photos in another city or an old ad is a
  scam.
- **Address:** Street View should match the house in the photos; the rent should fit the area.
- **Story:** compare each answer with the ad (rooms, size, rent, date). Changing facts are a warning.

## What the law says (Berlin, simple)

- **Broker fee:** the person who hires the broker pays (Bestellerprinzip, § 2 (1a) WoVermittG, since 2015). For a
  flat that was advertised, the landlord hired the broker, so the tenant pays no fee. A fee asked from us is not
  "official": never pay it. We may still ask about it to learn more.
- **Deposit:** at most 3 cold rents, and the tenant may pay it in 3 monthly parts, the first at the start of the
  lease (§ 551 BGB). Pay it only after the contract is signed, to a German account in the landlord's name.
- **Abstand (a payment to leave):** only for furniture or fittings, at a fair value (§ 4a WoVermittG). A payment
  for nothing is void.
- **Anmeldung:** the landlord must give the Wohnungsgeberbestätigung (§ 19 BMG). "No Anmeldung" is a red flag for
  a main home.

## Red flags in replies

- Money before a viewing or before a signed contract: deposit, "reservation", key fee by post, a viewing fee.
- Payment through Western Union, crypto, gift cards, or an "Airbnb / Booking escrow" link.
- The owner is abroad and sends the keys by post, or "a friend gives you the keys".
- ID, passport, SCHUFA or salary slips asked before any viewing.
- Pressure: "many people want it, decide today".
- The chat moves to a chat app or a private email right away.
- No live video, no address, no contract partner named.
- Facts that change between messages, or answers that do not fit the questions (copy-paste scripts).

## Patterns seen, and what to do

Add one general line for each new pattern or a question that worked. No names, ids, addresses or dates.

- **The lead collector.** The answer has no facts: only "thanks for reaching out", only viewing times, only "it is a
  long-term contract", and no street. Ask once for the street with house number, the size and the floor. Two
  answers in a row without a street, or two answers that skip the same questions: tell the user and stop. A poster
  with many different flats and never a price in the posts is often one.
- **The finder's fee.** The poster says it is a relative's flat, pushes a very quick start, and mentions a reward
  for finding a tenant: a lead collector or a scam. One polite no, then hide the flat.
- **A big broker fee on a private ad.** A fast reply with a large fee, no office name and "there is a video but I
  cannot send it": against the Bestellerprinzip, and no proof. Ask once for the office name, the full address, and
  a live video viewing (say that the landlord normally pays the broker). No office name in the answer: tell the
  user it is a scam and stop. Keep talking to test a suspect only when the user says so.
- **Owner away, money first.** "I am not in Berlin, a friend gives you the keys, transfer the money in advance",
  with no address after two asks: a scam pattern. Never talk about money. A live video call costs nothing, so it may
  still go ahead under the call rules in `SKILL.md`; ask for the street and house number before the call, and put
  the call first in the user's summary with the scam signs. Never agree to a key handover through a third person.
- **Owner abroad, but normal.** An owner abroad who writes normally, asks you to wait for a video call and asks no
  money or keys is not a reason to stop. Ask the Anmeldung, the length of the stay and a video time. If money or
  keys by post come up, tell the user.
- **Documents first, no video.** "I check the documents of all applicants before any viewing", "send me SCHUFA,
  income proofs and a rent-debt proof to my email", often from a new account. An identity-theft sign. Answer once:
  documents come after a live video tour, and ask a video time and who signs. If the next answer again wants
  documents first, or refuses any video, stop and hide the flat. This pattern usually ends in a refusal within two
  messages, so ask only once. "Documents first" plus "nobody can show the flat" (the owner lives in another city)
  is two red flags together: ask who shows the flat and who signs, and send nothing.
- **Off the site.** "Contact me only via email": keep the chat on the site, never send our email address first,
  and ask the normal facts once. If the next answer is again "email" or has no facts, tell the user it is a scam
  and stop.
- **A "shared document" link.** A contact moves to a chat app and sends an Adobe or other "shared document" link
  with a code. Never open such a link in the user's browser: a logged-in viewer can show up to the sender. Check it
  in an empty headless Chrome or Edge with a new temporary `--user-data-dir` and `--screenshot`, with no clicks and
  no forms.
  A real PDF form (for example a Mieter-Selbstauskunft, the tenant info form) is fine to read. A login page or a
  "view document" button to another site is phishing: hide the flat and add a skip line. Either way, send no
  documents before a live video call, unless the documents rules in `SKILL.md` allow it.
- **The fake letting service.** A mail from a "letting service" you never wrote to, often soon after a message to
  a private ad with AI-style text. Its link goes to a cheap domain (`.click` and similar) that copies a real
  site's design and asks for name, phone, email, then "Konto bestätigen" (confirm account) before any viewing date.
  This is phishing. Do not open the link or fill the form. Hide the flat, add a skip line, archive the mail.
- **Hijacked accounts.** A site can warn after our message that the poster's account was taken over. A normal-looking
  ad can still be a hijacked account. A brand-new seller account (active since today) with a detailed ad is a
  warning too.
- **Signs in the ad itself** (skip before writing): photos with the watermark of another rental platform, plus a
  twin ad (same text) in another city; a "furnished" photo where a staged room is pasted into an empty room; a
  rental ad with sale-ad words ("Eigentumswohnung", "nach Erwerb", "Kapitalanleger") and a bait rent. "Hausgeld"
  alone in an ad with real photos is not a skip sign.
- **Good signs.** A company that gives its full name, address and register number in the mail. A poster who checks
  that you read the ad ("did you see the 3-month term?"). A sublet poster who explains the flat, which rooms you
  get, and asks for a visit or a video call.
- **Not a person.** "Because of many requests we cannot offer any viewing" (a form reply), "no more viewings for
  this flat for now" (a polite stop), a sale broker's auto-reply with an exposé link: no answer needed.
- **Only an in-person viewing, and nobody can go.** Answer once: you are not in Berlin yet, and you write again when
  you arrive if it is still free.
- **A price that changes.** "For 2 persons it costs more": check it against the limits again; over the limit, one
  short no.
- **A question the profile cannot answer** (for example a liability insurance proof): do not answer it. The user
  decides.

## What agents may do

- Answer a reply only with honesty questions from this file, in the "Message style" of `SKILL.md`, when a reply
  shows a red flag or asks for something (money, a fee, an earlier start) before the facts are clear. One reply per
  round; then wait for the answer.
- Ask when the flat can be seen (see "Message style" in `SKILL.md` for the video call). Never confirm an in-person
  viewing time, never agree to pay, never send an ID, a passport or money (other documents only as `SKILL.md`
  "Documents" says), never click a payment link. Those are the user's decisions. Give the phone number only where
  the call rules in `SKILL.md` allow it; otherwise offer a video link in the site's chat.
- Record each reply in the message log (`data/messages.json`), and tell the user in the summary what was asked and
  what the answer shows.
