/** The room code as letter tiles, the same on the TV and the phone (D-66). */
export function CodeTiles({ code, class: className = '' }: { code: string; class?: string }) {
  return (
    <div class={`code code-tiles ${className}`.trim()} role="img" aria-label={`Room code ${code}`}>
      {[...code].map((char, index) => (
        <span key={index} class="code-tile" aria-hidden="true">
          {char}
        </span>
      ))}
    </div>
  );
}
