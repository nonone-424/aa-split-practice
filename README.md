# Competition receipt adapter

Start locally with Node 22+ from the project root using `npm start`.
The standalone server is separate from the static iOS export.

Our endpoint is `POST /receipts/scan`. Upload a multipart file in field `image`
(JPEG, PNG, WebP, HEIC or HEIF; the entire request must fit in 10 MiB).
Example: `curl -F image=@receipt.jpg http://127.0.0.1:3816/receipts/scan`.
With no official adapter it returns HTTP 503 and
`{"error":"OFFICIAL_API_NOT_CONFIGURED"}`, without processing the photo.

After the organizer publishes its spec, implement `scanOfficialReceipt(image)` in
`official-receipt.mjs`. Configure the organizer's URL and credentials server-side,
and translate its response into the draft below. This example describes our own
contract, not the organizer's payload. Item amounts are line totals in integer
sen; rounding can be negative, and an unreadable receipt total is null.

```json
{"draft":{"currency":"MYR","items":[{"name":"Kopi","cents":300}],"serviceCents":0,"sstCents":0,"roundingCents":0,"receiptTotalCents":300}}
```

The app continues using its existing on-device OCR. Connect the review screen
to the deployed HTTPS endpoint once the official integration has been tested.

The live shared-room demo is [AA Split](https://aa-split.netlify.app/). Netlify Functions and PostgreSQL serve the public HTTPS room API. The current deployment was uploaded as a source bundle containing the committed backend and frontend web sources. GitHub continuous deployment can be connected after the repository owner grants access.

For a same-Wi-Fi device test, build the frontend static export with
NEXT_PUBLIC_ROOM_ORIGIN set to the Mac's reachable HTTP origin. Run
`ROOM_HOST=0.0.0.0 TABLESPLIT_WEB_DIR=/absolute/path/to/out npm run rooms`.
The default port is 3828. Keep the Mac awake. Guest links grant room access,
and rooms are stored in local JSON files or cloud PostgreSQL with a seven-day expiration.
