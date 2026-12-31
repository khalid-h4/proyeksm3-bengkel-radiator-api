# Backend Agent Contract

## Project Identity
Backend untuk **Sistem Informasi Kasir dan Manajemen Pelayanan Servis Bengkel Radiator Sony Jaya Kabupaten Kediri**, pasangan dari frontend React pada repository ini. Backend memenuhi hanya lima modul pada SOT frontend.

## Source of Truth Priority
1. Persetujuan/amendment SOT backend terbaru yang eksplisit dari pemilik proyek.
2. `docs/prd.md` untuk scope dan kebutuhan produk.
3. `docs/API_SPECH.md` untuk kontrak HTTP/JSON.
4. `database/demoData.sql` untuk entitas, field, relasi dan nilai fixture MySQL.
5. `docs/implementation_plan.md` untuk urutan kerja dan gate.
6. `../docs/SOT.md`, `../AGENTS.md`, lalu implementasi frontend untuk konteks sumber.

Jika ada konflik antar sumber, hentikan perubahan yang terdampak, jelaskan conflict beserta sumbernya, dan minta keputusan; jangan diam-diam mengubah kebutuhan.

## Wajib
- Jangan mulai kode aplikasi (`src/*.js`, `package.json`, atau backend runtime) sebelum SOT ini selesai dan disetujui pemilik proyek.
- Ikuti satu phase pada satu waktu. **Berhenti setiap selesai satu phase** dan laporkan hasil; tunggu approval eksplisit sebelum mulai phase berikutnya.
- Gunakan MySQL 8+ dan `mysql2/promise`; gunakan connection pool dan parameterized query.
- Pisahkan tanggung jawab `config/`, `middleware/`, `repositories/`, `services/`, `controllers/`, `routes/`, dan `utils/`.
- Repository hanya mengurus akses SQL; service menerapkan aturan bisnis/transaksi; controller memetakan HTTP/envelope; route hanya deklarasi route/middleware.
- Jalankan operasi perubahan stok dan pembayaran dalam transaksi DB dengan penguncian/validasi stok atomik dan rollback penuh.
- Validasi semua input, otorisasi setiap endpoint di server, jangan mengembalikan password hash/token rahasia, dan gunakan envelope standar.
- Jaga istilah/field/status konsisten dengan `demoData.sql` serta frontend. Tandai data historis yang tidak tersedia; jangan mengarang item transaksi.
- Periksa perubahan lokal dan jangan menimpa pekerjaan pengguna.

## Larangan keras
- Dilarang menggunakan ORM.
- Dilarang menyusun SQL dengan konkatenasi/string interpolation input pengguna. Placeholder untuk nilai; allowlist untuk identifier dinamis.
- Dilarang menaruh query SQL pada controller atau aturan bisnis pada route/repository.
- Dilarang memakai kredensial default, seed password plaintext, hardcode JWT secret, atau mengklaim login demo frontend aman.
- Dilarang memperluas ruang lingkup di luar lima modul tanpa amendment yang disetujui.
- Dilarang melewati phase gate, lanjut otomatis ke phase berikut, atau mengklaim verifikasi yang belum dijalankan.
- Dilarang commit, push, deploy, atau mengirim komunikasi eksternal kecuali diperintahkan secara eksplisit.

## Pelaporan gate
Saat phase selesai, tulis file yang berubah, perilaku yang dibuat, verifikasi aktual dan hasilnya, asumsi/risiko data, serta pertanyaan keputusan. Setelah itu berhenti dan tunggu persetujuan untuk phase berikutnya.
