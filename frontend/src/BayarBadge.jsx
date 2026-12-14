/**
 * Badge status bayar peserta: "Sudah bayar" / "Belum bayar".
 * Tanpa HTM berbayar (htm null = belum ditentukan, 0 = gratis) dan belum
 * ditandai bayar, badge tidak relevan: tampil "-" agar member tidak bingung.
 */
function BayarBadge({ sudahBayar, htm }) {
  if (sudahBayar) return <span className="badge badge-bayar-sudah">Sudah bayar</span>;
  const berbayar = Number.isInteger(htm) && htm > 0;
  if (!berbayar) return <span className="registration-muted">-</span>;
  return <span className="badge badge-bayar-belum">Belum bayar</span>;
}

export default BayarBadge;
