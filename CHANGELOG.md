# Changelog

Semua perubahan penting pada proyek ini didokumentasikan di file ini.

Format mengikuti [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/) dan
proyek ini memakai [Semantic Versioning](https://semver.org/lang/id/).

## [Unreleased]

### Added
- Widget `chart` mendukung 1–2 seri lewat blok `series` (label opsional), sumbu waktu X dan sumbu nilai Y berlabel, legend/nilai interaktif untuk menyembunyikan seri, tooltip hover, dan area gradasi per seri.
- Properti `y_label` dan `decimals` pada widget `chart`.
- Widget `table` dengan kolom eksplisit (`columns`), `limit`, dan `empty`; default `cols: 6`, `rows: 3`, tanpa dukungan `state`/`steps`.
- Source `mock` mendukung `mode: static` dengan payload inline `data` (dipublikasikan sekali), selain mode `random` yang sudah ada.

### Removed
- Widget `gauge`, `status`, `text`, `switch`, dan `slider` dihapus dari `@maera-js/core` dan `@maera-js/ui`. Hanya `stat` dan `chart` yang tersisa; file `.maera` lama yang memakai tipe tersebut akan dilaporkan sebagai `UNKNOWN_WIDGET`.
- Helper `ratio` dan `toBool` dihapus dari ekspor publik `@maera-js/ui`.

### Changed
- Kondisi `state:`/`steps:` kini hanya berlaku pada `stat` dan `chart`.
- Jalur tulis `Store` (`store.write`, `write_url`, `write_topic`) tetap tersedia di `@maera-js/core`, tetapi tidak lagi punya widget kontrol bawaan di `@maera-js/ui`.
- Default `chart` menjadi `cols: 6`, `rows: 3`; ukuran di bawah minimum diberi warning dan di-clamp ke 6×3.
- Domain sumbu Y chart mengikuti `min`/`max` widget bila keduanya diisi, selain itu rentang seluruh data; tick dibulatkan ke kelipatan 5 dan jumlah tick X menyesuaikan lebar plot.
- Tinggi kartu `table` mengikuti `rows`, sehingga isi yang panjang di-scroll di dalam kartu dengan scrollbar tipis bertema; ditambah hover baris dan pembungkusan teks sel panjang.

## [0.6.0] - 2026-12-12

### Changed
- Rilis lockstep: versi `@maera-js/core`, `@maera-js/ui`, `@maera-js/router`, dan `@maera-js/cli` diselaraskan ke `0.6.0`, termasuk rentang dependensi internal pada monorepo.

### Added
- Skrip `npm run check:versions` untuk memverifikasi konsistensi versi paket, dependensi internal, dan entri `CHANGELOG.md` sebelum rilis.

### Docs
- Sinkronisasi referensi versi di `README.md` dan `docs/syntax.md`, pencantuman `@maera-js/router` pada `AGENTS.md`, serta catatan semantik `state` numerik ketika nilai sama dengan threshold.

## [0.5.2] - 2026-11-28

### Added
- Tambahkan `@maera-js/router` ke `dependencies` `@maera-js/cli` sehingga proyek eksternal dapat build dan dev tanpa perlu menginstal router secara manual.

## [0.5.1] - 2026-11-28

### Fixed
- Fix `exports` di `package.json` untuk resolusi `require.resolve` di luar monorepo
- Fix resolusi esbuild dan handling error di `maera build`/`maera dev` proyek eksternal
- Normalisasi path Windows (`\`) ke POSIX (`/`) pada `scanPages` untuk routing `pages/`
- Hilangkan duplikasi warning `MAERA_OUTSIDE_PAGES` saat startup `maera dev`

### Added
- Tambahkan `"./package.json": "./package.json"` pada blok `"exports"` untuk resolusi paket melalui `require`

## [0.5.0] - 2026-11-28

### Added

#### `@maera-js/core`

#### `@maera-js/ui`

#### `@maera-js/router`

#### `@maera-js/cli`

### Changed

### Breaking Changes

## [0.4.0] - 2026-11-28

### Added

#### `@maera-js/core`

- Layout grid 12 kolom tetap dengan properti `cols`/`rows` pada widget.
- Dukungan `bind`, `state`, dan `steps` secara universal, termasuk tipe
  nilai `string` dan `boolean`.
- Pemetaan key payload write REST secara otomatis.
- Diagnostic engine dengan Vite-style error overlay.

#### `@maera-js/ui`

- Layout horizontal `gauge` pada `rows: 1`.
- Renderer diagnostik Vite-style error overlay.

### Changed

- Grid layout beralih ke `cols`/`rows` tetap 12 kolom.

### Breaking Changes

- `app.columns` dihapus.
- `widget.span` dihapus.

## [0.3.0] - 2026-11-24

Rilis awal paket `@maera-js/core`, `@maera-js/ui`, dan `@maera-js/cli`.

### Added

#### `@maera-js/core`

- Compiler `*.maera` berbasis YAML dengan validasi skema, pelacakan nomor baris,
  dan penolakan kunci tidak dikenal pada `app`, `source`, dan `widget`.
- Reactive store pub-sub (`set`, `get`, `getBinding`, `history`, `historyOf`,
  `sub`, `subBinding`) beserta jalur tulis (`write`/`publish`) untuk kontrol
  interaktif.
- Data source `mock`, `rest`, `websocket`, dan `mqtt` over WebSocket, termasuk
  auto-reconnect dengan backoff dan penutupan koneksi yang bersih.
- Kondisi `state:` dan `steps:` untuk memetakan nilai numerik ke `text` dan
  `status` (`ok`, `info`, `warning`, `danger`), dengan `at` inklusif dan urutan
  langkah yang bebas.
- Generator JSON Schema untuk `*.maera` dari satu sumber kebenaran
  (`WIDGET_SPECS`, `STATUS_LEVELS`).

#### `@maera-js/ui`

- Renderer DOM/SVG tanpa framework dengan grid 12 kolom dan tema terang/gelap
  melalui variabel CSS `--m-*`.
- Widget `stat`, `gauge`, `text`, `status`, `chart`, `switch`, dan `slider`.
- Integrasi `state:`/`steps:` pada `stat`, `gauge`, dan `status`, termasuk
  pewarnaan kartu lewat `data-status`.
- Widget kontrol interaktif `switch` dan `slider` dengan indikator status
  "menunggu konfirmasi" dan penanganan kegagalan pengiriman.

#### `@maera-js/cli`

- Perintah `maera dev` dengan dev server, live reload, fallback port
  `3000`-`3009`, serta `HOST`/`PORT` yang dapat dikonfigurasi.
- Perintah `maera build` yang menghasilkan satu file HTML mandiri dan dapat
  dijalankan lewat `file://`.
- Perintah `maera schema` untuk menulis JSON Schema `*.maera`.
- Dukungan nama file `*.maera` bebas dan pembersihan resource saat `Ctrl+C`.

#### Tooling & CI

- Monorepo npm workspaces dengan urutan build `core` -> `ui` -> `cli`.
- Workflow GitHub Actions untuk Linux dan Windows pada Node.js 18, 20, dan 22
  yang menjalankan build, test, typecheck, dan pemeriksaan contoh.
- Highlighting YAML untuk `*.maera` di VS Code dan integrasi JSON Schema.

### Changed

- Skrip demo diganti dengan skrip `example` yang membangun
  `examples/index.maera` menjadi `dist/example.html`.
- `maera dev` tidak lagi menulis `examples/demo.bundle.js`.

### Breaking Changes (Pra-Rilis)

- Properti `status.threshold` di level widget **dihapus**. Gunakan
  `state.threshold` (atau `steps:`) sebagai gantinya. Konfigurasi lama yang
  masih memakai `status.threshold` akan ditolak oleh compiler.
- `state:` dan `steps:` tidak boleh dipakai bersamaan pada widget yang sama dan
  hanya didukung oleh `stat`, `gauge`, dan `status`.
