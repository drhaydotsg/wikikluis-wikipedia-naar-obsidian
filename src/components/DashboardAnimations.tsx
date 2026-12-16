import React from 'react';

export const VaultHealthRing: React.FC<{score: number}> = ({score}) => {
  const clamped = Math.max(0, Math.min(100, score));
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 75
      ? 'stroke-emerald-500 dark:stroke-emerald-400'
      : clamped >= 45
        ? 'stroke-indigo-600 dark:stroke-indigo-400'
        : 'stroke-amber-500 dark:stroke-amber-400';

  return (
    <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 96 96" className="w-24 h-24 -rotate-90" aria-hidden="true">
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          className="stroke-slate-200 dark:stroke-slate-800"
          strokeWidth="8"
        />
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          className={`${strokeColor} transition-all duration-700 ease-out`}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50 leading-none">
          {clamped}
        </span>
        <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
          score
        </span>
      </div>
    </div>
  );
};

export const DashboardHeroScene: React.FC = () => (
  <svg
    viewBox="0 0 280 140"
    className="w-[240px] sm:w-[270px] h-auto shrink-0 select-none"
    fill="none"
    aria-hidden="true"
  >
    {/* Orbital graph tracks */}
    <circle
      cx="140"
      cy="70"
      r="56"
      className="stroke-indigo-200/80 dark:stroke-indigo-900/70 animate-wk-dash-flow"
      strokeWidth="1.25"
      strokeDasharray="5 5"
    />
    <circle
      cx="140"
      cy="70"
      r="38"
      className="stroke-emerald-200/80 dark:stroke-emerald-900/60"
      strokeWidth="1.25"
    />

    {/* Flowing connection lines */}
    <path
      d="M52 44L140 70L226 38M62 106L140 70L222 104"
      className="stroke-indigo-300 dark:stroke-indigo-700 animate-wk-dash-flow"
      strokeWidth="1.5"
      strokeDasharray="4 4"
      strokeLinecap="round"
    />

    {/* Orbiting peripheral note cards */}
    <g className="animate-wk-float">
      <rect
        x="22"
        y="26"
        width="54"
        height="30"
        rx="7"
        className="fill-white dark:fill-slate-900 stroke-slate-200 dark:stroke-slate-700"
        strokeWidth="1.4"
      />
      <rect
        x="30"
        y="35"
        width="28"
        height="4"
        rx="2"
        className="fill-indigo-500 dark:fill-indigo-400"
      />
      <rect
        x="30"
        y="43"
        width="38"
        height="4"
        rx="2"
        className="fill-slate-300 dark:fill-slate-600"
      />
    </g>

    <g className="animate-wk-float-alt">
      <rect
        x="202"
        y="22"
        width="56"
        height="30"
        rx="7"
        className="fill-white dark:fill-slate-900 stroke-emerald-300 dark:stroke-emerald-800"
        strokeWidth="1.4"
      />
      <rect
        x="210"
        y="31"
        width="32"
        height="4"
        rx="2"
        className="fill-emerald-500 dark:fill-emerald-400"
      />
      <rect
        x="210"
        y="39"
        width="40"
        height="4"
        rx="2"
        className="fill-slate-300 dark:fill-slate-600"
      />
    </g>

    <g className="animate-wk-float-alt">
      <rect
        x="30"
        y="88"
        width="56"
        height="30"
        rx="7"
        className="fill-white dark:fill-slate-900 stroke-slate-200 dark:stroke-slate-700"
        strokeWidth="1.4"
      />
      <rect
        x="38"
        y="97"
        width="36"
        height="4"
        rx="2"
        className="fill-slate-600 dark:fill-slate-300"
      />
      <rect
        x="38"
        y="105"
        width="24"
        height="4"
        rx="2"
        className="fill-indigo-300 dark:fill-indigo-700"
      />
    </g>

    <g className="animate-wk-float">
      <rect
        x="198"
        y="88"
        width="58"
        height="30"
        rx="7"
        className="fill-white dark:fill-slate-900 stroke-indigo-200 dark:stroke-indigo-800"
        strokeWidth="1.4"
      />
      <rect
        x="206"
        y="97"
        width="40"
        height="4"
        rx="2"
        className="fill-indigo-500 dark:fill-indigo-400"
      />
      <rect
        x="206"
        y="105"
        width="26"
        height="4"
        rx="2"
        className="fill-slate-300 dark:fill-slate-600"
      />
    </g>

    {/* Center Obsidian Crystal Core */}
    <g className="animate-wk-halo">
      <circle
        cx="140"
        cy="70"
        r="24"
        className="fill-indigo-500/15 dark:fill-indigo-400/20"
      />
    </g>
    <g className="animate-wk-float">
      <path
        d="M140 44L162 56.5V83.5L140 96L118 83.5V56.5L140 44Z"
        className="fill-indigo-600 dark:fill-indigo-500 stroke-indigo-200 dark:stroke-indigo-300"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M140 44V70M140 70L162 56.5M140 70L118 56.5M140 70V96"
        stroke="white"
        strokeOpacity="0.82"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </g>

    {/* Sparkles */}
    <path
      d="M104 34L106 39L111 41L106 43L104 48L102 43L97 41L102 39L104 34Z"
      className="fill-amber-400 animate-wk-sparkle"
    />
    <path
      d="M178 96L179.5 100L183.5 101.5L179.5 103L178 107L176.5 103L172.5 101.5L176.5 100L178 96Z"
      className="fill-emerald-400 animate-wk-sparkle-delay"
    />
  </svg>
);

export const FlowingLinksMotion: React.FC = () => (
  <svg viewBox="0 0 120 72" className="w-full h-18" fill="none" aria-hidden="true">
    <path
      d="M18 36H102"
      className="stroke-slate-200 dark:stroke-slate-700"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path
      d="M18 36C38 14 82 14 102 36"
      className="stroke-indigo-300 dark:stroke-indigo-700 animate-wk-dash-flow"
      strokeWidth="1.5"
      strokeDasharray="4 4"
    />
    <path
      d="M18 36C38 58 82 58 102 36"
      className="stroke-emerald-300 dark:stroke-emerald-700 animate-wk-dash-flow"
      strokeWidth="1.5"
      strokeDasharray="4 4"
    />
    <g className="animate-wk-packet">
      <circle cx="18" cy="36" r="4" className="fill-indigo-600 dark:fill-indigo-400" />
    </g>
    <g className="animate-wk-packet-delay">
      <circle cx="18" cy="36" r="3.5" className="fill-emerald-500 dark:fill-emerald-400" />
    </g>
    <circle
      cx="18"
      cy="36"
      r="7"
      className="fill-white dark:fill-slate-900 stroke-indigo-500 dark:stroke-indigo-400"
      strokeWidth="2"
    />
    <circle
      cx="102"
      cy="36"
      r="7"
      className="fill-white dark:fill-slate-900 stroke-emerald-500 dark:stroke-emerald-400"
      strokeWidth="2"
    />
  </svg>
);

export const RadarScanMotion: React.FC = () => (
  <svg viewBox="0 0 120 72" className="w-full h-18" fill="none" aria-hidden="true">
    <circle
      cx="60"
      cy="36"
      r="26"
      className="stroke-slate-200 dark:stroke-slate-700"
      strokeWidth="1.25"
    />
    <circle
      cx="60"
      cy="36"
      r="16"
      className="stroke-slate-200 dark:stroke-slate-700"
      strokeWidth="1.25"
      strokeDasharray="3 3"
    />
    <g className="animate-wk-radar">
      <path
        d="M60 36L60 10A26 26 0 0 1 83 24Z"
        className="fill-indigo-500/20 dark:fill-indigo-400/25"
      />
      <line
        x1="60"
        y1="36"
        x2="60"
        y2="10"
        className="stroke-indigo-600 dark:stroke-indigo-400"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </g>
    <circle cx="60" cy="36" r="3.5" className="fill-indigo-600 dark:fill-indigo-400" />
    <circle cx="48" cy="24" r="3" className="fill-emerald-500 animate-wk-node-pop" />
    <circle cx="76" cy="44" r="3" className="fill-amber-500 animate-wk-node-pop-delay" />
  </svg>
);

export const GraphBloomMotion: React.FC = () => (
  <svg viewBox="0 0 120 72" className="w-full h-18" fill="none" aria-hidden="true">
    <path
      d="M60 36L32 20M60 36L88 22M60 36L34 54M60 36L86 52"
      className="stroke-slate-300 dark:stroke-slate-600"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    <circle cx="32" cy="20" r="5" className="fill-sky-500 animate-wk-node-pop" />
    <circle cx="88" cy="22" r="5" className="fill-emerald-500 animate-wk-node-pop-delay" />
    <circle cx="34" cy="54" r="5" className="fill-amber-500 animate-wk-node-pop-delay" />
    <circle cx="86" cy="52" r="5" className="fill-violet-500 animate-wk-node-pop" />
    <circle
      cx="60"
      cy="36"
      r="11"
      className="fill-indigo-500/15 animate-wk-halo"
    />
    <circle
      cx="60"
      cy="36"
      r="8"
      className="fill-indigo-600 dark:fill-indigo-500 stroke-white dark:stroke-slate-900"
      strokeWidth="2"
    />
  </svg>
);

export const CrystalSparkMotion: React.FC = () => (
  <svg viewBox="0 0 120 72" className="w-full h-18" fill="none" aria-hidden="true">
    <g className="animate-wk-spin-slow">
      <circle
        cx="60"
        cy="36"
        r="24"
        className="stroke-indigo-200 dark:stroke-indigo-800"
        strokeWidth="1.4"
        strokeDasharray="5 5"
      />
      <circle cx="60" cy="12" r="2.8" className="fill-indigo-500" />
      <circle cx="60" cy="60" r="2.8" className="fill-emerald-500" />
    </g>
    <g className="animate-wk-float">
      <path
        d="M60 19L74 27V45L60 53L46 45V27L60 19Z"
        className="fill-indigo-600 dark:fill-indigo-500"
      />
      <path
        d="M60 19V36M60 36L74 27M60 36L46 27M60 36V53"
        stroke="white"
        strokeOpacity="0.82"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </g>
    <path
      d="M32 20L33.5 23.5L37 25L33.5 26.5L32 30L30.5 26.5L27 25L30.5 23.5L32 20Z"
      className="fill-amber-400 animate-wk-sparkle"
    />
    <path
      d="M88 42L89.5 45.5L93 47L89.5 48.5L88 52L86.5 48.5L83 47L86.5 45.5L88 42Z"
      className="fill-emerald-400 animate-wk-sparkle-delay"
    />
  </svg>
);
