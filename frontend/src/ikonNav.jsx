// Ikon garis sederhana (SVG inline, warna mengikuti teks). Dekoratif: label teks tetap tampil.
const svgProps = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: "false",
};

const IKON = {
  // Rumah
  beranda: (
    <svg {...svgProps}>
      <path d="M3 11 12 4l9 7" />
      <path d="M5 10v10h5v-6h4v6h5V10" />
    </svg>
  ),
  // Kalender
  event: (
    <svg {...svgProps}>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  ),
  // Piala
  leaderboard: (
    <svg {...svgProps}>
      <path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" />
      <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M9 17h6" />
    </svg>
  ),
  // Tas belanja (tab PO / merchandise)
  po: (
    <svg {...svgProps}>
      <path d="M5 8h14l-1 13H6L5 8Z" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" />
    </svg>
  ),
  // Orang
  profil: (
    <svg {...svgProps}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  ),
  // Dua panah bersilang (drawing tim)
  drawing: (
    <svg {...svgProps}>
      <path d="M3 7h3.500c5 0 6 10 11 10H21M18 14l3 3-3 3" />
      <path d="M3 17h3.500c1.800 0 3-1.300 4-3M13.500 10c1-1.700 2.200-3 4-3H21M18 4l3 3-3 3" />
    </svg>
  ),
  // Dua orang (pemain)
  pemain: (
    <svg {...svgProps}>
      <circle cx="9" cy="8" r="3.500" />
      <path d="M2.500 20a6.500 6.500 0 0 1 13 0M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500a6 6 0 0 1 3.500 5.500" />
    </svg>
  ),
  // Dompet (keuangan)
  keuangan: (
    <svg {...svgProps}>
      <path d="M3.500 7.500h17v12h-17ZM15 12h5.500v3.500H15Z" />
      <path d="m6 7.500 9.500-4 1.500 4" />
    </svg>
  ),
  // Orang dengan centang (kelola user)
  user: (
    <svg {...svgProps}>
      <circle cx="9" cy="8" r="4" />
      <path d="M2 21a7 7 0 0 1 14 0M16 11l2 2 4-4" />
    </svg>
  ),
};

/** Ikon navigasi (sidebar dan navigasi bawah). Nama tidak dikenal -> null. */
export function IkonNav({ nama }) {
  return IKON[nama] || null;
}
