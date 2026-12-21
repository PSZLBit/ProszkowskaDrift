/** What a gate does to the army that runs through it (D-70). */
export type Gate = { op: 'add' | 'subtract' | 'multiply' | 'divide'; value: number };

export const START_SOLDIERS = 10;
export const MIN_SOLDIERS = 1;
export const MAX_SOLDIERS = 999;

const SIGNS: Record<Gate['op'], string> = { add: '+', subtract: '−', multiply: '×', divide: '÷' };

export function applyGate(soldiers: number, { op, value }: Gate): number {
  let result: number;
  switch (op) {
    case 'add':
      result = soldiers + value;
      break;
    case 'subtract':
      result = soldiers - value;
      break;
    case 'multiply':
      result = soldiers * value;
      break;
    case 'divide':
      result = Math.floor(soldiers / value);
      break;
  }
  return Math.min(MAX_SOLDIERS, Math.max(MIN_SOLDIERS, result));
}

export function gateLabel({ op, value }: Gate): string {
  return `${SIGNS[op]}${value}`;
}

export function isHarmful({ op }: Gate): boolean {
  return op === 'subtract' || op === 'divide';
}
