// The big files that a board needs: the chip as WebAssembly, its boot ROM and Python. Each is read once, and only when
// such a board gets a program.

/** Reads one of the files in packages/sim/assets, by its name. */
export type ReadAsset = (name: string) => Promise<Uint8Array>;

export class Assets {
  private readonly read: ReadAsset | null;
  private readonly files = new Map<string, Promise<Uint8Array>>();
  private readonly cores = new Map<string, Promise<WebAssembly.Module>>();

  /** Without `read` there are no such files here, as in a plain web page. */
  constructor(read: ReadAsset | null) {
    this.read = read;
  }

  bytes(name: string): Promise<Uint8Array> {
    const { read } = this;
    if (!read) return Promise.reject(new Error('this board needs the Anu desktop app'));
    return kept(this.files, name, () =>
      read(name).catch((cause: unknown) => {
        throw new Error(`the file ${name} of the simulator cannot be read. Installing Anu again puts it back`, { cause });
      }),
    );
  }

  core(name: string): Promise<WebAssembly.Module> {
    return kept(this.cores, name, async () => WebAssembly.compile(new Uint8Array(await this.bytes(name))));
  }
}

/** What `make` gives, made once. One that failed is made again the next time. */
function kept<T>(all: Map<string, Promise<T>>, name: string, make: () => Promise<T>): Promise<T> {
  const old = all.get(name);
  if (old) return old;
  const made = make();
  all.set(name, made);
  made.catch(() => all.delete(name));
  return made;
}
