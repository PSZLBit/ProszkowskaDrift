import { inputSchemaFor, parseLayoutFeedback, type GameRef, type InputValues, type JsonObject, type Phase } from '@pd/protocol';
import { InputScheduler, type ControllerConnection, type ControllerSdk } from '@pd/sdk';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Layout } from './controls/Layout';
import { loadController, type ControllerRegistry } from './customControllers';
import type { Device } from './device';
import { neutralStates, toInputValues, type ControlState } from './inputState';

type PadProps = { game: GameRef; phase: Phase; connection: ControllerConnection; device: Device };

/** One scheduler per pad: created for the game, stopped when the pad unmounts. */
function useScheduler(connection: ControllerConnection, neutral: InputValues, phase: Phase): InputScheduler {
  const scheduler = useRef<InputScheduler | undefined>(undefined);
  if (!scheduler.current) {
    scheduler.current = new InputScheduler({ send: (values) => connection.sendInput(values), neutral });
  }
  useEffect(() => () => scheduler.current?.dispose(), []);
  useEffect(() => {
    scheduler.current?.setPlaying(phase === 'playing');
  }, [phase]);
  return scheduler.current;
}

export function LayoutPad({ game, phase, connection, device }: PadProps) {
  if (game.controller.kind !== 'layout') {
    throw new Error('LayoutPad needs a layout controller');
  }
  const { layout } = game.controller;
  const [states, setStates] = useState<Record<string, ControlState>>(() => neutralStates(layout));
  const scheduler = useScheduler(connection, toInputValues(layout, states), phase);
  const [status, setStatus] = useState('');
  useEffect(() => {
    scheduler.update(toInputValues(layout, states));
  }, [states]);
  // Layout feedback (D-63): a status line and a vibration from the game. The
  // pad remounts on a game change, which clears the line.
  useEffect(
    () =>
      connection.on('feedback', ({ payload }) => {
        const feedback = parseLayoutFeedback(payload);
        if (feedback.status !== undefined) {
          setStatus(feedback.status);
        }
        if (feedback.vibrate !== undefined) {
          device.vibrate(feedback.vibrate);
        }
      }),
    [connection],
  );
  return (
    <>
      <p class="status" role="status">
        {status}
      </p>
      <Layout
        layout={layout}
        states={states}
        onState={(id, state) => setStates((current) => ({ ...current, [id]: state }))}
        onPress={() => device.vibrate(10)}
      />
    </>
  );
}

function neutralFor(game: GameRef): InputValues {
  const schema = inputSchemaFor(game.controller);
  return {
    axes: Object.fromEntries(schema.axes.map((key) => [key, 0])),
    buttons: Object.fromEntries(schema.buttons.map((key) => [key, false])),
  };
}

type CustomPadProps = PadProps & {
  registry: ControllerRegistry;
  player: { slot: number; label: string; color: string };
};

/** Loads the game's custom controller chunk and mounts it with a ControllerSdk. */
export function CustomPad({ game, phase, connection, device, registry, player }: CustomPadProps) {
  const element = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const scheduler = useScheduler(connection, neutralFor(game), phase);
  const phaseRef = useRef(phase);
  const phaseListeners = useRef(new Set<(phase: Phase) => void>());

  useEffect(() => {
    phaseRef.current = phase;
    for (const listener of phaseListeners.current) {
      listener(phase);
    }
  }, [phase]);

  useEffect(() => {
    if (game.controller.kind !== 'custom') {
      return;
    }
    let mounted: { unmount(): void } | undefined;
    let cancelled = false;
    const feedbackListeners = new Set<(payload: JsonObject) => void>();
    const offFeedback = connection.on('feedback', ({ payload }) => feedbackListeners.forEach((listener) => listener(payload)));
    const sdk: ControllerSdk = {
      ...player,
      get phase() {
        return phaseRef.current;
      },
      sendInput: (values) => scheduler.update(values),
      sendCustom: (payload) => {
        if (phaseRef.current === 'playing') {
          connection.sendCustom(payload);
        }
      },
      vibrate: (pattern) => device.vibrate(pattern),
      on: ((event: 'phase' | 'feedback', listener: (value: never) => void) => {
        const set = (event === 'phase' ? phaseListeners.current : feedbackListeners) as Set<(value: never) => void>;
        set.add(listener);
        return () => set.delete(listener);
      }) as ControllerSdk['on'],
    };
    void loadController(registry, game.id, game.controller.entry).then((module) => {
      if (cancelled) {
        return;
      }
      if (!module || !element.current) {
        setFailed(true);
        return;
      }
      module.mount(element.current, sdk);
      mounted = module;
    });
    return () => {
      cancelled = true;
      offFeedback();
      mounted?.unmount();
    };
  }, []);

  return failed ? (
    <p class="notice" role="alert">
      This game's controller is unavailable. Ask the host to reload.
    </p>
  ) : (
    <div class="custom-pad" ref={element} />
  );
}
