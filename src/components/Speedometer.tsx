"use client";

import { useEffect, useId, useState } from "react";

/**
 * Half-circle speedometer. `value` and `max` are numbers; the needle sweeps
 * from the left (0) to the right (max). Zones colour the track red → amber → green.
 */
export default function Speedometer({ value, max, label, display, sub, zones = [0.5, 0.8], dark = false }: {
  value: number; max: number; label: string; display: string; sub?: string;
  zones?: [number, number]; dark?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setShown(ratio), 80);
    return () => clearTimeout(t);
  }, [ratio]);

  const R = 80, CX = 100, CY = 100, W = 16;
  const pt = (r: number, f: number) => {
    const a = Math.PI * (1 - f);
    return [CX + r * Math.cos(a), CY - r * Math.sin(a)];
  };
  const arc = (f0: number, f1: number, r = R) => {
    const [x0, y0] = pt(r, f0);
    const [x1, y1] = pt(r, f1);
    return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`;
  };
  const color = ratio >= zones[1] ? "#65a30d" : ratio >= zones[0] ? "#f59e0b" : "#ef4444";
  const ticks = Array.from({ length: 11 }, (_, i) => i / 10);
  const ink = dark ? "#ffffff" : "#0d2b5e";
  const muted = dark ? "rgba(224,242,254,.85)" : "#475569";

  return (
    <figure className="flex flex-col items-center" aria-label={`${label}: ${display}`}>
      <svg viewBox="0 0 200 122" className="w-full max-w-[220px]" role="img">
        <defs>
          <linearGradient id={`g${id}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#049dd7" />
            <stop offset="100%" stopColor="#2e9e44" />
          </linearGradient>
        </defs>
        {/* zone track */}
        <path d={arc(0, zones[0])} stroke="#fecaca" strokeWidth={W} fill="none" />
        <path d={arc(zones[0], zones[1])} stroke="#fde68a" strokeWidth={W} fill="none" />
        <path d={arc(zones[1], 1)} stroke="#d9f99d" strokeWidth={W} fill="none" />
        {/* progress */}
        <path d={arc(0, 1)} stroke={`url(#g${id})`} strokeWidth={W - 6} fill="none" strokeLinecap="round"
          pathLength={1} strokeDasharray={1} strokeDashoffset={1 - shown}
          style={{ transition: "stroke-dashoffset 1.1s cubic-bezier(.2,.8,.2,1)" }} />
        {ticks.map((f, i) => {
          const [x0, y0] = pt(R - 13, f);
          const [x1, y1] = pt(i % 5 === 0 ? R - 23 : R - 18, f);
          return <line key={f} x1={x0} y1={y0} x2={x1} y2={y1} stroke={muted} strokeWidth={i % 5 === 0 ? 2 : 1} opacity={0.7} />;
        })}
        {/* needle */}
        <g style={{ transform: `rotate(${-90 + shown * 180}deg)`, transformOrigin: `${CX}px ${CY}px`, transition: "transform 1.1s cubic-bezier(.2,.8,.2,1)" }}>
          <path d={`M ${CX - 4} ${CY} L ${CX} ${CY - R + 18} L ${CX + 4} ${CY} Z`} fill={ink} />
        </g>
        <circle cx={CX} cy={CY} r={9} fill={color} stroke={dark ? "#0d2b5e" : "#fff"} strokeWidth={3} />
      </svg>
      <figcaption className="-mt-1 text-center">
        <p className="text-2xl font-extrabold leading-tight" style={{ color: ink }}>{display}</p>
        <p className="text-sm font-semibold" style={{ color: ink }}>{label}</p>
        {sub && <p className="text-xs" style={{ color: muted }}>{sub}</p>}
      </figcaption>
    </figure>
  );
}
