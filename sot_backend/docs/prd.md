# Product Requirements Document — Backend

**Produk:** Sistem Informasi Kasir dan Manajemen Pelayanan Servis Bengkel Radiator Sony Jaya, Kabupaten Kediri  
**Status:** Draft SOT backend, menunggu persetujuan pemilik proyek  
**Versi:** 1.0.0

## Product Vision
Menyediakan API backend yang aman dan konsisten untuk menghubungkan prototype frontend dengan MySQL, sehingga pengelolaan katalog, pembayaran POS, antrean servis, nota, dan laporan memakai data operasional yang persisten.

## Problem Statement
Frontend sekarang memakai state React dan data contoh lokal. Perubahan hilang saat refresh, login hanya simulasi, stok tidak dibagi antar terminal, dan transaksi lama hanya mempunyai ringkasan tanpa rincian item. Backend perlu menjadi sumber data otoritatif, menjaga stok saat transaksi bersamaan, dan mempertahankan snapshot transaksi untuk nota/laporan.

## Goals
- Memenuhi lima modul pada `../docs/SOT.md`: autentikasi/role, master sparepart dan jasa, POS/pelayanan servis, struk/nota, serta laporan/alert stok.
- Menyimpan seluruh field dummy yang tersedia pada `database/demoData.sql` tanpa membuat fakta yang tidak tersedia.
- Menjaga stok dan data pembayaran konsisten dalam transaksi SQL atomik.
- Menyediakan REST API versi `/api/v1`, envelope respons seragam, validasi, otorisasi, dan dokumentasi yang dapat dipakai frontend.

## Non-Goals
- Pembelian/pemasok, akuntansi penuh, payroll, multi-cabang, payment gateway, notifikasi eksternal, aplikasi mobile, customer self-service, maupun integrasi barcode.
- Menambahkan identitas pelanggan historis yang tidak ada di fixture; data contoh transaksi tidak memiliki item atau detail pembayaran.
- Menganggap login demo frontend sebagai akun produksi atau menanam password default.

## Target Consumer / Actor
- **Admin:** mengelola pengguna, sparepart, dan jasa; membaca laporan; mengakses fitur operasional.
- **Kasir:** menjalankan POS, mengelola progres order servis dan pembayaran, membaca/mencetak histori/nota, serta laporan operasional sesuai kebijakan.
- **Frontend React:** consumer API melalui bearer token JWT.
- **Operator backend:** mengatur environment, database dan akun pertama secara aman.

## Database Schema Overview
`database/demoData.sql` adalah kontrak skema dan seed MySQL 8+: `users`, `app_settings`, `spareparts`, `services`, `customers`, `vehicles`, `service_orders`, `service_order_parts`, `transactions`, `transaction_items`. Field SQL memakai `snake_case`; nilai status/kategori disimpan mengikuti istilah Indonesia dari frontend.

| Domain | Tabel dan field utama |
|---|---|
| Identitas & konfigurasi | `users(user_id, username, password_hash, full_name, role, is_active)`; `app_settings(setting_key, setting_value)` |
| Katalog sparepart | `spareparts(sparepart_id, name, category, purchase_price, selling_price, stock_quantity, minimum_stock, is_active)` |
| Katalog jasa | `services(service_id, name, description, price, estimated_duration, is_active)` |
| Pelanggan/kendaraan | `customers(customer_id, name, phone)`; `vehicles(vehicle_id, customer_id, plate_number, brand, model)` |
| Pelayanan | `service_orders(service_order_id, customer_id, vehicle_id, service_id, complaint, service_date, status, finalized_transaction_id)`; `service_order_parts(service_order_id, sparepart_id, quantity)` |
| POS, nota, laporan | `transactions(transaction_id, customer_id, cashier_user_id, service_order_id, transaction_type, transaction_date, subtotal, total, paid_amount, change_amount, status)`; `transaction_items(transaction_id, item_type, reference_id, name_snapshot, quantity, unit_price, line_total)` |

`purchase_price` dipertahankan karena form frontend menyediakannya. Laporan menghitung pendapatan dari transaksi berstatus `Lunas` dan item snapshot; transaksi fixture legacy tanpa item harus mengembalikan informasi rincian tidak tersedia atau nilai kategori nol dengan indikator data tidak lengkap, tidak mengarang komposisi.

## Functional Requirements

### FR-01 — Auth & user access
- Login username/password; verifikasi hash password, akun aktif, token JWT bertanggal kedaluwarsa; logout melalui invalidasi/blacklist token bila strategi refresh/revokasi digunakan.
- Role persis `Admin` dan `Kasir`; endpoint master/user dibatasi server-side. Tidak mengandalkan penyembunyian menu di UI.
- Admin dapat membuat, melihat, mengubah, menonaktifkan akun. Password tidak pernah dikembalikan dalam respons.

### FR-02 — Sparepart & service master
- CRUD sparepart dengan `sparepart_id`, nama, kategori, harga beli/jual, stok, batas minimum, status aktif. Nilai uang nonnegatif; stok dan minimum bilangan bulat nonnegatif.
- CRUD jasa servis dengan `service_id`, nama, deskripsi, tarif, estimasi durasi, status aktif.
- List mendukung pencarian, pagination, dan pengurutan yang di-whitelist. Jangan menghapus referensi historis; gunakan nonaktifkan/soft delete jika sudah dipakai.
- Status stok dihitung: `Habis` jika 0; `Menipis` jika 1..minimum; `Tersedia` di atas minimum.

### FR-03 — POS, service orders & payment
- POS menerima campuran sparepart/jasa, kuantitas, pelanggan opsional, dan nominal bayar; server menghitung subtotal/total, validasi stok, kembalian, serta membuat transaksi `Penjualan` berstatus `Lunas`.
- Pendaftaran servis mencatat nama pelanggan, telepon opsional, kendaraan (nomor polisi, merek, model), keluhan, jasa, tanggal; status awal `Menunggu`.
- Status order hanya `Menunggu`, `Sedang dikerjakan`, `Selesai`. Pemakaian sparepart bisa diperbarui sebelum finalisasi.
- Finalisasi order hanya sekali, hanya setelah status `Selesai`; transaksi memuat jasa dan sparepart terpakai. Pembayaran, snapshot item, pengurangan stok, pencatatan transaksi, dan tautan order harus atomik. Konflik stok mengembalikan 409 tanpa perubahan parsial.
- Semua harga dan total ditentukan server dari katalog saat transaksi. Simpan snapshot nama/harga agar nota historis tidak berubah jika master diedit.

### FR-04 — History & receipts
- Riwayat transaksi mendukung filter periode, tipe, status, pencarian nomor/pelanggan, pagination, dan detail item.
- Nota/cetak ulang mengambil detail transaksi yang tersimpan; output JSON yang bisa dirender frontend memuat identitas bengkel, pelanggan/kasir, item, subtotal, total, dibayar, kembalian, dan metadata servis jika ada.
- Cetak dilakukan frontend dari data nota; backend tidak mengirim perintah printer.

### FR-05 — Revenue reports & stock alerts
- Laporan harian, bulanan, dan rentang tanggal inklusif; hanya transaksi `Lunas` dijumlahkan; ringkas total pendapatan, jumlah transaksi, pendapatan sparepart dan jasa.
- Alert memasukkan item dengan stok sama dengan atau di bawah minimum dan mengelompokkan `Tersedia`, `Menipis`, `Habis`.
- Gunakan zona waktu operasional `Asia/Jakarta` untuk batas periode dan tanggal transaksi.

### FR-06 — Dashboard summary
- Memberi ringkasan transaksi, antrean servis berdasarkan status, pendapatan periode yang diminta, dan stok perlu perhatian. Data dihitung dari sumber domain di atas; bukan tabel/module bisnis tambahan.

## Non-Functional Requirements
- **SQL security:** semua nilai memakai placeholder parameterized query; identifier dinamis hanya berasal dari allowlist. Dilarang menyusun SQL dengan konkatenasi input.
- **Transactions:** gunakan transaksi InnoDB dan locking stok (`SELECT ... FOR UPDATE` atau update bersyarat atomik) untuk pembayaran/finalisasi; rollback penuh saat satu langkah gagal.
- **Response:** semua endpoint JSON memakai `{ "success": boolean, "message": string, "data": object|array|null, "meta": object|null }`.
- **Errors:** validasi konsisten per field; jangan bocorkan stack, query, credential, token, atau detail internal. Gunakan kode HTTP yang sesuai dan correlation/request ID pada log.
- **Auth/security:** bcrypt/Argon2 password hash, secret JWT dari environment, expiry, least privilege, rate limit login, CORS allowlist, Helmet/security headers, body size limits, validasi input, dan audit aksi sensitif.
- **Reliability:** constraint FK/unique/check, connection pool terbatas, timeout, graceful shutdown, readiness check DB, dan timestamp konsisten.
- **Maintainability:** CommonJS/JavaScript mengikuti backend yang disetujui; arsitektur modular repository/service/controller; tanpa ORM.

## Acceptance Criteria
- Seed SQL menghasilkan semua tabel dan fixture frontend yang dapat direpresentasikan dengan tepat.
- Tidak ada user/password demo tanpa sumber fixture eksplisit.
- CRUD dan endpoint proses bisnis sesuai API spec; akses role ditegakkan server.
- Pembayaran gagal tidak meninggalkan transaksi sebagian atau stok berubah.
- Seluruh respons berhasil/gagal mengikuti envelope; contoh API memiliki nama field dan ID yang ada di SQL.
- Dokumen ini dan semua SOT backend disetujui sebelum kode aplikasi backend dibuat.
