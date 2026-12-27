// The simulator's own process. If it crashes or hangs, the window and the project are not touched.
import { serve } from '@anu/sim';

process.parentPort.on('message', (event) => {
  if (event.data === 'ping') return process.parentPort.postMessage('pong');
  const port = event.ports[0];
  if (!port) return;
  const receive = serve((message) => port.postMessage(message));
  port.on('message', ({ data }) => receive(data));
  port.start();
});
