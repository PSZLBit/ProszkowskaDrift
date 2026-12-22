# Event Operations Runbook

Status: Decided
Last updated: 2026-12-22

This is the operational plan for running the hosted platform at an event such as
a science-club festival stand. The steps use Proszkowska Drift as the example;
Super Bash Folds and Army Rush take at most two players. The gamemaster runs
everything from one browser; no server, router, or tablet setup is needed. The
2026-11-24 festival used the retired local system (D-67); the next event date is
not set.

## Operating Goal

- A group of 1–4 visitors can play a three-minute round with minimal
  explanation.
- A gamemaster can run consecutive groups for several hours.
- A phone, network, or display failure is recoverable without restarting the
  whole event.
- No personal data of players is collected or retained.

## Hardware and Access Checklist

Devices are listed in [hardware-inventory.md](hardware-inventory.md).

- [ ] Laptop with a current desktop browser, charger, and HDMI cable/adapter.
- [ ] TV or monitor with power cable and remote.
- [ ] Internet access for the laptop and for the phones: venue Wi-Fi, or a phone
  hotspot or mobile router as a fallback. Players may use their own mobile data.
- [ ] Gamemaster account: an invitation redeemed, and sign-in with GitHub
  tested on the laptop before the event ([`gamemaster-accounts.md`](gamemaster-accounts.md)).
- [ ] Power strip and extension cord; tape for cable management.
- [ ] Printed quick instructions: scan the QR code, or open the site and type the
  room code.
- [ ] A second gamemaster account holder or spare laptop with the browser signed
  in, if available.
- [ ] Backup monitor if the TV is not reliable.
- [ ] Spare phones or a few phone chargers for visitors, optional.

## Network

- The laptop and the phones need internet access to reach the Worker; they do
  not need to be on the same network.
- Prefer wired or stable Wi-Fi on the laptop. Check the venue's Wi-Fi allows
  WebSockets (`wss://`) before the event; some captive portals block them.
- Keep a phone hotspot ready as a fallback for the laptop.
- Free-plan quota: 100,000 Durable Object requests per day, reset at 00:00 UTC.
  Four players are about 18,000 requests per hour at a constant 25 Hz, so
  continuous play is limited to roughly five hours a day. If requests start
  failing, the quota is spent; the fallback is Workers Paid (D-64).

## Laptop and Display

- [ ] Disable sleep, screensaver, automatic updates, and notifications.
- [ ] Set the TV/monitor as the extended display and drag the host page to it.
- [ ] Use the host page's fullscreen button.
- [ ] Set TV picture mode to game/low-latency if available; disable overscan.
- [ ] Confirm the laptop stays plugged in and does not throttle.
- [ ] Use a current Chrome, Edge, or Firefox; keep one window on the host page.

## Setup Sequence (Target: Under 15 Minutes)

1. Place the TV/monitor and laptop on the stand; connect power and HDMI.
2. Connect the laptop to the internet; open the site and sign in.
3. Create a room and pick the game; the QR code appears.
4. Move the host page to the TV and go fullscreen.
5. Scan the QR code with a test phone; confirm the pad appears and the player
   shows in the lobby.
6. Run a one-player smoke test: start, movement, one task, score.
7. Run a multi-player smoke test if the team is available.
8. Place printed instructions and confirm the queue area.

## Gamemaster Runbook

### Starting a Group

1. Make sure the QR code is visible; players scan it and each gets a colour.
2. Give a 10-second explanation: "Drive to your colored spot, park inside it,
   score points. Three minutes."
3. Press Start on the host page. The round starts at once, without a countdown.
4. Stay at the laptop; watch for disconnects and stuck players.

### During a Round

- If a player is stuck, let the timer run out, or kick the slot. There is no
  auto-skip.
- If a phone disconnects, wait for auto-reconnect; the car stops.
- If the display freezes, use the failure playbook.

### Ending a Round

1. Results appear automatically after the timer or when every player has parked,
   and stay until the next start.
2. Announce the winner briefly.
3. Start the next round for the same group, or kick and let the next group scan.
4. Confirm scores are cleared between groups.

## Failure Playbook

| Symptom | First action | Recovery |
|---------|--------------|----------|
| One phone disconnected | Wait 5 s for auto-reconnect | Reload the page at the same address; the phone keeps its slot; if still broken, kick the slot and continue with fewer players |
| Phone page frozen | Reload the page | The token in `localStorage` reclaims the slot |
| Host page frozen or reloaded | Reload the page within 60 s | It resumes its room with the host token; after 60 s the room ends and a new one is created |
| Room ended unexpectedly | Create a new room | Players scan the new QR code; the current round is lost |
| Laptop lost internet | Switch to a hotspot | The host reconnects within the grace; otherwise create a new room |
| Everything fails with `rate_limited` or 5xx | Check the Cloudflare dashboard for quota | Wait for 00:00 UTC, or switch to Workers Paid |
| TV black/no signal | Check HDMI and input | Switch cable/input; use backup monitor |
| Laptop overheating/throttling | Improve ventilation | Move to a backup laptop signed in to the same account |
| Power outage | Check power strip/breakers | Restart; create a new room; the current round is lost |

## Queue and Throughput

- Round: 3 minutes. Turnover: about 1 minute. Target: 12–15 groups per hour.
- Use a simple physical queue or a sign-up sheet with queue positions, no
  personal data beyond a first name if the venue requires it.
- If demand is high, shorten rounds with the host page's `?roundSeconds=`
  setting; record the change as a tuning decision, not a silent
  code change.
- Keep one team member free to talk to visitors and manage the queue.
- Do not let visitors handle the laptop.

## Privacy and Reset

- No player accounts, photos, or persistent scores.
- Optional event scores are anonymous and transient; clear them between groups.
- Do not log player tokens in full; truncate them.
- Do not take photos of visitors without consent.
- At pack-up, end the room and sign out of the gamemaster account on shared
  laptops.

## Event-Day Roles

| Role | Responsibility |
|------|----------------|
| Gamemaster | Runs rounds, the host page, queue, announcements |
| Floater/tech | Network, cables, recovery, spare hardware |
| Queue/PR | Explains the game, manages waiting visitors, answers questions |

With four team members, rotate roles every 30–45 minutes to avoid fatigue.

## Rehearsal Checklist

- [ ] Cold start from packed boxes in under 15 minutes.
- [ ] A round with four people who have never played.
- [ ] Disconnect and reconnect one phone mid-round.
- [ ] Reload the host page mid-round; confirm it resumes.
- [ ] Switch the laptop to a hotspot mid-event.
- [ ] Run continuously for 30–60 minutes; inspect heat, battery, and the request
  count in the Cloudflare dashboard.
- [ ] Reset between groups; confirm scores and tasks are cleared.
- [ ] Pack up in under 15 minutes.

## Open Operational Items

- Next event date, venue, and available setup time.
- Laptop ownership and specifications.
- TV/monitor model, resolution, and input lag.
- Venue Wi-Fi behavior with WebSockets, or a mobile router budget.
- Venue rules for power, network, noise, and data.
