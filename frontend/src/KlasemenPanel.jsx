/**
 * Klasemen antar tim (dihitung server): menang 3, seri 1, kalah 0; hanya pertandingan berstatus Selesai.
 * Poin sama: head-to-head, lalu gol dicetak. Dipakai halaman pertandingan (admin) dan detail event.
 * `labelTim(baris)` menggambar nama + warna tim (tiap halaman punya TeamLabel sendiri).
 */
function KlasemenPanel({ data, labelTim }) {
  const rows = data.klasemen || [];
  const pertandingan = data.pertandingan || [];
  const adaSelesai = pertandingan.some((m) => m.status === "selesai");
  if (pertandingan.length === 0 || rows.length === 0) return null;
  return (
    <fieldset className="config-section">
      <legend>
        <h3>Klasemen</h3>
      </legend>
      {!adaSelesai && (
        <p className="registration-muted">Klasemen terisi setelah ada pertandingan yang ditandai selesai.</p>
      )}
      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th className="num">#</th>
              <th>Tim</th>
              <th className="num" title="Main">Main</th>
              <th className="num" title="Menang">M</th>
              <th className="num" title="Seri">S</th>
              <th className="num" title="Kalah">K</th>
              <th className="num" title="Gol dicetak">GM</th>
              <th className="num" title="Gol kebobolan">GK</th>
              <th className="num" title="Selisih gol">SG</th>
              <th className="num">Poin</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.teamNumber}>
                <td className="num">{r.peringkat}</td>
                <td>{labelTim(r)}</td>
                <td className="num">{r.main}</td>
                <td className="num">{r.menang}</td>
                <td className="num">{r.seri}</td>
                <td className="num">{r.kalah}</td>
                <td className="num">{r.golDicetak}</td>
                <td className="num">{r.golKebobolan}</td>
                <td className="num">{r.selisihGol > 0 ? `+${r.selisihGol}` : r.selisihGol}</td>
                <td className="num">
                  <strong>{r.poin}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="form-hint">
          Menang 3, seri 1, kalah 0. Hanya pertandingan berstatus Selesai yang dihitung. Poin sama: head-to-head,
          lalu gol dicetak, lalu selisih gol. GM = gol dicetak, GK = gol kebobolan, SG = selisih gol.
        </p>
      </div>
    </fieldset>
  );
}

export default KlasemenPanel;
