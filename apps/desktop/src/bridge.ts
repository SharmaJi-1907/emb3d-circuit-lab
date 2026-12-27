// The messages between the window and the main process, in one place so that both sides agree.
import type { CodeEvent, CodeTools, OpenedProject, ProjectFiles, SaveResult } from '@anu/contract';

export const ORIGIN = 'app://anu';

export interface SaveOptions {
  readonly ticket?: string;
  readonly as?: boolean;
  readonly force?: boolean;
  readonly name: string;
}

/** What the preload script puts on `window.anuBridge`. */
export interface Bridge {
  open(): Promise<OpenedProject | null>;
  save(files: ProjectFiles, options: SaveOptions): Promise<SaveResult>;
  showing(project: { ticket?: string; cameBack: boolean }): Promise<void>;
  autosave(files: ProjectFiles, ticket?: string): Promise<void>;
  recover(): Promise<ProjectFiles | null>;
  forget(ticket?: string): Promise<void>;
  /** The main process asks whether the window may close; `answer` replies. */
  onClosing(ask: () => void): void;
  answerClosing(mayClose: boolean): void;
  /** Tells the main process that the window is listening, so it may start the simulator. */
  ready(): void;
  /** Everything about code. The main process checks each call again: this side is not trusted. */
  readonly code: Omit<CodeTools, 'listen'>;
  onCode(listener: (event: CodeEvent) => void): void;
}

/** The calls of `Bridge.code`, each sent as the message `code:<name>`. One list for both sides, so that neither can have a call the other lacks. */
export const CODE_CALLS = [
  'tools', 'getTools', 'build', 'stop', 'packs', 'installPack', 'removePack', 'libraries', 'installLibrary', 'removeLibrary',
  'ports', 'upload', 'examine', 'openSerial', 'writeSerial', 'closeSerial',
  'runPython', 'stopPython', 'savePython', 'firmware', 'installFirmware',
] as const satisfies readonly (keyof Omit<CodeTools, 'listen'>)[];
/** Fails to compile when `CodeTools` gets a call that is not in the list. */
export const ALL_CODE_CALLS: Exclude<keyof Omit<CodeTools, 'listen'>, (typeof CODE_CALLS)[number]> extends never ? true : never = true;

/** Posted to the window by the preload script. `up` carries the port to the simulator. */
export type SimNews = { readonly anu: 'sim-up' } | { readonly anu: 'sim-down'; readonly text: string };
