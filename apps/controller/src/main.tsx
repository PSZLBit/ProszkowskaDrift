import { ControllerConnection, controllerSocketUrl } from '@pd/sdk';
import { render } from 'preact';
import registry from 'virtual:controller-registry';
import { App } from './App';
import { browserDevice } from './device';
import { roomCodeFromPath } from './roomCode';
import { playerToken } from './token';
import '@pd/theme/tokens.css';
import './styles.css';

// iOS Safari shows :active on a tapped button only when the page listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true });

render(
  <App
    code={roomCodeFromPath(location.pathname)}
    createConnection={(code) =>
      new ControllerConnection({
        url: controllerSocketUrl(location.origin, code),
        playerToken: playerToken(),
        appVersion: __APP_VERSION__,
      })
    }
    device={browserDevice()}
    registry={registry}
  />,
  document.getElementById('app')!,
);
