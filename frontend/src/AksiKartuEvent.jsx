import { useRef } from "react";
import { IkonAksi } from "./ikonAksi";
import { ALASAN_MEMPROSES } from "./aksiEvent";

/**
 * Tombol kelola di kartu event /events (kelolaEvent). Hanya tampilan: susunan dari aksiKartuEvent
 * (aksiEvent.js), `handler` = peta kunci aksi -> fungsi. Status panel "Lainnya" dan dialog "Ubah status"
 * disimpan di halaman, agar hanya satu kartu yang terbuka.
 */
function AksiKartuEvent({ event, susunan, handler, menuTerbuka, onToggleMenu, onTutupMenu, dialogStatusTerbuka }) {
  const tombolLainnyaRef = useRef(null);
  const { utama, terlihat, menu } = susunan;
  const idMenu = `aksi-lainnya-${event.id}`;

  const handleKeyDown = (e) => {
    if (e.key !== "Escape" || !menuTerbuka) return;
    onTutupMenu();
    tombolLainnyaRef.current?.focus();
  };

  const tombol = (aksi, kelas) => {
    // Alasan sesaat ("Sedang memproses...") cukup di title; alasan tetap ditulis di tombol.
    const memproses = aksi.alasan === ALASAN_MEMPROSES;
    const teks = aksi.alasan && !memproses ? `${aksi.label} - ${aksi.alasan}` : aksi.label;
    return (
      <button
        key={aksi.kunci}
        type="button"
        className={kelas}
        onClick={handler[aksi.kunci]}
        disabled={aksi.nonaktif}
        aria-label={`${teks} ${event.judul}`}
        aria-expanded={aksi.kunci === "ubahStatus" ? dialogStatusTerbuka : undefined}
        title={memproses ? aksi.alasan : `${teks} ${event.judul}`}
      >
        <IkonAksi nama={aksi.ikon} />
        <span>{teks}</span>
      </button>
    );
  };

  return (
    <div className="event-actions aksi-kartu-event aksi-kartu-kelola" onKeyDown={handleKeyDown}>
      {utama && tombol(utama, "tombol-utama")}
      {terlihat.map((aksi) => tombol(aksi, "tombol-ikon-teks"))}
      {menu.length > 0 && (
        <>
          <button
            ref={tombolLainnyaRef}
            type="button"
            className="tombol-ikon-teks"
            onClick={onToggleMenu}
            aria-label={`Lainnya ${event.judul}`}
            aria-expanded={menuTerbuka}
            aria-controls={idMenu}
            title={`Lainnya ${event.judul}`}
          >
            <IkonAksi nama="lainnya" />
            <span>Lainnya</span>
          </button>
          <ul id={idMenu} className="menu-kartu-event" hidden={!menuTerbuka}>
            {menu.map((aksi) => (
              <li key={aksi.kunci} className={aksi.bahaya ? "menu-kartu-bahaya" : undefined}>
                {tombol(aksi, "tombol-ikon-teks")}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export default AksiKartuEvent;
