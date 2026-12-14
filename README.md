# Blue Drop Water — On-call Water Delivery (demo) · PokitBio

Demo for a water plant that delivers **on call**: customers phone or WhatsApp, and one of 5 riders says
**"I'm going"**. Every other rider sees it live, so two riders never go to the same house.
Everything else works like the Aqua Nature app: route, customers, payments, monthly bills (PDF),
staff, expenses & profit, dashboard and reports.

## What's in it
- **Orders** (one screen for phone calls, the WhatsApp order group and riders; first screen after login, updates every 5 seconds, beeps on new orders):
  - **Riders right now**: each rider shows *Free* or *Going to <customer · address> · 4 min ago*.
  - **Waiting for a rider**: new call / WhatsApp orders with Call, WhatsApp and Map buttons and **🛵 I'm going**.
    The first rider who taps it gets it; anyone else is told "Ali is already going there".
  - **On the way**: the rider who is going taps **Delivered** (quantities start at what was ordered, plus cash at the door)
    or **Can't go** (frees it for others). The office can send a particular rider or cancel.
  - **Delivered today** with rider, items, amount and cash.
  - Office: **+ New call / order** (search an existing customer by name or phone, or fill in a new caller: saved as a customer).
  - Rider: **+ I'm nearby, I'll deliver**: makes the order already assigned to him, so the others see he is going.
- **Products**: 19L Standard, 19L Dispenser, 1.5L bottle (+6 button), 500ml bottle (+12 button). Prices in Settings.
- **WhatsApp order group**: every new message in the plant's order group is read automatically. Orders become cards on
  the Orders screen (customer found by phone number, house + area, or name; bottles read from Roman Urdu, English or Urdu:
  "Gulberg H# 10 do bottle", "1 dispenser + 1 peti 500ml", "گلبرگ مکان 25 دو بوتل"). Riders get the beep/notification.
  An order from someone the app doesn't know still becomes an order: the caller is added as a new customer marked "(new)"
  for the office to complete. Messages that aren't orders ("ok", "thanks", "delivered") are skipped.
  The office can also **Paste WhatsApp message** (sample messages included for the demo).
- Deliveries from calls are normal deliveries: balances, bills, reports and the dashboard include them.

## Demo logins
| Username | Password | Role |
|---|---|---|
| `owner` | `owner123` | Owner: everything |
| `office` | `office123` | Office: takes calls, sends riders, customers, payments, bills |
| `rider1` … `rider5` | `rider123` | Riders: Ali, Bilal, Usman, Hamza, Zubair |

On first start an empty database gets 30 sample customers, 2 weeks of deliveries and today's calls
(set `DEMO_DATA=0` to start empty). Change passwords in Settings → Logins.

## Host it on the laptop at `water-demo.pokitbio.com` (Windows + Cloudflare Tunnel)
1. **Database**: create a free Neon project (or use your laptop Postgres) and copy its connection string.
2. Put this folder on the laptop, e.g. `C:\apps\water-demo`. Copy `.env.example` to `.env` and fill in
   `DATABASE_URL`, a long `SESSION_SECRET` and a free `PORT` (e.g. `3005`, not used by your other demos).
3. Open a terminal in the folder and run once:
   ```
   npm install
   npm run build
   ```
4. Start it: double-click **start-demo.bat** (or `npm run laptop`). Check http://localhost:3005 in the browser.
5. **Cloudflare**: Zero Trust → Networks → Tunnels → your laptop tunnel → **Public Hostname** → Add:
   - Subdomain `water-demo`, domain `pokitbio.com`
   - Service `HTTP` → `localhost:3005`

   Save. Cloudflare creates the DNS record itself. Open https://water-demo.pokitbio.com.
6. **Keep it running after restarts** (optional, recommended): `npm i -g pm2 pm2-windows-startup`, then
   `pm2-startup install`, then in the folder `pm2 start npm --name water-demo -- run laptop` and `pm2 save`.

## Connect the WhatsApp order group (laptop)
Uses a **spare SIM** that is a member of the order group, linked to the laptop like WhatsApp Web. Read-only: it never
sends, ignores every other chat, doesn't show "online", and doesn't download old chats.
1. Put a spare number on a phone with WhatsApp and add it to the order group. Don't use the plant's main number:
   linking via WhatsApp Web automation isn't officially allowed by WhatsApp, so keep any risk on a spare SIM.
2. In `.env` set `WA_GROUP_NAME` (exact group name) and `WA_READER_SECRET` (long random text), then restart the app.
3. With the app running, double-click **start-whatsapp.bat** (or `npm run whatsapp`).
4. Log in as owner → **WhatsApp group** page → scan the QR with the spare phone (WhatsApp → Linked devices → Link a device).
   The page then shows "Connected: reading the order group" and the Orders screen shows a green WhatsApp line.
5. Keep it running with pm2 too: `pm2 start npm --name water-whatsapp -- run whatsapp` and `pm2 save`.

The link is kept in the `.whatsapp-auth` folder (private; delete it to unlink). If the phone logs the laptop out,
the reader shows a new QR on the WhatsApp page.
Why not Meta's official API? Its group feature needs a verified Official Business Account, allows only 8 members, and
can't read an existing group, so it doesn't fit a local plant's order group.

Updating later: replace the files, then `npm install`, `npm run build`, and restart (`pm2 restart water-demo`).
Database changes are applied automatically at start.

Login cookies are marked secure only on HTTPS, so both the https subdomain and `http://localhost` work.
All times are stored in UTC and shown in Pakistan time, so the laptop's clock zone doesn't matter.
