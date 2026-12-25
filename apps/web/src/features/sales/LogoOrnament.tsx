import type { ReactNode } from "react";

import type { FestivalTheme } from "./festivalCalendar";

/**
 * What the logo in the shop's header wears near a festival (DESIGN.md, Festival themes): one
 * small, still ornament over the cart's right-hand hill. The logo keeps its shape, its colours and
 * its gold sun. Each is drawn in 24 by 24 with a navy edge, so it stands apart from the white cart
 * at 30px.
 */
const EDGE = "#1f1f4e"; // the header's navy

const ORNAMENTS: Record<FestivalTheme, ReactNode> = {
  // A kite with its tail.
  dashain: (
    <>
      <path d="M12 16q5 1 3 4t3 4" fill="none" stroke="#ffd166" strokeWidth="2" />
      <path d="M12 0 21 8 12 18 3 8Z" fill="#e63946" />
      <path d="M12 0 21 8H3Z" fill="#ffd166" />
    </>
  ),
  // A burning diyo.
  tihar: (
    <>
      <path d="M12 13C4 9 11 5 12 0c1 5 8 9 0 13Z" fill="#ffb126" />
      <path d="M1 12q11 3 22 0-1 11-11 11T1 12Z" fill="#ed6334" />
      <path d="M1 12q11 4 22 0" fill="none" stroke="#ffcf5e" strokeWidth="2" />
    </>
  ),
  // A green bangle with red and gold beads.
  teej: (
    <>
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="#2f9e5b" strokeWidth="5" />
      {[0, 60, 120, 180, 240, 300].map((turn, i) => (
        <circle
          key={turn}
          cx="12"
          cy="3.5"
          r="2.1"
          fill={i % 2 ? "#ffd166" : "#e63946"}
          stroke="none"
          transform={`rotate(${turn} 12 12)`}
        />
      ))}
    </>
  ),
  // A rhododendron.
  nepali_new_year: (
    <>
      {[0, 72, 144, 216, 288].map((turn) => (
        <circle
          key={turn}
          cx="12"
          cy="6"
          r="5.4"
          fill="#e0314b"
          transform={`rotate(${turn} 12 12)`}
        />
      ))}
      <circle cx="12" cy="12" r="3.4" fill="#ffd166" stroke="none" />
    </>
  ),
  // Three puffs of colour.
  holi: (
    <>
      <circle cx="8" cy="8" r="7" fill="#ff4fa3" />
      <circle cx="17" cy="11" r="6" fill="#3ee0cf" />
      <circle cx="10" cy="18" r="5.5" fill="#ffd23f" />
    </>
  ),
  // The brass pot of the offering, with leaves.
  chhath: (
    <>
      <path d="M12 9C4 9 3 3 3 1c6 0 9 3 9 8 0-5 3-8 9-8 0 2-1 8-9 8Z" fill="#3aa35f" />
      <path d="M6 9h12l-2 3q6 2 4 7-2 5-8 5t-8-5q-2-5 4-7Z" fill="#f08a3c" />
      <path d="M5 17h14" stroke="#ffe0a3" strokeWidth="2" />
    </>
  ),
  // Prayer flags.
  losar: (
    <>
      <path d="M0 3q12 5 24 0" fill="none" stroke="#f7f3e8" strokeWidth="2" />
      <path d="M0.5 4 5.5 5.5V16L0.5 14.5Z" fill="#3b82d6" />
      <path d="M6.5 6h5V17h-5Z" fill="#e04b45" />
      <path d="M12.5 6h5V17h-5Z" fill="#3aa35f" />
      <path d="M18.5 5.5 23.5 4V14.5L18.5 16Z" fill="#f2c12e" />
    </>
  ),
  // The new moon and a star.
  eid: (
    <>
      <path d="M15 1A11 11 0 1 0 22 18 9 9 0 0 1 15 1Z" fill="#f2c14e" />
      <path d="m18 5 1.4 3.1 3.4.4-2.5 2.3.7 3.4-3-1.7-3 1.7.7-3.4-2.5-2.3 3.4-.4Z" fill="#fff" />
    </>
  ),
  // Santa's hat.
  christmas: (
    <>
      <path d="M2 17C3 6 10 0 21 5q-3 0-3 3l2 9Z" fill="#d62f3a" />
      <rect x="0" y="15" width="22" height="6" rx="3" fill="#fff" />
      <circle cx="21" cy="6" r="3.4" fill="#fff" />
    </>
  ),
  // A burst of fireworks.
  new_year: (
    <>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((turn, i) => (
        <path
          key={turn}
          d="M12 9.5 9.9 1.8a2.1 2.1 0 0 1 4.2 0Z"
          fill={i % 2 ? "#ff7eb6" : "#ffd166"}
          transform={`rotate(${turn} 12 12)`}
        />
      ))}
      <circle cx="12" cy="12" r="2.6" fill="#fff" stroke="none" />
    </>
  ),
};

export function LogoOrnament({ theme }: { theme: FestivalTheme }) {
  return (
    <g
      className="logo-ornament"
      data-festival={theme}
      transform="translate(41.5 -10.5) scale(1.25)"
      stroke={EDGE}
      strokeWidth="1.3"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {ORNAMENTS[theme]}
    </g>
  );
}
