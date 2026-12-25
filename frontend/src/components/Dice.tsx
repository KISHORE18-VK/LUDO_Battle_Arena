/* Ivory-and-gold die face with classic pips. Purely presentational: values
 * come from authoritative state and animations never imply a result. */

export interface DiceProps {
  value: number | null;
  rolling?: boolean;
  size?: "md" | "lg";
  label?: string;
}

const PIPS: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 28],
    [72, 28],
    [28, 50],
    [72, 50],
    [28, 72],
    [72, 72],
  ],
};

export default function Dice({ value, rolling = false, size = "lg", label }: DiceProps) {
  const pips = value !== null && PIPS[value] ? PIPS[value] : [];
  const classes = ["dice", `dice--${size}`, rolling ? "dice--rolling" : ""].filter(Boolean).join(" ");
  return (
    <div className={classes} data-testid="dice" data-value={value ?? ""} aria-label={label ?? (value ? `Die showing ${value}` : "Die not rolled")}>
      <svg viewBox="0 0 100 100" role="img" aria-hidden="true">
        <defs>
          <linearGradient id="dice-face" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fffdf5" />
            <stop offset="60%" stopColor="#f3e6c8" />
            <stop offset="100%" stopColor="#d9c295" />
          </linearGradient>
        </defs>
        <rect x="4" y="4" width="92" height="92" rx="20" fill="url(#dice-face)" stroke="#e8c67a" strokeWidth="4" />
        <rect x="10" y="10" width="80" height="80" rx="15" fill="none" stroke="rgba(120,86,30,.28)" strokeWidth="1.5" />
        {value === null || pips.length === 0 ? (
          <text x="50" y="64" textAnchor="middle" fontSize="42" fontWeight="700" fill="#3b2a12" opacity="0.7">
            ?
          </text>
        ) : (
          pips.map(([cx, cy], index) => (
            <g key={`${cx}-${cy}-${index}`}>
              <circle cx={cx} cy={cy} r={9} fill="#1a1433" />
              <circle cx={cx - 2.4} cy={cy - 2.6} r={2.4} fill="rgba(255,255,255,.42)" />
            </g>
          ))
        )}
      </svg>
    </div>
  );
}
