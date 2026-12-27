import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, MessageChannelMain, protocol, session, shell, utilityProcess, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { hider, Tools } from '@anu/build';
import type { CodeEvent } from '@anu/contract';
import { Devices } from '@anu/devices';
import { CODE_CALLS, ORIGIN } from './bridge.ts';
import { cleanedEvent, codeCalls } from './code.ts';
import { Helper } from './helper.ts';
import { folderName, Projects } from './projects.ts';
import { Trust } from './trust.ts';

const WINDOW_FILES = join(__dirname, 'window');
const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
};
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// Two copies writing to the same project would undo each other's work.
if (!app.requestSingleInstanceLock()) app.exit(0);
app.enableSandbox();
Menu.setApplicationMenu(null);
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, codeCache: true } }]);

let window: BrowserWindow | undefined;

/** Our own files, and nothing else on the disk. */
async function serveFile(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (`${url.protocol}//${url.host}` !== ORIGIN) return new Response(null, { status: 403 });
  let path: string;
  try {
    path = normalize(join(WINDOW_FILES, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
  } catch {
    return new Response(null, { status: 404 }); // a lone % is no address
  }
  const type = TYPES[extname(path)];
  if (!path.startsWith(WINDOW_FILES + sep) || !type) return new Response(null, { status: 404 });
  try {
    return new Response(new Uint8Array(await readFile(path)), {
      headers: { 'content-type': type, 'content-security-policy': POLICY, 'x-content-type-options': 'nosniff' },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

function makeWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1024,
    minHeight: 600,
    show: false,
    title: 'Anu',
    backgroundColor: '#0a0a14',
    webPreferences: { preload: join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  // A web page opens in the user's browser, never inside Anu.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (URL.canParse(url) && new URL(url).protocol === 'https:') void shell.openExternal(url);
    return { action: 'deny' };
  });
  if (!app.isPackaged) {
    win.webContents.on('before-input-event', (_event, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools();
    });
  }
  return win;
}

/** The window decides whether it may close: it knows about unsaved work. */
function guardClosing(win: BrowserWindow, projects: Projects, trust: Trust, uploading: () => boolean): void {
  let listening = false;
  let mayClose = false;
  ipcMain.on('ready', (event) => {
    if (fromWindow(event)) listening = true;
  });
  ipcMain.on('closing-answer', (event, answer: unknown) => {
    if (!fromWindow(event) || answer !== true) return;
    mayClose = true;
    win.close();
  });
  win.webContents.on('render-process-gone', (_event, { reason }) => {
    if (reason === 'clean-exit') return;
    listening = false;
    void dialog
      .showMessageBox(win, {
        type: 'error',
        message: 'The window stopped working.',
        detail: 'Anu keeps a copy of unsaved work every few seconds, and will offer it back.',
        buttons: ['Open the window again', 'Close Anu'],
        cancelId: 1,
      })
      .then(async ({ response }) => {
        if (response !== 0) return win.destroy();
        // When this fails the copy stays in the project's own folder, and is offered when that is opened.
        await projects.rescue().then(() => trust.rescued()).catch(() => {});
        win.reload();
      });
  });
  win.on('unresponsive', () => {
    void dialog
      .showMessageBox(win, { type: 'question', message: 'Anu is not answering.', buttons: ['Wait', 'Close Anu'], cancelId: 0 })
      .then(({ response }) => {
        if (response === 1) win.destroy();
      });
  });
  win.on('close', (event) => {
    // An upload that is cut off can leave the board without a program, so Anu stays until it has ended.
    if (uploading()) {
      event.preventDefault();
      void dialog.showMessageBox(win, { type: 'info', message: 'Anu is uploading to the board.', detail: 'Closing now could leave the board without a working program. Close Anu when the upload has finished.', buttons: ['OK'] });
      return;
    }
    if (mayClose || !listening) return;
    event.preventDefault();
    win.webContents.send('closing');
  });
}

/** Only our own page may ask for anything. */
const fromWindow = (event: IpcMainEvent | IpcMainInvokeEvent): boolean =>
  event.sender === window?.webContents && event.senderFrame === window.webContents.mainFrame && event.senderFrame.url.startsWith(`${ORIGIN}/`);

function handle<A extends unknown[]>(channel: string, action: (...args: A) => unknown): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!fromWindow(event)) throw new Error('Not allowed.');
    return action(...(args as A));
  });
}

function connectProjects(win: BrowserWindow, trust: Trust): Projects {
  const documents = app.getPath('documents');
  const projects = new Projects(
    {
      async folderToOpen() {
        const { canceled, filePaths } = await dialog.showOpenDialog(win, { title: 'Open a project folder', defaultPath: documents, properties: ['openDirectory'] });
        return canceled ? undefined : filePaths[0];
      },
      async folderToSave(name) {
        const { canceled, filePath } = await dialog.showSaveDialog(win, {
          title: 'Save the project as a new folder',
          defaultPath: join(documents, folderName(name)),
          buttonLabel: 'Save',
          properties: ['createDirectory', 'showOverwriteConfirmation'],
        });
        return canceled || !filePath ? undefined : filePath;
      },
      async replace(folder) {
        const { response } = await dialog.showMessageBox(win, {
          type: 'warning',
          message: 'There is already a project in this folder.',
          detail: folder,
          buttons: ['Cancel', 'Replace it'],
          defaultId: 0,
          cancelId: 0,
        });
        return response === 1;
      },
    },
    join(app.getPath('userData'), 'unsaved'),
  );
  // Besides doing the work, these calls tell `trust` which project the window has (see trust.ts).
  handle('open', async () => {
    const opened = await projects.open();
    if (opened) await trust.opened(projects.place(opened.ticket));
    return opened;
  });
  handle('save', async (files: Parameters<Projects['save']>[0], options: Parameters<Projects['save']>[1]) => {
    const result = await projects.save(files, options);
    if (result.ok && result.ticket !== options.ticket) await trust.savedAs(projects.place(result.ticket));
    return result;
  });
  handle('showing', ({ ticket, cameBack }: { ticket?: string; cameBack: boolean }) => trust.showing(ticket === undefined ? undefined : projects.place(ticket), cameBack === true));
  handle('autosave', (files: Parameters<Projects['autosave']>[0], ticket?: string) => projects.autosave(files, ticket));
  handle('recover', () => projects.recover());
  handle('forget', async (ticket?: string) => {
    await projects.forget(ticket);
    if (ticket === undefined) await trust.forgotten();
  });
  return projects;
}

function connectSimulator(win: BrowserWindow): Helper {
  const helper = new Helper({
    down: (text) => {
      if (!win.isDestroyed()) win.webContents.send('sim-down', text);
    },
    start(on) {
      const child = utilityProcess.fork(join(__dirname, 'sim.cjs'), [], { serviceName: 'Anu simulator' });
      const { port1, port2 } = new MessageChannelMain();
      child.on('message', (message) => {
        if (message === 'pong') on.pong();
      });
      child.once('exit', on.exit);
      child.postMessage('connect', [port1]);
      win.webContents.postMessage('sim-up', null, [port2]);
      return {
        ping: () => child.postMessage('ping'),
        kill() {
          if (child.pid === undefined) return void child.kill();
          try {
            process.kill(child.pid, 'SIGKILL'); // an ordinary stop waits for a stuck loop
          } catch {
            // It had already ended.
          }
        },
      };
    },
  });
  // Every time the page loads it needs a new port.
  ipcMain.on('ready', (event) => {
    if (fromWindow(event)) helper.begin();
  });
  return helper;
}

/** Building, packs, libraries, ports, uploading and the serial monitor, in Anu's own folder. */
function connectCode(win: BrowserWindow, trust: Trust): { uploading(): boolean; close(): void } {
  const userData = app.getPath('userData');
  let hide = (text: string): string => text;
  const tell = (event: CodeEvent): void => {
    if (!win.isDestroyed()) win.webContents.send('code-event', cleanedEvent(event, hide));
  };
  const tools = new Tools({ home: join(userData, 'code'), tell });
  const devices = new Devices({ tools, tell });
  hide = hider(tools.cli.folders, [[userData, 'Anu']]);
  const calls = codeCalls({
    tools,
    devices,
    trust,
    hide,
    async askTrust(folder) {
      const { response } = await dialog.showMessageBox(win, {
        type: 'warning',
        message: `Do you trust the people who made “${folder}”?`,
        detail:
          'This project was not made on this computer. Building its code runs tools here, and a bad project can misuse them to run anything. A program on a real board can do harm too: some boards can act as a keyboard and type on this computer.\n\nGo on only if you trust where it came from. You can look at the project and its circuit without this.',
        buttons: ['Don’t go on', 'I trust it: go on'],
        defaultId: 0,
        cancelId: 0,
      });
      return response === 1;
    },
    async askErase({ name, version, download }, place) {
      const { response } = await dialog.showMessageBox(win, {
        type: 'warning',
        message: 'Delete what is on the board and put MicroPython on it?',
        detail: `This deletes what is on the board now: its program and its files.\n\nMade for: ${name}\nWhere: ${place}\nTo download: MicroPython ${version}, ${(download / (1024 * 1024)).toFixed(1)} MB from micropython.org`,
        buttons: ['Cancel', 'Delete and install'],
        defaultId: 0,
        cancelId: 0,
      });
      return response === 1;
    },
  });
  for (const name of CODE_CALLS) handle(`code:${name}`, calls[name]!);
  ipcMain.on('ready', (event) => {
    if (fromWindow(event)) devices.watch();
  });
  return {
    uploading: () => devices.uploading,
    close() {
      tools.close();
      void devices.close();
    },
  };
}

void app.whenReady().then(() => {
  protocol.handle('app', serveFile);
  session.defaultSession.setPermissionRequestHandler((contents, permission, answer) =>
    answer(contents === window?.webContents && permission === 'clipboard-sanitized-write'),
  );
  // The camera, the microphone and the rest: Anu needs none of them, so nothing should even look allowed.
  session.defaultSession.setPermissionCheckHandler((_contents, permission) => permission === 'clipboard-sanitized-write');
  const win = (window = makeWindow());
  const trust = new Trust(join(app.getPath('userData'), 'trusted.json'));
  const code = connectCode(win, trust);
  guardClosing(win, connectProjects(win, trust), trust, code.uploading);
  const helper = connectSimulator(win);
  win.on('closed', () => {
    helper.stop();
    code.close();
    window = undefined;
  });
  void win.loadURL(`${ORIGIN}/index.html`);
});
app.on('second-instance', () => {
  if (window?.isMinimized()) window.restore();
  window?.focus();
});
app.on('window-all-closed', () => app.quit());
// The computer is shutting down. The autosave has kept all but the last few seconds of unsaved work.
process.on('SIGTERM', () => app.exit(0));
