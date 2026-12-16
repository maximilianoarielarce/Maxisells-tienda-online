// Guirnalda de luces para el borde del header (modo Navidad).
const COLORS = ['#ff4d4d', '#ffd84d', '#4dd27a', '#4da3ff'];

export default function Guirnalda() {
  return (
    <svg className="guirnalda" width="100%" height="22" aria-hidden="true">
      <defs>
        <pattern id="guirnalda-tramo" width="96" height="22" patternUnits="userSpaceOnUse">
          <path d="M0 4 Q24 14 48 4 Q72 14 96 4" fill="none" stroke="#2c3a5e" strokeWidth="1.5" />
          {[12, 36, 60, 84].map((x, i) => {
            const y = i % 2 === 0 ? 9 : 9;
            return (
              <g key={x} className={`foco foco-${i}`}>
                <rect x={x - 2} y={y - 3} width="4" height="4" rx="1" fill="#556189" />
                <ellipse cx={x} cy={y + 5} rx="3.6" ry="5" fill={COLORS[i]} />
              </g>
            );
          })}
        </pattern>
      </defs>
      <rect width="100%" height="22" fill="url(#guirnalda-tramo)" />
    </svg>
  );
}
