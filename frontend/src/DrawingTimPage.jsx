import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import PengaturanDrawing from "./PengaturanDrawing";
import HasilDrawing from "./HasilDrawing";
import { bacaHasilDrawing, hasilDrawingValid, simpanHasilDrawing } from "./penyimpananDrawing";

const KUERI_SEMPIT = "(max-width: 768px)";

function layarSempit() {
  try {
    return window.matchMedia?.(KUERI_SEMPIT).matches ?? false;
  } catch {
    return false;
  }
}

function kurangiGerak() {
  try {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  } catch {
    return false;
  }
}

/**
 * Drawing Tim tanpa event (admin): pengaturan + hasil dalam satu halaman (/drawing).
 * Gabungan halaman Configuration (/) dan Results (/results) lama. Hasil terakhir disimpan
 * di sessionStorage agar tahan refresh (dihapus saat logout).
 * Di layar sempit (<= 768px) pengaturan bisa dilipat agar hasil langsung terlihat; tidak dilipat
 * otomatis bila masih ada perubahan pengaturan yang belum disimpan.
 * Respons acak yang bentuknya tidak dikenali diabaikan (hasil lama tetap tampil).
 */
function DrawingTimPage() {
  const [teams, setTeams] = useState(bacaHasilDrawing);
  const [sibuk, setSibuk] = useState(false);
  // Mulai terlipat bila sudah ada hasil tersimpan (hanya berpengaruh di layar sempit).
  const [pengaturanTerbuka, setPengaturanTerbuka] = useState(() => !bacaHasilDrawing());
  const [belumDisimpan, setBelumDisimpan] = useState(false);
  const belumDisimpanRef = useRef(false);
  const hasilRef = useRef(null);

  useEffect(() => {
    simpanHasilDrawing(teams);
  }, [teams]);

  useEffect(() => {
    belumDisimpanRef.current = belumDisimpan;
    if (!belumDisimpan) return undefined;
    // Peringatan bawaan browser saat menutup/memuat ulang tab dengan perubahan belum disimpan.
    const cegahTutup = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", cegahTutup);
    return () => window.removeEventListener("beforeunload", cegahTutup);
  }, [belumDisimpan]);

  /** Ganti hasil bila valid; data tidak dikenali diabaikan dan mengembalikan false. */
  const gantiHasil = useCallback((data) => {
    if (!hasilDrawingValid(data)) {
      console.error("Respons acak tidak dikenali, hasil lama dipertahankan:", data);
      return false;
    }
    setTeams(data);
    return true;
  }, []);

  const handleHasilBaru = useCallback(
    (data) => {
      if (!gantiHasil(data)) return false;
      if (layarSempit() && !belumDisimpanRef.current) {
        setPengaturanTerbuka(false);
        // Tunggu render lalu gulir ke hasil.
        window.requestAnimationFrame(() => {
          hasilRef.current?.scrollIntoView({ behavior: kurangiGerak() ? "auto" : "smooth", block: "start" });
        });
      }
      return true;
    },
    [gantiHasil]
  );

  return (
    <div className="drawing-page">
      <h2>Drawing Tim (tanpa event)</h2>
      <p className="form-hint drawing-intro">
        Acak pemain ke tim berdasarkan pot, tanpa membuat event. Untuk drawing tim sebuah event,
        buka event tersebut dari halaman <Link to="/events">Event</Link>.
      </p>

      <section className="drawing-bagian" aria-labelledby="drawing-judul-pengaturan">
        <div className="drawing-bagian-header">
          <h3 id="drawing-judul-pengaturan">
            Pengaturan
            {belumDisimpan && (
              <span className="badge-warning" role="status">
                Ada perubahan yang belum disimpan
              </span>
            )}
          </h3>
          <button
            type="button"
            className="drawing-lipat-toggle"
            aria-expanded={pengaturanTerbuka}
            aria-controls="drawing-isi-pengaturan"
            onClick={() => setPengaturanTerbuka((v) => !v)}
          >
            {pengaturanTerbuka ? "Lipat pengaturan" : "Tampilkan pengaturan"}
          </button>
        </div>
        <div
          id="drawing-isi-pengaturan"
          className={pengaturanTerbuka ? "drawing-isi" : "drawing-isi drawing-isi-terlipat"}
        >
          <PengaturanDrawing
            onHasil={handleHasilBaru}
            sibuk={sibuk}
            onSibukChange={setSibuk}
            onBelumDisimpanChange={setBelumDisimpan}
          />
        </div>
      </section>

      <section className="drawing-bagian" ref={hasilRef} aria-labelledby="drawing-judul-hasil">
        <div className="drawing-bagian-header">
          <h3 id="drawing-judul-hasil">Hasil</h3>
        </div>
        <HasilDrawing
          teams={teams}
          onTeamsChange={gantiHasil}
          sibuk={sibuk}
          onSibukChange={setSibuk}
          adaPerubahanBelumDisimpan={belumDisimpan}
        />
      </section>
    </div>
  );
}

export default DrawingTimPage;
