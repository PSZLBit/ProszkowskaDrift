/** Fullscreen for the TV (D-61). Browsers allow it only from a click. */
export type Fullscreen = {
  readonly supported: boolean;
  isActive(): boolean;
  toggle(): void;
  onChange(listener: () => void): () => void;
};

export function browserFullscreen(doc: Document = document): Fullscreen {
  return {
    supported: typeof doc.documentElement.requestFullscreen === 'function',
    isActive: () => doc.fullscreenElement !== null,
    toggle() {
      if (doc.fullscreenElement) {
        void doc.exitFullscreen().catch(() => {});
      } else {
        void doc.documentElement.requestFullscreen().catch(() => {});
      }
    },
    onChange(listener) {
      doc.addEventListener('fullscreenchange', listener);
      return () => doc.removeEventListener('fullscreenchange', listener);
    },
  };
}
