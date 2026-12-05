# KSATRIA POS

Kasir offline untuk bengkel bubut, korter, dan sparepart. Berjalan sebagai **PWA**: dibuka di Chrome HP, dipasang ke layar utama, lalu jalan tanpa internet. Data tersimpan di HP (IndexedDB).

**Isi (Tahap 1 + Tahap 2)**

- **Kasir**: cari nama/kategori/barcode, scan kamera, keranjang, harga bisa diubah per transaksi (harga master tidak berubah), bayar tunai + kembalian, struk dengan pratinjau dan cetak.
- **Stok**: jasa dan sparepart, kategori, barcode, harga beli/jual, stok minimum, tombol **+ Stok** untuk barang masuk.
- **Riwayat**: ringkasan pemasukan (hari ini / 7 hari / bulan ini / semua), pemisahan jasa vs sparepart, pembayaran order (DP/pelunasan/pengembalian) dengan rincian Kasir vs Order dan Tunai vs Transfer, buka ulang dan cetak ulang struk.
- **Order Kerja + DP** (tab Order): order untuk bubut/korter/sparepart dengan nama pelanggan, daftar jasa & sparepart, DP boleh sekalian saat order dibuat atau dicicil kapan saja (tunai/transfer, kembalian opsional). Status kerja: Baru → Dikerjakan → Selesai → Diambil; status bayar (Belum bayar / DP / Lunas) dihitung terpisah dari jumlah pembayaran. Nota order bisa dicetak. Tidak ada bon: barang/hasil kerja baru bisa diserahkan (Diambil) setelah **lunas**.
- **Kirim lewat WhatsApp**: tombol WhatsApp di struk/nota membuka WhatsApp dengan teks rincian. Nota order memakai nomor telepon pelanggan; struk kasir membuka pilihan kontak.
- **Pengeluaran & kas tunai**: catat uang keluar (material, listrik, makan, upah, dll) di tab Riwayat. Kas tunai bersih = tunai masuk - pengeluaran tunai (saldo awal laci tidak dihitung).
- **Laporan laba** (Riwayat): penjualan - modal sparepart terpakai - pengeluaran. Order dihitung saat diserahkan (Diambil); order batal dengan uang ditahan dihitung sebesar uang yang ditahan. Jasa tanpa modal. Banner stok menipis juga tampil di Riwayat.
- **Keranjang kasir tersimpan** di HP, jadi tidak hilang saat aplikasi dimuat ulang atau dimatikan Android.
- **Menu**: data toko (nama, alamat, telepon, Instagram, TikTok, ucapan terima kasih; semua kosong di awal), kategori jasa yang bisa diubah, lebar kertas 58/80 mm, **backup/pulihkan** file JSON, ekspor CSV (riwayat kasir dan order kerja).
- **Kunci PIN** (opsional, 4 sampai 6 angka): aplikasi terkunci saat dibuka dan setelah ditinggal lebih dari 1 menit. Ubah atau matikan PIN wajib memasukkan PIN sekarang.

**Aturan Order Kerja** (dites di `tests/order.test.js`): stok sparepart berkurang hanya saat tombol **Ambil dari stok** ditekan (barang benar-benar dipakai), bukan saat order dibuat, DP, atau dibayar. Status Selesai butuh semua sparepart sudah diambil. Pembatalan: untuk tiap sparepart yang sudah diambil kamu pilih sendiri berapa yang kembali ke rak (stok hanya bertambah sebanyak itu), dan bila sudah ada uang masuk kamu pilih dikembalikan (tercatat sebagai pengembalian, pemasukan berkurang) atau ditahan. Order Diambil/Batal terkunci. Semua langkah atomik.

**Aturan stok** (sudah dites di `tests/db.test.js`): stok sparepart dikurangi hanya setelah transaksi berhasil disimpan; jasa tidak menyentuh stok; transaksi gagal (stok kurang, uang kurang) tidak mengubah apa pun; mengubah data barang tidak mereset stok.

## Menjalankan di laptop (VSCode)

Perlu **Node.js 20.19 atau lebih baru** (disarankan 22 LTS) dan Git.

```bash
npm install
npm run dev      # buka http://localhost:5173
npm test         # tes aturan stok & backup
npm run build    # hasil di folder dist/
```

`npm install` mungkin menampilkan peringatan "moderate severity". Itu berasal dari alat build (bukan kode yang berjalan di HP), jadi tidak perlu `npm audit fix --force`.

## Publikasi ke GitHub Pages (HTTPS gratis)

1. Buat repo di GitHub, lalu dari folder proyek:
   ```bash
   git init
   git add .
   git commit -m "KSATRIA POS tahap 1"
   git branch -M main
   git remote add origin https://github.com/USERNAME/NAMA-REPO.git
   git push -u origin main
   ```
2. Di GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Tunggu workflow **Deploy ke GitHub Pages** selesai (tab Actions). Alamatnya `https://USERNAME.github.io/NAMA-REPO/`.
4. Buka alamat itu di **Chrome HP**, tunggu muncul "Siap dipakai tanpa internet", lalu menu ⋮ → **Pasang aplikasi / Tambahkan ke layar utama** (atau tombol di Menu aplikasi).

Setiap `git push` ke `main` otomatis memperbarui aplikasi. Di HP akan muncul spanduk "Versi baru tersedia → Muat ulang" (tidak memuat ulang sendiri, supaya keranjang tidak hilang).

Fitur PWA (service worker, kamera) butuh HTTPS atau localhost, jadi uji di HP lewat alamat GitHub Pages, bukan lewat IP laptop.

## Data & backup (penting)

Data hanya ada di browser HP. Kalau HP hilang atau data Chrome dihapus, data ikut hilang. Menu menampilkan titik oranye dan pengingat bila belum backup lebih dari 7 hari. Simpan file backup ke Google Drive atau kirim ke WhatsApp sendiri. Untuk pindah HP: backup di HP lama, lalu **Pulihkan** di HP baru.

## Kunci PIN: batasannya

- PIN **mengunci tampilan**, bukan mengenkripsi data. Cukup untuk menahan orang yang meminjam atau menemukan HP, bukan pengaman penuh.
- PIN disimpan sebagai hash (PBKDF2 + garam acak), bukan angka aslinya. **PIN tidak ikut file backup**, jadi memulihkan backup tidak mengubah atau melepas PIN.
- 5 kali salah beruntun: harus menunggu 30 detik, lalu berlipat (maksimal 10 menit). Hitungan tersimpan, jadi menutup dan membuka ulang aplikasi tidak mengulang dari nol.
- **Lupa PIN**: satu-satunya jalan adalah tombol "Lupa PIN?" di layar kunci, yang **menghapus semua data** di HP itu. Setelah itu pulihkan dari file backup. Karena itu backup dulu sebelum memasang PIN.
- Keranjang kasir tersimpan di penyimpanan HP (bukan di file backup) dan dikosongkan saat data dipulihkan/direset.

## Cetak struk & barcode

- **Cetak struk** memakai dialog cetak bawaan Android. Printer thermal Bluetooth biasanya perlu layanan cetak/aplikasi pendamping (misalnya RawBT) agar muncul di daftar printer. Cetak langsung ke printer lewat Bluetooth belum ada.
- **Scan kamera** memakai fitur `BarcodeDetector` milik Chrome. Jika HP tidak mendukung, ketik barcode manual, atau pakai scanner USB/Bluetooth (ketik di kolom cari lalu Enter).

## Struktur

```
src/db.js            data & aturan stok (Dexie/IndexedDB)
src/laporan.js       hitungan kas dan laba (fungsi murni)
src/pages/           Kasir, Stok, Order, Riwayat, Menu
src/components/      Keranjang, ItemForm, Struk, Scanner, Modal, InputRupiah, Kunci, PinModal, OrderForm, OrderAksi, OrderUi, PilihBarang
tests/               tes aturan stok, transaksi, backup (db.test.js) PIN (pin.test.js) dan Order Kerja (order.test.js), laporan/pengeluaran/WhatsApp (laporan.test.js)
vite.config.js       PWA (manifest + service worker)
.github/workflows/   deploy otomatis ke GitHub Pages
```

## Belum ada (rencana tahap berikutnya)

pembatalan transaksi kasir dengan retur stok, cetak label barcode, laporan lebih lengkap, stok desimal (kg/meter; sekarang bilangan bulat), sinkronisasi antar-HP.
