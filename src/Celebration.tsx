/** A short burst of confetti, played once. Hidden when reduced motion is on. */
export function Celebration() {
  return (
    <span className="confetti" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => (
        <span key={i} style={{ left: `${4 + i * 7}%`, animationDelay: `${(i % 5) * 0.08}s` }} />
      ))}
    </span>
  )
}
