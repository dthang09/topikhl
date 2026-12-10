'use client';

import { useId } from 'react';

export function BrandLogo({
  size = 40,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  const uid = useId();
  const bgId = `${uid}-bg`;
  const sparkId = `${uid}-spark`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={`shrink-0 shadow-md shadow-indigo-500/20 rounded-2xl ${className}`}
    >
      <defs>
        <linearGradient
          id={bgId}
          x1="6"
          y1="4"
          x2="58"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="55%" stopColor="#4338CA" />
          <stop offset="100%" stopColor="#0D9488" />
        </linearGradient>
        <linearGradient
          id={sparkId}
          x1="34"
          y1="12"
          x2="50"
          y2="38"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FDE047" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${bgId})`} />
      <rect
        x="13"
        y="13"
        width="38"
        height="38"
        rx="9"
        transform="rotate(-7 32 32)"
        fill="#FFFFFF"
        fillOpacity="0.14"
      />
      <path
        d="M18 19.5C18 18.12 19.12 17 20.5 17H23C24.38 17 25.5 18.12 25.5 19.5V44.5C25.5 45.88 24.38 47 23 47H20.5C19.12 47 18 45.88 18 44.5V19.5Z"
        fill="#FFFFFF"
      />
      <path
        d="M38.5 19.5C38.5 18.12 39.62 17 41 17H43.5C44.88 17 46 18.12 46 19.5V40.5H49.5C50.88 40.5 52 41.62 52 43V44.5C52 45.88 50.88 47 49.5 47H41C39.62 47 38.5 45.88 38.5 44.5V19.5Z"
        fill="#FFFFFF"
        fillOpacity="0.92"
      />
      <path
        d="M35.8 18.5L26.2 33.2H32.6L28.6 45.8L38.4 30.8H32L35.8 18.5Z"
        fill={`url(#${sparkId})`}
      />
    </svg>
  );
}
