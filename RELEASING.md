# Panduan Rilis Maera

Publish wajib berurutan `core` -> `ui` -> `router` -> `cli` karena dependensi antar paket. Root `package.json` bersifat `private` sehingga tidak boleh dipublish.

## Prasyarat

- PR rilis sudah merge dan `main` hijau.
- Working tree bersih (`git status --short`).
- Login npm dengan akun owner: jalankan `npm whoami`, lalu `npm owner ls @maera-js/core`.
- Kode OTP 2FA siap.

## 1. Gerbang Verifikasi

```powershell
npm run build
npm test
npm run typecheck
npm run check:example
npm run check:versions
```

## 2. Publish Berurutan

```powershell
npm publish -w @maera-js/core
npm publish -w @maera-js/ui
npm publish -w @maera-js/router
npm publish -w @maera-js/cli
```

Tambahkan `--otp=<kode>` bila diminta. Verifikasi setiap paket dengan `npm view @maera-js/<pkg> version`.

## 3. Tag dan GitHub Release

```powershell
git tag -a vX.Y.Z -m "Release vX.Y.Z"
git push origin vX.Y.Z
gh release create vX.Y.Z --title "vX.Y.Z" --notes-file .tmp-release-notes.md
```

Hapus `.tmp-release-notes.md` setelahnya.

## 4. Smoke Test

```powershell
npx --yes @maera-js/cli@X.Y.Z init
npx --yes @maera-js/cli@X.Y.Z build
```

Jalankan di folder sementara kosong, pastikan `public/index.html` terbentuk, lalu hapus folder.

## 5. Penutupan

Komentari issue rilis dengan versi dan tautan release, lalu tutup.

## 6. Jika Gagal

Berhenti; jangan unpublish. Deprecate versi yang rusak dan rilis patch berikutnya. Jangan tutup issue rilis.

## Catatan Versi

Penambahan widget masuk seri `0.6.x` dengan entri changelog baru per rilis. Bagian `## [0.6.0]` tidak diubah lagi.
