import { NavLink } from "react-router-dom";
import { IkonNav } from "./ikonNav";

/**
 * Tab navigasi bawah untuk MEMBER, urut kiri ke kanan.
 * Untuk menambah tab, tambahkan satu objek di sini SETELAH route-nya ada di App.jsx.
 * Tab PO (/merchandise, katalog + pesanan saya) ada di antara Leaderboard dan Profil.
 */
const TAB_MEMBER = [
  { to: "/", label: "Beranda", ikon: "beranda", end: true },
  { to: "/events", label: "Event", ikon: "event" },
  { to: "/leaderboard", label: "Leaderboard", ikon: "leaderboard" },
  { to: "/merchandise", label: "PO", ikon: "po" },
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
              <span className="nav-bawah-ikon"><IkonNav nama={tab.ikon} /></span>
              <span className="nav-bawah-label">{tab.label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
