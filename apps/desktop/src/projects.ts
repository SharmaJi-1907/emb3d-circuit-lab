// Which folder the window's tickets stand for. The window itself never sees or sends a path.
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { basename } from 'node:path';
import type { OpenedProject, ProjectFiles, SaveResult } from '@anu/contract';
import { PROJECT_FILE } from '@anu/document';
import { DiskProblem, dropAutosave, holdsProject, readAutosave, readProject, saveProject, stampOf, writeAutosave } from '@anu/document/disk';
import type { SaveOptions } from './bridge.ts';
import type { Place } from './trust.ts';

/** The questions only the desktop can ask. Tests answer them without a screen. */
export interface Ask {
  folderToOpen(): Promise<string | undefined>;
  folderToSave(name: string): Promise<string | undefined>;
  replace(folder: string): Promise<boolean>;
}

/** File names that every system takes, also Windows later. */
export const folderName = (name: string): string =>
  // eslint-disable-next-line no-control-regex
  name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/, '').trim().slice(0, 80) || 'Untitled';

export class Projects {
  private readonly open_ = new Map<string, Place & { stamp: string }>();
  private readonly ask: Ask;
  /** Where the unsaved work of a project without a folder is kept. */
  private readonly home: string;
  /** The project folder that holds a safety copy from this session, if one does. */
  private kept: string | undefined;

  constructor(ask: Ask, home: string) {
    this.ask = ask;
    this.home = home;
  }

  async open(): Promise<OpenedProject | null> {
    const folder = await this.ask.folderToOpen();
    if (folder === undefined) return null;
    try {
      const { files, stamp } = await readProject(folder);
      const recovered = await readAutosave(folder);
      const same = recovered !== undefined && stampOf(recovered) === stamp;
      return { ...this.remember(folder, files, stamp), files, ...(recovered && !same ? { recovered } : {}) };
    } catch (error) {
      throw new Error(plainText(error, 'You are not allowed to read this folder.', 'The folder could not be read'));
    }
  }

  async save(files: ProjectFiles, options: SaveOptions): Promise<SaveResult> {
    const known = options.as || options.ticket === undefined ? undefined : this.open_.get(options.ticket);
    try {
      if (known) {
        known.stamp = await saveProject(known.folder, files, options.force ? undefined : known.stamp);
        return { ok: true, ticket: options.ticket!, folder: basename(known.folder) };
      }
      const folder = await this.ask.folderToSave(folderName(options.name));
      if (folder === undefined || ((await holdsProject(folder)) && !(await this.ask.replace(folder)))) {
        return { ok: false, reason: 'cancelled', text: 'Not saved.' };
      }
      return { ok: true, ...this.remember(folder, files, await saveProject(folder, files)) };
    } catch (error) {
      return { ok: false, reason: error instanceof DiskProblem ? error.reason : 'failed', text: plainText(error, 'You are not allowed to write in this folder. Choose another one.', 'The project could not be saved') };
    }
  }

  async autosave(files: ProjectFiles, ticket?: string): Promise<void> {
    const folder = this.folderOf(ticket);
    if (folder === this.home) await mkdir(folder, { recursive: true });
    await writeAutosave(folder, files);
    this.kept = folder;
  }

  /**
   * The window crashed and has forgotten which project it had. Its safety copy moves to the place where `recover`
   * looks, so that it is offered again.
   */
  async rescue(): Promise<void> {
    const from = this.kept;
    if (from === undefined || from === this.home) return;
    const files = await readAutosave(from);
    if (!files) return;
    await this.autosave(files);
    await dropAutosave(from);
  }

  async recover(): Promise<ProjectFiles | null> {
    return (await readAutosave(this.home)) ?? null;
  }

  async forget(ticket?: string): Promise<void> {
    const folder = this.folderOf(ticket);
    await dropAutosave(folder);
    if (this.kept === folder) this.kept = undefined;
  }

  /** The real folder behind a ticket and the project's ID, for the main process only. They never go to the window. */
  place(ticket: string): Place {
    const known = this.open_.get(ticket);
    if (!known) throw new Error('That project is not open.');
    return { folder: known.folder, id: known.id };
  }

  private folderOf(ticket: string | undefined): string {
    return ticket === undefined ? this.home : this.place(ticket).folder;
  }

  private remember(folder: string, files: ProjectFiles, stamp: string): { ticket: string; folder: string } {
    const ticket = randomUUID();
    this.open_.set(ticket, { folder, id: idIn(files), stamp });
    return { ticket, folder: basename(folder) };
  }
}

/** The ID in `anu.json`, or an empty text when there is none that can be read. */
function idIn(files: ProjectFiles): string {
  try {
    const { id } = JSON.parse(files[PROJECT_FILE] ?? '') as { id?: unknown };
    return typeof id === 'string' ? id.slice(0, 200) : '';
  } catch {
    return '';
  }
}

/** Never with a path in it: the window does not need to know where things are. */
function plainText(error: unknown, notAllowed: string, otherwise: string): string {
  if (error instanceof DiskProblem) return error.message;
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  switch (code) {
    case 'ENOSPC':
    case 'EDQUOT':
      return 'The disk is full.';
    case 'EACCES':
    case 'EPERM':
    case 'EROFS':
      return notAllowed;
    case 'ENOTDIR':
    case 'EEXIST':
      return 'There is already a file with that name. Choose another name.';
    default:
      return `${otherwise}${code ? ` (${code})` : ''}.`;
  }
}
