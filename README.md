# Log Digital Air & Penjadwalan Penyiraman KWT — Desa Sindangjawa

Aplikasi web ringan (HTML, CSS, Vanilla JS tanpa build step) untuk memantau kondisi air kebun, jadwal piket penyiraman pagi/sore, dan rekap bulanan **KWT Desa Sindangjawa, Kec. Dukupuntang, Kab. Cirebon**.

## Fitur Utama
* **Papan Piket Hari Ini:** otomatis menampilkan giliran **Pagi** dan **Sore**, daftar bedeng sasaran, status siram, serta tombol cepat untuk mengisi form sesuai jadwal hari itu.
* **Catat Penyiraman Kebun:** pilih petugas, bedeng/tanaman yang disiram, status air (**Lancar / Terbatas / Kering**), durasi & estimasi liter dengan chip isi cepat, serta catatan singkat.
* **Jadwal Piket Mingguan:** atur giliran Senin–Minggu, kelola anggota KWT & bedeng tanaman, dan cetak jadwal tempel untuk pos kebun.
* **Rekap Air & Ekspor:** filter bulan, kondisi air, dan bedeng; pita proporsi kondisi air; rekap per bedeng; ekspor **CSV** (UTF-8 BOM, aman Excel), backup JSON, dan cetak laporan resmi KWT.
* **Mode Hybrid Database:** langsung berjalan dengan `localStorage` + data contoh; siap disinkronkan ke **Google Sheets** melalui `apps-script/Code.gs`.

## Cara Pakai & Uji Lokal
* Buka langsung `index.html` di browser (HP atau laptop).
* Jalankan self-check logika jadwal & rekap:
  ```bash
  node tests/logic.test.js
  ```

Panduan serah terima dan koneksi Google Sheets tersedia di [`PANDUAN-SETUP.md`](PANDUAN-SETUP.md).
