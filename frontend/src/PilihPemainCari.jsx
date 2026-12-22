import { useEffect, useId, useMemo, useRef, useState } from "react";
import { MAKS_HASIL_CARI, cariPemain, indeksBerikut, infoPemain, labelAntrePemain } from "./cariPemain";

/**
 * Kotak cari pemain (combobox ARIA 1.2, pola "list autocomplete"): ketik sebagian nama,
 * pilih dengan panah atas/bawah + Enter, Esc untuk menutup, atau ketuk di HP.
 *
 * Props:
 * - kandidat: pemain yang boleh dipilih (lihat kandidatPemain di cariPemain.js), dengan `antre` bila
 *   pemain ada di daftar tunggu;
 * - value: id pemain terpilih ("" = belum ada), onChange(id: string);
 * - catatanPemain(p): teks tambahan per pemain (mis. di bawah minimum poin) atau "";
 * - label, disabled.
 */
function PilihPemainCari({ kandidat, value, onChange, catatanPemain, label = "Pemain", disabled = false }) {
  const idDasar = useId();
  const idInput = `${idDasar}-input`;
  const idDaftar = `${idDasar}-daftar`;
  const idOpsi = (pemainId) => `${idDasar}-opsi-${pemainId}`;
  const [kunci, setKunci] = useState("");
  const [terbuka, setTerbuka] = useState(false);
  const [aktif, setAktif] = useState(-1);
  const daftarRef = useRef(null);

  const terpilih = useMemo(
    () => (kandidat || []).find((p) => String(p.id) === String(value)) || null,
    [kandidat, value]
  );
  const semuaHasil = useMemo(() => cariPemain(kandidat, kunci), [kandidat, kunci]);
  const hasil = semuaHasil.slice(0, MAKS_HASIL_CARI);
  const indeksAktif = aktif < hasil.length ? aktif : -1;
  const opsiAktif = indeksAktif >= 0 ? hasil[indeksAktif] : null;
  // Saat daftar tertutup dan ada pilihan, kotak menampilkan nama pemain terpilih.
  const teksInput = !terbuka && terpilih ? terpilih.nama : kunci;

  // Opsi aktif (keyboard) selalu terlihat di daftar yang bisa digulir.
  useEffect(() => {
    if (!terbuka || !opsiAktif) return;
    const el = daftarRef.current?.querySelector(`[data-pemain-id="${opsiAktif.id}"]`);
    el?.scrollIntoView?.({ block: "nearest" });
  }, [terbuka, opsiAktif]);

  const buka = () => {
    if (disabled) return;
    setTerbuka(true);
  };

  const tutup = () => {
    setTerbuka(false);
    setAktif(-1);
  };

  // Keluar dari kotak tanpa memilih: teks ketikan dikosongkan, supaya jelas belum ada pemain terpilih.
  const handleBlur = () => {
    if (!value) setKunci("");
    tutup();
  };

  const pilih = (p) => {
    onChange(String(p.id));
    setKunci("");
    tutup();
  };

  const handleUbah = (e) => {
    setKunci(e.target.value);
    setAktif(-1);
    setTerbuka(true);
    if (value) onChange("");
  };

  const handleKey = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const arah = e.key === "ArrowDown" ? 1 : -1;
      if (!terbuka) {
        setTerbuka(true);
        setAktif(indeksBerikut(-1, hasil.length, arah));
        return;
      }
      setAktif(indeksBerikut(indeksAktif, hasil.length, arah));
    } else if (e.key === "Enter") {
      // Enter di daftar yang terbuka memilih opsi, bukan mengirim form.
      if (terbuka && opsiAktif) {
        e.preventDefault();
        pilih(opsiAktif);
      } else if (terbuka) {
        e.preventDefault();
      }
    } else if (e.key === "Escape") {
      if (terbuka) {
        e.preventDefault();
        tutup();
      } else if (kunci || value) {
        e.preventDefault();
        setKunci("");
        if (value) onChange("");
      }
    } else if (e.key === "Tab") {
      tutup();
    }
  };

  return (
    <div className="pilih-pemain-cari">
      <label htmlFor={idInput}>{label}</label>
      <input
        id={idInput}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={terbuka}
        aria-controls={idDaftar}
        aria-activedescendant={terbuka && opsiAktif ? idOpsi(opsiAktif.id) : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder="Ketik nama pemain..."
        value={teksInput}
        disabled={disabled}
        onChange={handleUbah}
        onKeyDown={handleKey}
        // Saat dibuka, kotak berisi kata kunci (kosong = semua pemain); nama terpilih tampil lagi saat ditutup.
        onFocus={buka}
        onClick={buka}
        onBlur={handleBlur}
      />
      {terpilih && !terbuka && (
        <small className="form-hint pilih-pemain-terpilih">
          {infoPemain(terpilih)}
          {terpilih.antre && ` - ${labelAntrePemain(terpilih.antre)}`}
        </small>
      )}
      <ul
        id={idDaftar}
        ref={daftarRef}
        role="listbox"
        aria-label={`Hasil cari ${label.toLowerCase()}`}
        className="pilih-pemain-daftar"
        hidden={!terbuka || hasil.length === 0}
        // Klik scrollbar/celah daftar tidak boleh membuat kotak cari kehilangan fokus (daftar tertutup).
        onMouseDown={(e) => e.preventDefault()}
      >
        {terbuka &&
          hasil.map((p, i) => {
            const catatan = catatanPemain ? catatanPemain(p) : "";
            const antre = labelAntrePemain(p.antre);
            return (
              <li
                key={p.id}
                id={idOpsi(p.id)}
                data-pemain-id={p.id}
                role="option"
                aria-selected={String(p.id) === String(value)}
                className={`pilih-pemain-opsi${i === indeksAktif ? " aktif" : ""}`}
                // Cegah blur kotak cari sebelum klik/ketuk diproses.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pilih(p)}
              >
                <span className="pilih-pemain-nama">{p.nama}</span>
                <span className="pilih-pemain-info">
                  {infoPemain(p)}
                  {antre && <span className="badge-warning">{antre}</span>}
                  {catatan && <span className="pilih-pemain-catatan">{catatan}</span>}
                </span>
              </li>
            );
          })}
      </ul>
      <div className="pilih-pemain-status" role="status" aria-live="polite">
        {terbuka && hasil.length === 0 && (
          <p className="registration-muted">
            {(kandidat || []).length === 0
              ? "Semua pemain aktif sudah menjadi peserta."
              : "Tidak ada pemain yang cocok."}
          </p>
        )}
        {terbuka && semuaHasil.length > hasil.length && (
          <p className="form-hint">
            Menampilkan {hasil.length} dari {semuaHasil.length} pemain. Ketik nama untuk mempersempit.
          </p>
        )}
      </div>
    </div>
  );
}

export default PilihPemainCari;
