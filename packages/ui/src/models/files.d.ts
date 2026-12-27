/** Vite gives the address of every file that a pattern finds. */
interface ImportMeta {
  glob<T>(pattern: string, options: { query: '?url'; import: 'default'; eager: true }): Record<string, T>;
}
