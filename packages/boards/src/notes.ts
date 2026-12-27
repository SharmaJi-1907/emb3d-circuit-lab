// What a board's folder says beside the board itself, in plain sentences for the user.
export interface BoardNotes {
  /** What no source confirms: usual sizes, places read from one drawing. */
  readonly estimated: readonly string[];
  /** Only when `amps` of the pins is what a pin usually drives and no hard limit: why, in one sentence. */
  readonly usualAmps?: string;
  /** The colour of the board itself, as on the maker's pictures. Without one it is drawn green. */
  readonly colour?: 'teal' | 'blue' | 'green' | 'black' | 'white';
}
