/**
 * Super Bash Folds' own phone pad (D-51, D-68, D-73): a stick that starts
 * wherever the left thumb lands and jumps when pushed up, and four buttons in a
 * gamepad diamond. An interim scheme until it is playtested on real phones (D-14).
 */
import { parseLayoutFeedback } from '@pd/protocol';
import { HeldButton, type ControllerModule, type ControllerSdk } from '@pd/sdk';
import { followOrigin, stickJumps, stickValue } from './pad/padState';
import './controller.css';

/** The diamond, clockwise from the top; `controller.css` places them. */
const BUTTONS = [
  ['grab', 'Grab'],
  ['attack', 'Attack'],
  ['special', 'Special'],
  ['shield', 'Shield'],
] as const;

function mountPad(element: HTMLElement, sdk: ControllerSdk): () => void {
  const doc = element.ownerDocument;
  const add = (parent: HTMLElement, tag: string, className: string) => {
    const child = doc.createElement(tag);
    child.className = className;
    parent.append(child);
    return child;
  };
  const capture = (target: HTMLElement, pointerId: number) => {
    try {
      target.setPointerCapture(pointerId);
    } catch {
      // Refused for synthetic or already released pointers.
    }
  };

  const axes = { 'stick.x': 0, 'stick.y': 0 };
  const buttons: Record<string, boolean> = { jump: false, ...Object.fromEntries(BUTTONS.map(([id]) => [id, false])) };
  const send = () => sdk.sendInput({ axes: { ...axes }, buttons: { ...buttons } });

  const root = add(element, 'div', 'sbf-pad');
  const status = add(root, 'p', 'sbf-pad-status');
  status.setAttribute('role', 'status');

  const zone = add(root, 'div', 'sbf-stick-zone');
  zone.dataset['control'] = 'stick';
  zone.setAttribute('aria-label', 'Move, push up to jump');
  const base = add(zone, 'div', 'sbf-stick');
  add(base, 'span', 'sbf-stick-hint').textContent = 'Jump';
  const knob = add(base, 'div', 'sbf-stick-knob');
  let finger: { id: number; x: number; y: number } | undefined;
  // A held button, so a flick shorter than the send interval still jumps.
  const jump = new HeldButton((down) => {
    buttons['jump'] = down;
    zone.classList.toggle('jumping', down);
    if (down) sdk.vibrate(10);
    send();
  });
  let jumpPushed = false;
  const moveStick = (x: number, y: number) => {
    axes['stick.x'] = x;
    axes['stick.y'] = y;
    knob.style.transform = `translate(${x * 100}%, ${-y * 100}%)`;
    // The jump first: it goes out in the same message as the push that starts it.
    const pushed = stickJumps(jumpPushed, { x, y });
    if (pushed && !jumpPushed) jump.press(0);
    else if (!pushed && jumpPushed) jump.release(0);
    jumpPushed = pushed;
    send();
  };
  let home = { x: 0, y: 0 };
  const placeBase = ({ x, y }: { x: number; y: number }) => {
    base.style.transform = `translate(${x - home.x}px, ${y - home.y}px)`;
  };
  const releaseStick = () => {
    if (!finger) return;
    finger = undefined;
    base.style.transform = '';
    zone.classList.remove('held');
    moveStick(0, 0);
  };
  zone.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    if (finger) return;
    finger = { id: event.pointerId, x: event.clientX, y: event.clientY };
    capture(zone, event.pointerId);
    zone.classList.add('held');
    const rect = base.getBoundingClientRect();
    home = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    placeBase(finger);
  });
  zone.addEventListener('pointermove', (event) => {
    if (event.pointerId !== finger?.id) return;
    const radius = base.offsetWidth / 2;
    finger = { id: finger.id, ...followOrigin(finger, { x: event.clientX, y: event.clientY }, radius) };
    placeBase(finger);
    const { x, y } = stickValue(event.clientX - finger.x, event.clientY - finger.y, radius);
    moveStick(x, y);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    zone.addEventListener(type, (event) => {
      if (event.pointerId === finger?.id) releaseStick();
    });
  }

  const cluster = add(root, 'div', 'sbf-buttons');
  const held = BUTTONS.map(([id, label]) => {
    const button = add(cluster, 'button', `sbf-button sbf-button-${id}`);
    button.setAttribute('type', 'button');
    button.dataset['control'] = id;
    button.textContent = label;
    const state = new HeldButton((down) => {
      buttons[id] = down;
      button.classList.toggle('pressed', down);
      if (down) sdk.vibrate(10);
      send();
    });
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      capture(button, event.pointerId);
      state.press(event.pointerId);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      button.addEventListener(type, (event) => state.release(event.pointerId));
    }
    return state;
  });
  root.addEventListener('contextmenu', (event) => event.preventDefault());

  // Browsers do not always end touches when the page loses focus.
  const releaseAll = () => {
    releaseStick();
    jump.clear();
    for (const state of held) state.clear();
  };
  const onVisibility = () => {
    if (doc.visibilityState === 'hidden') releaseAll();
  };
  window.addEventListener('blur', releaseAll);
  window.addEventListener('pagehide', releaseAll);
  doc.addEventListener('visibilitychange', onVisibility);

  // The status the game sent on a rejoin may have come before this pad loaded, so ask for it.
  const askStatus = () => {
    if (sdk.phase === 'playing' && !status.textContent) sdk.sendCustom({ hello: true });
  };
  const offs = [
    sdk.on('phase', askStatus),
    sdk.on('feedback', (payload) => {
      const feedback = parseLayoutFeedback(payload);
      if (feedback.status !== undefined) status.textContent = feedback.status;
      if (feedback.vibrate) sdk.vibrate(feedback.vibrate);
    }),
  ];
  askStatus();

  return () => {
    for (const off of offs) off();
    releaseAll();
    window.removeEventListener('blur', releaseAll);
    window.removeEventListener('pagehide', releaseAll);
    doc.removeEventListener('visibilitychange', onVisibility);
    root.remove();
  };
}

function createController(): ControllerModule {
  let unmount: (() => void) | undefined;
  return {
    mount(element, sdk) {
      unmount = mountPad(element, sdk);
    },
    unmount() {
      unmount?.();
      unmount = undefined;
    },
  };
}

export default createController();
