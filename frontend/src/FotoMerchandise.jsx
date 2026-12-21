import { useEffect, useState } from "react";
import { ambilFotoMerchandise, lepasFotoMerchandise } from "./api";
import { urlFotoAman } from "./fotoMerch";

function Placeholder({ nama, teks }) {
  return (
    <div className="merch-foto merch-foto-kosong" role="img" aria-label={`${teks}: ${nama}`}>
      <span aria-hidden="true">{teks}</span>
    </div>
  );
}

/** Foto dari link fotoUrl (https) dengan placeholder bila gagal. Pasang key={url} agar status ter-reset. */
function FotoLink({ url, nama }) {
  const [gagal, setGagal] = useState(false);
  const src = urlFotoAman(url);
  if (!src || gagal) return <Placeholder nama={nama} teks={src ? "Foto tidak dapat dimuat" : "Tanpa foto"} />;
  return (
    <img
      className="merch-foto"
      src={src}
      alt={`Foto ${nama}`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setGagal(true)}
    />
  );
}

/** Foto unggahan (dimuat lewat api.js dengan token). Gagal -> link fotoUrl, lalu placeholder. */
function FotoUnggahan({ id, versi, fotoUrl, nama }) {
  const kunci = `${id}:${versi}`;
  const [hasil, setHasil] = useState({ kunci: null, url: null, gagal: false });
  const [rusak, setRusak] = useState(false);

  useEffect(() => {
    let aktif = true;
    ambilFotoMerchandise(id, versi).then(
      (url) => {
        if (aktif) setHasil({ kunci: `${id}:${versi}`, url, gagal: false });
      },
      () => {
        if (aktif) setHasil({ kunci: `${id}:${versi}`, url: null, gagal: true });
      }
    );
    return () => {
      aktif = false;
      lepasFotoMerchandise(id, versi);
    };
  }, [id, versi]);

  const siap = hasil.kunci === kunci;
  if (siap && (hasil.gagal || rusak)) {
    return urlFotoAman(fotoUrl) ? (
      <FotoLink key={fotoUrl} url={fotoUrl} nama={nama} />
    ) : (
      <Placeholder nama={nama} teks="Foto tidak dapat dimuat" />
    );
  }
  if (!siap) return <Placeholder nama={nama} teks="Memuat foto..." />;
  return <img className="merch-foto" src={hasil.url} alt={`Foto ${nama}`} onError={() => setRusak(true)} />;
}

/**
 * Foto barang merchandise untuk kartu katalog dan modal pesan.
 * Foto unggahan (fotoVersi) diutamakan; tanpa unggahan dipakai link fotoUrl; selain itu placeholder.
 */
function FotoMerchandise({ item }) {
  const nama = item?.nama || "barang";
  if (item?.fotoVersi) {
    return (
      <FotoUnggahan
        key={`${item.id}:${item.fotoVersi}`}
        id={item.id}
        versi={item.fotoVersi}
        fotoUrl={item.fotoUrl}
        nama={nama}
      />
    );
  }
  return <FotoLink key={item?.fotoUrl || "tanpa-foto"} url={item?.fotoUrl} nama={nama} />;
}

export default FotoMerchandise;
