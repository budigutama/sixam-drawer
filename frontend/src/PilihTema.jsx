import { useId } from "react";
import { LABEL_TEMA, PILIHAN_TEMA, temaBerikutnya, useTema } from "./tema";

/**
 * Pilihan "Tampilan: Otomatis / Terang / Gelap" sebagai segmented control.
 * Memakai radio bawaan (panah kiri/kanan, Spasi, pembaca layar) yang disembunyikan
 * secara visual; label yang terlihat adalah segmen.
 */
export function PilihTema({ label = "Tampilan" }) {
  const [pilihan, setPilihan] = useTema();
  const nama = useId();
  const idLabel = `${nama}-label`;

  return (
    <div className="pilih-tema">
      <span id={idLabel} className="pilih-tema-judul">
        {label}
      </span>
      <div className="pilih-tema-opsi" role="radiogroup" aria-labelledby={idLabel}>
        {PILIHAN_TEMA.map((tema) => (
          <label key={tema} className="pilih-tema-segmen">
            <input
              type="radio"
              className="pilih-tema-input"
              name={nama}
              value={tema}
              checked={pilihan === tema}
              onChange={() => setPilihan(tema)}
            />
            <span>{LABEL_TEMA[tema]}</span>
          </label>
        ))}
      </div>
      <p className="form-hint">Otomatis mengikuti pengaturan terang/gelap di perangkat Anda.</p>
    </div>
  );
}

/** Tombol kecil (sidebar): memutar Otomatis -> Terang -> Gelap. */
export function TombolTema() {
  const [pilihan, setPilihan] = useTema();
  const berikut = temaBerikutnya(pilihan);
  return (
    <button
      type="button"
      className="tombol-tema"
      onClick={() => setPilihan(berikut)}
      aria-label={`Tampilan: ${LABEL_TEMA[pilihan]}. Ganti ke ${LABEL_TEMA[berikut]}`}
      title={`Ganti tampilan ke ${LABEL_TEMA[berikut]}`}
    >
      {/* key: ikon dipasang ulang saat pilihan berganti, sehingga animasinya diputar lagi. */}
      <span key={pilihan} aria-hidden="true" className="tombol-tema-ikon">
        {pilihan === "gelap" ? "☾" : pilihan === "terang" ? "☀" : "◐"}
      </span>
      <span>Tampilan: {LABEL_TEMA[pilihan]}</span>
    </button>
  );
}
