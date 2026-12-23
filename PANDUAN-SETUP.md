# Panduan Setup & Serah Terima — Log Digital Air KWT Sindangjawa

Aplikasi **Log Digital Air & Penjadwalan Penyiraman KWT** (Desa Sindangjawa, Kec. Dukupuntang, Kab. Cirebon) dibuat tanpa instalasi rumit: cukup buka file `index.html` atau host gratis di internet.

---

## 1. Pakai Langsung (Mode Lokal / Demo)
1. Buka file `index.html` di Chrome/Edge (HP atau laptop).
2. Aplikasi langsung berisi data contoh anggota, bedeng, jadwal piket 7 hari, dan 10 log penyiraman KWT Desa Sindangjawa.
3. Ubah nama KWT atau sumber air default di file `config.js`.

---

## 2. Hubungkan ke Google Sheets (5 Menit, Gratis)
Gunakan **akun Google resmi KWT/Desa** (jangan akun pribadi mahasiswa KKN).

1. Buat **Google Sheets** baru di Google Drive (misal: `Log Air & Piket KWT Melati`).
2. Klik menu **Ekstensi (Extensions) → Apps Script**.
3. Hapus kode bawaan, *copy-paste* seluruh isi [`apps-script/Code.gs`](apps-script/Code.gs), lalu klik **Simpan**.
4. *(Opsional)* Isi `var SECRET_TOKEN = "";` dengan kode singkat bila ingin membatasi akses tulis.
5. Klik **Deploy → New deployment**:
   - Tipe: **Web app**
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
   - Klik **Deploy**, izinkan akses, lalu **salin URL** berakhiran `/exec`.
6. Buka tab **Riwayat & Rekap → Database Google Sheets**:
   - Tempel URL `/exec` (+ token jika diisi) → **Simpan pengaturan**.
   - Klik **Unggah semua data lokal** untuk mengisi sheet pertama kali.
7. Tab `Log_Penyiraman`, `Jadwal_Piket`, `Anggota_KWT`, dan `Bedeng_Tanaman` akan terbuat otomatis.

---

## 3. Online-kan Gratis Rp0
- Upload folder `log-air-kwt` ke **Cloudflare Pages**, **Netlify Drop**, atau **GitHub Pages**.
- Di HP ibu-ibu KWT, buka tautannya lalu pilih **Tambahkan ke Layar Utama (Add to Home Screen)** agar praktis seperti aplikasi.

---

## 4. Rutinitas Pengurus KWT
- **Harian:** buka tab **Hari Ini**, tekan **Isi log pagi** atau **Isi log sore**, pilih kondisi air (**Lancar / Terbatas / Kering**), lalu simpan.
- **Mingguan:** buka tab **Jadwal Piket** untuk mengganti giliran atau klik **Cetak jadwal tempel** untuk dipasang di pos kebun.
- **Bulanan:** buka tab **Riwayat & Rekap**, pilih bulan, lalu klik **CSV log air** atau **Cetak** laporan resmi.
