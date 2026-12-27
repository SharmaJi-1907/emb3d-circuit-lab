import { serve } from './fake-sim.ts';

const receive = serve((message, transfer) => self.postMessage(message, { transfer: transfer as Transferable[] }));
self.onmessage = (e) => receive(e.data);
