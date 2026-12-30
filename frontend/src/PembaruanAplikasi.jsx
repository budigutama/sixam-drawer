import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getPembaruan, subscribePembaruan, terapkanPembaruan } from "./pwa";
import { propMemuat } from "./sedangMemuat";

// Batas tunggu reload setelah "Muat ulang". Bila lewat, tombol aktif lagi + petunjuk.
const BATAS_TUNGGU_MS = 5000;

// Banner "Versi baru tersedia." (PWA). Tidak memuat ulang otomatis:
// member memilih "Muat ulang" atau "Nanti" (mis. saat sedang mengisi form).
export default function PembaruanAplikasi() {
  const pembaruan = useSyncExternalStore(subscribePembaruan, getPembaruan);
  const [ditutupSeq, setDitutupSeq] = useState(null);
  const [memuat, setMemuat] = useState(false);
  const [petunjuk, setPetunjuk] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  if (pembaruan.status === "none" || ditutupSeq === pembaruan.seq) return null;

  const muatUlang = () => {
    setMemuat(true);
    setPetunjuk(false);
    terapkanPembaruan();
    // Fallback: bila halaman tidak dimuat ulang (SW macet, browser menahan aktivasi),
    // jangan biarkan tombol macet di "Memuat ulang...".
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setMemuat(false);
      setPetunjuk(true);
    }, BATAS_TUNGGU_MS);
  };

  return (
    <div className="pembaruan-aplikasi" role="status" aria-live="polite">
      <span className="pembaruan-aplikasi-teks">Versi baru tersedia.</span>
      <div className="pembaruan-aplikasi-aksi">
        <button
          type="button"
          {...propMemuat(memuat, "primary-action")}
          onClick={muatUlang}
          disabled={memuat}
        >
          {memuat ? "Memuat ulang..." : "Muat ulang"}
        </button>
        <button
          type="button"
          onClick={() => setDitutupSeq(pembaruan.seq)}
          disabled={memuat}
        >
          Nanti
        </button>
      </div>
      {petunjuk && (
        <p className="pembaruan-aplikasi-petunjuk">
          Belum berhasil memuat versi baru. Tutup lalu buka lagi aplikasi.
        </p>
      )}
    </div>
  );
}
