import { startUi } from '@anu/ui';
import '@anu/ui/styles.css';
import { desktopHost } from './host.ts';

startUi(document.getElementById('app')!, desktopHost(window.anuBridge));
