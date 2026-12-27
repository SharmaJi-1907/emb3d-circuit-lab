import { contextBridge, ipcRenderer } from 'electron';
import type { CodeEvent } from '@anu/contract';
import { CODE_CALLS, ORIGIN, type Bridge, type SimNews } from './bridge.ts';

// Ports cannot cross the context bridge, so they go to the page as an ordinary message.
const tell = (news: SimNews, ports: MessagePort[] = []): void => window.postMessage(news, ORIGIN, ports);
ipcRenderer.on('sim-up', (event) => tell({ anu: 'sim-up' }, [...event.ports]));
ipcRenderer.on('sim-down', (_event, text: string) => tell({ anu: 'sim-down', text }));

const bridge: Bridge = {
  open: () => ipcRenderer.invoke('open'),
  save: (files, options) => ipcRenderer.invoke('save', files, options),
  showing: (project) => ipcRenderer.invoke('showing', project),
  autosave: (files, ticket) => ipcRenderer.invoke('autosave', files, ticket),
  recover: () => ipcRenderer.invoke('recover'),
  forget: (ticket) => ipcRenderer.invoke('forget', ticket),
  onClosing: (ask) => void ipcRenderer.on('closing', () => ask()),
  answerClosing: (mayClose) => ipcRenderer.send('closing-answer', mayClose),
  ready: () => ipcRenderer.send('ready'),
  code: Object.fromEntries(CODE_CALLS.map((name) => [name, (...args: unknown[]) => ipcRenderer.invoke(`code:${name}`, ...args)])) as unknown as Bridge['code'],
  onCode: (listener) => void ipcRenderer.on('code-event', (_event, event: CodeEvent) => listener(event)),
};
contextBridge.exposeInMainWorld('anuBridge', bridge);
