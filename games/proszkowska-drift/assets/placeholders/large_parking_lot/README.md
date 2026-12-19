# Placeholder Parking Lot Sheets (Hosted Game)

Copies of sheets B-01, B-03, and B-05 from
`game/assets/placeholders/large_parking_lot/`, which the Godot client still
uses until the cutover (H8). They are original project-created placeholders
with the same pixel dimensions and 48x48 grid as the purchased "Large Parking
Lot" sheets (D-34, D-48), so frame coordinates are identical.

`src/render/artUrls.ts` uses the purchased sheets from
`games/proszkowska-drift/assets/Large Parking Lot/` when they are installed
locally (gitignored) and these placeholders otherwise (D-63). Do not replace
these files with the purchased art or commit the purchased folder.
