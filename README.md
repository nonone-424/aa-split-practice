# aa-split-practice — Table Split

Split a receipt with friends. Payer photographs the receipt, the AI reads the dishes, friends
claim what they ate, and the app works out what everyone owes.

Built with Next.js (App Router), React, TypeScript and Tailwind CSS.

```sh
npm ci
npm run dev        # http://localhost:3000 (use localhost, not 127.0.0.1, in development)
npm run build
npm run typecheck
```

## iPhone app (Capacitor)

The native iOS project is in `ios/App/App.xcodeproj`. It bundles the same 13 screens and static
illustrations as the web version, with a Table Split icon, branded launch screen, native camera
and photo picker, and light haptic feedback. It does not require the Mac's dev server to launch.

```sh
npm ci
npm run ios:sync       # static export + copy into the iOS project
npm run ios:open       # open Xcode
```

In Xcode, select the App target → Signing & Capabilities → choose your Apple account's team,
connect and trust your iPhone, select it as the run destination, and press Run. Enable Developer
Mode on the iPhone if iOS requests it. The device build requires Xcode's signing and provisioning.

The native bundle currently supports the practice room `K7M4` only. It uses local practice data,
not a shared backend, and native invitation links are not public links until a real backend and
web origin are configured. Receipt recognition remains a sample-data demo.

## Screens

| Route | Screen | Notes |
|---|---|---|
| `/` | Split the bill | Camera / gallery / manual entry |
| `/new/review` | Review receipt | Edit lines, add the missed item, total check |
| `/new/payer` | Who paid? | Name, phone, payment QR |
| `/new/invite` | Invite friends | Room code, QR, WhatsApp share |
| `/b/[code]` | Join the table | Name + member colour |
| `/b/[code]/dishes` | Pick your dishes | Claim dishes; shared dishes show every claimant; "Your items so far" before fees |
| `/b/[code]/share` | Your share | "You owe <payer>", collapsible breakdown (dishes, service charge, SST), pay CTA |
| `/b/[code]/pay` | Pay <payer> | Amount, payment QR, copy phone / copy amount, "I have paid" |
| `/b/[code]/paid` | Marked as paid | PAID card, view bill summary, share summary |
| `/new/table` | <payer>'s table | Per-dish owner list, unclaimed warning, bill total, settle |
| `/new/table/summary` | Bill summary | Table total, who owes what, marked-paid state |
| `/new/manual` | Enter a bill | Description + total for an equal split |
| `/new/retry` | Try another photo | Scan failure fallback → retake or manual entry |

Practice room code: `K7M4`. Receipt recognition is not wired up yet; review starts from sample data.

## Split rules

- A dish claimed by one person is paid by that person.
- A dish claimed by several people is split equally between them.
- Service charge and SST follow each person's share of the claimed subtotal.
- While some dishes are unclaimed, only the claimed portion of the charges is allocated, so nobody is
  charged tax for food that has not been claimed.
- Every dish must be claimed before the table can settle (competition PDF rule; the DOCX version
  says unclaimed dishes split across the table — still to be confirmed with the team lead).
- All money is handled in integer cents; remainders are distributed by largest fractional part so the
  totals always add up exactly (`lib/bill.ts`).

## Regression test

```sh
npm run e2e
```

Starts the dev server on port 3813 when nothing is listening, drives the whole flow in a
phone-sized browser (375 × 812) and prints a pass/fail line per check. It uses the Chrome already
installed on the machine; without Chrome run `npx playwright install chromium` once. Failures write
a screenshot to `e2e/screenshots/`.

Run it before pushing, especially when you touch the split maths, the claim list or the settle flow.

## Practice data

The practice build keeps everything on the device: the bill lives in `localStorage` under
`tablesplit.bill-K7M4` and the current member in `sessionStorage`. There is no backend yet, so
"sharing" the room link only works on the same browser. Replacing `lib/practice-room.ts` with API
calls is the intended next step once the backend exists.

## UI rules

Figma artboards are the source of truth. The implementation follows them at 375 × 812 pt with 24 px
side padding, 48 pt buttons, 24 pt icons and 44 × 44 pt tap targets.

System status bars and home indicators shown in Figma are illustrative; all web pages preserve at
least 44 px of top safe area using the shared CSS variable `--app-top-inset`, with larger native
insets respected.
