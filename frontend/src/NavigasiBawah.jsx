import { NavLink } from "react-router-dom";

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
  // Tas belanja (untuk tab PO, dipakai setelah route /merchandise ada)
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
};

/**
 * Tab navigasi bawah untuk MEMBER, urut kiri ke kanan.
 * Untuk menambah tab, tambahkan satu objek di sini SETELAH route-nya ada di App.jsx.
 * Tab PO (Q7/Q11) dipasang setelah PR merchandise di-merge:
 *   { to: "/merchandise", label: "PO", ikon: "po" },
 * Letakkan di antara Leaderboard dan Profil.
 */
const TAB_MEMBER = [
  { to: "/", label: "Beranda", ikon: "beranda", end: true },
  { to: "/events", label: "Event", ikon: "event" },
  { to: "/leaderboard", label: "Leaderboard", ikon: "leaderboard" },
  { to: "/profile", label: "Profil", ikon: "profil" },
];

const tabClass = ({ isActive }) => (isActive ? "nav-bawah-tab aktif" : "nav-bawah-tab");

/**
 * Navigasi bawah (HP / aplikasi terpasang). NavLink otomatis memberi aria-current="page"
 * pada tab aktif; /events juga aktif di halaman detail event (/events/:id).
 * Beranda (/) memakai `end` agar hanya aktif persis di "/".
 */
export default function NavigasiBawah() {
  return (
    <nav className="nav-bawah" aria-label="Navigasi utama">
      <ul className="nav-bawah-daftar">
        {TAB_MEMBER.map((tab) => (
          <li key={tab.to}>
            <NavLink to={tab.to} end={tab.end} className={tabClass}>
              <span className="nav-bawah-ikon">{IKON[tab.ikon]}</span>
              <span className="nav-bawah-label">{tab.label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
