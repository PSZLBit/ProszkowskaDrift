import { HostConnection, hostSocketUrl } from '@pd/sdk';
import { PLATFORM_NAME } from '@pd/theme';
import { render } from 'preact';
import catalog from 'virtual:game-catalog';
import { App } from './App';
import { httpApi } from './api';
import { buildCatalog } from './catalog';
import { browserFullscreen } from './fullscreen';
import { createTestScreen } from './screens/testScreen';
import '@pd/theme/tokens.css';
import './styles.css';

document.title = PLATFORM_NAME;

render(
  <App
    api={httpApi((input, init) => fetch(input, init))}
    games={buildCatalog(catalog)}
    origin={location.origin}
    storage={sessionStorage}
    createConnection={({ code, hostToken }) => new HostConnection({ url: hostSocketUrl(location.origin, code), hostToken })}
    createTestScreen={createTestScreen}
    fullscreen={browserFullscreen()}
  />,
  document.getElementById('app')!,
);
