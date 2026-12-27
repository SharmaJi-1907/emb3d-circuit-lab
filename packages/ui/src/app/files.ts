// Opening, saving, autosaving and closing. The host does the disk; this decides what to ask and when.
import type { Host, OpenedProject, ProjectFiles, SaveResult } from '@anu/contract';
import { BadProject, Doc, filesOf, newProject, openFiles, type Unknown } from '@anu/document';
import { finishTyping } from '../core/dom.ts';
import { Signal } from '../core/signal.ts';
import { ask, tell } from './dialogs.ts';
import type { Editor } from './editor.ts';

const AUTOSAVE_AFTER = 3000;
/** While the user works without a pause, a copy is made at least this often. */
const AUTOSAVE_AT_LEAST = 8000;

const textOf = (error: unknown): string => (error instanceof Error && error.message ? error.message : 'Something unexpected went wrong.');

export class Files {
  /** The name, or whether there is unsaved work. */
  readonly changed = new Signal();
  /** Short news for the user: saved, autosave failed. */
  readonly news = new Signal<string>();

  private readonly host: Host;
  private readonly editor: Editor;
  private ticket: string | undefined;
  private unknown: Unknown | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private writing: Promise<void> = Promise.resolve();
  private autosaved = false;
  /** The project is unsaved work from before, given back without its folder. */
  private cameBack = false;
  /** When the oldest change happened that no copy holds yet. */
  private waitingSince: number | undefined;
  /** What the last safety copy holds. */
  private kept = '';
  private autosaveFailed = false;
  /** What is being done or waits for its turn, by kind. */
  private readonly asked = new Map<string, Promise<unknown>>();
  /** Ends when everything asked for so far is done. */
  private last: Promise<unknown> = Promise.resolve();

  constructor(host: Host, editor: Editor) {
    this.host = host;
    this.editor = editor;
    editor.changed.on(() => {
      this.changed.emit();
      this.later();
    });
    host.onClose(() => this.mayLeave().catch(() => this.leaveAnyway()));
  }

  get name(): string {
    return this.editor.doc.project.name;
  }
  /** Whether it was ever saved or opened, and not just made. */
  get onDisk(): boolean {
    return this.ticket !== undefined;
  }
  /** Work that would be lost by closing now. */
  get unsaved(): boolean {
    return this.editor.doc.dirty && !this.editor.readOnly;
  }

  /** At the start: offers work from a session that ended without saving. */
  async start(): Promise<void> {
    const files = await this.host.recover();
    if (files && (await this.wantsRecovered('your last project'))) this.load(files, undefined, true);
    else if (files) await this.letGo(undefined);
    this.tellHost();
  }

  /**
   * Does one thing at a time, and never without the value that is still being typed.
   * What is asked for meanwhile waits for its turn, so that a close during a save still gets its answer.
   * The same thing asked twice is done once: a second Ctrl+S while a question is open would ask twice.
   */
  private alone<T>(kind: 'new' | 'open' | 'save' | 'leave', work: () => Promise<T>): Promise<T> {
    const same = this.asked.get(kind);
    if (same) return same as Promise<T>;
    const turn = async (): Promise<T> => {
      finishTyping();
      return work();
    };
    const answer = (this.asked.size ? this.last.then(turn) : turn()).finally(() => this.asked.delete(kind));
    this.asked.set(kind, answer);
    this.last = answer.catch(() => {});
    return answer;
  }

  /** An empty page. Answers false when the user wants to stay. */
  fresh(): Promise<boolean> {
    return this.alone('new', async () => {
      if (!(await this.settle())) return false;
      const old = await this.copyOnDisk();
      this.become(new Doc(newProject(), this.editor.defOf), undefined, undefined, false);
      await old.drop();
      return true;
    });
  }

  open(): Promise<void> {
    return this.alone('open', async () => {
      if (!(await this.settle())) return;
      const old = await this.copyOnDisk();
      try {
        const opened = await this.host.open();
        // Only now is the old project really gone. Before, the user could still change their mind.
        if (opened && (await this.openThis(opened))) await old.drop();
      } catch (error) {
        await tell('This project cannot be opened', textOf(error));
      }
      // Still the old project: its safety copy goes on.
      this.tellHost();
      this.later();
    });
  }

  private async openThis(opened: OpenedProject): Promise<boolean> {
    // The copy of the work that the user has just let go is not worth a question.
    const recovered = opened.recovered && JSON.stringify(opened.recovered) !== this.kept ? opened.recovered : undefined;
    const bringBack = recovered !== undefined && (await this.wantsRecovered(`“${opened.folder}”`));
    if (recovered && !bringBack) await this.letGo(opened.ticket);
    return this.load(bringBack ? recovered : opened.files, opened, bringBack);
  }

  private wantsRecovered(what: string): Promise<boolean> {
    return ask('Unsaved work found', `Anu closed before ${what} was saved. Do you want that work back?`, [
      { id: 'no', label: 'No, throw it away' },
      { id: 'yes', label: 'Yes, bring it back', look: 'main' },
    ]).then((answer) => answer !== 'no');
  }

  private load(files: ProjectFiles, from: Pick<OpenedProject, 'ticket' | 'folder'> | undefined, recovered: boolean): boolean {
    try {
      const { project, unknown, readOnly, problems } = openFiles(files, this.editor.defOf);
      const doc = new Doc({ ...project, name: from?.folder ?? project.name }, this.editor.defOf);
      if (recovered) doc.markUnsaved();
      this.become(doc, from?.ticket, unknown, readOnly, recovered);
      this.autosaved = recovered;
      if (readOnly) void tell('Made by a newer Anu', 'You can look at this project and switch it on. To change it, please get the newest Anu.', problems);
      else if (problems.length) void tell('Opened, with some problems', 'These things in the project could not be used:', problems);
      return true;
    } catch (error) {
      if (!(error instanceof BadProject)) throw error;
      void tell('This project cannot be opened', error.message);
      return false;
    }
  }

  private become(doc: Doc, ticket: string | undefined, unknown: Unknown | undefined, readOnly: boolean, cameBack = false): void {
    clearTimeout(this.timer);
    this.ticket = ticket;
    this.cameBack = cameBack;
    this.tellHost();
    this.unknown = unknown;
    this.autosaved = false;
    this.waitingSince = undefined;
    this.editor.replace(doc, readOnly);
    this.changed.emit();
  }

  /** Says which project the window has. The host asks about a stranger's one before it is built. */
  private tellHost(): void {
    const { ticket, cameBack } = this;
    void this.host.showing({ ...(ticket === undefined ? {} : { ticket }), cameBack }).catch(() => {});
  }

  /** Answers false when nothing was saved. */
  save(as = false): Promise<boolean> {
    // A Save that had to wait is for the project it was asked for, not for the one that came after it.
    const { doc } = this.editor;
    return this.alone('save', async () => this.editor.doc === doc && (await this.write(as)));
  }

  private async write(as: boolean, force = false): Promise<boolean> {
    const { editor } = this;
    if (editor.readOnly) {
      this.news.emit('This project was made by a newer Anu, so it is not saved over.');
      return false;
    }
    const { doc } = editor;
    const saved = doc.beginSave();
    const from = this.ticket;
    let result: SaveResult;
    try {
      result = await this.host.save(filesOf(doc.project, this.unknown), { ...(from === undefined ? {} : { ticket: from }), as, force, name: this.name });
    } catch (error) {
      result = { ok: false, reason: 'failed', text: textOf(error) };
    }
    if (!result.ok) {
      if (result.reason === 'cancelled') return false;
      if (result.reason === 'failed') {
        await tell('Not saved', result.text);
        return false;
      }
      const answer = await ask('Changed by another program', `“${this.name}” was changed on disk after you opened it. What do you want to do?`, [
        { id: 'cancel', label: 'Cancel' },
        { id: 'force', label: 'Replace it with mine', look: 'danger' },
        { id: 'as', label: 'Save mine somewhere else', look: 'main' },
      ]);
      if (answer === 'force') return this.write(false, true);
      return answer === 'as' ? this.write(true) : false;
    }
    this.ticket = result.ticket;
    saved();
    await this.copyOnDisk();
    // The folder it is in now may hold an older copy too, when an older project was replaced.
    for (const ticket of new Set([from, result.ticket])) await this.letGo(ticket);
    this.autosaved = false;
    if (doc.project.name !== result.folder) {
      // The folder was named in the dialog, so the name inside the file has to follow.
      doc.rename(result.folder);
      return this.write(false);
    }
    this.changed.emit();
    this.news.emit(`Saved in “${result.folder}”.`);
    if (this.unsaved) this.later();
    return true;
  }

  /** Before the project goes away: whether it may. The safety copy stays until it is really gone. */
  private async settle(): Promise<boolean> {
    if (!this.unsaved) return true;
    const answer = await ask('Save your work?', `“${this.name}” has changes that are not saved.`, [
      { id: 'cancel', label: 'Cancel' },
      { id: 'no', label: 'Don’t save' },
      { id: 'yes', label: 'Save', look: 'main' },
    ]);
    return answer === 'yes' ? this.write(false) : answer === 'no';
  }

  private mayLeave(): Promise<boolean> {
    return this.alone('leave', async () => {
      if (!(await this.settle())) return false;
      await (await this.copyOnDisk()).drop();
      return true;
    });
  }

  /** Something went wrong that nobody thought of. The window must still close when the user wants it to. */
  private async leaveAnyway(): Promise<boolean> {
    const answer = await ask('Something went wrong', 'Anu could not finish closing this project. Work that is not saved may be lost if you close it now.', [
      { id: 'close', label: 'Close anyway', look: 'danger' },
      { id: 'stay', label: 'Stay', look: 'main' },
    ]);
    return answer === 'close';
  }

  /** Stops making copies, and answers how to remove the one there is. */
  private async copyOnDisk(): Promise<{ drop(): Promise<void> }> {
    clearTimeout(this.timer);
    await this.writing;
    const { autosaved, ticket } = this;
    return { drop: () => (autosaved ? this.letGo(ticket) : Promise.resolve()) };
  }

  /** Removes a safety copy. When the disk refuses, that must not stop the user from going on. */
  private async letGo(ticket: string | undefined): Promise<void> {
    try {
      await this.host.forget(ticket);
    } catch {
      this.news.emit('An old safety copy could not be removed, so Anu may offer it to you again.');
    }
  }

  private later(): void {
    clearTimeout(this.timer);
    if (!this.unsaved && !this.autosaved) {
      this.waitingSince = undefined;
      return;
    }
    const now = performance.now();
    this.waitingSince ??= now;
    this.timer = setTimeout(() => (this.writing = this.writing.then(() => this.autosave())), Math.max(0, Math.min(AUTOSAVE_AFTER, this.waitingSince + AUTOSAVE_AT_LEAST - now)));
  }

  private async autosave(): Promise<void> {
    this.waitingSince = undefined;
    try {
      if (this.unsaved) {
        const files = filesOf(this.editor.doc.project, this.unknown);
        await this.host.autosave(files, this.ticket);
        this.kept = JSON.stringify(files);
        this.autosaved = true;
      } else {
        // Undone back to what is on disk: there is nothing left to bring back.
        await this.host.forget(this.ticket);
        this.autosaved = false;
      }
      this.autosaveFailed = false;
    } catch {
      // Said once, not every few seconds.
      if (!this.autosaveFailed) this.news.emit('Anu could not keep a safety copy of your work. Please save it yourself.');
      this.autosaveFailed = true;
    }
  }
}
