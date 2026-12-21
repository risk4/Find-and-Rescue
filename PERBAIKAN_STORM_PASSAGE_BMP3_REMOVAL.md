# Storm Passage — Penghapusan Model BMP-3

## Perubahan
- Menghapus aset `model/bmp-3.glb` dari proyek dan hasil distribusi.
- Menghapus BMP-3 dari daftar pilihan kendaraan hutan pada antarmuka.
- Menghapus tipe, spesifikasi simulasi, konfigurasi senjata, dan model fallback BMP-3.
- Menghapus referensi BMP-3 dari teks bantuan dan ringkasan HUD.
- Parameter URL atau penyimpanan lama `vehicle=bmp3` kini dianggap tidak valid dan otomatis kembali ke Ford F-150.
- Kendaraan F-150, Humvee, Lynx KF41, dan M2 Bradley tetap tersedia.

## Dampak ukuran
Aset GLB BMP-3 tidak lagi disalin ke `dist/model`. Ukuran unduhan aset berkurang sebesar ukuran file model tersebut (sekitar 15 MB pada arsip sebelumnya). Pengurangan ukuran total distribusi dapat berbeda karena ZIP dan HTML memiliki kompresi masing-masing.

## Verifikasi
- `npm test`: 155 tes lulus, 0 gagal.
- `npm run build`: TypeScript dan Vite berhasil.
- `model/` dan `dist/model/` tidak lagi memuat `bmp-3.glb`.
- Referensi `bmp3` yang tersisa hanya pada tes kompatibilitas untuk memastikan URL lama ditolak.

## Deployment
Uji ZIP ini di staging terlebih dahulu. Untuk hosting statis, deploy isi folder `dist/`. Backup versi produksi sebelum mengganti berkas. Server produksi tidak diubah oleh proses ini.
