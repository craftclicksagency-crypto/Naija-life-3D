# Testing in Chrome/Edge and on a phone

Use this for live acceptance tests: real rendering, real touch input. Don't count results
from manually advanced frames as acceptance (see the roadmap).

## 1. Desktop: normal Chrome or Edge

```
npm run dev
```

Open **http://localhost:5173/**. By default the dev server listens on this computer only
(`localhost`). Nothing on the network can reach it.

Keep the browser window visible while testing. A minimized or hidden tab stops rendering,
and the game then stops moving.

## 2. Phone on the same Wi-Fi

```
npm run dev:lan
```

Vite prints a Local URL and one Network URL per network adapter. On this PC (2026-10-13) it printed:

```
Local:   http://localhost:5173/
Network: http://192.168.18.21:5173/   <- the Wi-Fi adapter: use this one on the phone
Network: http://172.x.x.1:5173/       <- Hyper-V/WSL virtual adapters: ignore
```

- On the phone, connected to the **same Wi-Fi**, open `http://192.168.18.21:5173/`.
  The address can change when the router assigns a new one. Use the `192.168…` (or `10.…`)
  line Vite prints each time.
- To find the Wi-Fi address yourself, run `ipconfig` and read the "Wireless LAN adapter Wi-Fi"
  IPv4 Address.
- Stop the server with Ctrl+C when you've finished. Plain `npm run dev` goes back to local-only.

### If the phone can't connect

- **Firewall.** Windows Firewall blocks incoming connections on networks marked **Public**. This
  PC's Wi-Fi was marked Public when this guide was written. Either:
  - mark your **trusted home Wi-Fi** as Private (Settings → Network & internet → Wi-Fi → your
    network → Network profile type → Private), or
  - when Windows asks about Node.js the first time `dev:lan` runs, allow it on **Private
    networks only**.

  Don't allow it on Public networks (cafés, hotels, shared Wi-Fi).
- **Guest Wi-Fi.** Guest or "client isolation" networks stop devices seeing each other. Use
  the main network.
- **Wrong scheme.** The URL is `http://`. Some phones add `https://` on their own; remove it.

## Keep the dev server private

- `dev:lan` is reachable only from devices on your local network. **Never** set up port
  forwarding or a tunnel (ngrok, Cloudflare Tunnel and so on) to it, and never run it on
  public Wi-Fi. It's a development server, not a hosted build.
- The dev-only endpoints that write files (`/api/save-glb`, `/api/save-image`,
  `/api/save-recording`) answer **only requests from this computer**. LAN devices get
  `403 Forbidden`.
- Test data is fictional, and the demo wallet is local to each browser.

## What to check live (restaurant and shop milestone)

**Desktop (Chrome/Edge):**
- Walk into Iya Bisi's Kitchen and order takeaway: the money is taken once, there's one
  receipt, and the food is in the Bag. Eat one portion from the Bag.
- Order dine-in, go to the assigned table, eat one portion, then leave: the leftovers move to
  the Bag once. Re-enter: no plates, no table prompt.
- At Mama Chidi's, tap + quickly several times: every tap counts.
- Note the FPS shown by the in-game performance overlay.

**Phone, portrait and landscape:**
- Joystick through the doorway while a second finger turns the camera.
- Tap the "Order food" and "Eat at table" prompt buttons.
- Menu panel: in landscape the list shows several rows, and Total, Pay and the no-refund note
  stay visible.
- Rotate the phone with a panel open: the panel resizes to the new height.
- Switch to another app and back: the layout is still correct.

Record each check as PASS, FAIL or NOT TESTED, and name the device and browser.
