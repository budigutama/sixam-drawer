/**
 * Dokumentasi event T1: pure helpers of dokumentasiService (URL, judul,
 * jenis, urutan validation and response items). No database. Dummy data only.
 */
import { describe, it, expect } from "vitest";
import dokumentasiService from "../services/dokumentasiService";

const {
  validasiUrl,
  validasiJudul,
  validasiJenis,
  validasiUrutan,
  susunItem,
  MSG,
  JENIS,
  MAKS_LINK,
  MAKS_URL,
  MAKS_JUDUL,
} = dokumentasiService;

function expectError(fn, message, status = 400) {
  let thrown;
  try {
    fn();
  } catch (err) {
    thrown = err;
  }
  expect(thrown, "expected an error").toBeDefined();
  expect(thrown.name).toBe("ServiceError");
  expect(thrown.message).toBe(message);
  expect(thrown.status).toBe(status);
}

/** https URL whose normalized href has exactly `len` characters. */
function urlPanjang(len) {
  const awal = "https://example.com/";
  return awal + "a".repeat(len - awal.length);
}

describe("konstanta dan MSG", () => {
  it("memakai nilai dari rencana", () => {
    expect(MAKS_LINK).toBe(20);
    expect(MAKS_URL).toBe(2048);
    expect(MAKS_JUDUL).toBe(120);
    expect(JENIS).toEqual(["foto", "video", "lainnya"]);
    expect(Object.isFrozen(JENIS)).toBe(true);
    expect(Object.isFrozen(MSG)).toBe(true);
  });

  it("pesan persis seperti tabel MSG", () => {
    expect(MSG).toEqual({
      EVENT_NOT_FOUND: "Event not found",
      DOC_NOT_FOUND: "Documentation link not found",
      URL_REQUIRED: "url is required.",
      URL_INVALID: "url must be a valid https link.",
      URL_TOO_LONG: "url must be at most 2048 characters.",
      JUDUL_INVALID: "judul must be text of at most 120 characters.",
      JENIS_INVALID: "jenis must be one of: foto, video, lainnya",
      URUTAN_INVALID: "urutan must be a whole number from 1 to 1000.",
      BODY_EMPTY: "Nothing to update.",
      LIMIT_REACHED: "An event can have at most 20 documentation links.",
      DUPLICATE_URL: "This link is already saved for this event.",
      BODY_INVALID: "Request body must be an object.",
    });
  });
});

describe("validasiUrl: diterima", () => {
  it("https biasa dinormalisasi lewat new URL().href", () => {
    expect(validasiUrl("https://photos.example.com/album/abc")).toBe(
      "https://photos.example.com/album/abc",
    );
    expect(validasiUrl("https://example.com")).toBe("https://example.com/");
    expect(validasiUrl("https://EXAMPLE.com/Path")).toBe("https://example.com/Path");
  });

  it("IDN diubah ke punycode", () => {
    expect(validasiUrl("https://bücher.example/foto")).toBe("https://xn--bcher-kva.example/foto");
  });

  it("query dan fragment dipertahankan", () => {
    expect(validasiUrl("https://www.example.com/watch?v=abc123&t=10s#bagian")).toBe(
      "https://www.example.com/watch?v=abc123&t=10s#bagian",
    );
  });

  it("port dipertahankan; port default 443 dibuang", () => {
    expect(validasiUrl("https://example.com:8443/album")).toBe("https://example.com:8443/album");
    expect(validasiUrl("https://example.com:443/album")).toBe("https://example.com/album");
  });

  it("dua penulisan yang sama menghasilkan href yang sama (untuk UNIQUE)", () => {
    expect(validasiUrl("https://Example.COM")).toBe(validasiUrl("https://example.com/"));
  });

  it("panjang href tepat 2048 diterima", () => {
    const url = urlPanjang(2048);
    expect(url.length).toBe(2048);
    expect(validasiUrl(url)).toBe(url);
  });
});

describe("validasiUrl: ditolak", () => {
  it("kosong atau tidak ada -> URL_REQUIRED", () => {
    expectError(() => validasiUrl(undefined), MSG.URL_REQUIRED);
    expectError(() => validasiUrl(null), MSG.URL_REQUIRED);
    expectError(() => validasiUrl(""), MSG.URL_REQUIRED);
    expectError(() => validasiUrl("   "), MSG.URL_REQUIRED);
  });

  it("bukan string -> URL_INVALID", () => {
    for (const v of [123, true, {}, [], ["https://example.com"], { href: "https://example.com" }]) {
      expectError(() => validasiUrl(v), MSG.URL_INVALID);
    }
  });

  it("skema berbahaya atau selain https", () => {
    const daftar = [
      "javascript:alert(1)",
      "javascript://example.com/%0aalert(1)",
      "JavaScript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "ftp://example.com/file",
      "blob:https://example.com/uuid",
      "http://example.com/album",
      "mailto:someone@example.com",
    ];
    for (const v of daftar) expectError(() => validasiUrl(v), MSG.URL_INVALID);
  });

  it("skema huruf besar ditolak", () => {
    expectError(() => validasiUrl("HTTPS://example.com/"), MSG.URL_INVALID);
    expectError(() => validasiUrl("Https://example.com/"), MSG.URL_INVALID);
    expectError(() => validasiUrl("JAVASCRIPT:alert(1)"), MSG.URL_INVALID);
  });

  it("spasi, tab, atau newline di depan/belakang ditolak, tidak dibuang diam-diam", () => {
    for (const v of [
      " https://example.com/",
      "\thttps://example.com/",
      "\nhttps://example.com/",
      "https://example.com/ ",
      "https://example.com/\n",
      " javascript:alert(1)",
      " https://example.com/",
      "﻿https://example.com/",
    ]) {
      expectError(() => validasiUrl(v), MSG.URL_INVALID);
    }
  });

  it("karakter kontrol atau spasi di tengah ditolak (java\\tscript:, newline, null)", () => {
    for (const v of [
      "java\tscript:alert(1)",
      "java\nscript:alert(1)",
      "ht\ttps://example.com/",
      "https://exa\nmple.com/",
      "https://example.com/a b",
      "https://example.com/\u0000",
      "https://example.com/\u007f",
      "https://example.com/​",
      "https://example.com/‮",
    ]) {
      expectError(() => validasiUrl(v), MSG.URL_INVALID);
    }
  });

  it("//host, https:host, https:/host ditolak", () => {
    expectError(() => validasiUrl("//example.com/album"), MSG.URL_INVALID);
    expectError(() => validasiUrl("https:example.com"), MSG.URL_INVALID);
    expectError(() => validasiUrl("https:/example.com"), MSG.URL_INVALID);
    expectError(() => validasiUrl("example.com/album"), MSG.URL_INVALID);
    expectError(() => validasiUrl("https:\\\\example.com"), MSG.URL_INVALID);
  });

  it("tanpa host ditolak", () => {
    expectError(() => validasiUrl("https://"), MSG.URL_INVALID);
    expectError(() => validasiUrl("https:///album"), MSG.URL_INVALID);
    expectError(() => validasiUrl("https://?q=1"), MSG.URL_INVALID);
    expectError(() => validasiUrl("https://#x"), MSG.URL_INVALID);
  });

  it("username/password di URL ditolak", () => {
    expectError(() => validasiUrl("https://user:pass@example.com/"), MSG.URL_INVALID);
    expectError(() => validasiUrl("https://user@example.com/"), MSG.URL_INVALID);
    expectError(() => validasiUrl("https://@example.com/"), MSG.URL_INVALID);
    expectError(() => validasiUrl("https://example.com@evil.example/"), MSG.URL_INVALID);
  });

  it("backslash ditolak", () => {
    expectError(() => validasiUrl("https://example.com\\@evil.example/"), MSG.URL_INVALID);
  });

  it("host tidak valid ditolak", () => {
    expectError(() => validasiUrl("https://exa mple.com"), MSG.URL_INVALID);
    expectError(() => validasiUrl("https://[::1/"), MSG.URL_INVALID);
    expectError(() => validasiUrl("https://example.com:99999/"), MSG.URL_INVALID);
  });

  it("href 2049 karakter -> URL_TOO_LONG", () => {
    const url = urlPanjang(2049);
    expect(url.length).toBe(2049);
    expectError(() => validasiUrl(url), MSG.URL_TOO_LONG);
  });

  it("batas panjang dihitung setelah normalisasi", () => {
    // 2046 raw chars without trailing slash -> href adds nothing for a path,
    // but a bare host gets "/" appended: 2048 raw -> 2049 href.
    const host = "a".repeat(63) + ".example";
    const tanpaPath = `https://${host}`;
    expect(validasiUrl(tanpaPath)).toBe(`${tanpaPath}/`);
    // Percent-encoding makes the href longer than the raw string.
    const awal = "https://example.com/";
    const mentah = awal + "a".repeat(2048 - awal.length - 1) + "é"; // 2048 raw chars
    expect(mentah.length).toBe(2048);
    expectError(() => validasiUrl(mentah), MSG.URL_TOO_LONG); // é -> %C3%A9
  });

  it("string mentah yang sangat panjang ditolak tanpa diproses", () => {
    expectError(() => validasiUrl(`https://example.com/${"a".repeat(100000)}`), MSG.URL_TOO_LONG);
  });
});

describe("validasiJudul", () => {
  it("opsional: undefined, null, kosong, atau spasi saja -> null", () => {
    expect(validasiJudul(undefined)).toBeNull();
    expect(validasiJudul(null)).toBeNull();
    expect(validasiJudul("")).toBeNull();
    expect(validasiJudul("   ")).toBeNull();
  });

  it("di-trim", () => {
    expect(validasiJudul("  Foto Uji Dokumentasi  ")).toBe("Foto Uji Dokumentasi");
  });

  it("teks dengan tanda < > disimpan apa adanya (dirender sebagai teks)", () => {
    expect(validasiJudul("<b>Album</b>")).toBe("<b>Album</b>");
  });

  it("120 karakter diterima, 121 ditolak (dihitung per karakter)", () => {
    expect(validasiJudul("a".repeat(120))).toBe("a".repeat(120));
    expectError(() => validasiJudul("a".repeat(121)), MSG.JUDUL_INVALID);
    // Emoji = 1 karakter (char_length) walau 2 code unit di JS.
    const emoji = "\u{1F600}".repeat(120);
    expect(validasiJudul(emoji)).toBe(emoji);
    expectError(() => validasiJudul("\u{1F600}".repeat(121)), MSG.JUDUL_INVALID);
  });

  it("panjang dicek setelah trim", () => {
    const judul = `  ${"a".repeat(120)}  `;
    expect(validasiJudul(judul)).toBe("a".repeat(120));
  });

  it("bukan string ditolak", () => {
    for (const v of [1, true, {}, ["Album"]]) expectError(() => validasiJudul(v), MSG.JUDUL_INVALID);
  });

  it("karakter kontrol di tengah ditolak", () => {
    expectError(() => validasiJudul("Album\nKedua"), MSG.JUDUL_INVALID);
    expectError(() => validasiJudul("Album\u0000"), MSG.JUDUL_INVALID);
    expectError(() => validasiJudul("Album‮evil"), MSG.JUDUL_INVALID);
  });

  it("karakter zero-width di mana pun ditolak (R1)", () => {
    const zeroWidth = [
      "​", "‌", "‍", "‎", "‏",
      "⁠", "⁡", "⁢", "⁣", "⁤",
      "⁦", "⁩", "⁯", "﻿",
    ];
    for (const z of zeroWidth) {
      expectError(() => validasiJudul(`Album${z}Uji`), MSG.JUDUL_INVALID);
      expectError(() => validasiJudul(`${z}Album Uji`), MSG.JUDUL_INVALID);
      expectError(() => validasiJudul(`Album Uji${z}`), MSG.JUDUL_INVALID);
      expectError(() => validasiJudul(`  ${z}  Album Uji`), MSG.JUDUL_INVALID);
    }
  });

  it("judul yang hanya berisi karakter tak terlihat ditolak, bukan jadi null (R1)", () => {
    // U+FEFF dibuang oleh String#trim, jadi harus dicek sebelum trim.
    expectError(() => validasiJudul("﻿"), MSG.JUDUL_INVALID);
    expectError(() => validasiJudul("  ﻿  "), MSG.JUDUL_INVALID);
    expectError(() => validasiJudul("​​​"), MSG.JUDUL_INVALID);
    expectError(() => validasiJudul(" ⁠ "), MSG.JUDUL_INVALID);
    // Pengisi kosong lain yang tidak cocok dengan \s.
    for (const v of ["­", "͏", "ᅟ", "ᅠ", "᠎", "⠀", "ㅤ", "ﾠ", " ㅤ­ "]) {
      expectError(() => validasiJudul(v), MSG.JUDUL_INVALID);
    }
  });

  it("karakter tak terlihat di tengah teks yang terlihat tidak memicu cek 'hanya tak terlihat'", () => {
    expect(validasiJudul("Album­Uji")).toBe("Album­Uji");
    expect(validasiJudul("Album ㅤ Uji")).toBe("Album ㅤ Uji");
  });
});

describe("validasiJenis", () => {
  it("default lainnya bila tidak diisi", () => {
    expect(validasiJenis(undefined)).toBe("lainnya");
    expect(validasiJenis(null)).toBe("lainnya");
  });

  it("menerima foto, video, lainnya", () => {
    for (const j of ["foto", "video", "lainnya"]) expect(validasiJenis(j)).toBe(j);
    expect(validasiJenis(" foto ")).toBe("foto");
  });

  it("menolak nilai lain", () => {
    for (const v of ["", "Foto", "VIDEO", "gambar", 1, true, {}, ["foto"]]) {
      expectError(() => validasiJenis(v), MSG.JENIS_INVALID);
    }
  });
});

describe("validasiUrutan", () => {
  it("bilangan bulat 1..1000 (angka atau string digit)", () => {
    expect(validasiUrutan(1)).toBe(1);
    expect(validasiUrutan(1000)).toBe(1000);
    expect(validasiUrutan("7")).toBe(7);
    expect(validasiUrutan(" 12 ")).toBe(12);
  });

  it("menolak di luar batas, pecahan, dan tipe lain", () => {
    for (const v of [0, -1, 1001, 1.5, "1.5", "-1", "", "abc", NaN, Infinity, null, undefined, true, [], {}, "1e2", 2147483648]) {
      expectError(() => validasiUrutan(v), MSG.URUTAN_INVALID);
    }
  });
});

describe("susunItem", () => {
  const row = {
    id: 5,
    eventId: 9,
    url: "https://photos.example.com/album/uji",
    judul: "Uji Dokumentasi",
    jenis: "foto",
    urutan: 2,
    dibuatOleh: 1,
    createdAt: new Date("2026-12-14T08:00:00Z"),
    updatedAt: new Date("2026-12-14T09:00:00Z"),
  };

  it("member: tanpa dibuatOleh, eventId, updatedAt", () => {
    const item = susunItem(row, { id: 2, role: "user" });
    expect(item).toEqual({
      id: 5,
      url: "https://photos.example.com/album/uji",
      judul: "Uji Dokumentasi",
      jenis: "foto",
      urutan: 2,
      createdAt: row.createdAt,
    });
    expect("dibuatOleh" in item).toBe(false);
  });

  it("tanpa viewer diperlakukan seperti member", () => {
    expect("dibuatOleh" in susunItem(row, null)).toBe(false);
    expect("dibuatOleh" in susunItem(row, undefined)).toBe(false);
  });

  it("admin: dengan dibuatOleh", () => {
    expect(susunItem(row, { id: 1, role: "admin" })).toEqual({
      id: 5,
      url: row.url,
      judul: row.judul,
      jenis: "foto",
      urutan: 2,
      createdAt: row.createdAt,
      dibuatOleh: 1,
    });
  });

  it("judul dan dibuatOleh kosong menjadi null", () => {
    const kosong = { ...row, judul: null, dibuatOleh: null };
    expect(susunItem(kosong, { role: "user" }).judul).toBeNull();
    expect(susunItem(kosong, { role: "admin" }).dibuatOleh).toBeNull();
  });
});
