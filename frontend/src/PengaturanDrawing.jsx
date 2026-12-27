import { useEffect, useMemo, useRef, useState } from "react";
import {
  acakTimDrawing,
  getKonfigurasiDrawing,
  isNetworkError,
  NETWORK_ERROR_MESSAGE,
  simpanKonfigurasiDrawing,
  useIsAdmin,
} from "./api";

// Nilai = nama warna CSS yang disimpan di konfigurasi (tidak berubah); label dalam Bahasa Indonesia.
const COLOR_OPTIONS = [
  { value: "", label: "Pilih warna" },
  { value: "red", label: "Merah" },
  { value: "blue", label: "Biru" },
  { value: "green", label: "Hijau" },
  { value: "yellow", label: "Kuning" },
  { value: "orange", label: "Oranye" },
  { value: "purple", label: "Ungu" },
  { value: "pink", label: "Merah muda" },
  { value: "white", label: "Putih" },
  { value: "black", label: "Hitam" },
  { value: "grey", label: "Abu-abu" },
];

// Batas jumlah tim yang boleh diisi di form (bilangan bulat).
const MIN_JUMLAH_TIM = 1;
const MAKS_JUMLAH_TIM = 20;
const STATUS_TERSIMPAN = "Pengaturan tersimpan.";
const GALAT_JUMLAH_TIM = `Jumlah tim harus bilangan bulat ${MIN_JUMLAH_TIM} sampai ${MAKS_JUMLAH_TIM}.`;

/** Jumlah tim dari input (teks/angka) bila bilangan bulat MIN..MAKS; selain itu null. */
const parseJumlahTim = (nilai) => {
  const teks = String(nilai ?? "").trim();
  if (!/^\d+$/.test(teks)) return null;
  const n = Number(teks);
  return n >= MIN_JUMLAH_TIM && n <= MAKS_JUMLAH_TIM ? n : null;
};

/** Perpanjang daftar sampai `size` dengan "" (tidak pernah memangkas). */
const perpanjang = (arr, size) => {
  const list = Array.isArray(arr) ? arr : [];
  return list.length >= size ? list : [...list, ...Array(size - list.length).fill("")];
};

/** Daftar tepat sepanjang `size`. */
const pangkas = (arr, size) => perpanjang(arr, size).slice(0, size);

const ubahDaftarPot = (pots, fn) =>
  (Array.isArray(pots) ? pots : []).map((pot) => ({
    ...pot,
    players: Object.fromEntries(Object.entries(pot?.players || {}).map(([role, list]) => [role, fn(list)])),
  }));

/** Perpanjang clr/gk/pots agar muat `size` tim (data lama di belakang tetap disimpan di memori). */
const perpanjangKonfigurasi = (config, size) => ({
  ...config,
  clr: perpanjang(config.clr, size),
  gk: perpanjang(config.gk, size),
  pots: ubahDaftarPot(config.pots, (list) => perpanjang(list, size)),
});

/** Konfigurasi yang dikirim ke server: semua daftar dipangkas tepat `n` tim. */
const untukDisimpan = (config, n) => ({
  ...config,
  jumlah_tim: n,
  clr: pangkas(config.clr, n),
  gk: pangkas(config.gk, n),
  pots: ubahDaftarPot(config.pots, (list) => pangkas(list, n)),
});

/**
 * Konfigurasi untuk satu kali acak (POST /randomize { config }), tidak disimpan: hanya empat kunci
 * yang diterima server (jumlah_tim, clr, gk, pots) dan pot hanya { name, players }.
 */
const untukAcak = (config, n) => {
  const { jumlah_tim, clr, gk, pots } = untukDisimpan(config, n);
  return { jumlah_tim, clr, gk, pots: pots.map(({ name, players }) => ({ name, players })) };
};

/** Jumlah tim yang ditampilkan: jumlah_tim bila valid, selain itu panjang daftar warna (maks. MAKS). */
const jumlahTampilOf = (config) =>
  parseJumlahTim(config?.jumlah_tim) ?? Math.min(Array.isArray(config?.clr) ? config.clr.length : 0, MAKS_JUMLAH_TIM);

const deepCopy = (obj) => JSON.parse(JSON.stringify(obj));

const pesanGalat = (err) => (isNetworkError(err) ? NETWORK_ERROR_MESSAGE : err?.message || "Terjadi kesalahan.");

/**
 * Pengaturan Drawing Tim tanpa event (dulu halaman Configuration): jumlah tim, warna,
 * kiper, dan pot pemain. "Acak Tim" mengirim pengaturan di layar ke POST /randomize { config }
 * TANPA menyimpannya (EO tidak boleh POST /config). Menyimpan hanya lewat tombol "Simpan", yang
 * hanya tampil untuk admin karena POST /api/config adminOnly (bukan kapabilitas drawingGenerik).
 *
 * Jumlah tim: nilai input disimpan sebagai teks terpisah; daftar tim hanya berubah bila
 * nilainya bilangan bulat MIN..MAKS. Memperkecil jumlah tim hanya menyembunyikan isian
 * tim di belakang (tetap di memori), jadi memperbesar lagi mengembalikan nama yang sudah
 * diisi. Pemangkasan baru terjadi pada data yang dikirim saat Simpan/Acak Tim.
 *
 * Props:
 * - onHasil(teams): dipanggil dengan hasil acak; mengembalikan false bila hasil ditolak.
 * - sibuk / onSibukChange(bool): status sedang menyimpan/mengacak, dibagi dengan HasilDrawing.
 * - onBelumDisimpanChange(bool): true bila ada perubahan yang belum disimpan.
 */
function PengaturanDrawing({ onHasil, sibuk, onSibukChange, onBelumDisimpanChange }) {
  const [config, setConfig] = useState(null);
  const [jumlahInput, setJumlahInput] = useState("");
  // Konfigurasi terakhir dari server/simpan: { json, input } untuk deteksi perubahan.
  const [tersimpan, setTersimpan] = useState(null);
  const [status, setStatus] = useState("");
  const [galatMuat, setGalatMuat] = useState("");
  const [versiMuat, setVersiMuat] = useState(0);
  const mountedRef = useRef(true);
  // POST /api/config khusus admin di server (tidak ada kapabilitas untuk itu), jadi pakai cek admin.
  const bisaSimpan = useIsAdmin();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setGalatMuat("");
    getKonfigurasiDrawing()
      .then((data) => {
        if (cancelled) return;
        if (!data || typeof data !== "object") {
          setGalatMuat("Gagal memuat pengaturan. Data pengaturan tidak dikenali.");
          return;
        }
        // Pastikan clr/gk/pots ada dan muat jumlah tim (hanya bila jumlahnya valid).
        const n = parseJumlahTim(data.jumlah_tim);
        const awal = perpanjangKonfigurasi(data, n ?? 0);
        setConfig(awal);
        setJumlahInput(String(data.jumlah_tim ?? ""));
        setTersimpan({
          json: JSON.stringify(untukDisimpan(awal, jumlahTampilOf(awal))),
          input: String(data.jumlah_tim ?? ""),
        });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("Gagal memuat pengaturan drawing:", err);
        setGalatMuat(`Gagal memuat pengaturan. ${pesanGalat(err)}`);
      });
    return () => {
      cancelled = true;
    };
  }, [versiMuat]);

  const jumlahInputValid = parseJumlahTim(jumlahInput);
  const jumlahTampil = config ? jumlahTampilOf(config) : 0;
  const jsonSekarang = useMemo(
    () => (config ? JSON.stringify(untukDisimpan(config, jumlahTampil)) : null),
    [config, jumlahTampil]
  );
  const belumDisimpan = Boolean(
    config &&
      tersimpan &&
      ((jumlahInputValid === null && jumlahInput !== tersimpan.input) || jsonSekarang !== tersimpan.json)
  );

  useEffect(() => {
    onBelumDisimpanChange?.(belumDisimpan);
  }, [belumDisimpan, onBelumDisimpanChange]);

  const setStatusAman = (text) => {
    if (mountedRef.current) setStatus(text);
  };

  // Setiap perubahan menghapus status "Pengaturan tersimpan." yang sudah basi.
  const terapkan = (newConfig) => {
    setConfig(newConfig);
    setStatus((s) => (s === STATUS_TERSIMPAN ? "" : s));
  };

  const simpan = async () => {
    const n = parseJumlahTim(jumlahInput);
    if (n === null) throw new Error(GALAT_JUMLAH_TIM);
    const payload = untukDisimpan(config, n);
    setStatusAman("Menyimpan...");
    await simpanKonfigurasiDrawing(payload);
    if (mountedRef.current) setTersimpan({ json: JSON.stringify(payload), input: String(n) });
    setStatusAman(STATUS_TERSIMPAN);
  };

  const handleSimpan = async () => {
    onSibukChange(true);
    try {
      await simpan();
    } catch (err) {
      console.error("Gagal menyimpan pengaturan:", err);
      setStatusAman(`Gagal menyimpan pengaturan: ${pesanGalat(err)}`);
    } finally {
      if (mountedRef.current) onSibukChange(false);
    }
  };

  const handleAcak = async () => {
    onSibukChange(true);
    try {
      const n = parseJumlahTim(jumlahInput);
      if (n === null) throw new Error(GALAT_JUMLAH_TIM);
      // Acak memakai pengaturan di layar; tidak menyimpan (simpan hanya lewat tombol Simpan).
      setStatusAman("Mengacak tim...");
      const data = await acakTimDrawing(untukAcak(config, n));
      if (!mountedRef.current) return;
      if (onHasil(data) === false) {
        setStatus("Gagal mengacak tim: respons server tidak dikenali. Hasil sebelumnya tetap ditampilkan.");
        return;
      }
      setStatus("");
    } catch (err) {
      console.error("Gagal mengacak tim:", err);
      setStatusAman(`Gagal mengacak tim: ${pesanGalat(err)}`);
    } finally {
      if (mountedRef.current) onSibukChange(false);
    }
  };

  const handleJumlahTimChange = (e) => {
    const teks = e.target.value;
    setJumlahInput(teks);
    setStatus((s) => (s === STATUS_TERSIMPAN ? "" : s));
    const n = parseJumlahTim(teks);
    // Nilai di luar rentang (kosong, 0, negatif, pecahan, terlalu besar) tidak mengubah daftar tim.
    if (n === null) return;
    terapkan({ ...perpanjangKonfigurasi(config, n), jumlah_tim: n });
  };

  const handleClrChange = (index, value) => {
    const newConfig = deepCopy(config);
    newConfig.clr[index] = value;
    terapkan(newConfig);
  };

  const handleGkChange = (index, value) => {
    const newConfig = deepCopy(config);
    newConfig.gk[index] = value;
    terapkan(newConfig);
  };

  const handlePlayerChange = (potIndex, role, playerIndex, value) => {
    const newConfig = deepCopy(config);
    newConfig.pots[potIndex].players[role][playerIndex] = value;
    terapkan(newConfig);
  };

  if (galatMuat) {
    return (
      <div className="beranda-galat" role="alert">
        <p className="login-error">{galatMuat}</p>
        <button type="button" onClick={() => setVersiMuat((v) => v + 1)}>
          Coba lagi
        </button>
      </div>
    );
  }

  if (!config) {
    return <p className="registration-muted">Memuat pengaturan...</p>;
  }

  return (
    <div>
      <fieldset className="config-section">
        <legend>
          <h3>Pengaturan Tim</h3>
        </legend>
        <div>
          <label htmlFor="drawing-jumlah-tim">Jumlah tim: </label>
          <input
            id="drawing-jumlah-tim"
            type="number"
            inputMode="numeric"
            value={jumlahInput}
            min={MIN_JUMLAH_TIM}
            max={MAKS_JUMLAH_TIM}
            step="1"
            aria-invalid={jumlahInputValid === null}
            aria-describedby={jumlahInputValid === null ? "drawing-jumlah-tim-galat" : undefined}
            onChange={handleJumlahTimChange}
          />
          {jumlahInputValid === null && (
            <p id="drawing-jumlah-tim-galat" className="login-error" role="alert">
              {GALAT_JUMLAH_TIM} {bisaSimpan ? "Simpan dan Acak Tim" : "Acak Tim"} dinonaktifkan sampai
              jumlah tim valid.
            </p>
          )}
        </div>
        <div className="drawing-kolom-tim">
          <div className="drawing-kolom">
            <h4>Warna</h4>
            {config.clr.slice(0, jumlahTampil).map((color, index) => (
              <div key={`clr-${index}`} className="drawing-warna-baris">
                <select
                  value={color}
                  aria-label={`Warna Tim ${index + 1}`}
                  onChange={(e) => handleClrChange(index, e.target.value)}
                >
                  {/* Nilai lama di luar daftar tetap ditampilkan agar tidak hilang. */}
                  {color && !COLOR_OPTIONS.some((opt) => opt.value === color) && (
                    <option value={color}>{color}</option>
                  )}
                  {COLOR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <span
                  className="drawing-warna-contoh"
                  style={color ? { backgroundColor: color } : undefined}
                  aria-hidden="true"
                />
              </div>
            ))}
          </div>
          <div className="drawing-kolom">
            <h4>Kiper</h4>
            {config.gk.slice(0, jumlahTampil).map((goalkeeper, index) => (
              <input
                key={`gk-${index}`}
                className="drawing-input-kiper"
                type="text"
                value={goalkeeper}
                placeholder={`Kiper Tim ${index + 1}`}
                aria-label={`Kiper Tim ${index + 1}`}
                onChange={(e) => handleGkChange(index, e.target.value)}
              />
            ))}
          </div>
        </div>
      </fieldset>

      <fieldset className="config-section">
        <legend>
          <h3>Pot Pemain</h3>
        </legend>
        <div className="pots-container">
          {config.pots.map((pot, potIndex) => (
            <div key={potIndex} className="pot-card">
              <h3>{pot.name}</h3>
              <div>
                {Object.entries(pot.players)
                  .filter(([role]) => role !== "#CLR" && role !== "#GK")
                  .map(([role, players]) => (
                    <div key={role} className="role-section">
                      <h4>{role}</h4>
                      {players.slice(0, jumlahTampil).map((player, playerIndex) => (
                        <input
                          key={playerIndex}
                          type="text"
                          value={player}
                          placeholder={`${role} ${playerIndex + 1}`}
                          aria-label={`${pot.name} ${role} ${playerIndex + 1}`}
                          onChange={(e) =>
                            handlePlayerChange(potIndex, role, playerIndex, e.target.value)
                          }
                        />
                      ))}
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </fieldset>

      <p className="form-hint">
        {bisaSimpan
          ? "Acak Tim memakai pengaturan di layar tanpa menyimpannya. Tekan Simpan agar pengaturan tetap ada saat halaman dibuka lagi."
          : "Pengaturan hanya dipakai untuk mengacak dan tidak disimpan. Perubahan hilang bila halaman dimuat ulang."}
      </p>
      <div className="actions drawing-aksi">
        {bisaSimpan && (
          <button
            type="button"
            onClick={handleSimpan}
            className="drawing-tombol-simpan"
            disabled={sibuk || jumlahInputValid === null}
          >
            Simpan
          </button>
        )}
        <button
          type="button"
          onClick={handleAcak}
          className="primary-action"
          disabled={sibuk || jumlahInputValid === null}
        >
          Acak Tim
        </button>
        {status && (
          <p className="status-message" role="status">
            <i>{status}</i>
          </p>
        )}
      </div>
    </div>
  );
}

export default PengaturanDrawing;
