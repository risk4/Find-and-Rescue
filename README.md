# Storm Passage

[**Play in your browser**](https://storm-passage.pages.dev/) · [Play without lightning flashes](https://storm-passage.pages.dev/?lightning=off)

Pilot a small boat through a storm at sea in this 3D browser game. Watch for whales and drifting jellyfish beneath the waves. A flash of lightning might reveal the ruins far below.

## Preview

https://github.com/user-attachments/assets/34fef485-d919-4ff1-ad47-4452a3c3f353

[![A small boat crossing rough seas as lightning strikes in the distance](docs/storm-horizon.jpg)](https://storm-passage.pages.dev/)

## Controls

- **Desktop** — Use WASD or the arrow keys to steer and control speed. Drag to look around and scroll to zoom.
- **Mobile** — Use the left joystick to steer and control speed. Swipe to look around and slide along the right edge to zoom.
- **Misi penyelamatan** — Selamatkan 5 korban yang hanyut. Panel di atas layar menunjukkan jarak korban terdekat dengan panah kompas, jumlah korban selamat, dan kecepatan (kn). Perahu menjemput korban saat mendekat pelan (< ±17 kn, < 16 m). Helikopter menurunkan keranjang dengan **G** di dekat korban. Tooltip muncul kalau Anda menjauh dari rute, terlalu jauh, berhenti, atau terlalu cepat; tekan **H** atau tombol **?** untuk panel bantuan.
- **Rescue craft** — Open **Settings → Rescue craft** or press **T** to switch between the boat and the helicopter. The helicopter takes off from the boat's position and the boat returns where the helicopter leaves the sky.
- **Helicopter** — **W / S** set forward or reverse speed, **A / D** turn, **Shift** climbs, **C** descends and **G** lowers or raises the rescue winch. The skids always stay clear of the waves, and the rotor wash throws up spray when you fly low. On mobile, use the joystick plus the climb, descend and winch buttons next to the zoom slider.
- **Rare encounters** — Open **Settings → Rare encounters** in the top-left corner or press **E** to toggle whales, jellyfish, underwater ruins, and rogue waves together.
- **Senapan mesin** — Model tempur (RB-S III, MH-60R/CG, Apache, Ka-52) menembakkan meriam utama ke arah haluan selama **Q** ditahan, atau saat tombol **Tembak** ditahan di perangkat sentuh. Peluru meninggalkan jejak tracer, kilatan laras, cipratan air, dan suara tembakan. Setiap tembakan juga mengeluarkan selongsong kuning yang berputar dan tetap terlihat beberapa saat di dekat kendaraan. Saat tembak otomatis aktif, model tempur juga meluncurkan torpedo anti-kapal selam ke hiu, spinosaurus, dan belut raksasa. Model penyelamat (Rescue 45 dan helikopter Rescue) tetap tanpa senjata, torpedo, maupun amunisi sehingga fokus pada kecepatan dan memberi petunjuk cara memilih model tempur.
- **Hiu** — Hiu mengitari setiap korban dan dapat menyerang jika korban dibiarkan terlalu lama. Tembak hiu dari model tempur untuk menghentikan serangan, atau dekati korban agar hiu mundur. Korban yang diserang hiu akan ditandai hilang.
- **Pterosaurus** — Pterosaurus terbang berkeliling di atas area penyelamatan dengan tubuh ramping berlunas, layar kepala ke belakang, dan sayap membran lebar. Saat berbelok tubuhnya miring ke dalam tikungan, saat menukik sayapnya terlipat ke belakang dan kecepatannya bertambah, sedangkan saat mendaki kepakan sayap menguat dan kecepatannya berkurang. Pterosaurus menukik ke korban, perahu, atau helikopter yang sedang dipakai; yang sedang menukik atau menyerang dapat ditembak otomatis oleh model tempur, dan jika mencapai korban, korban ditandai hilang.
- **Spinosaurus** — Spinosaurus berenang rendah di permukaan: punggung, layar tinggi, leher, dan kepala menembus air sementara perut, kaki, dan sebagian ekor terendam. Tubuhnya naik-turun mengikuti gelombang dan ekor mendayung saat menuju korban atau mengejar perahu. Saat mulai menyerbu, model tempur menembaknya secara otomatis. Serangan ke korban membuat korban hilang; serangan ke perahu memperlambat perahu sesaat.
- **Ringkasan & main lagi** — Setelah kelima korban selesai diselamatkan atau hilang dan kendaraan tiba kembali di pangkalan, panel ringkasan menampilkan jumlah korban selamat, korban hilang, waktu misi, dan ancaman yang dihentikan. Pilih **Lanjutkan** (atau **Esc**) untuk tetap di laut, atau **Main lagi** untuk memulai misi baru dari pangkalan dengan korban dan ancaman yang baru.

## Run locally

Use Node.js 24 and a browser that supports WebGL 2.

```sh
npm ci
npm run dev
```

Use `npm test` to run the test suite. For offline play, run `npm run build` and open `dist/index.html` in your browser.

## License

Released under the [MIT License](LICENSE).

## Kembali ke pangkalan & tembak otomatis

- Setelah semua korban selesai (selamat/hilang), kendaraan otomatis kembali ke pangkalan (cincin dengan mercusuar). HUD menampilkan "Pangkalan" lalu "TIBA". Menggerakkan kendali mengambil alih selama 4 detik. Saat tiba, panel **Ringkasan misi** muncul dengan pilihan **Lanjutkan** dan **Main lagi**; memulai ulang menyiapkan korban, hiu, pterosaurus, dan spinosaurus baru di pangkalan tanpa mengubah setelan cuaca, kendaraan, atau tembak otomatis.
- Setelan **Tembak otomatis** (tombol `V`, default aktif, `?autofire=off` untuk mematikan): model tempur membidik dan menembak hiu, pterosaurus, serta spinosaurus yang sedang mengancam dengan senapan mesin (kompensasi gerak dan gravitasi dalam sudut ±120° dari haluan), dan meluncurkan torpedo anti-kapal selam ke sasaran bawah laut. Tembakan manual tetap lewat `Q` / tombol Tembak. Model penyelamat tidak memiliki senjata maupun torpedo.
