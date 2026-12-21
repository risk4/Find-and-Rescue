# Storm Passage V2 — Perbaikan Fondasi

## Perubahan yang diterapkan

1. Memperbaiki tipe `AnnouncementRegion.textContent` di `src/rescue/live-region.ts` menjadi `string | null`, sesuai dengan tipe DOM `HTMLElement.textContent`.
2. Memulihkan folder aset sumber `model/` pada root proyek dari model GLB yang tersedia di `dist/model/`. Folder ini dibutuhkan oleh plugin `publish-root` di `vite.config.ts` saat build.
3. Mempertahankan engine, sistem gameplay, shader, struktur modul, dan fitur yang sudah ada. Tidak ada migrasi engine atau penggantian sistem gameplay.

## Verifikasi

- `npm run build`: berhasil.
- Build kedua berturut-turut: berhasil (memeriksa idempotensi build).
- `npm test`: 151 lulus, 0 gagal.
- Vite memproses 103 modul.

## Menjalankan di lingkungan pengembangan

Memerlukan Node.js yang kompatibel dengan proyek dan npm.

```bash
npm ci
npm test
npm run build
```

## Deployment statis

Hasil produksi berada di folder `dist/`. Arahkan document root Nginx ke folder `dist` setelah proses build berhasil. Jangan publikasikan `src/`, `test/`, `node_modules/`, `.git/`, atau file konfigurasi proyek ke document root.

Pastikan folder `dist/model/` ikut disalin bersama `dist/index.html`.

## Catatan

- Arsip ini tidak menyertakan `node_modules/`; jalankan `npm ci` pada mesin build.
- Arsip ini tidak mengubah server VPS atau deployment produksi secara langsung.
- Pengujian otomatis tidak menggantikan uji visual dan uji performa pada perangkat desktop serta ponsel fisik.

## Tahap 2 — profil kualitas rendering lintas perangkat

Perubahan berikutnya memisahkan kebijakan kualitas rendering ke `src/render/quality.ts` agar mudah diuji dan disetel tanpa mengubah logika simulasi:

- Perangkat pointer sentuh memakai batas pixel ratio 1,25, anggaran 1,31 juta piksel, tanpa MSAA pada render target utama, dan anisotropy tekstur maksimal 2.
- Desktop memakai batas pixel ratio 1,75, anggaran 2,53 juta piksel, MSAA maksimal 2 sampel, dan anisotropy tekstur maksimal 4.
- Ukuran render dihitung dari ukuran viewport, device pixel ratio, dan anggaran piksel; ukuran minimum tetap 1×1.
- Jumlah MSAA juga dibatasi oleh kemampuan maksimum GPU yang dilaporkan Three.js.
- Batas anisotropy tekstur mengikuti kemampuan perangkat, bukan mengasumsikan GPU mendukung nilai tertentu.

Verifikasi Tahap 2:

- `npm test`: 155 lulus, 0 gagal (termasuk 4 tes profil kualitas baru).
- `npm run build`: berhasil; TypeScript bersih dan Vite membangun 104 modul.

Catatan: ini adalah tahap optimasi rendering yang terukur, bukan klaim bahwa `src/main.ts` sudah selesai dipecah seluruhnya. Pemisahan lifecycle aplikasi dan sistem frame loop tetap menjadi pekerjaan lanjutan, dan perlu pemeriksaan visual pada perangkat desktop serta ponsel nyata sebelum profil kualitas dianggap final.

## Tahap 3 — visualisasi satwa hutan

- Mengganti siluet serigala, beruang, dan harimau dari susunan balok menjadi bentuk elipsoid/sferis yang lebih organik.
- Memperhalus bentuk kaki dan menambah detail anatomi sederhana seperti telinga, moncong, hidung, ekor, dan corak harimau.
- Mempertahankan identitas material, ukuran umum, animasi langkah, orientasi, serta sistem simulasi dan hitbox yang sudah ada.
- Verifikasi: `npm run build` berhasil dan seluruh 155 tes lulus.
- Catatan: hasil visual akhir tetap perlu diperiksa di browser pada jarak kamera dekat dan jauh; screenshot pengguna menjadi acuan masalah awal.
