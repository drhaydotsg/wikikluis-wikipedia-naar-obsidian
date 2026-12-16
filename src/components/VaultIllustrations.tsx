import React from 'react';

export const WikiKluisLogo: React.FC<{className?: string}> = ({
  className = 'w-6 h-6',
}) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <rect width="64" height="64" rx="16" className="fill-indigo-900 dark:fill-indigo-600" />
    <rect
      x="4"
      y="4"
      width="56"
      height="56"
      rx="13"
      className="stroke-indigo-400/40"
      strokeWidth="1.5"
    />
    <path
      d="M32 14L49 24V40L32 50L15 40V24L32 14Z"
      className="fill-indigo-700 dark:fill-indigo-700 stroke-indigo-200"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path
      d="M32 14V32M32 32L49 24M32 32L15 24M32 32V50"
      className="stroke-indigo-100/75"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
    <circle cx="32" cy="14" r="3" className="fill-indigo-100" />
    <circle cx="49" cy="24" r="2.75" className="fill-indigo-200" />
    <circle cx="15" cy="24" r="2.75" className="fill-indigo-200" />
    <circle cx="32" cy="32" r="3.5" className="fill-white" />
  </svg>
);

export const HeroVaultMotion: React.FC = () => (
  <div
    aria-hidden="true"
    className="hidden lg:flex items-center justify-center shrink-0 select-none"
  >
    <svg
      viewBox="0 0 320 140"
      className="w-[300px] xl:w-[330px] h-auto"
      fill="none"
    >
      {/* Left: Wikipedia NL Document */}
      <g className="animate-wk-float">
        <rect
          x="10"
          y="22"
          width="88"
          height="96"
          rx="10"
          className="fill-slate-50 dark:fill-slate-900 stroke-slate-200 dark:stroke-slate-700"
          strokeWidth="1.5"
        />
        <rect
          x="22"
          y="34"
          width="24"
          height="16"
          rx="4"
          className="fill-slate-200 dark:fill-slate-800"
        />
        <text
          x="34"
          y="46"
          textAnchor="middle"
          className="fill-slate-700 dark:fill-slate-200 font-serif font-bold"
          fontSize="11"
        >
          W
        </text>
        <rect
          x="52"
          y="37"
          width="34"
          height="5"
          rx="2.5"
          className="fill-slate-300 dark:fill-slate-600"
        />
        <rect
          x="52"
          y="45"
          width="24"
          height="4"
          rx="2"
          className="fill-slate-200 dark:fill-slate-700"
        />
        <rect
          x="22"
          y="62"
          width="64"
          height="5"
          rx="2.5"
          className="fill-slate-300 dark:fill-slate-600"
        />
        <rect
          x="22"
          y="73"
          width="54"
          height="5"
          rx="2.5"
          className="fill-slate-200 dark:fill-slate-700"
        />
        <rect
          x="22"
          y="84"
          width="60"
          height="5"
          rx="2.5"
          className="fill-slate-200 dark:fill-slate-700"
        />
        <rect
          x="22"
          y="95"
          width="40"
          height="5"
          rx="2.5"
          className="fill-indigo-200 dark:fill-indigo-900"
        />
      </g>

      {/* Center: Flowing markdown conversion pipeline */}
      <line
        x1="106"
        y1="70"
        x2="188"
        y2="70"
        className="stroke-slate-300 dark:stroke-slate-700"
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />
      <g className="animate-wk-packet">
        <rect
          x="104"
          y="63"
          width="14"
          height="14"
          rx="4"
          className="fill-indigo-600 dark:fill-indigo-500"
        />
        <path
          d="M108 70H114M112 67L115 70L112 73"
          stroke="white"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <g className="animate-wk-packet-delay">
        <rect
          x="104"
          y="64"
          width="12"
          height="12"
          rx="3"
          className="fill-emerald-600 dark:fill-emerald-500"
        />
      </g>

      {/* Right: Linked Obsidian Markdown Notes */}
      <g className="animate-wk-float-alt">
        {/* Connecting graph lines between notes */}
        <path
          d="M236 42L278 68M236 42L218 92M218 92L278 68"
          className="stroke-indigo-300 dark:stroke-indigo-700"
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* Top MOC Node */}
        <rect
          x="194"
          y="16"
          width="84"
          height="36"
          rx="8"
          className="fill-white dark:fill-slate-900 stroke-indigo-300 dark:stroke-indigo-700"
          strokeWidth="1.5"
        />
        <path
          d="M210 27L218 32V41L210 46L202 41V32L210 27Z"
          className="fill-indigo-600 dark:fill-indigo-500"
        />
        <rect
          x="225"
          y="27"
          width="42"
          height="5"
          rx="2.5"
          className="fill-slate-800 dark:fill-slate-200"
        />
        <rect
          x="225"
          y="36"
          width="30"
          height="4"
          rx="2"
          className="fill-indigo-400 dark:fill-indigo-400"
        />

        {/* Bottom-left note card */}
        <rect
          x="184"
          y="74"
          width="66"
          height="46"
          rx="8"
          className="fill-slate-50 dark:fill-slate-900 stroke-slate-200 dark:stroke-slate-700"
          strokeWidth="1.5"
        />
        <rect
          x="194"
          y="85"
          width="36"
          height="4"
          rx="2"
          className="fill-slate-600 dark:fill-slate-300"
        />
        <rect
          x="194"
          y="94"
          width="46"
          height="4"
          rx="2"
          className="fill-slate-300 dark:fill-slate-600"
        />
        <rect
          x="194"
          y="103"
          width="28"
          height="4"
          rx="2"
          className="fill-indigo-400/80"
        />

        {/* Right note node */}
        <rect
          x="258"
          y="58"
          width="52"
          height="54"
          rx="8"
          className="fill-indigo-50 dark:fill-indigo-950/70 stroke-indigo-200 dark:stroke-indigo-800"
          strokeWidth="1.5"
        />
        <circle
          cx="284"
          cy="77"
          r="6"
          className="fill-indigo-600 dark:fill-indigo-500"
        />
        <rect
          x="268"
          y="90"
          width="32"
          height="4"
          rx="2"
          className="fill-indigo-700/70 dark:fill-indigo-300/80"
        />
        <rect
          x="273"
          y="98"
          width="22"
          height="4"
          rx="2"
          className="fill-indigo-400/70"
        />
      </g>
    </svg>
  </div>
);

export const EmptyVaultAnimation: React.FC = () => (
  <svg
    viewBox="0 0 180 120"
    className="w-40 h-28 mx-auto select-none"
    fill="none"
    aria-hidden="true"
  >
    {/* Orbiting knowledge constellation */}
    <g className="animate-wk-orbit">
      <line
        x1="90"
        y1="62"
        x2="38"
        y2="34"
        className="stroke-slate-300 dark:stroke-slate-700"
        strokeWidth="1.5"
        strokeDasharray="3 3"
      />
      <line
        x1="90"
        y1="62"
        x2="142"
        y2="32"
        className="stroke-slate-300 dark:stroke-slate-700"
        strokeWidth="1.5"
        strokeDasharray="3 3"
      />
      <line
        x1="90"
        y1="62"
        x2="146"
        y2="86"
        className="stroke-slate-300 dark:stroke-slate-700"
        strokeWidth="1.5"
        strokeDasharray="3 3"
      />
      <line
        x1="90"
        y1="62"
        x2="34"
        y2="88"
        className="stroke-slate-300 dark:stroke-slate-700"
        strokeWidth="1.5"
        strokeDasharray="3 3"
      />

      <circle
        cx="38"
        cy="34"
        r="9"
        className="fill-indigo-50 dark:fill-indigo-950 stroke-indigo-300 dark:stroke-indigo-700"
        strokeWidth="1.5"
      />
      <circle cx="38" cy="34" r="3" className="fill-indigo-600 dark:fill-indigo-400" />

      <circle
        cx="142"
        cy="32"
        r="8"
        className="fill-emerald-50 dark:fill-emerald-950 stroke-emerald-300 dark:stroke-emerald-700"
        strokeWidth="1.5"
      />
      <circle cx="142" cy="32" r="2.75" className="fill-emerald-600 dark:fill-emerald-400" />

      <circle
        cx="146"
        cy="86"
        r="7"
        className="fill-slate-100 dark:fill-slate-800 stroke-slate-300 dark:stroke-slate-600"
        strokeWidth="1.5"
      />
      <circle cx="146" cy="86" r="2.5" className="fill-slate-500 dark:fill-slate-300" />

      <circle
        cx="34"
        cy="88"
        r="7"
        className="fill-slate-100 dark:fill-slate-800 stroke-slate-300 dark:stroke-slate-600"
        strokeWidth="1.5"
      />
      <circle cx="34" cy="88" r="2.5" className="fill-slate-500 dark:fill-slate-300" />
    </g>

    {/* Central floating vault crystal */}
    <g className="animate-wk-float">
      <rect
        x="62"
        y="34"
        width="56"
        height="56"
        rx="14"
        className="fill-white dark:fill-slate-900 stroke-indigo-200 dark:stroke-indigo-800"
        strokeWidth="1.75"
      />
      <path
        d="M90 46L104 54V70L90 78L76 70V54L90 46Z"
        className="fill-indigo-600 dark:fill-indigo-500"
      />
      <path
        d="M90 46V62M90 62L104 54M90 62L76 54M90 62V78"
        stroke="white"
        strokeOpacity="0.8"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </g>
  </svg>
);

export const SyncProgressAnimation: React.FC<{className?: string}> = ({
  className = 'w-7 h-7 shrink-0',
}) => (
  <svg
    viewBox="0 0 36 36"
    className={className}
    fill="none"
    aria-hidden="true"
  >
    <g className="animate-wk-spin-slow">
      <circle
        cx="18"
        cy="18"
        r="14"
        className="stroke-indigo-200 dark:stroke-indigo-800"
        strokeWidth="1.5"
        strokeDasharray="6 4"
      />
      <circle cx="18" cy="4" r="2.2" className="fill-indigo-600 dark:fill-indigo-400" />
      <circle cx="18" cy="32" r="2.2" className="fill-emerald-600 dark:fill-emerald-400" />
    </g>
    <path
      d="M18 11L24 14.5V21.5L18 25L12 21.5V14.5L18 11Z"
      className="fill-indigo-600 dark:fill-indigo-500"
    />
  </svg>
);
