// What the window may ask of the computer. The window itself is sandboxed and can do nothing else.
import type { CodeTools } from './code.ts';
import type { FromSim, ToSim } from './sim.ts';

/** The project's files by name, as text. The window makes and reads the text; the host only stores it. */
export type ProjectFiles = Readonly<Record<string, string>>;

export interface OpenedProject {
  /** Which folder, as an opaque ticket. The window never handles real paths. */
  readonly ticket: string;
  /** The folder's name, for the title bar. */
  readonly folder: string;
  readonly files: ProjectFiles;
  /** Work from a session that ended without saving, if there is any. */
  readonly recovered?: ProjectFiles;
}

export type SaveResult =
  | { readonly ok: true; readonly ticket: string; readonly folder: string }
  | { readonly ok: false; readonly reason: 'cancelled' | 'changed-on-disk' | 'failed'; readonly text: string };

export interface SimLink {
  send(message: ToSim): void;
  /** `down` means the simulator stopped; the host starts a new one and calls `up` again. */
  listen(on: { message(message: FromSim): void; up(): void; down(text: string): void }): void;
}

export interface Host {
  readonly sim: SimLink;
  readonly code: CodeTools;
  /** Asks the user for a folder. Null when they cancel. */
  open(): Promise<OpenedProject | null>;
  /** Without a ticket, or with `as`, it asks the user where. `force` overwrites a file changed by another program. */
  save(files: ProjectFiles, options: { ticket?: string; as?: boolean; force?: boolean; name: string }): Promise<SaveResult>;
  /**
   * The window has another project now, or still the same one after another could not be opened: the one with this
   * ticket, or one without a folder. `cameBack`: unsaved work from `recover`. Before it builds, the host asks about a
   * project that was not made here.
   */
  showing(project: { ticket?: string; cameBack: boolean }): Promise<void>;
  /** Kept apart from the project's own files. Never replaces them. */
  autosave(files: ProjectFiles, ticket?: string): Promise<void>;
  /** The newest unsaved work of a project that was never saved. */
  recover(): Promise<ProjectFiles | null>;
  /** The user saved, or chose to throw the autosaved work away. */
  forget(ticket?: string): Promise<void>;
  /** Called before the window closes. Answer false to keep it open. */
  onClose(ask: () => Promise<boolean>): void;
}
