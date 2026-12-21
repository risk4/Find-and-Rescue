# Perbaikan visual kendaraan – roda, track, dan pivot turet

## Perubahan
- GLB yang menggabungkan roda/track menjadi mesh statis tidak lagi membuat running gear prosedural ikut disembunyikan.
- Roda prosedural tetap terlihat dan berputar berdasarkan odometer kendaraan; track prosedural tetap bergerak mengikuti odometer sisi kiri/kanan.
- Jika GLB memiliki node roda yang dapat dikenali dari namanya, node tersebut menerima animasi putaran visual.
- Pencarian pivot turet diperluas ke model yang memiliki node bernama turret/tower/turm, termasuk Bradley dan BMP-3.
- Pivot yang ditemukan melakukan gerakan sapuan visual ringan di sekitar posisi netral. Gerakan ini tidak diarahkan ke koordinat ancaman dan tidak mengendalikan sistem senjata.

## Batasan
- Turet pada GLB yang tidak menyediakan node pivot terpisah (contohnya model dengan seluruh kendaraan digabung menjadi mesh) belum dapat diputar dengan benar tanpa mengedit rig/model 3D sumber.
- Pengarahan senjata ke sasaran tidak diimplementasikan. Perubahan ini hanya menyentuh animasi visual kendaraan.
- Pengujian browser dengan semua aset GLB dan perangkat nyata tetap disarankan sebelum deployment.

## Verifikasi
- `node --experimental-strip-types --test test/*.test.mjs`: 155 tes lulus.
- `node node_modules/typescript/bin/tsc --noEmit`: lulus.
- `node node_modules/vite/bin/vite.js build`: lulus.
