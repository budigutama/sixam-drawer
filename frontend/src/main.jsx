import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import "./index.css";
import { mulaiAnimasiIkon } from "./animasiIkon";
import { registerServiceWorker } from "./pwa";
import { mulaiTema } from "./tema";

// Terapkan tema tersimpan (cadangan skrip awal di index.html) + sinkron antar-tab.
mulaiTema();

// Layar sentuh: ikon tombol yang diketuk bergerak satu putaran penuh.
mulaiAnimasiIkon();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);

// PWA: hanya aktif di build produksi (lihat src/pwa.js).
registerServiceWorker();
