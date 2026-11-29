# aa-split-practice — Table Split

Split a receipt with friends. Payer photographs the receipt, the AI reads the dishes, friends
claim what they ate, and the app works out what everyone owes.

## Mobile demo

**[Open AA Split on your phone](https://aa-split.netlify.app/)**. The public HTTPS demo uses the shared cloud service, so participants may use different networks. No app installation is required for the browser version.

1. Open Table Split on phone A and choose **Try a sample receipt** (or **Enter manually**).
2. Confirm the receipt, enter a test payer name, and create the room.
3. On phone B, scan the invitation QR using the phone's Camera app or open the invitation link.
4. Both phones claim dishes and finish picking. The payer settles, and the guest reports the transfer for the demo.

For an app-like view, use **Add to Home Screen** from a supported mobile browser. The sample receipt makes the full shared-room flow available while the organizer's browser-compatible OCR API is pending.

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

The public room server is `https://aa-split.netlify.app`. Set `NEXT_PUBLIC_ROOM_ORIGIN` in `.env.local` to this URL before building the iOS app. For local two-phone testing, set it to the Mac’s
Wi-Fi address (for example `http://192.168.1.20:3828`) before the iOS build.
Run the room service from the backend branch with the exported web directory
as documented there. Both phones and the Mac must be on the same reachable LAN.
The invite opens the join page in a browser, with an iOS button for installed
test builds configured for the same server.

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

The native iPhone build uses on-device Apple Vision OCR. The browser supports manual entry and the sample receipt while the official receipt API integration is pending.

## Split rules

- A dish claimed by one person is paid by that person.
- A dish claimed by several people is split equally between them.
- Service charge and SST follow each person's share of the claimed subtotal.
- While some dishes are unclaimed, only the claimed portion of the charges is allocated, so nobody is
  charged tax for food that has not been claimed.
- When the payer settles, unclaimed dishes are split among all joined members after confirmation.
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
`tablesplit.bill-K7M4` and the current member in `sessionStorage`. Shared rooms also fetch the current bill from the room service.

## UI rules

Figma artboards are the source of truth. The implementation follows them at 375 × 812 pt with 24 px
side padding, 48 pt buttons, 24 pt icons and 44 × 44 pt tap targets.

System status bars and home indicators shown in Figma are illustrative; all web pages preserve at
least 44 px of top safe area using the shared CSS variable `--app-top-inset`, with larger native
insets respected.
