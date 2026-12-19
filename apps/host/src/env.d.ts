/** Game manifests and lazy screen loaders generated from `games/` at build time (D-61). */
declare module 'virtual:game-catalog' {
  const entries: Array<{ manifest: unknown; loadScreen: (() => Promise<unknown>) | undefined }>;
  export default entries;
}
