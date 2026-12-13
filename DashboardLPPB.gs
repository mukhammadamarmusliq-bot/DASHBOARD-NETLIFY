/**
 * DASHBOARD PENYIMPANGAN PENGIRIMAN DC -> STORE
 * Sumber data utama   : tab "DATA LPPB" (per transaksi).
 * Sumber data tambahan : tab "Detail Summary LPPB" (Qty Terkirim DK/LK harian).
 *
 * CARA PASANG:
 * 1. Buka spreadsheet "DATA LPPB" Anda.
 * 2. Menu Extensions > Apps Script.
 * 3. Ganti isi Code.gs (file ini) dan buat file HTML baru bernama "Dashboard"
 *    lalu isi dengan Dashboard.html yang sudah disediakan.
 * 4. Sesuaikan SHEET_NAME, COL, SHEET_NAME_SLA, dan SLA_ROW di bawah jika nama tab
 *    atau posisi baris/kolom berubah.
 * 5. Klik Deploy > New deployment > pilih "Web app", akses "Anyone" atau
 *    "Anyone within (organisasi)", lalu Deploy. Buka URL yang diberikan.
 *
 * FITUR DOKUMENTASI FOTO:
 * - Tombol "+ Foto" di tabel "Detail Laporan Penyimpangan" membuka popup upload.
 * - Saat disimpan, saveFotoDokumentasi() langsung menulis URL foto ke kolom
 *   FOTO 1..8 (BA..BH) pada baris transaksi yang sama di tab "DATA LPPB".
 * - Pertama kali dipasang, jalankan sekali fungsi saveFotoDokumentasi dari editor
 *   dan setujui izin Google Drive. Setelah itu Deploy > Manage deployments >
 *   Edit > New version > Deploy.
 */

// ===================== SUMBER DATA UTAMA: DATA LPPB =====================

const SHEET_NAME = 'DATA LPPB';

// Indeks kolom, 0 = kolom A. Sesuaikan jika posisi kolom di sheet berubah.
const COL = {
  KETERANGAN: 0,  // A - Keterangan / alasan penyimpangan
  STATUS: 1,      // B - Status klaim (Accepted/Reject/Solved, dst)
  AGING: 2,       // C - Aging (hari)
  SITE: 3,        // D - DC asal pengiriman (juga dipakai sebagai bagian depan filter "Semua Store")
  NO_TRANS: 4,    // E - Nomor transaksi
  TANGGAL: 5,     // F - Tanggal (LPPB DATE)
  SHIP_TO_OLD: 6, // G - (sudah tidak dipakai untuk filter Store, diganti gabungan kolom D + AK di bawah)
  ORDER_KEY: 7,   // H
  EXT_ORDER: 8,   // I
  ARTICLE: 9,     // J
  DESC: 10,       // K
  SKU_GROUP: 11,  // L - Grup SKU (digabung dengan kolom AE jadi "L - AE" untuk panel Grup SKU bermasalah)
  QTY: 16,        // Q - Qty penyimpangan
  KATEGORI: 25,   // Z - Kategori penyimpangan
  AREA: 26,       // AA - Area (Dalam Kota / Luar Kota)
  INTERNAL: 32,   // AG - Code transaksi ("External" / "Internal")
  SHIP_TO_NAME: 36, // AK - Nama store, digabung dengan kolom D jadi "D - AK" untuk filter "Semua Store"
  SKU_GROUP_NAME: 30, // AE - Nama detail grup SKU, digabung dengan kolom L
  NIK: 21,        // V - NIK user penyimpangan
  USER_NAME: 22,  // W - Nama user penyimpangan, digabung dengan kolom V jadi "V - W" (NIK - Nama)
  DO_PO: 33,      // AH - Jenis dokumen ("DO" / "PO"), dipakai menu Data DC
  REGION: 39,     // AN - Region store/DC, dipakai menu Data DC
  PENGIRIMAN: 44, // AS - Jenis pengiriman ("Transit" / "Tidak Transit"), dipakai menu Data DC
  CASE: 47        // AV - Case ("Internal" / "Eksternal"), dipakai menu User Penyimpangan (kolom Barang Rusak)
};

// ===================== DOKUMENTASI FOTO =====================
// Kolom FOTO 1..FOTO 8 di tab "DATA LPPB" (BA..BH). BA = index 52 (0-indexed).
const FOTO_START_COL = 52;
const FOTO_COUNT = 8;
// Folder Google Drive tempat foto hasil upload disimpan (dibuat otomatis jika belum ada).
const FOTO_FOLDER_NAME = 'LPPB Dokumentasi Foto';

// ===================== SUMBER DATA TAMBAHAN: Detail Summary LPPB =====================
// Sheet ini berbentuk matrix: baris = metrik, kolom = tanggal (mulai kolom D / index 3).
// Yang dipakai HANYA Qty Terkirim DK & LK harian (baris 23 & 24 di tampilan sheet).
// Jumlah Masuk dan SLA dihitung sendiri dari DATA LPPB, tidak diambil dari sheet ini.

const SHEET_NAME_SLA = 'Detail Summary LPPB';

// Baris header tanggal (1-indexed seperti terlihat di sheet).
// Catatan: baris 4 di sheet ini tersembunyi (spacer), jadi baris tanggal sebenarnya ada di baris 3.
const SLA_DATE_HEADER_ROW = 3;

// Kolom pertama yang berisi tanggal (D = index 3, 0-indexed)
const SLA_FIRST_DATE_COL = 3;

// Baris Qty Terkirim per area (sesuai nomor baris asli di sheet, 1-indexed)
const SLA_ROW = {
  QTY_DK_DAILY: 23, // "Qty Terkirim GRW + Customer DK (Daily)"
  QTY_LK_DAILY: 24  // "Qty Terkirim GRW + Customer LK (Daily)"
};

const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

// ===================== TABEL "DAY TO DAY LPPB" (DK & LK) =====================
// Kategori DATA LPPB yang digabung jadi metrik "Selisih Kirim"
const SELISIH_KIRIM_KATEGORI = [
  'DO TANPA BARANG',
  'BARANG TANPA DO',
  'BARANG KURANG',
  'LEBIH KIRIM',
  'SALAH KIRIM BARANG',
  'SALAH KIRIM TUJUAN'
];
// Kategori DATA LPPB untuk metrik "Barang Rusak"
const BARANG_RUSAK_KATEGORI = ['BARANG RUSAK'];

// ===================== PANEL "SUMMARY LPPB <BULAN>" =====================
// 7 kategori tetap yang ditampilkan di tabel Summary LPPB (tabel kiri + donut kanan),
// urutannya SENGAJA sama seperti breakdown Selisih Kirim + Barang Rusak di atas supaya
// konsisten dengan tabel Day to Day. "match" HARUS sama persis dengan isi kolom Z (Kategori)
// di sheet DATA LPPB (huruf besar semua); "label" hanya untuk tampilan, boleh diubah bebas.
const SUMMARY_LPPB_KATEGORI = [
  { match: 'DO TANPA BARANG', label: 'DO Tanpa Barang' },
  { match: 'BARANG TANPA DO', label: 'Barang Tanpa DO' },
  { match: 'BARANG KURANG', label: 'Barang Kurang' },
  { match: 'LEBIH KIRIM', label: 'Barang Lebih' },
  { match: 'SALAH KIRIM BARANG', label: 'Salah Kirim Barang' },
  { match: 'SALAH KIRIM TUJUAN', label: 'Salah Kirim Tujuan' },
  { match: 'BARANG RUSAK', label: 'Barang Rusak' }
];

// Label area sesuai isi kolom AA di DATA LPPB. Sesuaikan jika penulisannya berbeda.
const AREA_LABEL_DK = 'DALAM KOTA';
const AREA_LABEL_LK = 'LUAR KOTA';

// ===================== CACHE SEMENTARA (mempercepat loading) =====================
// Tanpa cache, setiap kali dashboard memuat data (termasuk auto-refresh tiap 2 detik
// dari front-end), seluruh sheet "DATA LPPB" & "Detail Summary LPPB" dibaca ulang dari nol.
// Dengan cache ini, hasil baca-sheet disimpan sementara (default 20 detik) sehingga
// permintaan yang berdekatan cukup ambil dari cache -> jauh lebih cepat.
// Konsekuensi: perubahan baru di sheet bisa butuh waktu s/d CACHE_TTL_SECONDS untuk
// muncul di dashboard, KECUALI user menekan tombol refresh (yang selalu memaksa data terbaru).
const CACHE_TTL_SECONDS = 20;
const RAW_ROWS_CACHE_KEY = 'lppb_raw_rows_v1';
const SLA_ROWS_CACHE_KEY = 'lppb_sla_rows_v1';

/** Hapus seluruh cache sementara. Dipanggil saat user menekan tombol refresh manual,
 * atau setelah foto disimpan, supaya dashboard memastikan mengambil data terbaru dari
 * sheet, bukan dari cache. */
function clearDashboardCache_() {
  try {
    const cache = CacheService.getScriptCache();
    cache.remove(SLA_ROWS_CACHE_KEY);
    cache.remove('lppb_raw_meta');
    // Hapus juga kemungkinan potongan chunk raw rows (maks 20 potongan cukup untuk jaga-jaga)
    const keysToRemove = [];
    for (let i = 0; i < 20; i++) keysToRemove.push('lppb_raw_chunk_' + i);
    cache.removeAll(keysToRemove);
  } catch (e) {
    // abaikan kalau gagal hapus cache, tidak fatal
  }
}

// Lebar halaman (piksel) yang dipakai browser HP/tablet saat membuka dashboard. Dengan lebar tetap ini,
// HP/tablet menampilkan tata letak DESKTOP (diperkecil agar muat layar, bisa di-zoom), bukan tata letak mobile.
// Ubah angkanya bila perlu (lebih besar = tampilan lebih kecil tapi lebih banyak muat; lebih kecil = tulisan lebih besar).
const DESKTOP_VIEWPORT_WIDTH = 1440;

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Dashboard')
    .setTitle('Dashboard Penyimpangan Pengiriman')
    .addMetaTag('viewport', 'width=' + DESKTOP_VIEWPORT_WIDTH + ', user-scalable=yes')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Ambil seluruh baris data (dengan cache singkat, lihat CACHE_TTL_SECONDS) supaya:
 * - Satu kali getDashboardData() tidak perlu baca sheet 2x (dulu dipanggil 2x: untuk
 *   data utama & untuk tabel Day to Day, sekarang cukup 1x lalu dipakai ulang).
 * - Auto-refresh tiap 2 detik tidak selalu memicu pembacaan sheet dari nol.
 * Kalau cache gagal/kadaluarsa/data terlalu besar untuk di-cache, otomatis baca ulang
 * langsung dari sheet (tidak akan membuat dashboard error).
 */
function getRawRows_() {
  const cache = CacheService.getScriptCache();
  const CHUNK_PREFIX = 'lppb_raw_chunk_';
  const META_KEY = 'lppb_raw_meta';

  try {
    const metaRaw = cache.get(META_KEY);
    if (metaRaw) {
      const meta = JSON.parse(metaRaw);
      const parts = [];
      for (let i = 0; i < meta.count; i++) {
        const part = cache.get(CHUNK_PREFIX + i);
        if (part === null) throw new Error('cache tidak lengkap');
        parts.push(part);
      }
      const rows = JSON.parse(parts.join(''));
      // tanggal disimpan sebagai string ISO di cache, kembalikan jadi Date lagi
      rows.forEach(function (r) { if (r.tanggal) r.tanggal = new Date(r.tanggal); });
      return rows;
    }
  } catch (e) {
    // cache miss / rusak -> lanjut baca dari sheet di bawah, jangan sampai dashboard error
  }

  const rows = readRawRowsFromSheet_();

  try {
    const json = JSON.stringify(rows);
    const CHUNK_SIZE = 90000; // aman di bawah batas 100KB per key CacheService
    const payload = {};
    let count = 0;
    for (let i = 0; i < json.length; i += CHUNK_SIZE) {
      payload[CHUNK_PREFIX + count] = json.slice(i, i + CHUNK_SIZE);
      count++;
    }
    payload[META_KEY] = JSON.stringify({ count: count });
    cache.putAll(payload, CACHE_TTL_SECONDS);
  } catch (e) {
    // kalau data terlalu besar untuk di-cache, abaikan saja - dashboard tetap jalan tanpa cache
  }

  return rows;
}

/** Gabungkan 2 nilai kolom jadi "A - B". Kalau salah satu kosong, pakai yang ada saja
 * (tanpa " - " ganda atau spasi nyangkut). fallbackLabel dipakai kalau keduanya kosong. */
function combineCols_(a, b, fallbackLabel) {
  const valA = (a || '').toString().trim();
  const valB = (b || '').toString().trim();
  if (valA && valB) return valA + ' - ' + valB;
  if (valA) return valA;
  if (valB) return valB;
  return fallbackLabel;
}

/** Gabungkan kolom D (kode DC/site) & AK (nama store) jadi satu nilai "D - AK" untuk
 * filter "Semua Store". */
function buildShipTo_(siteCode, storeName) {
  return combineCols_(siteCode, storeName, 'Tanpa store');
}

/** Gabungkan kolom L (grup SKU) & AE (nama detail grup SKU) jadi satu nilai "L - AE"
 * untuk panel "Grup SKU bermasalah". */
function buildSkuGroup_(skuGroup, skuGroupName) {
  return combineCols_(skuGroup, skuGroupName, 'Tanpa grup');
}

/** Gabungkan kolom V (NIK) & W (Nama User) jadi satu nilai "NIK - Nama" untuk
 * menu "User Penyimpangan". */
function buildUserLabel_(nik, namaUser) {
  return combineCols_(nik, namaUser, 'Tanpa user');
}

/** Ambil daftar URL foto yang terisi dari kolom FOTO 1..8 (BA..BH) pada satu baris sheet. */
function readFotos_(r) {
  const out = [];
  for (let i = 0; i < FOTO_COUNT; i++) {
    const v = (r[FOTO_START_COL + i] || '').toString().trim();
    if (v) out.push(v);
  }
  return out;
}

/** Baca langsung dari tab "DATA LPPB" dan ubah jadi objek yang rapi. */
function readRawRowsFromSheet_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  if (!sheet) {
    throw new Error('Tab "' + SHEET_NAME + '" tidak ditemukan. Periksa nama tab di SHEET_NAME.');
  }
  const values = sheet.getDataRange().getValues();
  // buang baris header, tapi simpan nomor baris asli di sheet (1-indexed) untuk keperluan simpan foto
  const rows = values.slice(1).map(function (r, i) { r.__row = i + 2; return r; });

  return rows
    .filter(function (r) { return r[COL.NO_TRANS] || r[COL.KETERANGAN]; })
    .map(function (r) {
      return {
        rowNum: r.__row,
        fotos: readFotos_(r),
        keterangan: (r[COL.KETERANGAN] || '').toString().trim(),
        status: (r[COL.STATUS] || 'Tanpa status').toString().trim(),
        aging: Number(r[COL.AGING]) || 0,
        site: (r[COL.SITE] || 'Tanpa DC').toString().trim(),
        noTrans: (r[COL.NO_TRANS] || '').toString().trim(),
        tanggal: r[COL.TANGGAL] instanceof Date ? r[COL.TANGGAL] : null,
        shipTo: buildShipTo_(r[COL.SITE], r[COL.SHIP_TO_NAME]),
        order: (r[COL.EXT_ORDER] || '').toString().trim(),
        article: (r[COL.ARTICLE] || '').toString().trim(),
        desc: (r[COL.DESC] || '').toString().trim(),
        skuGroup: buildSkuGroup_(r[COL.SKU_GROUP], r[COL.SKU_GROUP_NAME]),
        qty: Number(r[COL.QTY]) || 0,
        kategori: (r[COL.KATEGORI] || 'Tanpa kategori').toString().trim(),
        area: (r[COL.AREA] || 'Tanpa area').toString().trim(),
        internal: (r[COL.INTERNAL] || '').toString().trim(),
        userLabel: buildUserLabel_(r[COL.NIK], r[COL.USER_NAME]),
        storeName: (r[COL.SHIP_TO_NAME] || '').toString().trim(),
        doPo: (r[COL.DO_PO] || '').toString().trim(),
        region: (r[COL.REGION] || '').toString().trim(),
        pengiriman: (r[COL.PENGIRIMAN] || '').toString().trim(),
        caseKat: (r[COL.CASE] || '').toString().trim()
      };
    });
}

/**
 * Baca tab "Detail Summary LPPB" dan ubah jadi array harian (memakai cache singkat):
 * [{ date: Date, qtyDK, qtyLK }, ...]
 * qtyDK / qtyLK = Qty Terkirim harian per area, langsung dari sheet.
 */
function getSlaRows_() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get(SLA_ROWS_CACHE_KEY);
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      return parsed.map(function (r) { return { date: new Date(r.date), qtyDK: r.qtyDK, qtyLK: r.qtyLK }; });
    } catch (e) {
      // cache korup/tidak valid, lanjut baca langsung dari sheet di bawah
    }
  }

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME_SLA);
  if (!sheet) {
    // Sheet tambahan opsional: kalau belum ada/nama beda, jangan sampai mematikan dashboard utama.
    return [];
  }

  const values = sheet.getDataRange().getValues();
  const headerRow = values[SLA_DATE_HEADER_ROW - 1] || [];

  const idx = function (rowNum) { return rowNum - 1; };
  const qtyDKRow = values[idx(SLA_ROW.QTY_DK_DAILY)] || [];
  const qtyLKRow = values[idx(SLA_ROW.QTY_LK_DAILY)] || [];

  const out = [];
  for (let c = SLA_FIRST_DATE_COL; c < headerRow.length; c++) {
    const headerCell = headerRow[c];
    let date = null;
    if (headerCell instanceof Date) {
      date = headerCell;
    } else if (headerCell) {
      // fallback kalau header tanggal tersimpan sebagai teks ("1-Jan")
      const parsed = new Date(headerCell);
      if (!isNaN(parsed.getTime())) date = parsed;
    }
    if (!date) continue;

    out.push({
      date: date,
      qtyDK: Number(qtyDKRow[c]) || 0,
      qtyLK: Number(qtyLKRow[c]) || 0
    });
  }

  try {
    cache.put(SLA_ROWS_CACHE_KEY, JSON.stringify(out), CACHE_TTL_SECONDS);
  } catch (e) {
    // data terlalu besar untuk cache - lewati saja, tidak fatal
  }

  return out;
}

/** Cari entri qtyDK/qtyLK pada tanggal tertentu dari hasil getSlaRows_(). */
function findSlaByDate_(slaRows, date) {
  for (let i = 0; i < slaRows.length; i++) {
    const d = slaRows[i].date;
    if (d.getFullYear() === date.getFullYear() && d.getMonth() === date.getMonth() && d.getDate() === date.getDate()) {
      return slaRows[i];
    }
  }
  return null;
}

/** Daftar nilai unik untuk mengisi dropdown filter di front-end. */
function getFilterOptions_(rows) {
  function uniq(key) {
    const set = {};
    rows.forEach(function (r) { if (r[key]) set[r[key]] = true; });
    return Object.keys(set).sort();
  }
  return {
    site: uniq('site'),
    shipTo: uniq('shipTo'),
    kategori: uniq('kategori'),
    area: uniq('area')
    // Catatan: dropdown "Internal/All" sengaja TIDAK diisi dari sini.
    // Opsinya dikunci manual di Dashboard.html (hanya "Semua (All)" & "Internal"),
    // supaya nilai lain di kolom AG (mis. "External") tidak muncul sebagai pilihan terpisah.
  };
}

function getMonday_(d) {
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = date.getDay();
  const diff = (day === 0 ? -6 : 1) - day;
  date.setDate(date.getDate() + diff);
  return date;
}

/** Rentang periode berjalan vs periode sebelumnya, untuk hitung delta. */
function getPeriodRange_(periode, anchor) {
  const a = new Date(anchor);
  let start, end, prevStart, prevEnd;

  if (periode === 'harian') {
    start = new Date(a.getFullYear(), a.getMonth(), a.getDate());
    end = new Date(start); end.setDate(end.getDate() + 1);
    prevEnd = new Date(start);
    prevStart = new Date(start); prevStart.setDate(prevStart.getDate() - 1);
  } else if (periode === 'mingguan') {
    start = getMonday_(a);
    end = new Date(start); end.setDate(end.getDate() + 7);
    prevStart = new Date(start); prevStart.setDate(prevStart.getDate() - 7);
    prevEnd = new Date(start);
  } else if (periode === 'tahunan') {
    start = new Date(a.getFullYear(), 0, 1);
    end = new Date(a.getFullYear() + 1, 0, 1);
    prevStart = new Date(a.getFullYear() - 1, 0, 1);
    prevEnd = start;
  } else { // bulanan (default)
    start = new Date(a.getFullYear(), a.getMonth(), 1);
    end = new Date(a.getFullYear(), a.getMonth() + 1, 1);
    prevStart = new Date(a.getFullYear(), a.getMonth() - 1, 1);
    prevEnd = start;
  }
  return { start: start, end: end, prevStart: prevStart, prevEnd: prevEnd };
}

/**
 * Sama seperti getPeriodRange_(), tapi untuk RENTANG TANGGAL CUSTOM yang dipilih user
 * lewat filter date range global (bukan periode harian/mingguan/bulanan/tahunan).
 * prevStart/prevEnd dihitung otomatis sebagai periode SEBELUMNYA dengan durasi yang
 * SAMA PERSIS (mis. rentang 6 hari -> dibandingkan dengan 6 hari sebelum tanggal awal),
 * supaya delta "vs periode lalu" tetap konsisten/apple-to-apple seperti periode lainnya.
 */
function getCustomRange_(startStr, endStr) {
  const start = parseDateOnlyLocal_(startStr);
  const end = parseDateOnlyLocal_(endStr);
  end.setDate(end.getDate() + 1); // exclusive, supaya tanggal akhir yang dipilih ikut penuh 1 hari

  const durationMs = end.getTime() - start.getTime();
  const prevEnd = new Date(start);
  const prevStart = new Date(start.getTime() - durationMs);

  return { start: start, end: end, prevStart: prevStart, prevEnd: prevEnd };
}

/** Label tampilan untuk rentang tanggal custom, mis. "02 Jul 2026 - 07 Jul 2026". */
function formatRangeLabel_(startStr, endStr) {
  const tz = Session.getScriptTimeZone();
  const start = parseDateOnlyLocal_(startStr);
  const end = parseDateOnlyLocal_(endStr);
  return Utilities.formatDate(start, tz, 'dd MMM yyyy') + ' - ' + Utilities.formatDate(end, tz, 'dd MMM yyyy');
}

function inRange_(date, start, end) {
  return date instanceof Date && date >= start && date < end;
}

/**
 * Ubah string tanggal polos "yyyy-MM-dd" (format bawaan <input type="date"> di
 * front-end) menjadi Date jam 00:00 WAKTU LOKAL server, BUKAN new Date(string) yang
 * ditafsirkan sebagai UTC 00:00 dan bisa bergeser 1 hari di zona WIB (UTC+7).
 */
function parseDateOnlyLocal_(s) {
  const parts = s.split('-');
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

function pctChange_(curr, prev) {
  if (!prev) return curr > 0 ? 100 : 0;
  return Math.round(((curr - prev) / prev) * 1000) / 10;
}

function sum_(rows, key) {
  return rows.reduce(function (s, r) { return s + (r[key] || 0); }, 0);
}

function avg_(rows, key) {
  if (!rows.length) return 0;
  return Math.round((sum_(rows, key) / rows.length) * 10) / 10;
}

function countBy_(rows, key) {
  const map = {};
  rows.forEach(function (r) {
    const k = r[key] || 'Tanpa data';
    map[k] = (map[k] || 0) + 1;
  });
  return Object.keys(map)
    .map(function (k) { return { label: k, count: map[k] }; })
    .sort(function (a, b) { return b.count - a.count; });
}

/**
 * Sama seperti countBy_(), tapi menjumlahkan kolom qty per grup, BUKAN menghitung
 * jumlah baris/kasus. Dipakai untuk panel Area Pengiriman, Grup SKU bermasalah, dan
 * Data Site Bermasalah, yang sekarang menampilkan total qty penyimpangan (bukan jumlah
 * kasus) per area/grup SKU/site. Bentuk hasilnya sengaja disamakan dengan countBy_()
 * ({label, count}) supaya tidak perlu ubah kode front-end yang merender list-nya.
 */
function sumBy_(rows, key, sumKey) {
  const map = {};
  rows.forEach(function (r) {
    const k = r[key] || 'Tanpa data';
    map[k] = (map[k] || 0) + (r[sumKey] || 0);
  });
  return Object.keys(map)
    .map(function (k) { return { label: k, count: map[k] }; })
    .sort(function (a, b) { return b.count - a.count; });
}

function buildKpis_(currentRows, previousRows) {
  const rejectCurrent = currentRows.filter(function (r) { return /reject/i.test(r.status); }).length;
  const rejectPrevious = previousRows.filter(function (r) { return /reject/i.test(r.status); }).length;
  const rejectRateCurrent = currentRows.length ? Math.round((rejectCurrent / currentRows.length) * 1000) / 10 : 0;
  const rejectRatePrevious = previousRows.length ? Math.round((rejectPrevious / previousRows.length) * 1000) / 10 : 0;

  return {
    totalKasus: currentRows.length,
    totalKasusDelta: pctChange_(currentRows.length, previousRows.length),
    totalQty: sum_(currentRows, 'qty'),
    totalQtyDelta: pctChange_(sum_(currentRows, 'qty'), sum_(previousRows, 'qty')),
    avgAging: avg_(currentRows, 'aging'),
    avgAgingDelta: pctChange_(avg_(currentRows, 'aging'), avg_(previousRows, 'aging')),
    rejectRate: rejectRateCurrent,
    rejectRateDelta: pctChange_(rejectRateCurrent, rejectRatePrevious)
  };
}

/**
 * Ringkasan grup sederhana untuk panel "Distribusi kategori penyimpangan":
 * mengelompokkan seluruh QTY (bukan jumlah kasus) pada periode aktif menjadi 3
 * kelompok saja (Barang Rusak / Selisih Kirim / Lainnya), dipakai untuk donut ringkas
 * di kolom kiri dashboard. "Lainnya" = qty dari kasus yang kategorinya di luar 2
 * kelompok utama tsb (mis. kategori kosong / kategori lain-lain).
 */
function buildKategoriDistribusi_(currentRows) {
  const rusak = sum_(currentRows.filter(function (r) { return BARANG_RUSAK_KATEGORI.indexOf(r.kategori.toUpperCase()) > -1; }), 'qty');
  const selisih = sum_(currentRows.filter(function (r) { return SELISIH_KIRIM_KATEGORI.indexOf(r.kategori.toUpperCase()) > -1; }), 'qty');
  const total = sum_(currentRows, 'qty');
  const lainnya = Math.max(0, total - rusak - selisih);

  return [
    { label: 'Barang Rusak', count: rusak },
    { label: 'Selisih Kirim', count: selisih },
    { label: 'Lainnya', count: lainnya }
  ];
}

// ===================== TABEL "DAY TO DAY LPPB" (DK & LK) =====================
// Kolom AA (Area) di "DATA LPPB" ternyata berisi singkatan "DK" / "LK" (bukan
// "DALAM KOTA" / "LUAR KOTA"). Matcher di bawah mendukung kedua kemungkinan
// format itu sekaligus, supaya tetap aman kalau penulisannya berubah suatu saat.
function isDalamKota_(area) {
  const a = (area || '').toString().trim().toUpperCase();
  return a === 'DK' || a === 'DALAM KOTA' || a.indexOf('DALAM') > -1;
}
function isLuarKota_(area) {
  const a = (area || '').toString().trim().toUpperCase();
  return a === 'LK' || a === 'LUAR KOTA' || a.indexOf('LUAR') > -1;
}

/**
 * Bangun satu tabel "Day to Day" (untuk DK atau LK saja), 1 bulan penuh
 * tempat tanggal `anchor` berada, ditambah 1 kolom di depan untuk total bulan sebelumnya.
 *
 * areaMatcher: fungsi(area) -> boolean, untuk memilih baris DATA LPPB sesuai area.
 * slaQtyKey: 'qtyDK' atau 'qtyLK', dipakai untuk ambil Qty Terkirim dari tab Detail Summary LPPB.
 */
function buildDayToDayTable_(rows, slaRows, anchor, areaMatcher, slaQtyKey) {
  const a = new Date(anchor);
  const monthStart = new Date(a.getFullYear(), a.getMonth(), 1);
  const monthEnd = new Date(a.getFullYear(), a.getMonth() + 1, 1); // exclusive
  const prevMonthStart = new Date(a.getFullYear(), a.getMonth() - 1, 1);
  const prevMonthEnd = monthStart;

  const areaRows = rows.filter(function (r) { return areaMatcher(r.area); });

  function selisihQty_(rowsSubset) {
    return sum_(rowsSubset.filter(function (r) { return SELISIH_KIRIM_KATEGORI.indexOf(r.kategori.toUpperCase()) > -1; }), 'qty');
  }
  function rusakQty_(rowsSubset) {
    return sum_(rowsSubset.filter(function (r) { return BARANG_RUSAK_KATEGORI.indexOf(r.kategori.toUpperCase()) > -1; }), 'qty');
  }

  // ---- Kolom "bulan sebelumnya" (akumulasi 1 angka saja) ----
  const prevMonthRows = areaRows.filter(function (r) { return inRange_(r.tanggal, prevMonthStart, prevMonthEnd); });
  const prevMonthSelisihKirim = selisihQty_(prevMonthRows);
  const prevMonthBarangRusak = rusakQty_(prevMonthRows);
  const prevMonthQtyMasuk = prevMonthSelisihKirim + prevMonthBarangRusak;

  // ---- Kolom harian, tanggal 1 s/d akhir bulan ----
  const totalDaysInMonth = Math.round((monthEnd - monthStart) / (24 * 60 * 60 * 1000));
  const days = [];

  for (let i = 0; i < totalDaysInMonth; i++) {
    const dayDate = new Date(a.getFullYear(), a.getMonth(), 1 + i);
    const dayEnd = new Date(a.getFullYear(), a.getMonth(), 2 + i);

    const dayRows = areaRows.filter(function (r) { return inRange_(r.tanggal, dayDate, dayEnd); });

    const selisihKirim = sum_(
      dayRows.filter(function (r) { return SELISIH_KIRIM_KATEGORI.indexOf(r.kategori.toUpperCase()) > -1; }),
      'qty'
    );
    const barangRusak = sum_(
      dayRows.filter(function (r) { return BARANG_RUSAK_KATEGORI.indexOf(r.kategori.toUpperCase()) > -1; }),
      'qty'
    );
    const qtyMasuk = selisihKirim + barangRusak;

    const slaEntry = findSlaByDate_(slaRows, dayDate);
    const qtyTerkirim = slaEntry ? (slaEntry[slaQtyKey] || 0) : 0;

    days.push({
      label: Utilities.formatDate(dayDate, Session.getScriptTimeZone(), 'd-MMM'),
      date: Utilities.formatDate(dayDate, Session.getScriptTimeZone(), 'yyyy-MM-dd'),
      qtyMasuk: qtyMasuk,
      selisihKirim: selisihKirim,
      selisihPct: qtyMasuk ? Math.round((selisihKirim / qtyMasuk) * 1000) / 10 : 0,
      barangRusak: barangRusak,
      rusakPct: qtyMasuk ? Math.round((barangRusak / qtyMasuk) * 1000) / 10 : 0,
      qtyTerkirim: qtyTerkirim,
      sla: qtyTerkirim ? Math.round((qtyMasuk / qtyTerkirim) * 10000) / 100 : 0
    });
  }

  const totalQtyMasuk = sum_(days, 'qtyMasuk');
  const totalSelisih = sum_(days, 'selisihKirim');
  const totalRusak = sum_(days, 'barangRusak');
  const totalQtyTerkirim = sum_(days, 'qtyTerkirim');

  return {
    prevMonthLabel: BULAN_PENDEK[prevMonthStart.getMonth()],
    prevMonthQtyMasuk: prevMonthQtyMasuk,
    prevMonthSelisihKirim: prevMonthSelisihKirim,
    prevMonthBarangRusak: prevMonthBarangRusak,
    days: days,
    total: {
      qtyMasuk: totalQtyMasuk,
      selisihKirim: totalSelisih,
      selisihPct: totalQtyMasuk ? Math.round((totalSelisih / totalQtyMasuk) * 1000) / 10 : 0,
      barangRusak: totalRusak,
      rusakPct: totalQtyMasuk ? Math.round((totalRusak / totalQtyMasuk) * 1000) / 10 : 0,
      qtyTerkirim: totalQtyTerkirim,
      sla: totalQtyTerkirim ? Math.round((totalQtyMasuk / totalQtyTerkirim) * 10000) / 100 : 0
    }
  };
}

/**
 * Bangun tabel gabungan DK & LK (baris bawah pada contoh gambar), termasuk
 * Selisih Kirim & Barang Rusak gabungan, berikut kolom kumulatif Month-To-Date.
 */
function buildCombinedTable_(dkTable, lkTable) {
  const days = dkTable.days.map(function (dDk, i) {
    const dLk = lkTable.days[i];
    const qtyMasuk = dDk.qtyMasuk + dLk.qtyMasuk;
    const qtyTerkirim = dDk.qtyTerkirim + dLk.qtyTerkirim;
    const selisihKirim = dDk.selisihKirim + dLk.selisihKirim;
    const barangRusak = dDk.barangRusak + dLk.barangRusak;
    return {
      label: dDk.label,
      date: dDk.date,
      qtyMasuk: qtyMasuk,
      qtyTerkirim: qtyTerkirim,
      selisihKirim: selisihKirim,
      selisihPct: qtyMasuk ? Math.round((selisihKirim / qtyMasuk) * 1000) / 10 : 0,
      barangRusak: barangRusak,
      rusakPct: qtyMasuk ? Math.round((barangRusak / qtyMasuk) * 1000) / 10 : 0,
      sla: qtyTerkirim ? Math.round((qtyMasuk / qtyTerkirim) * 10000) / 100 : 0
    };
  });

  let runningMasuk = 0, runningTerkirim = 0;
  const daysMtd = days.map(function (d) {
    runningMasuk += d.qtyMasuk;
    runningTerkirim += d.qtyTerkirim;
    return {
      label: d.label,
      date: d.date,
      qtyMasukMtd: runningMasuk,
      qtyTerkirimMtd: runningTerkirim,
      slaMtd: runningTerkirim ? Math.round((runningMasuk / runningTerkirim) * 10000) / 100 : 0
    };
  });

  const totalQtyMasuk = sum_(days, 'qtyMasuk');
  const totalQtyTerkirim = sum_(days, 'qtyTerkirim');
  const totalSelisih = sum_(days, 'selisihKirim');
  const totalRusak = sum_(days, 'barangRusak');

  return {
    prevMonthQtyMasuk: dkTable.prevMonthQtyMasuk + lkTable.prevMonthQtyMasuk,
    prevMonthSelisihKirim: dkTable.prevMonthSelisihKirim + lkTable.prevMonthSelisihKirim,
    prevMonthBarangRusak: dkTable.prevMonthBarangRusak + lkTable.prevMonthBarangRusak,
    days: days,
    daysMtd: daysMtd,
    total: {
      qtyMasuk: totalQtyMasuk,
      qtyTerkirim: totalQtyTerkirim,
      selisihKirim: totalSelisih,
      selisihPct: totalQtyMasuk ? Math.round((totalSelisih / totalQtyMasuk) * 1000) / 10 : 0,
      barangRusak: totalRusak,
      rusakPct: totalQtyMasuk ? Math.round((totalRusak / totalQtyMasuk) * 1000) / 10 : 0,
      sla: totalQtyTerkirim ? Math.round((totalQtyMasuk / totalQtyTerkirim) * 10000) / 100 : 0
    }
  };
}

/**
 * Susun dua tabel Day to Day (DK & LK) plus tabel gabungan, untuk bulan tempat `anchor` berada.
 * rows: seluruh baris DATA LPPB (sudah dipotong oleh filter Internal/All jika aktif),
 *       TANPA filter DC/store/kategori/area dari UI - tabel ini memang harus utuh
 *       per area, terlepas dari filter dropdown lain, supaya breakdown DK vs LK
 *       tidak ikut terpotong oleh filter "Semua area" dsb.
 */
function buildDayToDayTables_(rows, slaRows, anchor) {
  const dk = buildDayToDayTable_(rows, slaRows, anchor, isDalamKota_, 'qtyDK');
  const lk = buildDayToDayTable_(rows, slaRows, anchor, isLuarKota_, 'qtyLK');
  const combined = buildCombinedTable_(dk, lk);
  const a = new Date(anchor);
  return {
    monthLabel: BULAN_PANJANG[a.getMonth()] + ' ' + a.getFullYear(),
    dk: dk,
    lk: lk,
    combined: combined
  };
}

/**
 * Bangun data untuk panel "Summary LPPB": breakdown qty per kategori (7 kategori tetap
 * di SUMMARY_LPPB_KATEGORI) untuk rentang tanggal [start, end) tertentu, digabung DK+LK,
 * TANPA filter dropdown lain (DC/store/kategori/area/search) - supaya angkanya selalu
 * utuh 1 periode penuh. Filter Internal/All tetap berlaku (rows yang dikirim ke sini
 * sudah melewati filter itu dari getDashboardData()).
 *
 * qtyTerkirim/SLA dihitung SENDIRI dari slaRows (bukan lagi mengambil dari
 * dayToDay.combined.total), supaya panel ini bisa mengikuti bulan Day to Day ATAUPUN
 * rentang tanggal custom dari filter date range global - dua sumber periode yang bisa
 * berbeda satu sama lain (lihat getDashboardData()).
 */
function buildSummaryLppbRange_(rows, slaRows, start, end, label) {
  const periodRows = rows.filter(function (r) {
    return inRange_(r.tanggal, start, end) && (isDalamKota_(r.area) || isLuarKota_(r.area));
  });

  const categories = SUMMARY_LPPB_KATEGORI.map(function (c) {
    const qty = sum_(periodRows.filter(function (r) { return r.kategori.toUpperCase() === c.match; }), 'qty');
    return { label: c.label, qty: qty };
  });
  const qtyMasuk = categories.reduce(function (s, c) { return s + c.qty; }, 0);

  const periodSlaRows = slaRows.filter(function (r) { return inRange_(r.date, start, end); });
  const qtyTerkirim = sum_(periodSlaRows, 'qtyDK') + sum_(periodSlaRows, 'qtyLK');

  return {
    monthLabel: label,
    categories: categories,
    qtyMasuk: qtyMasuk,
    qtyTerkirim: qtyTerkirim,
    pct: qtyTerkirim ? Math.round((qtyMasuk / qtyTerkirim) * 10000) / 100 : 0
  };
}

/** Deret tren mengikuti granularitas periode (harian/mingguan/bulanan/tahunan). */
function buildTrend_(rows, periode, anchor) {
  const a = new Date(anchor);
  const buckets = [];

  if (periode === 'harian') {
    for (let i = 13; i >= 0; i--) {
      const start = new Date(a.getFullYear(), a.getMonth(), a.getDate() - i);
      const end = new Date(start); end.setDate(end.getDate() + 1);
      buckets.push({ start: start, end: end, label: Utilities.formatDate(start, Session.getScriptTimeZone(), 'dd/MM') });
    }
  } else if (periode === 'mingguan') {
    const thisMonday = getMonday_(a);
    for (let i = 7; i >= 0; i--) {
      const start = new Date(thisMonday); start.setDate(start.getDate() - i * 7);
      const end = new Date(start); end.setDate(end.getDate() + 7);
      buckets.push({ start: start, end: end, label: Utilities.formatDate(start, Session.getScriptTimeZone(), 'dd/MM') });
    }
  } else if (periode === 'tahunan') {
    for (let i = 4; i >= 0; i--) {
      const y = a.getFullYear() - i;
      buckets.push({ start: new Date(y, 0, 1), end: new Date(y + 1, 0, 1), label: String(y) });
    }
  } else { // bulanan
    for (let i = 11; i >= 0; i--) {
      const y = a.getFullYear(), m = a.getMonth() - i;
      const start = new Date(y, m, 1);
      const end = new Date(y, m + 1, 1);
      buckets.push({ start: start, end: end, label: BULAN_PENDEK[start.getMonth()] + ' ' + Utilities.formatDate(start, Session.getScriptTimeZone(), 'yy') });
    }
  }

  return buckets.map(function (b) {
    const inBucket = rows.filter(function (r) { return inRange_(r.tanggal, b.start, b.end); });
    return { label: b.label, count: inBucket.length, qty: sum_(inBucket, 'qty') };
  });
}

/** Format satu baris DATA LPPB jadi objek ringkas untuk ditampilkan di tabel/popup.
 * rowNum = nomor baris asli di sheet, fotos = daftar URL foto dokumentasi (kolom BA..BH). */
function formatDetailRow_(r) {
  return {
    rowNum: r.rowNum,
    fotos: r.fotos || [],
    tanggal: r.tanggal ? Utilities.formatDate(r.tanggal, Session.getScriptTimeZone(), 'dd/MM/yy') : '-',
    noTrans: r.noTrans,
    site: r.site,
    shipTo: r.shipTo,
    keterangan: r.keterangan,
    order: r.order,
    article: r.article,
    desc: r.desc,
    dept: r.skuGroup,
    kategori: r.kategori,
    qty: r.qty,
    status: r.status
  };
}

/**
 * Tabel "Laporan penyimpangan terbaru": tampilkan SEMUA kasus pada 2 tanggal
 * (hari) terbaru yang punya data, tanpa batas jumlah baris (tampilan akan
 * di-scroll oleh front-end kalau lebih dari 10 baris).
 */
function buildTable_(rows) {
  const withDate = rows.filter(function (r) { return r.tanggal instanceof Date; });
  const sorted = withDate.slice().sort(function (a, b) { return b.tanggal.getTime() - a.tanggal.getTime(); });

  const seenDays = [];
  sorted.forEach(function (r) {
    const key = Utilities.formatDate(r.tanggal, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    if (seenDays.indexOf(key) === -1) seenDays.push(key);
  });
  const topDays = seenDays.slice(0, 2);

  const filtered = sorted.filter(function (r) {
    const key = Utilities.formatDate(r.tanggal, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    return topDays.indexOf(key) > -1;
  });

  return filtered.map(formatDetailRow_);
}

/**
 * Sama seperti buildTable_(), tapi menampilkan SEMUA kasus pada rentang yang sedang aktif
 * (diurutkan tanggal terbaru dulu), bukan hanya 2 tanggal terbaru. Dipakai menu Mingguan
 * lewat filters.tableAll supaya seluruh kasus dalam minggu terpilih terlihat.
 */
function buildTableAll_(rows) {
  const withDate = rows.filter(function (r) { return r.tanggal instanceof Date; });
  const sorted = withDate.slice().sort(function (a, b) { return b.tanggal.getTime() - a.tanggal.getTime(); });
  return sorted.map(formatDetailRow_);
}

/**
 * Tren tahunan untuk 2 grafik "Tren LPPBDO / PO" di menu Tahunan: `count` tahun berturut-turut yang
 * berakhir di tahun `anchor` (count 4 = Y-3, Y-2, Y-1, Y). total = qty tahun terpilih (Y),
 * prevTotal = qty tahun sebelumnya (Y-1). Bentuk hasil sama dengan buildMonthlyTrend_()
 * (plus prevWord) supaya grafik di front-end bisa dipakai ulang.
 */
function buildYearlyTrend_(rows, anchor, count) {
  const a = new Date(anchor);
  const n = Math.max(2, count || 4);
  const areaRows = rows.filter(function (r) { return isDalamKota_(r.area) || isLuarKota_(r.area); });

  const years = [];
  for (let i = n - 1; i >= 0; i--) {
    const y = a.getFullYear() - i;
    const start = new Date(y, 0, 1);
    const end = new Date(y + 1, 0, 1);
    const inYear = areaRows.filter(function (r) { return inRange_(r.tanggal, start, end); });
    years.push({
      label: String(y),
      selisih: sum_(inYear.filter(function (r) { return SELISIH_KIRIM_KATEGORI.indexOf(r.kategori.toUpperCase()) > -1; }), 'qty'),
      rusak: sum_(inYear.filter(function (r) { return BARANG_RUSAK_KATEGORI.indexOf(r.kategori.toUpperCase()) > -1; }), 'qty')
    });
  }

  const last = years[n - 1];
  const prev = years[n - 2];
  function pack(key) {
    return { values: years.map(function (y) { return y[key]; }), total: last[key], prevTotal: prev[key] };
  }

  return {
    labels: years.map(function (y) { return y.label; }),
    rangeLabel: years[0].label + ' \u2013 ' + last.label,
    monthLabel: last.label,
    prevMonthLabel: prev.label,
    prevWord: 'Tahun Lalu',
    selisih: pack('selisih'),
    rusak: pack('rusak')
  };
}

/**
 * Tren bulanan untuk 2 grafik "Tren LPPBDO / PO" (Selisih Kirim & Barang Rusak) di menu Bulanan:
 * `count` bulan berturut-turut yang berakhir di bulan `anchor` (count 4 = B-3, B-2, B-1, B).
 * total = qty bulan terpilih (B), prevTotal = qty bulan sebelumnya (B-1), dipakai untuk label
 * Turun/Naik. Area DK/LK saja & hanya filter Internal/External, sama seperti Summary LPPB.
 * Hasilnya hanya berisi angka & teks (tidak ada objek Date) supaya aman dikirim ke front-end.
 */
function buildMonthlyTrend_(rows, anchor, count) {
  const a = new Date(anchor);
  const n = Math.max(2, count || 4);
  const areaRows = rows.filter(function (r) { return isDalamKota_(r.area) || isLuarKota_(r.area); });

  const months = [];
  for (let i = n - 1; i >= 0; i--) {
    const start = new Date(a.getFullYear(), a.getMonth() - i, 1);
    const end = new Date(a.getFullYear(), a.getMonth() - i + 1, 1);
    const inMonth = areaRows.filter(function (r) { return inRange_(r.tanggal, start, end); });
    months.push({
      label: BULAN_PENDEK[start.getMonth()] + ' ' + start.getFullYear(),
      full: BULAN_PANJANG[start.getMonth()] + ' ' + start.getFullYear(),
      selisih: sum_(inMonth.filter(function (r) { return SELISIH_KIRIM_KATEGORI.indexOf(r.kategori.toUpperCase()) > -1; }), 'qty'),
      rusak: sum_(inMonth.filter(function (r) { return BARANG_RUSAK_KATEGORI.indexOf(r.kategori.toUpperCase()) > -1; }), 'qty')
    });
  }

  const last = months[n - 1];
  const prev = months[n - 2];
  function pack(key) {
    return { values: months.map(function (m) { return m[key]; }), total: last[key], prevTotal: prev[key] };
  }

  return {
    labels: months.map(function (m) { return m.label; }),
    rangeLabel: months[0].label + ' \u2013 ' + last.label,
    monthLabel: last.full,
    prevMonthLabel: prev.full,
    selisih: pack('selisih'),
    rusak: pack('rusak')
  };
}

/**
 * Tren mingguan untuk 2 grafik "Tren LPPBDO / PO" (Selisih Kirim & Barang Rusak) di menu Mingguan.
 * Bulan acuan = bulan dari `anchor`; pembandingnya bulan sebelumnya. "Minggu 1..5" = blok 7 hari
 * dalam bulan: tgl 1-7, 8-14, 15-21, dan 22-akhir bulan (Minggu 4 menyerap sisa hari tgl 29-31).
 * rows: baris DATA LPPB yang sudah melewati filter Internal/External saja (tanpa filter lain),
 * hanya area DK/LK - sama seperti tabel Day to Day & Summary LPPB.
 */
function buildWeeklyTrend_(rows, anchor) {
  const a = new Date(anchor);
  const curStart = new Date(a.getFullYear(), a.getMonth(), 1);
  const prevStart = new Date(a.getFullYear(), a.getMonth() - 1, 1);
  const areaRows = rows.filter(function (r) { return isDalamKota_(r.area) || isLuarKota_(r.area); });

  function series(monthStart, kategoriList) {
    const y = monthStart.getFullYear();
    const m = monthStart.getMonth();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const values = [];
    let total = 0;
    for (let w = 0; w < 4; w++) {
      const startDay = 1 + w * 7;
      if (startDay > daysInMonth) { values.push(null); continue; }
      const start = new Date(y, m, startDay);
      // Minggu 4 mencakup tanggal 22 sampai akhir bulan (28/29/30/31 hari).
      const end = new Date(y, m, w === 3 ? daysInMonth + 1 : startDay + 7);
      const qty = sum_(areaRows.filter(function (r) {
        return inRange_(r.tanggal, start, end) && kategoriList.indexOf(r.kategori.toUpperCase()) > -1;
      }), 'qty');
      values.push(qty);
      total += qty;
    }
    return { values: values, total: total };
  }

  const selCur = series(curStart, SELISIH_KIRIM_KATEGORI);
  const selPrev = series(prevStart, SELISIH_KIRIM_KATEGORI);
  const rusCur = series(curStart, BARANG_RUSAK_KATEGORI);
  const rusPrev = series(prevStart, BARANG_RUSAK_KATEGORI);

  return {
    monthLabel: BULAN_PANJANG[curStart.getMonth()] + ' ' + curStart.getFullYear(),
    prevMonthLabel: BULAN_PANJANG[prevStart.getMonth()] + ' ' + prevStart.getFullYear(),
    labels: ['Minggu 1', 'Minggu 2', 'Minggu 3', 'Minggu 4'],
    selisih: { current: selCur.values, prev: selPrev.values, total: selCur.total, prevTotal: selPrev.total },
    rusak: { current: rusCur.values, prev: rusPrev.values, total: rusCur.total, prevTotal: rusPrev.total }
  };
}


/**
 * Terapkan filter global "Internal/External" (kolom AG) ke sekumpulan rows.
 * internalValue: '' atau kosong = Semua (All, tidak difilter), 'Internal' = hanya
 * baris kolom AG = "Internal", 'External' = hanya baris kolom AG = "External".
 */
function applyInternalFilter_(rows, internalValue) {
  if (internalValue === 'Internal') {
    return rows.filter(function (r) { return r.internal.toLowerCase() === 'internal'; });
  }
  if (internalValue === 'External') {
    return rows.filter(function (r) { return r.internal.toLowerCase() === 'external'; });
  }
  return rows;
}

/**
 * Detail baris DATA LPPB di balik satu sel Qty pada tabel "Day to Day LPPB"
 * (baris Selisih Kirim atau Barang Rusak), dipakai untuk popup saat sel diklik.
 * filters: { date: 'yyyy-MM-dd' atau 'TOTAL', area: 'dk'|'lk', group: 'selisih'|'rusak', anchorDate, internal }
 */
function getDetailRows(filters) {
  filters = filters || {};
  let rows = getRawRows_();

  // Filter global "Internal/External" juga berlaku di popup detail, supaya konsisten
  // dengan angka yang sedang ditampilkan di tabel Day to Day.
  rows = applyInternalFilter_(rows, filters.internal);

  const areaMatcher = filters.area === 'lk' ? isLuarKota_
    : filters.area === 'combined' ? function (a) { return isDalamKota_(a) || isLuarKota_(a); }
    : isDalamKota_;
  const kategoriList = filters.group === 'rusak' ? BARANG_RUSAK_KATEGORI : SELISIH_KIRIM_KATEGORI;

  let matched = rows.filter(function (r) {
    return areaMatcher(r.area) && kategoriList.indexOf(r.kategori.toUpperCase()) > -1;
  });

  if (filters.date && filters.date !== 'TOTAL') {
    const target = new Date(filters.date);
    matched = matched.filter(function (r) {
      return r.tanggal instanceof Date &&
        r.tanggal.getFullYear() === target.getFullYear() &&
        r.tanggal.getMonth() === target.getMonth() &&
        r.tanggal.getDate() === target.getDate();
    });
  } else {
    const anchor = filters.anchorDate ? new Date(filters.anchorDate) : new Date();
    const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const monthEnd = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1);
    matched = matched.filter(function (r) { return inRange_(r.tanggal, monthStart, monthEnd); });
  }

  const sorted = matched.slice().sort(function (a, b) {
    const ta = a.tanggal ? a.tanggal.getTime() : 0;
    const tb = b.tanggal ? b.tanggal.getTime() : 0;
    return tb - ta;
  });

  return sorted.map(formatDetailRow_);
}

function formatPeriodLabel_(periode, range) {
  const tz = Session.getScriptTimeZone();
  if (periode === 'harian') return Utilities.formatDate(range.start, tz, 'dd MMM yyyy');
  if (periode === 'mingguan') {
    const end = new Date(range.end); end.setDate(end.getDate() - 1);
    return Utilities.formatDate(range.start, tz, 'dd MMM') + ' - ' + Utilities.formatDate(end, tz, 'dd MMM yyyy');
  }
  if (periode === 'tahunan') return Utilities.formatDate(range.start, tz, 'yyyy');
  return Utilities.formatDate(range.start, tz, 'MMMM yyyy');
}

/**
 * Ringkasan Qty Terkirim DK/LK & SLA untuk periode aktif vs periode sebelumnya.
 * Qty Terkirim diambil dari tab "Detail Summary LPPB" (qtyDK/qtyLK harian).
 * Qty Masuk & SLA dihitung dari DATA LPPB, konsisten dengan tabel Day to Day.
 *
 * Catatan presisi: SLA di sini SENGAJA dibulatkan ke 2 angka desimal
 * (Math.round(x*10000)/100), BUKAN 1 desimal seperti sebelumnya. Sebelumnya
 * pembulatan 1 desimal (Math.round(x*1000)/10) membuat nilai kecil seperti
 * 0,05% ikut kebulat jadi 0,0% - beda dengan panel Summary LPPB ("% LPPB DO/PO")
 * yang memang sudah pakai presisi 2 desimal dari awal (lihat buildDayToDayTable_ /
 * buildCombinedTable_ di atas). Disamakan di sini supaya KPI "SLA pengiriman" dan
 * "% LPPB DO/PO" selalu menunjukkan angka yang identik untuk data yang sama.
 */
function buildSlaSummary_(slaRows, range, currentRows, previousRows) {
  const currentDays = slaRows.filter(function (r) { return inRange_(r.date, range.start, range.end); });
  const previousDays = slaRows.filter(function (r) { return inRange_(r.date, range.prevStart, range.prevEnd); });

  const qtyDKCurrent = sum_(currentDays, 'qtyDK');
  const qtyLKCurrent = sum_(currentDays, 'qtyLK');
  const qtyDKPrevious = sum_(previousDays, 'qtyDK');
  const qtyLKPrevious = sum_(previousDays, 'qtyLK');

  const qtyTerkirimCurrent = qtyDKCurrent + qtyLKCurrent;
  const qtyTerkirimPrevious = qtyDKPrevious + qtyLKPrevious;

  const qtyMasukCurrent = sum_(currentRows, 'qty');
  const qtyMasukPrevious = sum_(previousRows, 'qty');

  const slaCurrent = qtyTerkirimCurrent ? Math.round((qtyMasukCurrent / qtyTerkirimCurrent) * 10000) / 100 : 0;
  const slaPrevious = qtyTerkirimPrevious ? Math.round((qtyMasukPrevious / qtyTerkirimPrevious) * 10000) / 100 : 0;

  return {
    qtyDK: qtyDKCurrent,
    qtyDKDelta: pctChange_(qtyDKCurrent, qtyDKPrevious),
    qtyLK: qtyLKCurrent,
    qtyLKDelta: pctChange_(qtyLKCurrent, qtyLKPrevious),
    qtyTerkirim: qtyTerkirimCurrent,
    qtyTerkirimDelta: pctChange_(qtyTerkirimCurrent, qtyTerkirimPrevious),
    slaAvg: slaCurrent,
    slaAvgDelta: pctChange_(slaCurrent, slaPrevious),
    hasData: slaRows.length > 0
  };
}

/**
 * Fungsi utama yang dipanggil dari front-end (google.script.run).
 * filters: { periode, site, shipTo, kategori, area, internal, search, anchorDate, d2dAnchorDate }
 *
 * filters.internal:
 *   ''         -> Semua (All), tampilkan baris Internal & External
 *   'Internal' -> hanya baris dengan kolom AG = "Internal"
 * Filter ini bersifat GLOBAL: mempengaruhi KPI, chart, breakdown, tabel laporan,
 * DAN tabel Day to Day LPPB (DK/LK/Gabungan) sekaligus.
 */
function getDashboardData(filters) {
  filters = filters || {};

  // Jika user menekan tombol refresh manual, paksa ambil data terbaru (lewati cache).
  if (filters.forceRefresh) {
    clearDashboardCache_();
  }

  // Ambil data mentah SEKALI SAJA (sudah dibungkus cache singkat di getRawRows_()),
  // lalu dipakai ulang untuk data utama maupun tabel Day to Day di bawah.
  // Dulu getRawRows_() dipanggil 2x di fungsi ini - itu penyebab utama loading lambat.
  const rawRows = getRawRows_();
  const filterOptions = getFilterOptions_(rawRows);

  // ---- Filter global "Internal / External / All" (kolom AG) ----
  // Diterapkan PALING AWAL, sebelum filter dropdown lain, supaya seluruh
  // turunan data (KPI, chart, tabel, Day to Day) ikut konsisten.
  let rows = applyInternalFilter_(rawRows, filters.internal);

  if (filters.site) rows = rows.filter(function (r) { return r.site === filters.site; });
  if (filters.shipTo) rows = rows.filter(function (r) { return r.shipTo === filters.shipTo; });
  if (filters.kategori) rows = rows.filter(function (r) { return r.kategori === filters.kategori; });
  if (filters.area) rows = rows.filter(function (r) { return r.area === filters.area; });
  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter(function (r) {
      return r.noTrans.toLowerCase().indexOf(q) > -1 ||
        r.site.toLowerCase().indexOf(q) > -1 ||
        r.shipTo.toLowerCase().indexOf(q) > -1 ||
        r.keterangan.toLowerCase().indexOf(q) > -1;
    });
  }

  const periode = filters.periode || 'bulanan';
  const anchor = filters.anchorDate ? new Date(filters.anchorDate) : new Date();

  // Filter "date range" GLOBAL: kalau kedua tanggal diisi, dipakai untuk KPI, Summary
  // LPPB, chart & panel breakdown (Area Pengiriman, Distribusi kategori, Grup SKU
  // bermasalah, Data Site Bermasalah), dan tabel Detail Laporan Penyimpangan - MENGGANTIKAN
  // acuan bulan biasa. Panel "Day to Day LPPB" SENGAJA DIKECUALIKAN: tetap selalu
  // mengikuti bulan dari dropdown-nya sendiri (d2dAnchorDate), apa pun kondisi date range ini.
  const hasCustomRange = !!(filters.rangeStart && filters.rangeEnd);
  const range = hasCustomRange ? getCustomRange_(filters.rangeStart, filters.rangeEnd) : getPeriodRange_(periode, anchor);

  const currentRows = rows.filter(function (r) { return inRange_(r.tanggal, range.start, range.end); });
  const previousRows = rows.filter(function (r) { return inRange_(r.tanggal, range.prevStart, range.prevEnd); });

  // Data tambahan dari tab "Detail Summary LPPB" (Qty Terkirim DK/LK harian saja).
  const slaRows = getSlaRows_();
  const slaSummary = buildSlaSummary_(slaRows, range, currentRows, previousRows);

  // Tabel "Day to Day LPPB" (DK & LK) selalu dihitung dari SELURUH baris DATA LPPB
  // (tidak ikut filter dropdown DC/store/kategori/area), TAPI tetap ikut filter
  // global Internal/External/All, supaya angkanya konsisten dengan KPI di atasnya.
  // Bulan yang ditampilkan mengikuti tanggal anchor yang sedang aktif di dashboard.
  // Catatan: rawRows dipakai ulang di sini, TIDAK baca sheet lagi.
  let allRowsUnfiltered = applyInternalFilter_(rawRows, filters.internal);
  const d2dAnchor = filters.d2dAnchorDate ? new Date(filters.d2dAnchorDate) : anchor;
  const dayToDay = buildDayToDayTables_(allRowsUnfiltered, slaRows, d2dAnchor);

  // Panel "Summary LPPB": ikut date range global kalau sedang aktif; kalau tidak, tetap
  // ikut bulan Day to Day seperti semula (lihat subjudul panel di Dashboard.html).
  let summaryLppb;
  if (hasCustomRange) {
    summaryLppb = buildSummaryLppbRange_(allRowsUnfiltered, slaRows, range.start, range.end, formatRangeLabel_(filters.rangeStart, filters.rangeEnd));
  } else if (periode === 'tahunan') {
    // Menu Tahunan: Summary LPPB menghitung SATU TAHUN penuh (bukan 1 bulan Day to Day).
    summaryLppb = buildSummaryLppbRange_(allRowsUnfiltered, slaRows, range.start, range.end, formatPeriodLabel_(periode, range));
  } else {
    const d2dA = new Date(d2dAnchor);
    const d2dMonthStart = new Date(d2dA.getFullYear(), d2dA.getMonth(), 1);
    const d2dMonthEnd = new Date(d2dA.getFullYear(), d2dA.getMonth() + 1, 1);
    const d2dMonthLabel = BULAN_PANJANG[d2dA.getMonth()] + ' ' + d2dA.getFullYear();
    summaryLppb = buildSummaryLppbRange_(allRowsUnfiltered, slaRows, d2dMonthStart, d2dMonthEnd, d2dMonthLabel);
  }

  return {
    periodeLabel: hasCustomRange ? formatRangeLabel_(filters.rangeStart, filters.rangeEnd) : formatPeriodLabel_(periode, range),
    kpis: buildKpis_(currentRows, previousRows),
    sla: slaSummary,
    dayToDay: dayToDay,
    summaryLppb: summaryLppb,
    kategoriBreakdown: countBy_(currentRows, 'kategori'),
    kategoriDistribusi: buildKategoriDistribusi_(currentRows),
    areaBreakdown: sumBy_(currentRows, 'area', 'qty'),
    statusBreakdown: countBy_(currentRows, 'status'),
    skuGroupTop: sumBy_(currentRows, 'skuGroup', 'qty').slice(0, 5),
    siteTop: sumBy_(currentRows, 'site', 'qty').slice(0, 5),
    shipToTop: sumBy_(currentRows, 'shipTo', 'qty').slice(0, 5),
    trend: buildTrend_(rows, periode, anchor),
    // filters.tableAll (menu Mingguan): tampilkan semua kasus pada rentang aktif, bukan 2 tanggal terbaru.
    table: filters.tableAll ? buildTableAll_(currentRows) : buildTable_(currentRows),
    // filters.trendAnchorDate (menu Mingguan): tren mingguan bulan tersebut vs bulan sebelumnya.
    weeklyTrend: (filters.trendAnchorDate && !filters.trendMonths && !filters.trendYears) ? buildWeeklyTrend_(allRowsUnfiltered, new Date(filters.trendAnchorDate)) : null,
    // filters.trendMonths (menu Bulanan): tren bulanan B-(n-1) sampai bulan terpilih.
    // filters.trendYears (menu Tahunan): tren tahunan Y-(n-1) sampai tahun terpilih. Keduanya
    // dikirim lewat field yang sama (monthlyTrend) karena bentuk datanya identik untuk front-end.
    monthlyTrend: (filters.trendAnchorDate && filters.trendMonths)
      ? buildMonthlyTrend_(allRowsUnfiltered, new Date(filters.trendAnchorDate), Number(filters.trendMonths))
      : ((filters.trendAnchorDate && filters.trendYears)
        ? buildYearlyTrend_(allRowsUnfiltered, new Date(filters.trendAnchorDate), Number(filters.trendYears))
        : null),
    filterOptions: filterOptions
  };
}

/** True kalau kolom Case (AV) bernilai "Internal". Dipakai agar kolom Barang Rusak di menu User Penyimpangan
 * hanya menghitung kasus Case Internal (kasus "Eksternal" atau kosong tidak ikut). */
function isCaseInternal_(r) {
  return (r.caseKat || '').toString().trim().toLowerCase() === 'internal';
}

/**
 * Data untuk menu "User Penyimpangan": breakdown qty per kategori per user (kolom V
 * NIK - kolom W Nama User digabung jadi "NIK - Nama"), plus total qty & jumlah kasus
 * per user, diurutkan menurun berdasarkan jumlah kasus (Z-A), lalu total qty.
 *
 * filters sama seperti getDashboardData(): { periode, anchorDate, rangeStart, rangeEnd,
 * internal, shipTo, kategori, area, search }. Mengikuti aturan yang sama: kalau
 * rangeStart & rangeEnd terisi, dipakai sebagai acuan periode; kalau tidak, pakai
 * periode/anchorDate biasa (bulan berjalan).
 */
function getUserPenyimpanganData(filters) {
  filters = filters || {};

  const rawRows = getRawRows_();
  let rows = applyInternalFilter_(rawRows, filters.internal);

  if (filters.shipTo) rows = rows.filter(function (r) { return r.shipTo === filters.shipTo; });
  if (filters.kategori) rows = rows.filter(function (r) { return r.kategori === filters.kategori; });
  if (filters.area) rows = rows.filter(function (r) { return r.area === filters.area; });
  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter(function (r) {
      return r.noTrans.toLowerCase().indexOf(q) > -1 ||
        r.site.toLowerCase().indexOf(q) > -1 ||
        r.shipTo.toLowerCase().indexOf(q) > -1 ||
        r.keterangan.toLowerCase().indexOf(q) > -1;
    });
  }

  const periode = filters.periode || 'bulanan';
  const anchor = filters.anchorDate ? new Date(filters.anchorDate) : new Date();
  const hasCustomRange = !!(filters.rangeStart && filters.rangeEnd);
  const range = hasCustomRange ? getCustomRange_(filters.rangeStart, filters.rangeEnd) : getPeriodRange_(periode, anchor);

  const currentRows = rows.filter(function (r) { return inRange_(r.tanggal, range.start, range.end); });

  // Kelompokkan per user: total qty, jumlah kasus, dan breakdown qty per kategori
  // (7 kategori tetap, sama seperti panel Summary LPPB, supaya konsisten). Baris yang
  // kategorinya di luar 7 kategori ini SENGAJA tidak dihitung ke Total Qty/Jumlah Kasus,
  // supaya angka totalnya selalu sama dengan penjumlahan kolom breakdown di tabel.
  const map = {};
  currentRows.forEach(function (r) {
    const upperKategori = r.kategori.toUpperCase();
    let matchedLabel = null;
    for (let i = 0; i < SUMMARY_LPPB_KATEGORI.length; i++) {
      if (SUMMARY_LPPB_KATEGORI[i].match === upperKategori) {
        matchedLabel = SUMMARY_LPPB_KATEGORI[i].label;
        break;
      }
    }
    if (!matchedLabel) return;
    // Barang Rusak hanya dihitung bila kolom Case (AV) = Internal; ikut mengurangi Total Qty & Jumlah Kasus user.
    if (r.kategori.toUpperCase() === 'BARANG RUSAK' && !isCaseInternal_(r)) return;

    const key = r.userLabel || 'Tanpa user';
    if (!map[key]) {
      const kategoriInit = {};
      const kasusInit = {};
      SUMMARY_LPPB_KATEGORI.forEach(function (c) { kategoriInit[c.label] = 0; kasusInit[c.label] = 0; });
      map[key] = { user: key, totalQty: 0, totalKasus: 0, kategori: kategoriInit, kasusKategori: kasusInit };
    }
    map[key].totalQty += r.qty;
    map[key].totalKasus += 1;
    map[key].kategori[matchedLabel] += r.qty;
    map[key].kasusKategori[matchedLabel] += 1; // jumlah kasus per kategori, dipakai untuk intensitas warna heatmap
  });

  const users = Object.keys(map)
    .map(function (k) { return map[k]; })
    .sort(function (a, b) {
      // Urutan utama: Jumlah Kasus tertinggi. Kalau Jumlah Kasus-nya SAMA, pemenangnya yang
      // Total Qty-nya lebih banyak (bukan sekadar urutan kemunculan di data mentah).
      if (b.totalKasus !== a.totalKasus) return b.totalKasus - a.totalKasus;
      return b.totalQty - a.totalQty;
    });

  return {
    periodeLabel: hasCustomRange ? formatRangeLabel_(filters.rangeStart, filters.rangeEnd) : formatPeriodLabel_(periode, range),
    kategoriList: SUMMARY_LPPB_KATEGORI.map(function (c) { return c.label; }),
    users: users
  };
}

/**
 * Detail baris DATA LPPB untuk kombinasi User + Kategori tertentu, dipakai popup saat
 * sel qty di tabel "Breakdown Kategori per User" (menu User Penyimpangan) diklik -
 * meniru perilaku popup pada tabel "Day to Day LPPB".
 * filters: { user: 'NIK - Nama' (wajib), kategoriLabel: label kategori atau '' untuk
 *   semua kategori (dipakai saat kolom Total Qty / Jumlah Kasus yang diklik), periode,
 *   anchorDate, rangeStart, rangeEnd, internal, shipTo, kategori, area, search }
 */
function getUserKategoriDetailRows(filters) {
  filters = filters || {};
  if (!filters.user) return [];

  const rawRows = getRawRows_();
  let rows = applyInternalFilter_(rawRows, filters.internal);

  if (filters.shipTo) rows = rows.filter(function (r) { return r.shipTo === filters.shipTo; });
  if (filters.kategori) rows = rows.filter(function (r) { return r.kategori === filters.kategori; });
  if (filters.area) rows = rows.filter(function (r) { return r.area === filters.area; });
  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter(function (r) {
      return r.noTrans.toLowerCase().indexOf(q) > -1 ||
        r.site.toLowerCase().indexOf(q) > -1 ||
        r.shipTo.toLowerCase().indexOf(q) > -1 ||
        r.keterangan.toLowerCase().indexOf(q) > -1;
    });
  }

  const periode = filters.periode || 'bulanan';
  const anchor = filters.anchorDate ? new Date(filters.anchorDate) : new Date();
  const hasCustomRange = !!(filters.rangeStart && filters.rangeEnd);
  const range = hasCustomRange ? getCustomRange_(filters.rangeStart, filters.rangeEnd) : getPeriodRange_(periode, anchor);

  let matched = rows.filter(function (r) { return inRange_(r.tanggal, range.start, range.end); });
  matched = matched.filter(function (r) { return r.userLabel === filters.user; });
  // Sama dengan tabelnya: Barang Rusak hanya yang Case (AV) = Internal, supaya isi popup cocok dengan angka di sel.
  matched = matched.filter(function (r) { return r.kategori.toUpperCase() !== 'BARANG RUSAK' || isCaseInternal_(r); });

  if (filters.kategoriLabel) {
    const matchDef = SUMMARY_LPPB_KATEGORI.filter(function (c) { return c.label === filters.kategoriLabel; })[0];
    if (matchDef) {
      matched = matched.filter(function (r) { return r.kategori.toUpperCase() === matchDef.match; });
    }
  }

  const sorted = matched.slice().sort(function (a, b) {
    const ta = a.tanggal ? a.tanggal.getTime() : 0;
    const tb = b.tanggal ? b.tanggal.getTime() : 0;
    return tb - ta;
  });

  return sorted.map(formatDetailRow_);
}

// ===================== MENU "POIN USER PENYIMPANGAN" =====================
// Sumber data: tab "POIN USER" (baris 1 = judul kolom).
// DAFTAR NAMA USER diambil dari kolom P sampai U di tab ini (NIP 1/NAMA 1, NIP 2/NAMA 2, NIP 3/NAMA 3),
// BUKAN dari tab DATA LPPB. Satu kasus bisa menyebut sampai 3 orang; kasus & poinnya dihitung untuk tiap
// orang yang terisi. Kolom Poin dideteksi OTOMATIS dari judul kolom ("POIN"/"POINT"); kalau ingin dikunci
// manual, isi POIN_COL_USER.POIN dengan nomor kolomnya (0 = kolom A, 1 = B, dst; -1 = deteksi otomatis).
// Kolom lain (tanggal, no. trans, dst) memakai deteksi judul juga, dengan posisi cadangan di POIN_COL_FALLBACK.

const SHEET_NAME_POIN = 'POIN USER';
const POIN_COL_USER = { POIN: -1 };
// Pasangan [kolom NIP, kolom NAMA], 0-indexed: P=15, Q=16, R=17, S=18, T=19, U=20.
const POIN_USER_PAIRS = [[15, 16], [17, 18], [19, 20]];
// Dokumentasi foto di tab POIN USER: kolom "Foto 1".."Foto 9" = AB..AJ. AB = index 27 (0-indexed).
const POIN_FOTO_START_COL = 27;
const POIN_FOTO_COUNT = 9;
const POIN_COL_FALLBACK = {
  NO_TRANS: 0,   // A - NO TRANS
  DATE: 1,       // B - LPPB DATE
  SHIP_TO: 2,    // C - SHIP TO
  EXT_ORDER: 4,  // E - EXT ORDER
  ARTICLE: 5,    // F - Article
  DESC: 6,       // G - DESC
  DEPT: 7,       // H - DEPT
  QTY_LPPB: 12,  // M - QTY LPPB
  COUSED: 13,    // N - COUSED (kategori)
  REASON: 14,    // O - REASON
  SLA: 26        // AA - SLA (bernilai "NEW" untuk input baru)
};

function poinFindHeader_(headers, test) {
  for (let i = 0; i < headers.length; i++) { if (test(headers[i])) return i; }
  return -1;
}

/** Tentukan indeks semua kolom yang dipakai dari judul kolom baris 1 (atau override/cadangan). */
function resolvePoinCols_(headers) {
  function det(re, fallback) {
    const i = poinFindHeader_(headers, function (h) { return re.test(h); });
    return i > -1 ? i : fallback;
  }

  let poin = POIN_COL_USER.POIN;
  if (poin < 0) poin = poinFindHeader_(headers, function (h) { return /POIN|POINT/.test(h); });

  const shown = headers.map(function (h, i) { return h || '(kosong)'; }).join(' | ');
  if (poin < 0) {
    throw new Error('Kolom Poin tidak ditemukan di tab "' + SHEET_NAME_POIN + '". Judul kolom terbaca: ' + shown +
      '. Isi POIN_COL_USER.POIN di Code.gs dengan nomor kolomnya (0 = A).');
  }

  return {
    poin: poin,
    noTrans: det(/NO\.?\s*TRANS/, POIN_COL_FALLBACK.NO_TRANS),
    date: det(/DATE|TANGGAL/, POIN_COL_FALLBACK.DATE),
    shipTo: det(/SHIP\s*TO/, POIN_COL_FALLBACK.SHIP_TO),
    extOrder: det(/EXT\s*ORDER/, POIN_COL_FALLBACK.EXT_ORDER),
    article: det(/^ARTICLE$/, POIN_COL_FALLBACK.ARTICLE),
    desc: det(/^DESC/, POIN_COL_FALLBACK.DESC),
    dept: det(/^DEPT$/, POIN_COL_FALLBACK.DEPT),
    qtyLppb: det(/QTY\s*LPPB/, POIN_COL_FALLBACK.QTY_LPPB),
    coused: det(/COUSED/, POIN_COL_FALLBACK.COUSED),
    reason: det(/REASON/, POIN_COL_FALLBACK.REASON),
    sla: det(/^SLA$/, POIN_COL_FALLBACK.SLA)
  };
}

function poinCellDate_(v) {
  if (v instanceof Date) return v;
  if (v) {
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
}

function poinCellNumber_(v) {
  if (typeof v === 'number') return v;
  const n = Number((v || '').toString().replace(',', '.'));
  return isNaN(n) ? 0 : n;
}

/** Daftar URL foto yang terisi di kolom Foto 1..9 (AB..AJ) pada satu baris sheet POIN USER. */
function poinReadFotos_(r) {
  const out = [];
  for (let i = 0; i < POIN_FOTO_COUNT; i++) {
    const v = (r[POIN_FOTO_START_COL + i] || '').toString().trim();
    if (v) out.push(v);
  }
  return out;
}

/** Baca tab "POIN USER" jadi array objek. Baris yang benar-benar kosong dilewati. */
function readPoinRows_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME_POIN);
  if (!sheet) throw new Error('Tab "' + SHEET_NAME_POIN + '" tidak ditemukan. Periksa nama tab di SHEET_NAME_POIN.');
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];

  const headers = values[0].map(function (h) { return (h || '').toString().trim().toUpperCase(); });
  const c = resolvePoinCols_(headers);
  const txt = function (r, i) { return i > -1 ? (r[i] || '').toString().trim() : ''; };

  return values.slice(1).map(function (r, i) {
    // Nama user dari kolom P-U: tiap pasangan (NIP, Nama) jadi label "NIP - Nama"; pasangan kosong dilewati,
    // dan orang yang sama yang tertulis dua kali di satu baris hanya dihitung sekali.
    const users = [];
    POIN_USER_PAIRS.forEach(function (p) {
      const lbl = combineCols_(txt(r, p[0]), txt(r, p[1]), '');
      if (lbl && users.indexOf(lbl) === -1) users.push(lbl);
    });
    return {
      rowNum: i + 2,            // nomor baris asli di sheet POIN USER (untuk simpan foto)
      fotos: poinReadFotos_(r),
      hasUser: users.length > 0,
      users: users.length ? users : ['Tanpa user'],
      tanggal: poinCellDate_(r[c.date]),
      noTrans: txt(r, c.noTrans),
      shipTo: txt(r, c.shipTo),
      order: txt(r, c.extOrder),
      article: txt(r, c.article),
      desc: txt(r, c.desc),
      dept: txt(r, c.dept),
      qtyLppb: poinCellNumber_(r[c.qtyLppb]),
      coused: txt(r, c.coused),
      reason: txt(r, c.reason),
      poin: poinCellNumber_(r[c.poin]),
      // Kolom AA (SLA) bernilai "NEW" = input baru; dipakai untuk memberi penanda NEW di dashboard.
      isNew: /^NEW$/i.test(txt(r, c.sla))
    };
  }).filter(function (r) { return r.tanggal || r.noTrans || r.hasUser; });
}

// Menu Poin User hanya menampilkan data POIN_USER_MAX_MONTHS bulan terakhir (jendela bergulir):
// LPPB DATE yang lebih lama dari batas ini otomatis tidak tampil, di mana pun (podium, tabel, popup).
const POIN_USER_MAX_MONTHS = 3;

/** Batas awal jendela bergulir: hari ini mundur POIN_USER_MAX_MONTHS bulan (tanggal disesuaikan bila bulan itu lebih pendek). */
function poinCutoffDate_() {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth() - POIN_USER_MAX_MONTHS, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return new Date(target.getFullYear(), target.getMonth(), Math.min(now.getDate(), lastDay));
}

/** Baris POIN USER yang masih dalam jendela 3 bulan terakhir (baris tanpa tanggal tidak ditampilkan). */
function readPoinRecentRows_() {
  const cutoff = poinCutoffDate_();
  return readPoinRows_().filter(function (r) { return r.tanggal && r.tanggal >= cutoff; });
}

/**
 * Rentang periode menu Poin User. Bawaan: 3 bulan terakhir sampai hari ini (bergulir otomatis tiap hari).
 * Kalau user memilih rentang tanggal custom, awalnya tetap dibatasi tidak lebih lama dari 3 bulan terakhir.
 */
function poinRange_(filters) {
  const tz = Session.getScriptTimeZone();
  const fmt = function (d) { return Utilities.formatDate(d, tz, 'dd MMM yyyy'); };
  const cutoff = poinCutoffDate_();
  const hasCustom = !!(filters.rangeStart && filters.rangeEnd);

  if (!hasCustom) {
    const far = new Date(new Date().getFullYear() + 100, 0, 1); // tanpa batas atas
    return { start: cutoff, end: far, label: POIN_USER_MAX_MONTHS + ' bulan terakhir (' + fmt(cutoff) + ' - ' + fmt(new Date()) + ')' };
  }

  const range = getCustomRange_(filters.rangeStart, filters.rangeEnd);
  const lastDay = new Date(range.end); lastDay.setDate(lastDay.getDate() - 1);
  const clamped = range.start < cutoff;
  const start = clamped ? cutoff : range.start;
  return {
    start: start,
    end: range.end,
    label: fmt(start) + ' - ' + fmt(lastDay) + (clamped ? ' (dibatasi maks. ' + POIN_USER_MAX_MONTHS + ' bulan terakhir)' : '')
  };
}

/** Label kategori COUSED yang seragam (tidak membedakan huruf besar/kecil), "Tanpa kategori" kalau kosong. */
function poinCousedLabel_(raw, labelMap) {
  const t = (raw || '').toString().trim();
  if (!t) return 'Tanpa kategori';
  const key = t.toUpperCase();
  if (!labelMap[key]) labelMap[key] = t;
  return labelMap[key];
}

/**
 * Data menu "Poin User Penyimpangan": total poin & jumlah kasus per user, plus rincian poin per
 * nilai kolom COUSED. Diurutkan dari Total Poin tertinggi (lalu Jumlah Kasus).
 * Hanya menampilkan 3 bulan terakhir (bergulir otomatis; lihat poinRange_ & POIN_USER_MAX_MONTHS).
 * filters: { rangeStart, rangeEnd }. Dropdown Internal/External tidak berlaku (tab ini
 * tidak punya kolom tersebut).
 */
function getPoinUserData(filters) {
  filters = filters || {};
  const all = readPoinRecentRows_(); // hanya data dalam jendela 3 bulan terakhir
  const range = poinRange_(filters);
  const labelMap = {};

  // Daftar kolom kategori diambil dari SEMUA baris (urut: paling sering muncul dulu) supaya kolom stabil antar periode.
  const freq = {};
  all.forEach(function (r) {
    const lbl = poinCousedLabel_(r.coused, labelMap);
    freq[lbl] = (freq[lbl] || 0) + 1;
  });
  const kategoriList = Object.keys(freq).sort(function (a, b) { return freq[b] - freq[a] || a.localeCompare(b); });

  const map = {};
  all.filter(function (r) { return inRange_(r.tanggal, range.start, range.end); }).forEach(function (r) {
    const lbl = poinCousedLabel_(r.coused, labelMap);
    // Satu kasus dihitung untuk SETIAP orang yang tertulis di kolom P-U (poin penuh & 1 kasus per orang).
    r.users.forEach(function (u) {
      if (!map[u]) {
        const init = {};
        kategoriList.forEach(function (k) { init[k] = 0; });
        map[u] = { user: u, totalPoin: 0, totalKasus: 0, kategori: init, newCount: 0 };
      }
      map[u].totalPoin += r.poin;
      map[u].totalKasus += 1;
      map[u].kategori[lbl] += r.poin;
      if (r.isNew) map[u].newCount += 1; // jumlah input baru (AA = NEW) milik user ini pada periode tampil
    });
  });

  const users = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) {
    if (b.totalPoin !== a.totalPoin) return b.totalPoin - a.totalPoin;
    return b.totalKasus - a.totalKasus;
  });

  return { periodeLabel: range.label, kategoriList: kategoriList, users: users };
}

/** Detail baris POIN USER untuk popup: filters { user, kategoriLabel ('' = semua), rangeStart, rangeEnd, anchorDate }. */
function getPoinUserDetailRows(filters) {
  filters = filters || {};
  if (!filters.user) return [];
  const all = readPoinRecentRows_(); // hanya data dalam jendela 3 bulan terakhir
  const range = poinRange_(filters);
  const labelMap = {};
  all.forEach(function (r) { poinCousedLabel_(r.coused, labelMap); });

  const tz = Session.getScriptTimeZone();
  const matched = all.filter(function (r) {
    if (r.users.indexOf(filters.user) === -1) return false;
    if (!inRange_(r.tanggal, range.start, range.end)) return false;
    return !filters.kategoriLabel || poinCousedLabel_(r.coused, labelMap) === filters.kategoriLabel;
  });
  matched.sort(function (a, b) {
    return (b.tanggal ? b.tanggal.getTime() : 0) - (a.tanggal ? a.tanggal.getTime() : 0);
  });

  return matched.map(function (r) {
    return {
      tanggal: r.tanggal ? Utilities.formatDate(r.tanggal, tz, 'dd/MM/yy') : '-',
      noTrans: r.noTrans, order: r.order, shipTo: r.shipTo, article: r.article, desc: r.desc, dept: r.dept,
      coused: poinCousedLabel_(r.coused, labelMap), kategori: poinCousedLabel_(r.coused, labelMap),
      qtyLppb: r.qtyLppb, poin: r.poin, reason: r.reason, rowNum: r.rowNum, fotos: r.fotos, isNew: r.isNew
    };
  });
}

/**
 * Simpan dokumentasi foto untuk satu baris di tab "POIN USER" (kolom Foto 1..9 = AB..AJ).
 * Dipanggil dari tombol "Simpan Dokumentasi Foto" di popup menu Poin User Penyimpangan.
 * payload: { rowNum, noTrans, order, article, urls: [string], files: [{name, mime, base64}] }
 * Sama seperti saveFotoDokumentasi(): dikunci, baris diverifikasi (No. trans, Order, Article harus
 * masih sama supaya tidak salah tulis kalau baris bergeser), foto lama dipertahankan, foto baru
 * ditambahkan berurutan, maksimal POIN_FOTO_COUNT foto.
 */
function saveFotoPoin(payload) {
  payload = payload || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME_POIN);
    if (!sheet) throw new Error('Tab "' + SHEET_NAME_POIN + '" tidak ditemukan.');

    const rowNum = Number(payload.rowNum);
    if (!rowNum || rowNum < 2 || rowNum > sheet.getLastRow()) throw new Error('Nomor baris tidak valid.');

    const width = Math.max(sheet.getLastColumn(), POIN_FOTO_START_COL + POIN_FOTO_COUNT);
    const headers = sheet.getRange(1, 1, 1, width).getValues()[0].map(function (h) { return (h || '').toString().trim().toUpperCase(); });
    const c = resolvePoinCols_(headers);
    const rowVals = sheet.getRange(rowNum, 1, 1, width).getValues()[0];
    const txt = function (i) { return (rowVals[i] || '').toString().trim(); };

    if (txt(c.noTrans) !== (payload.noTrans || '') || txt(c.extOrder) !== (payload.order || '') || txt(c.article) !== (payload.article || '')) {
      throw new Error('Data di sheet sudah berubah/bergeser. Muat ulang dashboard lalu coba lagi.');
    }

    const existing = poinReadFotos_(rowVals);
    const newUrls = (payload.urls || [])
      .map(function (u) { return (u || '').toString().trim(); })
      .filter(function (u) { return /^https?:\/\//i.test(u); });

    const incoming = newUrls.length + (payload.files || []).length;
    if (!incoming) throw new Error('Belum ada foto baru untuk disimpan.');
    if (existing.length + incoming > POIN_FOTO_COUNT) {
      throw new Error('Maksimal ' + POIN_FOTO_COUNT + ' foto per baris (sudah ada ' + existing.length + ').');
    }

    const namePrefix = (txt(c.noTrans) || 'POIN_ROW' + rowNum).replace(/[^\w\-]+/g, '_');
    const driveUrls = [];
    (payload.files || []).forEach(function (f, i) {
      const blob = Utilities.newBlob(
        Utilities.base64Decode(f.base64),
        f.mime || 'image/jpeg',
        namePrefix + '_' + Date.now() + '_' + (i + 1) + '.jpg'
      );
      const file = getFotoFolder_().createFile(blob);
      try {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (e) {
        // kebijakan Workspace bisa melarang berbagi publik; link tetap disimpan
      }
      driveUrls.push('https://drive.google.com/file/d/' + file.getId() + '/view');
    });

    const all = existing.concat(newUrls, driveUrls);
    const padded = all.concat(new Array(POIN_FOTO_COUNT - all.length).fill(''));
    sheet.getRange(rowNum, POIN_FOTO_START_COL + 1, 1, POIN_FOTO_COUNT).setValues([padded]);

    return { ok: true, fotos: all };
  } finally {
    lock.releaseLock();
  }
}

// ===================== MENU "DATA DC" =====================
// Daftar DC tujuan (unik per "Name Store" kolom AK) dari DATA LPPB, dengan Region (AN) dan Pengiriman (AS),
// ditambah jumlah kasus & qty penyimpangan per DC. Filter bawaan: Area = LK, DO/PO = DO (opsional diganti user).

function dcName_(r) { return r.storeName || r.site || 'Tanpa nama'; }

/** Normalisasi isi kolom Pengiriman jadi 'Transit' / 'Tidak Transit' (atau teks aslinya / 'Tanpa data'). */
function normalizePengiriman_(p) {
  const raw = (p || '').toString().trim();
  const t = raw.toUpperCase();
  if (!t) return 'Tanpa data';
  if (t.indexOf('TIDAK') > -1) return 'Tidak Transit';
  if (t.indexOf('TRANSIT') > -1) return 'Transit';
  return raw;
}

/** Kunci dengan hitungan terbanyak dari objek {kunci: jumlah}. */
function topKey_(counts) {
  let best = '', bestN = -1;
  Object.keys(counts).forEach(function (k) { if (counts[k] > bestN) { best = k; bestN = counts[k]; } });
  return best;
}

/** Filter Area (LK/DK/kosong=semua) dan DO/PO (DO/PO/kosong=semua). */
function filterDcRows_(rows, f) {
  let out = rows;
  if (f.area === 'LK') out = out.filter(function (r) { return isLuarKota_(r.area); });
  else if (f.area === 'DK') out = out.filter(function (r) { return isDalamKota_(r.area); });
  if (f.doPo) out = out.filter(function (r) { return r.doPo.toUpperCase() === f.doPo; });
  return out;
}

/** Periode untuk menghitung kasus & qty per DC: 'bulan' (bulan berjalan), 'tahun', atau 'semua'. */
function getDcPeriod_(periode) {
  const now = new Date();
  if (periode === 'semua') return { start: null, end: null, label: 'Semua periode' };
  if (periode === 'tahun') {
    return { start: new Date(now.getFullYear(), 0, 1), end: new Date(now.getFullYear() + 1, 0, 1), label: String(now.getFullYear()) };
  }
  return {
    start: new Date(now.getFullYear(), now.getMonth(), 1),
    end: new Date(now.getFullYear(), now.getMonth() + 1, 1),
    label: BULAN_PANJANG[now.getMonth()] + ' ' + now.getFullYear()
  };
}

function inDcPeriod_(r, p) { return !p.start || inRange_(r.tanggal, p.start, p.end); }

/**
 * Data menu Data DC. filters: { area, doPo, periode, internal, forceRefresh }.
 * Daftar DC memuat SEMUA DC yang cocok dengan Area/DO-PO (tanpa memandang periode); kasus & qty
 * dihitung hanya pada periode terpilih, jadi DC tanpa kasus pada periode itu tampil dengan angka 0.
 * Filter Region/Pengiriman/pencarian dikerjakan di front-end.
 */
function getDataDcData(filters) {
  filters = filters || {};
  if (filters.forceRefresh) clearDashboardCache_();

  const rows = filterDcRows_(applyInternalFilter_(getRawRows_(), filters.internal), filters);
  const period = getDcPeriod_(filters.periode);

  const map = {};
  rows.forEach(function (r) {
    const name = dcName_(r);
    if (!map[name]) map[name] = { name: name, site: r.site, regionCount: {}, pengCount: {}, kasus: 0, qty: 0 };
    const m = map[name];
    const reg = r.region || 'Tanpa region';
    const peng = normalizePengiriman_(r.pengiriman);
    m.regionCount[reg] = (m.regionCount[reg] || 0) + 1;
    m.pengCount[peng] = (m.pengCount[peng] || 0) + 1;
    if (inDcPeriod_(r, period)) {
      m.kasus += 1;
      m.qty += r.qty;
    }
  });

  const dcs = Object.keys(map).map(function (k) {
    const m = map[k];
    return { name: m.name, site: m.site, region: topKey_(m.regionCount), pengiriman: topKey_(m.pengCount), kasus: m.kasus, qty: m.qty };
  }).sort(function (a, b) {
    if (b.qty !== a.qty) return b.qty - a.qty;
    return a.name.localeCompare(b.name);
  });

  return { periodeLabel: period.label, dcs: dcs };
}

/** Detail kasus satu DC (popup saat angka Kasus diklik). filters: { dcName, area, doPo, periode, internal }. */
function getDcDetailRows(filters) {
  filters = filters || {};
  if (!filters.dcName) return [];
  const rows = filterDcRows_(applyInternalFilter_(getRawRows_(), filters.internal), filters);
  const period = getDcPeriod_(filters.periode);

  const matched = rows.filter(function (r) { return dcName_(r) === filters.dcName && inDcPeriod_(r, period); });
  matched.sort(function (a, b) {
    const ta = a.tanggal ? a.tanggal.getTime() : 0;
    const tb = b.tanggal ? b.tanggal.getTime() : 0;
    return tb - ta;
  });
  return matched.map(formatDetailRow_);
}

// ===================== DOKUMENTASI FOTO: SIMPAN KE SHEET =====================

/** Ambil folder Drive untuk foto dokumentasi; dibuat otomatis kalau belum ada. */
function getFotoFolder_() {
  const it = DriveApp.getFoldersByName(FOTO_FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(FOTO_FOLDER_NAME);
}

/**
 * Dipanggil dari tombol "Simpan Dokumentasi Foto" di front-end.
 * payload: { rowNum, noTrans, article, urls: [string], files: [{name, mime, base64}] }
 *
 * Alur:
 * 1. Kunci script supaya dua user yang menyimpan bersamaan tidak saling menimpa.
 * 2. Verifikasi baris tujuan masih transaksi yang sama (No. trans + Article), karena
 *    nomor baris bisa bergeser kalau sheet diurutkan/disisipi baris.
 * 3. File upload disimpan ke folder Drive, URL paste dipakai apa adanya.
 * 4. Foto lama dipertahankan, foto baru ditambahkan berurutan ke FOTO 1..8 (BA..BH).
 */
function saveFotoDokumentasi(payload) {
  payload = payload || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    if (!sheet) throw new Error('Tab "' + SHEET_NAME + '" tidak ditemukan.');

    const rowNum = Number(payload.rowNum);
    if (!rowNum || rowNum < 2 || rowNum > sheet.getLastRow()) throw new Error('Nomor baris tidak valid.');

    const width = FOTO_START_COL + FOTO_COUNT;
    const rowVals = sheet.getRange(rowNum, 1, 1, width).getValues()[0];

    // Pengaman: pastikan baris di sheet masih transaksi yang sama (baris bisa bergeser).
    const curTrans = (rowVals[COL.NO_TRANS] || '').toString().trim();
    const curArticle = (rowVals[COL.ARTICLE] || '').toString().trim();
    if (curTrans !== (payload.noTrans || '') || curArticle !== (payload.article || '')) {
      throw new Error('Data di sheet sudah berubah/bergeser. Muat ulang dashboard lalu coba lagi.');
    }

    const existing = readFotos_(rowVals);
    const newUrls = (payload.urls || [])
      .map(function (u) { return (u || '').toString().trim(); })
      .filter(function (u) { return /^https?:\/\//i.test(u); });

    const incomingCount = newUrls.length + (payload.files || []).length;
    if (!incomingCount) throw new Error('Belum ada foto baru untuk disimpan.');
    if (existing.length + incomingCount > FOTO_COUNT) {
      throw new Error('Maksimal ' + FOTO_COUNT + ' foto per transaksi (sudah ada ' + existing.length + ').');
    }

    const driveUrls = [];
    (payload.files || []).forEach(function (f, i) {
      const blob = Utilities.newBlob(
        Utilities.base64Decode(f.base64),
        f.mime || 'image/jpeg',
        curTrans.replace(/[^\w\-]+/g, '_') + '_' + Date.now() + '_' + (i + 1) + '.jpg'
      );
      const file = getFotoFolder_().createFile(blob);
      try {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (e) {
        // kebijakan Workspace bisa melarang berbagi publik; link tetap disimpan
      }
      driveUrls.push('https://drive.google.com/file/d/' + file.getId() + '/view');
    });

    const all = existing.concat(newUrls, driveUrls);
    const padded = all.concat(new Array(FOTO_COUNT - all.length).fill(''));
    sheet.getRange(rowNum, FOTO_START_COL + 1, 1, FOTO_COUNT).setValues([padded]);

    clearDashboardCache_(); // supaya tabel langsung menampilkan data terbaru
    return { ok: true, fotos: all };
  } finally {
    lock.releaseLock();
  }
}
