# Hardware and Devices

Status: Decided
Last updated: 2026-12-21

The hosted platform runs on devices people already own, so this file lists what
an event needs and the supported browsers instead of a fleet inventory. The four
Samsung tablets that served as controllers in the local system are retired
(D-67).

## Privacy Rules

- No owner names, accounts, serial numbers, IMEI, MAC addresses, or device IDs.
- No photos of device labels or serial stickers.
- Record only model names and anonymous device labels.
- Do not store Wi-Fi passwords in this file.

## Event Hardware

| Item | Requirement |
|------|-------------|
| Gamemaster laptop | Current Chrome, Edge, or Firefox; WebGL; second display output; sustained 60 FPS for the Phaser game (check on the real laptop, D-23) |
| Display | TV or monitor on HDMI, set to game/low-latency mode, no overscan |
| Internet | Reaches `*.workers.dev` over `wss://`; a phone hotspot is the fallback |
| Phones | The players' own phones with Android Chrome or iOS Safari; no installation |
| Power | Laptop charger and a power strip |

## Supported Browsers

| Role | Browsers |
|------|----------|
| Gamemaster host page | Current desktop Chrome, Edge, Firefox |
| Phone controller | Android Chrome, iOS Safari (D-60) |

Wake lock, fullscreen, orientation lock, and vibration depend on the browser:
iOS Safari has no `vibrate` and limited orientation lock, so the controller
works without them. Record real-device results in the phone checks of
[`testing.md`](testing.md) (M-H4-PHONES).

## Measurements to Record (H7)

Record these on real devices, not guesses, in `testing.md`:

- Input-to-visible latency p50/p95 over the internet (D-23, target ≤100 ms).
- Display frame rate on the gamemaster laptop (target 60 FPS).
- Durable Object requests per hour of four-player play (free-plan quota).

## Retired Tablets (History)

The local system used four identical Samsung SM-T210 tablets (Android 4.4.2,
API 19, 7" 600×1024 TFT, 800 MB RAM, 2.4 GHz Wi-Fi only, 4000 mAh battery,
micro-USB), labelled `T1`–`T4`. S0-02 recorded them in November 2026 and a short
connectivity and charging check passed on 2026-11-10. The 30-minute Wi-Fi,
latency, touch, and readability checks were never completed, and the tablets and
their controller app were retired at the cutover (D-67; ADR-0002 is superseded).
They remain team hardware and are no longer part of the platform.
