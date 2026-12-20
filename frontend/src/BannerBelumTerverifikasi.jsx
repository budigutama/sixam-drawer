import { PESAN_BELUM_TERVERIFIKASI } from "./statusAkun";

/**
 * Banner untuk member yang akunnya belum diverifikasi admin (user.terverifikasi === false).
 * Dipakai di Beranda dan Profil Saya (rencana 2026-12-20).
 */
function BannerBelumTerverifikasi() {
  return (
    <p className="banner-belum-verifikasi" role="status">
      {PESAN_BELUM_TERVERIFIKASI}
    </p>
  );
}

export default BannerBelumTerverifikasi;
