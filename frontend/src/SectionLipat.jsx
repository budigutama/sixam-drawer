/**
 * Section (fieldset) yang bisa dilipat. Pola sama dengan section Pot Pemain di EventTeamsPage:
 * tombol asli di dalam <legend><h3> dengan aria-expanded + aria-controls, isi dibungkus <div id hidden>.
 *
 * - `terbuka` / `onUbah`: status dikendalikan pemanggil (tidak disimpan; selalu sesuai state awal pemanggil).
 * - `ringkasan`: selalu tampil di bawah judul (juga saat tertutup).
 * - `bisaDilipat=false`: tanpa tombol, isi langsung tampil (dipakai saat section kosong).
 */
export default function SectionLipat({
  id,
  judul,
  terbuka,
  onUbah,
  ringkasan = null,
  bisaDilipat = true,
  className = "",
  children,
}) {
  const tertutup = bisaDilipat && !terbuka;
  const kelas = ["config-section", "section-lipat", tertutup ? "section-lipat-tertutup" : "", className]
    .filter(Boolean)
    .join(" ");
  return (
    <fieldset className={kelas}>
      <legend>
        <h3 className="section-lipat-judul">
          {bisaDilipat ? (
            <button
              type="button"
              className="section-lipat-tombol"
              aria-expanded={!tertutup}
              aria-controls={id}
              onClick={() => onUbah(!terbuka)}
            >
              <span className="section-lipat-chevron" aria-hidden="true" />
              {judul}
            </button>
          ) : (
            judul
          )}
        </h3>
      </legend>
      {ringkasan}
      {bisaDilipat ? (
        <div id={id} className="section-lipat-isi" hidden={tertutup}>
          {children}
        </div>
      ) : (
        children
      )}
    </fieldset>
  );
}
