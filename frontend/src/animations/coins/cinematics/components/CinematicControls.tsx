/* Focusable sound + skip controls shared by capture and victory overlays.
 * Only these buttons accept pointer events; the rest of the overlay is
 * click-through so gameplay never blocks underneath. */

export interface CinematicControlsProps {
  readonly muted: boolean;
  readonly onToggleMuted: () => void;
  readonly onSkip: () => void;
}

export function CinematicControls({
  muted,
  onToggleMuted,
  onSkip,
}: CinematicControlsProps) {
  return (
    <div className="cine-controls">
      <button
        type="button"
        className="cine-control"
        onClick={onToggleMuted}
        aria-pressed={muted}
        aria-label={muted ? "Unmute cinematics" : "Mute cinematics"}
        title={muted ? "Unmute cinematics" : "Mute cinematics"}
        data-testid="cinematic-mute"
      >
        <svg
          className="cine-control__icon"
          viewBox="0 0 18 16"
          width="11"
          height="10"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M2 6h3l4-3v10l-4-3H2z"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          {muted ? (
            <path
              d="M11.5 6l4 4M15.5 6l-4 4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          ) : (
            <>
              <path
                d="M11.4 5.2c1.4 1.5 1.4 4.1 0 5.6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                d="M13.6 3.4c2.6 2.6 2.6 6.6 0 9.2"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                opacity="0.7"
              />
            </>
          )}
        </svg>
        <span className="cine-control__label">{muted ? "Sound off" : "Sound on"}</span>
      </button>
      <button
        type="button"
        className="cine-control cine-control--skip"
        onClick={onSkip}
        aria-label="Skip cinematic"
        title="Skip cinematic (Esc)"
        data-testid="cinematic-skip"
      >
        Skip <span aria-hidden="true">▸</span>
      </button>
    </div>
  );
}
