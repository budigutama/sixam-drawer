import { useState, useEffect, useCallback, useRef } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  cancelEventRegistration,
  getDaftarTunggu,
  getEventDetail,
  getEventDokumentasi,
  getEventPertandingan,
  getEventQuota,
  getTeamColors,
  keluarDaftarTunggu,
  masukDaftarTunggu,
  registerForEvent,
  useBisa,
  useCurrentUser,
} from "./api";
import BayarBadge from "./BayarBadge";
import { kartuHanyaLihat } from "./aksiEvent";
import { KAP } from "./peran";
import { DokumentasiList } from "./EventDocsPage";
import RingkasanPertandingan from "./RingkasanPertandingan";
import SectionLipat from "./SectionLipat";
import { formatRupiah, htmBerlaku, htmGkBerbeda, minPoinEvent, teksHtmEvent, labelWarna } from "./format";
import { ALASAN_BELUM_TERVERIFIKASI, PESAN_BELUM_TERVERIFIKASI, belumTerverifikasi } from "./statusAkun";
import {
  entriPemain,
  jumlahAntre,
  posisiBerkuota,
  slotPenuh,
  teksDaftarTungguSaya,
  urutkanDaftarTunggu,
} from "./daftarTunggu";
import { propMemuat } from "./sedangMemuat";

const STATUS_LABEL = {
  draft: "Draft",
  open: "Dibuka",
  closed: "Ditutup",
  completed: "Selesai",
};
const JENIS_LABEL = {
  football: "Fun football",
  non_football: "Non-football",
};
const POSISI_LIST = ["GK", "DEF", "MID", "FW"];
const POSISI_LABEL = {
  GK: "Kiper (GK)",
  DEF: "Bek (DEF)",
  MID: "Gelandang (MID)",
  FW: "Penyerang (FW)",
};
const WARNA_NETRAL = "#8a9bb5";

/** Tanggal + jam dalam WIB (sama dengan pencarian server dan RingkasanPertandingan). */
const formatDateTime = (value) => {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return `${d.toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} WIB`;
};

const isFootball = (event) => (event?.jenis || "football") === "football";
// ApiError membawa status HTTP; galat jaringan (fetch gagal) tidak.
const pesanGalat = (err) =>
  typeof err?.status === "number" && err.status > 0
    ? err.message || "Terjadi kesalahan."
    : "Tidak dapat terhubung ke server. Periksa koneksi internet Anda.";

/** Nama warna jersey -> warna CSS: hexCode dari /config/colors, nama CSS valid, atau netral. */
function resolveColor(name, colorMap) {
  if (!name) return WARNA_NETRAL;
  const hex = colorMap[String(name).toLowerCase()];
  if (hex) return hex;
  if (typeof CSS !== "undefined" && CSS.supports?.("color", name)) return name;
  return WARNA_NETRAL;
}

/**
 * Tujuan tautan "Kembali": hanya path internal yang dikenal (dari location.state.kembaliKe),
 * selain itu daftar event. Halaman daftar boleh mengirim "/events?..." agar filter bertahan.
 */
function tujuanKembali(state) {
  const ke = typeof state?.kembaliKe === "string" ? state.kembaliKe : "";
  if (ke === "/profile") return { to: "/profile", label: "Kembali ke Profil Saya" };
  if (/^\/events(\?[^#]*)?$/.test(ke)) return { to: ke, label: "Kembali ke daftar event" };
  return { to: "/events", label: "Kembali ke daftar event" };
}

/** Kapasitas peserta fun football: (GK + DEF + MID + FW) per tim x jumlah tim; null bila belum lengkap. */
function kapasitasFootball(event) {
  const perTim = (event.jumlahGk || 0) + (event.jumlahDef || 0) + (event.jumlahMid || 0) + (event.jumlahFw || 0);
  return event.jumlahTim && perTim ? perTim * event.jumlahTim : null;
}

const urutPosisi = (posisi) => {
  const i = POSISI_LIST.indexOf(posisi);
  return i === -1 ? POSISI_LIST.length : i;
};
const namaPeserta = (p) => p?.player?.nama || `Pemain #${p?.playerId ?? "?"}`;

function KehadiranCell({ hadir }) {
  if (hadir === true) return <span className="text-open">Hadir</span>;
  if (hadir === false) return <span className="teks-bahaya">Tidak hadir</span>;
  return <span className="registration-muted">-</span>;
}

/** Info utama event. */
function InfoEvent({ event, jumlahPeserta }) {
  const football = isFootball(event);
  const kapasitas = football ? kapasitasFootball(event) : event.kuota || null;
  const rows = [
    ["Tanggal", formatDateTime(event.tglEvent)],
    ["Jenis", JENIS_LABEL[event.jenis || "football"] || event.jenis],
    !football && ["Jenis kegiatan", event.jenisKegiatan || "-"],
    ["Status", STATUS_LABEL[event.status] || event.status || "-"],
    ["HTM", teksHtmEvent(event)],
    ["Nilai poin", String(event.nilaiPoin ?? 0)],
    minPoinEvent(event) && ["Min. poin", String(minPoinEvent(event))],
    football && ["Jumlah tim", event.jumlahTim ? String(event.jumlahTim) : "-"],
    football && ["Formasi", event.formasi || "-"],
    [
      "Peserta",
      kapasitas ? `${jumlahPeserta} / ${kapasitas}` : `${jumlahPeserta}${football ? "" : " (tanpa batas)"}`,
    ],
    [
      "Batas daftar",
      event.batasDaftar ? formatDateTime(event.batasDaftar) : "Sampai waktu event",
    ],
    event.kehadiranDikonfirmasiPada && ["Kehadiran dikonfirmasi", formatDateTime(event.kehadiranDikonfirmasiPada)],
  ].filter(Boolean);

  return (
    <fieldset className="config-section">
      <legend>
        <h3>Info event</h3>
      </legend>
      <dl className="detail-info">
        {rows.map(([label, value]) => (
          <div key={label} className="detail-info-row">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {event.notes && (
        <div className="detail-catatan">
          <strong>Catatan</strong>
          <p>{event.notes}</p>
        </div>
      )}
    </fieldset>
  );
}

/** Daftar peserta. Yang punya kapabilitas lihatPembayaran juga melihat status bayar (baca saja). */
function PesertaEvent({ event, lihatPembayaran }) {
  const [terbuka, setTerbuka] = useState(false);
  const football = isFootball(event);
  const dikonfirmasi = Boolean(event.kehadiranDikonfirmasiPada);
  const peserta = [...(Array.isArray(event.participants) ? event.participants : [])].sort(
    (a, b) =>
      (football ? urutPosisi(a.posisiUntukEvent) - urutPosisi(b.posisiUntukEvent) : 0) ||
      namaPeserta(a).localeCompare(namaPeserta(b))
  );
  const sudahBayar = peserta.filter((p) => p.sudahBayar === true).length;
  const hadir = peserta.filter((p) => p.hadir === true).length;
  const perPosisi = football
    ? POSISI_LIST.map((pos) => [pos, peserta.filter((p) => p.posisiUntukEvent === pos).length])
    : [];

  const adaPeserta = peserta.length > 0;
  // Badge-row hanya bila ada minimal satu badge (member di event non-football sebelum konfirmasi: tidak ada).
  const adaBadge = perPosisi.length > 0 || dikonfirmasi || lihatPembayaran;
  const ringkasan = adaPeserta && adaBadge ? (
    <div className="badge-row">
      {perPosisi.map(([pos, n]) => (
        <span key={pos} className="badge">
          {pos}: {n}
        </span>
      ))}
      {dikonfirmasi && (
        <span className="badge badge-status-open">
          Hadir {hadir} / {peserta.length}
        </span>
      )}
      {lihatPembayaran && (
        <span className="badge">
          Sudah bayar {sudahBayar} / {peserta.length}
        </span>
      )}
    </div>
  ) : null;

  // Judul + badge ringkasan selalu tampil; tabel dan hint dilipat (default tertutup).
  return (
    <SectionLipat
      id="detail-peserta-isi"
      judul={`Peserta (${peserta.length})`}
      terbuka={terbuka}
      onUbah={setTerbuka}
      ringkasan={ringkasan}
      bisaDilipat={adaPeserta}
    >
      {!adaPeserta ? (
        <p className="registration-muted">Belum ada peserta.</p>
      ) : (
        <>
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nama</th>
                  {football && <th>Posisi</th>}
                  {dikonfirmasi && <th>Kehadiran</th>}
                  {lihatPembayaran && <th>Sudah bayar</th>}
                </tr>
              </thead>
              <tbody>
                {peserta.map((p) => (
                  <tr key={p.id ?? p.playerId}>
                    <td>
                      {namaPeserta(p)}
                      {p.dariDaftarTunggu === true && (
                        <span className="badge-warning badge-daftar-tunggu">naik dari daftar tunggu</span>
                      )}
                    </td>
                    {football && <td>{p.posisiUntukEvent || "-"}</td>}
                    {dikonfirmasi && (
                      <td>
                        <KehadiranCell hadir={p.hadir} />
                      </td>
                    )}
                    {lihatPembayaran && (
                      <td>
                        <BayarBadge
                          sudahBayar={p.sudahBayar === true}
                          htm={p.htmPeserta !== undefined ? p.htmPeserta : event.htm}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!dikonfirmasi && (
            <p className="form-hint">Kehadiran ditampilkan setelah admin mengonfirmasi kehadiran.</p>
          )}
        </>
      )}
    </SectionLipat>
  );
}

/**
 * Daftar tunggu event (di bawah peserta): urutan, nama, posisi. Tanpa noHp (server hanya kirim {id, nama}).
 * Baca saja; tombol "Keluar dari daftar tunggu" hanya ada di panel pendaftaran (PendaftaranDetail).
 */
function DaftarTungguEvent({ event, antre, myPlayerId }) {
  if (!antre) return null;
  const daftar = urutkanDaftarTunggu(antre.items);
  if (!antre.error && daftar.length === 0) return null;
  const football = isFootball(event);
  return (
    <fieldset className="config-section">
      <legend>
        <h3>Daftar tunggu ({daftar.length})</h3>
      </legend>
      {antre.error ? (
        <p className="login-error" role="alert">
          Gagal memuat daftar tunggu: {antre.error}
        </p>
      ) : (
        <>
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Urutan</th>
                  <th>Nama</th>
                  {football && <th>Posisi</th>}
                </tr>
              </thead>
              <tbody>
                {daftar.map((e) => {
                  const milikSaya =
                    myPlayerId !== null && myPlayerId !== undefined && Number(e.player?.id) === Number(myPlayerId);
                  return (
                    <tr key={e.id}>
                      <td>#{e.urutan}</td>
                      <td>
                        {e.player?.nama || "-"}
                        {milikSaya && <span className="badge-success badge-daftar-tunggu">Anda</span>}
                      </td>
                      {football && <td>{e.posisi || "-"}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="form-hint">
            Orang pertama di daftar tunggu{football ? " posisi itu" : ""} otomatis menjadi peserta bila ada slot
            sebelum tim disimpan.
          </p>
        </>
      )}
    </fieldset>
  );
}

/** Satu kartu tim (baca saja): hanya nama pemain per posisi, tanpa pot (pot ada di halaman drawing tim). */
function TimCard({ team, colorMap }) {
  const warna = resolveColor(team.teamColor, colorMap);
  const players = team.players || {};
  const posisi = [...POSISI_LIST, ...Object.keys(players).filter((pos) => !POSISI_LIST.includes(pos)).sort()];
  const jumlah = posisi.reduce((n, pos) => n + (Array.isArray(players[pos]) ? players[pos].length : 0), 0);
  return (
    <div className="team-card" style={{ borderTop: `5px solid ${warna}` }}>
      <h3>
        Tim {team.teamNumber}
        <span className="badge">
          <span className="profile-color-dot" style={{ backgroundColor: warna }} />
          {labelWarna(team.teamColor) || "-"}
        </span>
      </h3>
      <div className="player-list">
        {posisi.map((pos) => {
          const list = Array.isArray(players[pos]) ? players[pos] : [];
          if (list.length === 0) return null;
          return (
            <div key={pos} className="role-section">
              <h4>{POSISI_LABEL[pos] || pos}</h4>
              <ul>
                {list.map((p) => (
                  <li key={p.id}>{p.nama || `Pemain #${p.id}`}</li>
                ))}
              </ul>
            </div>
          );
        })}
        {jumlah === 0 && <p className="registration-muted">Belum ada pemain.</p>}
      </div>
    </div>
  );
}

/** Tim tersimpan. Bisa dilipat (default tertutup); saat tertutup tampil satu badge warna per tim. */
function TimEvent({ teams, colorMap, kelolaEvent, eventId }) {
  const [terbuka, setTerbuka] = useState(false);
  const adaTim = teams.length > 0;
  const ringkasan =
    adaTim && !terbuka ? (
      <div className="badge-row">
        {teams.map((team) => (
          <span key={team.teamNumber} className="badge">
            <span className="profile-color-dot" style={{ backgroundColor: resolveColor(team.teamColor, colorMap) }} />
            Tim {team.teamNumber}
            {team.teamColor ? ` (${labelWarna(team.teamColor)})` : ""}
          </span>
        ))}
      </div>
    ) : null;
  return (
    <SectionLipat
      id="detail-tim-isi"
      judul={adaTim ? `Tim (${teams.length})` : "Tim"}
      terbuka={terbuka}
      onUbah={setTerbuka}
      ringkasan={ringkasan}
      bisaDilipat={adaTim}
    >
      {adaTim ? (
        <div className="teams-grid">
          {teams.map((team) => (
            <TimCard key={team.teamNumber} team={team} colorMap={colorMap} />
          ))}
        </div>
      ) : (
        <p className="registration-muted">
          {kelolaEvent ? (
            <>
              Tim belum disimpan. Lakukan <Link to={`/events/${eventId}/tim`}>drawing tim</Link> lalu simpan hasilnya.
            </>
          ) : (
            "Tim belum diumumkan."
          )}
        </p>
      )}
    </SectionLipat>
  );
}

/**
 * Daftar / batal daftar dari halaman detail (member, Q6). Pola sama dengan MemberRegistration
 * di EventManagementPage: data dari GET /events/:id/quota, posisi hanya untuk fun football.
 * Panel hanya tampil bila server menyatakan pendaftaran dibuka (statusPendaftaran.terbuka).
 * Di layar sempit baris tombol menempel di bawah, di atas navigasi bawah (CSS).
 */
function PendaftaranDetail({ event, user, onChanged, adaAntreSaya = false }) {
  const [quota, setQuota] = useState(null);
  const [quotaError, setQuotaError] = useState("");
  const [mengirim, setMengirim] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [posisi, setPosisi] = useState("");
  const inFlight = useRef(false);
  const pesanRef = useRef(null);
  const linked = user?.playerId !== null && user?.playerId !== undefined;
  // Akun daftar mandiri yang belum diverifikasi admin: tombol Daftar nonaktif (server menolak 403).
  const belumVerifikasi = belumTerverifikasi(user);
  const football = isFootball(event);
  const eventId = event.id;
  const statusOpen = event.status === "open";

  const loadQuota = useCallback(async () => {
    setQuotaError("");
    try {
      setQuota(await getEventQuota(eventId));
    } catch (err) {
      setQuota(null);
      setQuotaError(pesanGalat(err));
    }
  }, [eventId]);

  // Pendaftaran hanya mungkin untuk event "open"; event lain memanggil /quota hanya bila saya masih
  // di daftar tunggu (supaya bisa keluar kapan saja).
  const perluPanel = statusOpen || adaAntreSaya;
  useEffect(() => {
    if (linked && perluPanel) loadQuota();
  }, [linked, perluPanel, loadQuota]);

  // Pesan galat/sukses ada di panel (bukan di baris tombol yang menempel di HP),
  // jadi gulir ke pesan itu bila berada di luar layar.
  useEffect(() => {
    if (!error && !info) return;
    pesanRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [error, info]);

  if (!perluPanel) return null;

  if (!linked) {
    return (
      <div className="registration-panel pendaftaran-detail">
        <p className="registration-muted">
          Akun belum terhubung ke data pemain, jadi belum bisa mendaftar. Hubungi admin.
        </p>
      </div>
    );
  }

  if (quotaError) {
    return (
      <div className="registration-panel pendaftaran-detail">
        {info && (
          <p className="registration-info pendaftaran-pesan" role="status">
            {info}
          </p>
        )}
        <p className="login-error" role="alert">
          Gagal memuat status pendaftaran: {quotaError}
        </p>
        <button type="button" onClick={loadQuota}>
          Coba lagi
        </button>
      </div>
    );
  }

  if (!quota) {
    return (
      <div className="registration-panel pendaftaran-detail">
        <p className="registration-muted" role="status">
          Memuat status pendaftaran...
        </p>
      </div>
    );
  }

  const { statusPendaftaran, terdaftarSaya, daftarTungguSaya } = quota;
  // Pendaftaran ditutup: panel hanya tampil untuk member yang masih di daftar tunggu (boleh keluar kapan saja).
  if (!statusPendaftaran?.terbuka && !daftarTungguSaya) return null;
  const terbuka = Boolean(statusPendaftaran?.terbuka);
  // Syarat minimum poin dari /quota (server tetap penentu akhir saat mendaftar).
  const poinKurang = quota.memenuhiMinPoin === false;
  // HTM sesuai posisi pendaftaran saya (htmSaya), fallback HTM event.
  const htmSaya = htmBerlaku({ htm: event.htm, htmSaya: terdaftarSaya?.htmSaya });

  const perPosisi = quota.kuota?.perPosisi;
  const posisiTersedia = (pos) => {
    const p = perPosisi?.[pos];
    return Boolean(p && p.kuota !== null && p.sisa > 0);
  };
  // Posisi penuh tetap bisa dipilih untuk masuk daftar tunggu (asal posisi itu punya kuota).
  const posisiDipilih =
    posisi && posisiBerkuota(quota, posisi) ? posisi : POSISI_LIST.find(posisiTersedia) || "";
  const kuotaTotal = quota.kuota?.total;
  const nonFootballPenuh =
    !football && kuotaTotal !== null && kuotaTotal !== undefined && quota.kuota?.sisa <= 0;
  // Slot pilihan penuh -> tombol "Masuk daftar tunggu".
  const keDaftarTunggu = football ? Boolean(posisiDipilih) && slotPenuh(quota, posisiDipilih) : nonFootballPenuh;

  const jalankan = async (aksi, pesanSukses) => {
    // Penjaga klik ganda (pola inFlight di LoginPage): state `mengirim` baru
    // menonaktifkan tombol setelah render berikutnya.
    if (inFlight.current) return;
    inFlight.current = true;
    setMengirim(true);
    setError("");
    setInfo("");
    try {
      await aksi();
      setInfo(pesanSukses);
      onChanged?.();
    } catch (err) {
      setError(pesanGalat(err));
    }
    // Bila muat ulang kuota gagal, panel galat kuota tetap menampilkan pesan sukses di atas.
    await loadQuota();
    inFlight.current = false;
    setMengirim(false);
  };

  const handleDaftar = () =>
    keDaftarTunggu
      ? jalankan(
          () => masukDaftarTunggu(eventId, football ? posisiDipilih : undefined),
          "Anda masuk daftar tunggu. Anda otomatis menjadi peserta bila ada slot."
        )
      : jalankan(() => registerForEvent(eventId, football ? posisiDipilih : undefined), "Berhasil mendaftar.");

  const handleKeluarDaftarTunggu = () => {
    if (inFlight.current) return;
    if (!confirm(`Keluar dari daftar tunggu "${event.judul}"?`)) return;
    jalankan(() => keluarDaftarTunggu(eventId), "Anda keluar dari daftar tunggu.");
  };

  const handleBatal = () => {
    if (inFlight.current) return;
    if (!confirm(`Batalkan pendaftaran Anda di "${event.judul}"?`)) return;
    jalankan(() => cancelEventRegistration(eventId), "Pendaftaran dibatalkan.");
  };

  const sisaTeks = (() => {
    if (football || !quota.kuota) return null;
    if (kuotaTotal === null || kuotaTotal === undefined) return `${quota.kuota.terisi} peserta (tanpa batas)`;
    return `${quota.kuota.terisi}/${kuotaTotal} (sisa ${quota.kuota.sisa})`;
  })();

  return (
    <section className="registration-panel pendaftaran-detail" aria-labelledby="pendaftaran-detail-judul">
      <h3 id="pendaftaran-detail-judul" className="pendaftaran-detail-judul">
        Pendaftaran{" "}
        {terbuka ? <span className="text-open">dibuka</span> : <span className="text-closed">ditutup</span>}
      </h3>
      {quota.batasDaftar && (
        <p>
          <strong>Batas daftar:</strong> {formatDateTime(quota.batasDaftar)}
        </p>
      )}
      <p>
        <strong>HTM:</strong> {teksHtmEvent(event)}
      </p>
      {terdaftarSaya && htmGkBerbeda(event) && (
        <p>
          <strong>HTM Anda:</strong> {formatRupiah(htmSaya)}
        </p>
      )}
      {minPoinEvent(quota) && (
        <p>
          <strong>Min. poin:</strong> {quota.minPoin}
          {quota.poinSaya !== null && quota.poinSaya !== undefined && ` (poin Anda ${quota.poinSaya})`}
        </p>
      )}
      {sisaTeks && (
        <p>
          <strong>Kuota:</strong> {sisaTeks}
        </p>
      )}

      {!terdaftarSaya && !daftarTungguSaya && terbuka && football && (
        <div className="pilih-posisi" role="group" aria-label="Pilih posisi">
          {POSISI_LIST.map((pos) => {
            const tersedia = posisiTersedia(pos);
            const p = perPosisi?.[pos];
            const antre = jumlahAntre(quota, pos);
            return (
              <button
                key={pos}
                type="button"
                className={`pilih-posisi-tombol${posisiDipilih === pos ? " dipilih" : ""}`}
                aria-pressed={posisiDipilih === pos}
                disabled={!posisiBerkuota(quota, pos) || mengirim}
                onClick={() => setPosisi(pos)}
              >
                <span className="pilih-posisi-kode">{pos}</span>
                <span className="pilih-posisi-sisa">
                  {tersedia ? `sisa ${p.sisa}` : antre > 0 ? `penuh, antre ${antre}` : "penuh"}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {!terdaftarSaya && !daftarTungguSaya && terbuka && keDaftarTunggu && (
        <p className="form-hint">
          {football ? `Posisi ${posisiDipilih}` : "Kuota event"} sudah penuh. Masuk daftar tunggu: Anda otomatis
          menjadi peserta bila ada slot sebelum tim disimpan.
        </p>
      )}

      {/*
        Pesan dan catatan ada di panel, di atas baris tombol. Di HP baris tombol menempel
        di bawah dengan tinggi tetap (--pendaftaran-aksi-tinggi di App.css), jadi baris itu
        hanya berisi status singkat dan tombol.
      */}
      {(error || info) && (
        <div ref={pesanRef} className="pendaftaran-pesan-wadah">
          {error && (
            <p className="login-error pendaftaran-pesan" role="alert">
              {error}
            </p>
          )}
          {info && (
            <p className="registration-info pendaftaran-pesan" role="status">
              {info}
            </p>
          )}
        </div>
      )}
      {terdaftarSaya?.sudahBayar && (
        <p className="registration-muted">Pembayaran sudah tercatat; hubungi admin untuk membatalkan.</p>
      )}
      {!terdaftarSaya && !daftarTungguSaya && belumVerifikasi && (
        <p className="teks-peringatan">{PESAN_BELUM_TERVERIFIKASI}</p>
      )}
      {!terdaftarSaya && !daftarTungguSaya && poinKurang && (
        <p className="teks-peringatan">
          Butuh minimal {quota.minPoin} poin (poin Anda {quota.poinSaya ?? 0}).
        </p>
      )}
      <div className="pendaftaran-aksi">
        {terdaftarSaya ? (
          <>
            <span className="pendaftaran-aksi-status">
              <span className="badge-success">
                Anda terdaftar{terdaftarSaya.posisi ? ` (${terdaftarSaya.posisi})` : ""}
              </span>{" "}
              <BayarBadge sudahBayar={terdaftarSaya.sudahBayar === true} htm={htmSaya} />
            </span>
            {!terdaftarSaya.sudahBayar && (
              <button type="button" {...propMemuat(mengirim, "tombol-batal")} onClick={handleBatal} disabled={mengirim}>
                {mengirim ? "Membatalkan..." : "Batalkan pendaftaran"}
              </button>
            )}
          </>
        ) : daftarTungguSaya ? (
          <>
            <span className="pendaftaran-aksi-status">
              <span className="badge-warning badge-daftar-tunggu">{teksDaftarTungguSaya(daftarTungguSaya)}</span>
            </span>
            <button type="button" {...propMemuat(mengirim, "tombol-batal")} onClick={handleKeluarDaftarTunggu} disabled={mengirim}>
              {mengirim ? "Memproses..." : "Keluar dari daftar tunggu"}
            </button>
          </>
        ) : (
          <button
            type="button"
            {...propMemuat(mengirim, "primary-action")}
            onClick={handleDaftar}
            disabled={mengirim || belumVerifikasi || poinKurang || (football && !posisiDipilih)}
          >
            {mengirim
              ? "Memproses..."
              : belumVerifikasi
                ? ALASAN_BELUM_TERVERIFIKASI
                : poinKurang
                ? "Poin belum cukup"
                : keDaftarTunggu
                ? football
                  ? `Masuk daftar tunggu (${posisiDipilih})`
                  : "Masuk daftar tunggu"
                : football
                ? posisiDipilih
                  ? `Daftar sebagai ${posisiDipilih}`
                  : "Pilih posisi"
                : "Daftar"}
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * Detail / ringkasan satu event (riwayat event), route /events/:id. Hanya membaca
 * (kecuali daftar/batal daftar diri sendiri untuk member).
 * - Info, Peserta, Dokumentasi untuk semua jenis event.
 * - Football: juga Tim, Jadwal & skor, MOTM, Statistik pemain.
 * - Kapabilitas kelolaEvent (admin, EO): tautan ke halaman kelola (Drawing tim, Peserta, Pertandingan, Dokumentasi).
 * - lihatLaporanKeuangan: tautan Keuangan. ubahPembayaran tanpa kelolaEvent (keuangan): tautan status bayar peserta.
 * - Event Selesai: kelolaEvent hanya punya tautan Dokumentasi dan "Tutup voting" bila MOTM belum ada.
 * - Panel daftar/batal daftar untuk yang tidak punya kelolaEvent (member, keuangan, pengurus).
 * Data sudah disaring server per peran; halaman ini tidak menampilkan field yang tidak dikirim.
 */
function EventDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const bisaKelolaEvent = useBisa(KAP.KELOLA_EVENT);
  const bisaLihatPembayaran = useBisa(KAP.LIHAT_PEMBAYARAN);
  const bisaUbahPembayaran = useBisa(KAP.UBAH_PEMBAYARAN);
  const bisaLaporanKeuangan = useBisa(KAP.LIHAT_LAPORAN_KEUANGAN);
  const user = useCurrentUser();
  const idValid = /^\d+$/.test(String(id ?? ""));

  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState("");
  // Dokumentasi: { items } | { error }
  const [docs, setDocs] = useState(null);
  // Daftar tunggu: { items } | { error }
  const [antre, setAntre] = useState(null);
  // Pertandingan: null = tidak dimuat; { loading } | { data } | { error }
  const [matches, setMatches] = useState(null);
  const [colorMap, setColorMap] = useState({});
  // Nomor permintaan terakhir: hasil permintaan lama (id berubah / muat ulang) diabaikan.
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    if (!idValid) return;
    const req = ++requestRef.current;
    const masihBerlaku = () => requestRef.current === req;
    setLoading(true);
    setLoadError("");
    setNotFound(false);
    setMatches(null);

    const [eventRes, docsRes, antreRes] = await Promise.allSettled([
      getEventDetail(id),
      getEventDokumentasi(id),
      getDaftarTunggu(id),
    ]);
    if (!masihBerlaku()) return;

    if (eventRes.status === "rejected" || !eventRes.value) {
      const err = eventRes.status === "rejected" ? eventRes.reason : null;
      setEvent(null);
      setDocs(null);
      setAntre(null);
      if (err?.status === 404) setNotFound(true);
      else setLoadError(err ? pesanGalat(err) : "Data event kosong.");
      setLoading(false);
      return;
    }

    const ev = eventRes.value;
    setEvent(ev);
    setDocs(
      docsRes.status === "fulfilled" ? { items: docsRes.value } : { error: pesanGalat(docsRes.reason) }
    );
    setAntre(
      antreRes.status === "fulfilled" ? { items: antreRes.value } : { error: pesanGalat(antreRes.reason) }
    );
    setLoading(false);

    // Jadwal/skor/statistik hanya untuk football yang timnya sudah disimpan.
    const punyaTim = Array.isArray(ev.teams) && ev.teams.length > 0;
    if (!isFootball(ev) || !punyaTim) return;
    setMatches({ loading: true });
    const [matchRes] = await Promise.allSettled([getEventPertandingan(id)]);
    if (!masihBerlaku()) return;
    if (matchRes.status === "fulfilled" && matchRes.value) setMatches({ data: matchRes.value });
    else setMatches({ error: matchRes.status === "rejected" ? pesanGalat(matchRes.reason) : "Data kosong." });
  }, [id, idValid]);

  // Setelah voting MOTM ditutup: hanya data pertandingan, tanpa mengosongkannya dulu, supaya pesan di
  // panel voting tetap terbaca dan gulir tidak melompat.
  const muatUlangPertandingan = useCallback(async () => {
    const req = requestRef.current;
    let hasil;
    try {
      const data = await getEventPertandingan(id);
      hasil = data ? { data } : { error: "Data kosong." };
    } catch (err) {
      hasil = { error: pesanGalat(err) };
    }
    if (requestRef.current === req) setMatches(hasil);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    getTeamColors()
      .then((colors) => {
        if (cancelled) return;
        setColorMap(
          Object.fromEntries(
            colors
              .filter((c) => c?.colorName && c?.hexCode)
              .map((c) => [String(c.colorName).toLowerCase(), c.hexCode])
          )
        );
      })
      .catch(() => {
        // Swatch memakai warna netral bila daftar warna gagal dimuat.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const kembali = tujuanKembali(location.state);
  const header = (
    <p className="match-nav mt-0">
      <Link to={kembali.to}>&larr; {kembali.label}</Link>
    </p>
  );

  // Id bukan angka tidak dikirim ke server (mis. "/events/abc").
  if (!idValid || notFound) {
    return (
      <div>
        {header}
        <div className="centered-message">
          <h2>Event tidak ditemukan.</h2>
        </div>
      </div>
    );
  }

  if (loading && !event) {
    return (
      <div>
        {header}
        <p role="status">Memuat...</p>
      </div>
    );
  }

  if (loadError || !event) {
    return (
      <div>
        {header}
        <p className="login-error" role="alert">Gagal memuat event: {loadError || "data kosong"}</p>
        <button type="button" onClick={load}>
          Coba lagi
        </button>
      </div>
    );
  }

  const football = isFootball(event);
  // Event Selesai hanya untuk dilihat (rencana 2026-12-29-kartu-event-tutup-keuangan, K7).
  const eventSelesai = kartuHanyaLihat(event);
  // Pengecualian (rencana 2026-12-30-perbaikan-event-selesai, M2): voting MOTM yang belum ditutup.
  // Hanya selama MOTM kosong, karena Detail tidak punya "Hapus MOTM" untuk membuka voting lagi.
  // bolehDicatat dari server memakai syarat yang sama dengan voting (status dan tanggal event sudah lewat).
  const kelolaVoting = bisaKelolaEvent && eventSelesai && Boolean(matches?.data?.bolehDicatat) && !matches.data.motm;
  const teams = [...(Array.isArray(event.teams) ? event.teams : [])].sort((a, b) => a.teamNumber - b.teamNumber);
  const jumlahPeserta = Array.isArray(event.participants) ? event.participants.length : 0;

  return (
    <div className="event-detail-page">
      {header}
      <div className="page-header">
        <h2>{event.judul}</h2>
        <div className="header-actions">
          <button type="button" onClick={load} {...propMemuat(loading)} disabled={loading}>
            {loading ? "Memuat..." : "Muat ulang"}
          </button>
        </div>
      </div>

      <div className="badge-row">
        <span className={`badge badge-jenis-${football ? "football" : "non-football"}`}>
          {JENIS_LABEL[event.jenis || "football"] || event.jenis}
        </span>
        <span className={`badge badge-status-${event.status}`}>{STATUS_LABEL[event.status] || event.status}</span>
      </div>

      {!bisaKelolaEvent && (
        <PendaftaranDetail
          key={event.id}
          event={event}
          user={user}
          onChanged={load}
          adaAntreSaya={Boolean(entriPemain(antre?.items, user?.playerId))}
        />
      )}

      {(bisaKelolaEvent || bisaLaporanKeuangan || bisaUbahPembayaran) && (
        <div className="detail-admin-actions">
          <div className="event-actions">
            {/* Event Selesai: hanya dokumentasi yang masih dikelola (tautan foto/video sering datang belakangan). */}
            {bisaKelolaEvent && !eventSelesai && <Link to={`/events/${id}/peserta`}>Kelola peserta</Link>}
            {bisaKelolaEvent && !eventSelesai && football && <Link to={`/events/${id}/tim`}>Drawing tim</Link>}
            {bisaKelolaEvent && !eventSelesai && football && teams.length > 0 && (
              <Link to={`/events/${id}/pertandingan`}>Kelola pertandingan</Link>
            )}
            {bisaKelolaEvent && <Link to={`/events/${id}/dokumentasi`}>Kelola dokumentasi</Link>}
            {!bisaKelolaEvent && bisaUbahPembayaran && (
              <Link to={`/events/${id}/peserta`}>Status bayar peserta</Link>
            )}
            {bisaLaporanKeuangan && <Link to={`/events/${id}/keuangan`}>Keuangan</Link>}
          </div>
          {bisaKelolaEvent && !eventSelesai && (
            <p className="form-hint">
              Halaman ini hanya untuk melihat. Edit event, peserta, dan kehadiran ada di halaman{" "}
              <Link to="/events">Event</Link>.
            </p>
          )}
          {bisaKelolaEvent && eventSelesai && (
            <p className="form-hint">
              Event ini sudah Selesai dan hanya untuk dilihat; yang masih bisa ditambah hanya dokumentasi.
              Untuk koreksi (peserta, tim, pertandingan, kehadiran), minta Admin mengembalikan status ke
              Ditutup lewat tombol Ubah status di halaman <Link to="/events">Event</Link>.
              {kelolaVoting &&
                " Voting MOTM yang masih terbuka bisa ditutup di bagian MOTM di bawah, bila sudah ada suara."}
            </p>
          )}
        </div>
      )}

      <div className="detail-grid">
        <InfoEvent event={event} jumlahPeserta={jumlahPeserta} />
        <PesertaEvent event={event} lihatPembayaran={bisaLihatPembayaran} />
      </div>

      <DaftarTungguEvent
        event={event}
        antre={antre}
        myPlayerId={user?.playerId ?? null}
      />

      {football && <TimEvent teams={teams} colorMap={colorMap} kelolaEvent={bisaKelolaEvent && !eventSelesai} eventId={id} />}

      {football && teams.length === 0 && (
        <fieldset className="config-section">
          <legend>
            <h3>Jadwal &amp; skor</h3>
          </legend>
          <p className="registration-muted">Jadwal pertandingan dibuat setelah tim diumumkan.</p>
        </fieldset>
      )}

      {football && matches?.loading && <p className="registration-muted" role="status">Memuat jadwal dan statistik...</p>}
      {football && matches?.error && (
        <fieldset className="config-section">
          <legend>
            <h3>Jadwal &amp; skor</h3>
          </legend>
          <p className="login-error" role="alert">Gagal memuat jadwal dan statistik: {matches.error}</p>
          <button type="button" onClick={load} disabled={loading}>
            Coba lagi
          </button>
        </fieldset>
      )}
      {football && matches?.data && (
        <RingkasanPertandingan
          data={matches.data}
          colorMap={colorMap}
          kelolaVoting={kelolaVoting}
          onDitutup={muatUlangPertandingan}
        />
      )}

      <fieldset className="config-section">
        <legend>
          <h3>Dokumentasi</h3>
        </legend>
        {docs?.error ? (
          <>
            <p className="login-error" role="alert">Gagal memuat dokumentasi: {docs.error}</p>
            <button type="button" onClick={load} disabled={loading}>
              Coba lagi
            </button>
          </>
        ) : (
          <>
            <DokumentasiList items={docs?.items || []} />
            {docs?.items?.length > 0 && (
              <p className="form-hint">
                Link dibuka di tab baru. Periksa nama situs (ditampilkan di bawah judul) sebelum membuka.
              </p>
            )}
          </>
        )}
      </fieldset>
    </div>
  );
}

export default EventDetailPage;
