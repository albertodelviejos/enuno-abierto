// Marca enuno: el símbolo "hub" (nodo central + 5 radios) sobre la teja azul.
// Un solo componente para toda la chrome (barra lateral, login). Server-safe
// (sin hooks): id de degradado fijo, y solo se pinta una instancia por página.
const gid = "enuno-mark-grad";

export function EnunoMark({
  size = 22,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      role="img"
      aria-label="enuno"
      className={className}
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5c88ff" />
          <stop offset="1" stopColor="#1f5acf" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="115" fill={`url(#${gid})`} />
      <g stroke="#ffffff" strokeWidth="16" strokeLinecap="round">
        <line x1="256" y1="256" x2="256" y2="128" />
        <line x1="256" y1="256" x2="377.7" y2="216.4" />
        <line x1="256" y1="256" x2="331.2" y2="359.5" />
        <line x1="256" y1="256" x2="180.8" y2="359.5" />
        <line x1="256" y1="256" x2="134.3" y2="216.4" />
      </g>
      <g fill="#ffffff">
        <circle cx="256" cy="128" r="21" />
        <circle cx="377.7" cy="216.4" r="21" />
        <circle cx="331.2" cy="359.5" r="21" />
        <circle cx="180.8" cy="359.5" r="21" />
        <circle cx="134.3" cy="216.4" r="21" />
        <circle cx="256" cy="256" r="42" />
      </g>
    </svg>
  );
}
