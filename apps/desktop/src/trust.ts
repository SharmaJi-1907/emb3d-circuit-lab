// Which projects the user trusts enough to build. Building runs the compiler and other tools on this computer, and
// the code decides what they read, so a project that came from somebody else is asked about before its first build.
//
// The window says which project it has (`showing`). Until it does, a project that was just opened is asked about.
import { readFile, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, resolve } from 'node:path';
import { writeSafely } from '@anu/document/disk';

const MAX_PROJECTS = 2000;

/** A project folder, and the ID inside its `anu.json`: another project in the same place is not the same project. */
export interface Place {
  readonly folder: string;
  readonly id: string;
}

interface Stored {
  /** The projects the user trusts, with the real paths of their folders. */
  projects: Place[];
  /** The project whose unsaved work was moved to the place for unsaved work after a crash, when it was not trusted. */
  unsavedFrom?: Place;
}

const isPlace = (value: unknown): value is Place => {
  const { folder, id } = (value ?? {}) as Partial<Record<keyof Place, unknown>>;
  return typeof folder === 'string' && folder.length <= 4096 && typeof id === 'string' && id.length <= 200;
};
const same = (a: Place, b: Place): boolean => a.folder === b.folder && a.id === b.id;
/** What unsaved work is called when the list that said where it came from cannot be read. */
const UNKNOWN: Place = { folder: 'Unsaved work', id: '' };

export class Trust {
  private readonly file: string;
  private stored: Stored | undefined;
  /** The project in the window, when it is not trusted. */
  private suspect: Place | undefined;
  /** A project that was opened and is not trusted, until the window says whether it shows it. */
  private arriving: Place | undefined;
  private last: Promise<unknown> = Promise.resolve();

  /** `file` is our own list, in Anu's data folder. */
  constructor(file: string) {
    this.file = file;
  }

  /** One thing after the other, so that a build never looks at half a change. */
  private turn<T>(work: () => Promise<T>): Promise<T> {
    const done = this.last.then(work);
    this.last = done.catch(() => {});
    return done;
  }

  private async load(): Promise<Stored> {
    if (this.stored) return this.stored;
    const stored: Stored = { projects: [] };
    const text = await readFile(this.file, 'utf8').catch(() => undefined);
    if (text !== undefined) {
      try {
        const { projects, unsavedFrom } = JSON.parse(text) as Partial<Record<keyof Stored, unknown>>;
        if (Array.isArray(projects)) stored.projects = projects.filter(isPlace).slice(-MAX_PROJECTS);
        if (isPlace(unsavedFrom)) stored.unsavedFrom = unsavedFrom;
      } catch {
        // A damaged list trusts nothing, which only means asking again, also about unsaved work.
        stored.unsavedFrom = UNKNOWN;
      }
    }
    return (this.stored = stored);
  }

  private async save(): Promise<void> {
    await writeSafely(dirname(this.file), { [basename(this.file)]: `${JSON.stringify({ version: 1, ...(await this.load()) }, null, 2)}\n` });
  }

  /** One name for a folder, whichever way it was reached. */
  private static async real({ folder, id }: Place): Promise<Place> {
    return { folder: await realpath(folder).catch(() => resolve(folder)), id };
  }

  private async doubtful(place: Place): Promise<Place | undefined> {
    const real = await Trust.real(place);
    return (await this.load()).projects.some((p) => same(p, real)) ? undefined : real;
  }

  /** A project was read for the window. It may still turn out that the window cannot show it. */
  opened(place: Place): Promise<void> {
    return this.turn(async () => void (this.arriving = await this.doubtful(place)));
  }

  /** The window has this project now. Without a place it has none on the disk: a new one, or unsaved work that came back. */
  showing(place: Place | undefined, cameBack: boolean): Promise<void> {
    return this.turn(async () => {
      this.arriving = undefined;
      this.suspect = place ? await this.doubtful(place) : cameBack ? (await this.load()).unsavedFrom : undefined;
    });
  }

  /** The window saved its project into a folder it was not in before. */
  savedAs(place: Place): Promise<void> {
    return this.turn(async () => {
      const real = await Trust.real(place);
      if (!(this.suspect ?? this.arriving)) return this.add(real);
      // A copy of somebody else's project is still somebody else's code, also where a trusted one was before.
      this.suspect = real;
      const stored = await this.load();
      if (!stored.projects.some((p) => p.folder === real.folder)) return;
      stored.projects = stored.projects.filter((p) => p.folder !== real.folder);
      await this.save();
    });
  }

  /** After a crash of the window, the unsaved work of its project was moved to the place for work without a folder. */
  rescued(): Promise<void> {
    return this.turn(async () => {
      if (!this.suspect) return;
      (await this.load()).unsavedFrom = this.suspect;
      await this.save();
    });
  }

  /** The work without a folder was saved somewhere or thrown away. */
  forgotten(): Promise<void> {
    return this.turn(async () => {
      const stored = await this.load();
      if (stored.unsavedFrom === undefined) return;
      delete stored.unsavedFrom;
      await this.save();
    });
  }

  /** The folder's name to ask about before a build, or undefined when the project in the window is trusted. */
  doubted(): Promise<string | undefined> {
    return this.turn(async () => {
      const place = this.suspect ?? this.arriving;
      return place && basename(place.folder);
    });
  }

  /** The user said yes. */
  trustIt(): Promise<void> {
    return this.turn(async () => {
      const place = this.suspect ?? this.arriving;
      this.suspect = this.arriving = undefined;
      if (place && isAbsolute(place.folder)) await this.add(place);
    });
  }

  private async add(real: Place): Promise<void> {
    const stored = await this.load();
    if (stored.projects.some((p) => same(p, real))) return;
    // Another project in the same folder takes the place of the one before.
    stored.projects = [...stored.projects.filter((p) => p.folder !== real.folder), real].slice(-MAX_PROJECTS);
    await this.save();
  }
}
