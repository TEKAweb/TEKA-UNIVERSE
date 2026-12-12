/**
 * TEKA UNIVERSE — official brand marks ("The TEKA Prism").
 *
 * A beveled prismatic frame with jewelry corner nodes, the T monogram drawn
 * in a royal-gold gradient, and an orbital ring — precision (the prism),
 * craft (gold) and reach (the universe) in one mark.
 *
 * Every gradient id is parameterized so several instances can coexist on the
 * same page without SVG id collisions.
 */

const GOLD_SOFT = "#F7DF9A";
const GOLD = "#E6BC5F";
const GOLD_DEEP = "#A87B24";

interface PrismProps {
  size?: number;
  animated?: boolean;
  glow?: boolean;
  orbit?: boolean;
  satellite?: boolean;
  aura?: boolean;
  id?: string;
  className?: string;
}

export function TekaPrism({
  size = 64,
  animated = false,
  glow = true,
  orbit = false,
  satellite = false,
  aura = true,
  id = "teka",
  className,
}: PrismProps) {
  const au = `${id}-au`;
  const auraId = `${id}-aura`;
  const glowId = `${id}-glow`;
  const shineId = `${id}-shine`;
  const clipId = `${id}-clip`;

  const draw = animated
    ? ({
        strokeDasharray: 1,
        strokeDashoffset: 1,
        animation: "teka-draw 0.9s cubic-bezier(0.22,1,0.36,1) forwards",
      } as React.CSSProperties)
    : undefined;

  const nodes: Array<{ x: number; y: number; delay: number }> = [
    { x: 48, y: 10, delay: 0.62 },
    { x: 86, y: 48, delay: 0.7 },
    { x: 48, y: 86, delay: 0.78 },
    { x: 10, y: 48, delay: 0.86 },
  ];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden
      className={`teka-mark ${className ?? ""}`}
    >
      <defs>
        <linearGradient id={au} gradientUnits="userSpaceOnUse" x1="14" y1="10" x2="82" y2="86">
          <stop offset="0" stopColor={GOLD_SOFT} />
          <stop offset="0.5" stopColor={GOLD} />
          <stop offset="1" stopColor={GOLD_DEEP} />
        </linearGradient>
        <radialGradient id={auraId} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#8657FF" stopOpacity="0.30" />
          <stop offset="0.55" stopColor="#4B9DFF" stopOpacity="0.10" />
          <stop offset="1" stopColor="#08090F" stopOpacity="0" />
        </radialGradient>
        {glow ? (
          <filter id={glowId} x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="1.7" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        ) : null}
        {/* the shine sweep only travels across the diamond face */}
        <clipPath id={clipId}>
          <path d="M48 10 L86 48 L48 86 L10 48 Z" />
        </clipPath>
      </defs>

      {aura ? <circle cx="48" cy="48" r="46" fill={`url(#${auraId})`} /> : null}

      {/* orbital ring — the universe around the craft */}
      {orbit ? (
        <g className={animated ? "boot-ring" : undefined} style={animated ? { animationDelay: "1.5s" } : undefined}>
          <circle
            cx="48" cy="48" r="45"
            stroke="#A7A2BC" strokeOpacity="0.22" strokeWidth="1" strokeDasharray="2 7"
          />
          {satellite ? (
            <g className={animated ? "boot-orbit" : undefined} style={{ transformOrigin: "48px 48px" }}>
              <circle cx="48" cy="3" r="1.8" fill="#4B9DFF" />
            </g>
          ) : null}
        </g>
      ) : null}

      {/* the prism frame */}
      <path
        d="M48 10 L86 48 L48 86 L10 48 Z"
        stroke={`url(#${au})`}
        strokeWidth="2.4"
        strokeLinejoin="round"
        pathLength={1}
        style={draw}
        filter={glow ? `url(#${glowId})` : undefined}
      />
      {/* inner hairline facet */}
      <path
        d="M48 20 L78 48 L48 78 L18 48 Z"
        stroke={GOLD_SOFT}
        strokeOpacity="0.16"
        strokeWidth="1"
        pathLength={1}
        style={
          animated
            ? ({
                strokeDasharray: 1,
                strokeDashoffset: 1,
                animation: "teka-draw 0.7s cubic-bezier(0.22,1,0.36,1) 0.35s forwards",
              } as React.CSSProperties)
            : undefined
        }
      />

      {/* the monogram */}
      <g
        stroke={`url(#${au})`}
        strokeWidth="7.5"
        strokeLinecap="round"
        filter={glow ? `url(#${glowId})` : undefined}
      >
        <line x1="31" y1="36" x2="65" y2="36" pathLength={1}
          style={animated ? { ...draw, animationDelay: "0.45s" } : undefined} />
        <line x1="48" y1="36" x2="48" y2="62" pathLength={1}
          style={animated ? { ...draw, animationDelay: "0.7s" } : undefined} />
      </g>

      {/* jewelry corner nodes */}
      {nodes.map((n, i) => (
        <circle
          key={i}
          cx={n.x}
          cy={n.y}
          r="2"
          fill={GOLD_SOFT}
          className={animated ? "boot-node" : undefined}
          style={
            animated
              ? ({ transformOrigin: `${n.x}px ${n.y}px`, animation: `boot-node-pop 0.45s cubic-bezier(0.34,1.56,0.64,1) ${n.delay}s both` } as React.CSSProperties)
              : undefined
          }
        />
      ))}

      {/* shine sweep across the diamond face */}
      {animated ? (
        <g clipPath={`url(#${clipId})`}>
          <rect
            x="18"
            y="4"
            width="10"
            height="88"
            fill="white"
            opacity="0"
            className="boot-shine"
            style={{ animation: "boot-shine-sweep 5.5s ease-in-out 1.15s infinite" } as React.CSSProperties}
          />
        </g>
      ) : null}
    </svg>
  );
}

/**
 * Legacy two-stroke sigil — kept for compact UI chrome (sidebar, footer).
 */
export function TekaMark({ size = 64, animated = false, glow = true, id = "teka" }: { size?: number; animated?: boolean; glow?: boolean; id?: string }) {
  const gradId = `${id}-grad`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden className="teka-mark">
      <defs>
        {/* userSpaceOnUse: lines have degenerate bounding boxes, objectBoundingBox gradients would not paint */}
        <linearGradient id={gradId} gradientUnits="userSpaceOnUse" x1="8" y1="8" x2="56" y2="56">
          <stop offset="0" stopColor="#8657FF" />
          <stop offset="1" stopColor="#4B9DFF" />
        </linearGradient>
        {glow ? (
          <filter id={`${id}-glow`} x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="2.2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        ) : null}
      </defs>
      <g
        stroke={`url(#${gradId})`}
        strokeWidth="7"
        strokeLinecap="round"
        filter={glow ? `url(#${id}-glow)` : undefined}
        style={animated ? ({
          strokeDasharray: 1,
          strokeDashoffset: 1,
          animation: "teka-draw 0.9s cubic-bezier(0.22,1,0.36,1) forwards",
        } as React.CSSProperties) : undefined}
      >
        {/* the bar */}
        <line
          x1="17" y1="19" x2="47" y2="19"
          pathLength={1}
          style={animated ? { animationDelay: "0.15s" } : undefined}
        />
        {/* the stem */}
        <line
          x1="32" y1="19" x2="32" y2="47"
          pathLength={1}
          style={animated ? { animationDelay: "0.45s" } : undefined}
        />
      </g>
    </svg>
  );
}

/** Full vertical lockup — mark over wordmark. Used on the landing hero. */
export function TekaLockup({ size = 72, animated = false, id = "lockup" }: { size?: number; animated?: boolean; id?: string }) {
  return (
    <div className="flex flex-col items-center gap-4">
      <TekaPrism size={size} animated={animated} orbit satellite id={id} />
    </div>
  );
}
