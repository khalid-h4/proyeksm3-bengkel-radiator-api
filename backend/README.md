# Backend Bengkel Radiator Sony Jaya

Backend menggunakan CommonJS, Express, dan `mysql2/promise` tanpa ORM.

## Environment

Salin nama berikut ke environment proses atau file `.env` lokal. Jangan commit `.env` atau menaruh secret produksi di repository.

| Variable | Wajib | Keterangan |
| --- | --- | --- |
| `PORT` | Tidak | Port HTTP, default `3000`, rentang 1–65535. |
| `NODE_ENV` | Tidak | `development`, `test`, atau `production`; default `development`. |
| `DB_HOST` | Ya | Host MySQL. |
| `DB_PORT` | Tidak | Port MySQL, default `3306`. |
| `DB_USER` | Ya | Pengguna MySQL. |
| `DB_PASSWORD` | Ya | Password pengguna MySQL; nilai tidak dicetak. |
| `DB_NAME` | Ya | Nama database. |
| `CORS_ORIGIN` | Ya | Satu atau beberapa origin URL, pisahkan dengan koma. |
| `JWT_SECRET` | Ya | Secret acak minimal 32 byte untuk HS256. Jangan commit atau bagikan nilainya. |

## Run

```powershell
npm install
npm start
```

`npm run dev` menjalankan Node watch mode. Endpoint Phase 2:

- `POST /api/v1/auth/login` menerbitkan JWT 1 jam; login dibatasi lima percobaan per 15 menit per IP.
- `GET /api/v1/auth/me` mengembalikan profil aktif dari database.
- `POST /api/v1/auth/logout` meminta client menghapus token. Token stateless tetap valid sampai kedaluwarsa.
- `GET /api/v1/dashboard/summary` untuk Admin dan Kasir merangkum transaksi dan pendapatan hari ini (Asia/Jakarta), antrean servis per status, serta alert stok.

### Master data dan user

Semua koleksi menerima `page` (default 1), `page_size` (default 20, maksimum 100), `q`, `sort_by`, dan `sort_order=asc|desc`. Search mencakup nama/kategori untuk sparepart, nama/deskripsi/durasi untuk jasa, dan username/nama lengkap untuk user. Sort field divalidasi dengan allowlist. Sparepart juga menerima `stock_status=Tersedia|Menipis|Habis`.

- Sparepart: Admin dan Kasir dapat membaca; hanya Admin dapat membuat, mengubah, atau menonaktifkan.
- Jasa: Admin dan Kasir dapat membaca jasa aktif; hanya Admin dapat membuat, mengubah, atau menonaktifkan.
- User: seluruh operasi hanya untuk Admin. Password selalu di-hash, tidak pernah dikembalikan. `PATCH /api/v1/users/:user_id` mengubah `full_name`, `role`, atau `is_active`; `PATCH /api/v1/users/:user_id/password` mengganti password.
- Akun Admin aktif terakhir tidak dapat dinonaktifkan atau diturunkan rolenya.

DELETE pada sparepart dan jasa melakukan soft deactivate (`is_active=false`) agar referensi historis tetap terjaga. PATCH dapat mengaktifkan kembali data master.

### Pelanggan dan order servis

Admin dan Kasir dapat membaca `GET /api/v1/customers` serta detail `GET /api/v1/customers/:customer_id` (termasuk kendaraan). Keduanya juga dapat mendaftarkan dan mengelola order servis melalui `POST /api/v1/service-orders`, `GET /api/v1/service-orders`, `GET /api/v1/service-orders/:service_order_id`, `PATCH /api/v1/service-orders/:service_order_id/status`, dan `PUT /api/v1/service-orders/:service_order_id/parts`.

Order baru mulai dengan status `Menunggu`. Status yang diterima adalah `Menunggu`, `Sedang dikerjakan`, dan `Selesai`; order yang sudah memiliki `finalized_transaction_id` tidak dapat diubah. Penggantian sparepart order mencatat jumlah pemakaian yang direncanakan dan tidak mengurangi stok.

Aturan upsert yang digunakan: pelanggan dicocokkan dengan nama dan telepon persis (telepon `NULL` cocok dengan `NULL`). Nomor polisi yang sudah ada dipakai kembali hanya jika pelanggan dan detail kendaraan cocok; konflik nomor polisi mengembalikan 409.

### POS dan finalisasi

- `POST /api/v1/transactions/sales` menerima item sparepart/jasa, pelanggan opsional, dan `paid_amount`. Harga, total, kembalian, serta snapshot item dihitung server. Sparepart dikunci dalam urutan ID dan stok dikurangi bersyarat dalam transaksi yang sama dengan transaksi dan item nota.
- `POST /api/v1/service-orders/:service_order_id/finalize` hanya menerima order berstatus `Selesai` yang belum pernah difinalisasi. Endpoint mengunci row order, sparepart, dan katalog jasa; menyimpan transaksi serta snapshot item; mengurangi stok; lalu mengisi `finalized_transaction_id` dalam satu transaksi DB.
- Pembayaran kurang mengembalikan 422; stok kurang, order belum selesai, atau finalisasi duplikat mengembalikan 409. Semua endpoint tetap memakai autentikasi bearer dan role Admin/Kasir.

### Riwayat, nota, dan laporan

- `GET /api/v1/transactions` menerima filter `type`, `status`, `from`, `to`, `q`, pagination, dan sort allowlist. Detail dan nota tersedia melalui `GET /api/v1/transactions/:transaction_id` serta `/receipt`.
- Nota membaca snapshot transaksi/item tersimpan. Transaksi legacy tanpa item tetap mengembalikan `items: []`, nilai pembayaran/subtotal yang tidak tersedia sebagai `null`, dan `detail_available: false`.
- `GET /api/v1/reports/revenue?period=day&date=YYYY-MM-DD`, `period=month&month=YYYY-MM`, atau `period=custom&from=YYYY-MM-DD&to=YYYY-MM-DD` menghitung transaksi Lunas pada tanggal Asia/Jakarta secara inklusif. Respons memisahkan pendapatan sparepart/jasa dan menandai nominal legacy tanpa detail.
- `GET /api/v1/reports/stock-alerts` mengembalikan ringkasan status serta sparepart yang mencapai stok minimum. Semua endpoint Phase 6 hanya untuk Admin/Kasir dan memakai envelope API standar.

### Provision Admin pertama

Tidak ada user atau password default. Jalankan `npm run provision:admin` hanya ketika tabel `users` sudah tersedia dan masih kosong. Sediakan `ADMIN_USERNAME`, `ADMIN_FULL_NAME`, dan `ADMIN_PASSWORD` sebagai environment proses dari pengelola secret; password wajib 12–72 byte dan tidak dicetak. Provisioning memakai bcrypt, MySQL advisory lock, transaksi, serta menolak berjalan jika tabel sudah berisi akun.

Jalankan verifikasi otomatis dengan `npm test`.
