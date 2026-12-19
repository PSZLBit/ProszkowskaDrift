/** Controller version from package.json, sent as `join.appVersion`. */
declare const __APP_VERSION__: string;

/** Custom controller loaders generated from the game manifests at build time (D-60). */
declare module 'virtual:controller-registry' {
  const registry: Record<string, () => Promise<unknown>>;
  export default registry;
}
