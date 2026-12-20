/** Fill and text colour for a player slot, keyed by the protocol colour name (protocol-v2.md, Room Lifecycle). */
export type SlotColor = { fill: string; text: string };

const INK = '#0B1440';
const WHITE = '#FFFFFF';

// Each pair keeps the slot label readable at body size (at least 4.5:1).
const SLOT_COLORS: Readonly<Record<string, SlotColor>> = {
  red: { fill: '#CE2C31', text: WHITE },
  blue: { fill: '#3358D4', text: WHITE },
  green: { fill: '#18794E', text: WHITE },
  yellow: { fill: '#F5C518', text: INK },
  orange: { fill: '#F76B15', text: INK },
  purple: { fill: '#8E4EC6', text: WHITE },
  cyan: { fill: '#0B7E99', text: WHITE },
  pink: { fill: '#C2298A', text: WHITE },
};

const FALLBACK: SlotColor = { fill: INK, text: WHITE };

export function slotColor(name: string): SlotColor {
  return Object.hasOwn(SLOT_COLORS, name) ? SLOT_COLORS[name]! : FALLBACK;
}
