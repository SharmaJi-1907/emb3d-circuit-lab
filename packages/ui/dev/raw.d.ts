// Vite hands over a file's text for an import that ends in `?raw`.
declare module '*.hex?raw' {
  const text: string;
  export default text;
}
declare module '*.json?raw' {
  const text: string;
  export default text;
}
declare module '*.ino?raw' {
  const text: string;
  export default text;
}
/** Many files at once, as Vite reads them. */
interface ImportMeta {
  glob<T>(pattern: string, options: { query: '?raw'; import: 'default'; eager: true }): Record<string, T>;
}
