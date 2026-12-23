import { CONTROL_ZONES, type Control } from '@pd/protocol';
import type { ControlState, LayoutDefinition } from '../inputState';
import { AxisControl, ButtonControl, DpadControl, JoystickControl, SliderControl, type ControlProps } from './Controls';

const COMPONENTS: Record<Control['type'], (props: ControlProps) => preact.JSX.Element> = {
  button: ButtonControl,
  'axis-x': AxisControl,
  slider: SliderControl,
  joystick: JoystickControl,
  dpad: DpadControl,
};

export type LayoutProps = {
  layout: LayoutDefinition;
  states: Record<string, ControlState>;
  onState: (id: string, state: ControlState) => void;
  onPress?: () => void;
};

/** Renders a declarative layout in its left / center / right zones, in manifest order; `stacked` zones go top to bottom (D-74). */
export function Layout({ layout, states, onState, onPress }: LayoutProps) {
  return (
    <div class="layout">
      {CONTROL_ZONES.map((zone) => (
        <div key={zone} class={`zone zone-${zone}${layout.stacked?.includes(zone) ? ' zone-stacked' : ''}`} data-zone={zone}>
          {layout.controls
            .filter((control) => control.zone === zone)
            .map((control) => {
              const Component = COMPONENTS[control.type];
              const state = states[control.id];
              return state ? (
                <Component key={control.id} control={control} state={state} onState={onState} {...(onPress ? { onPress } : {})} />
              ) : null;
            })}
        </div>
      ))}
    </div>
  );
}
