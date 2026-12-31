# Backend Implementation Plan

**Status:** Draft phase gates; setiap phase berhenti untuk approval sebelum phase berikutnya.  
**Baseline:** `prd.md`, `API_SPECH.md`, `../database/demoData.sql`, `../agent.md`.

## Arsitektur target

```text
backend/
  src/
    config/       # environment validation, DB pool, app config
    middleware/   # auth, role authorization, validation, error handling
    repositories/ # parameterized SQL dan mapping row
    services/     # aturan bisnis, transaksi lintas repository
    controllers/  # HTTP input/output dan envelope
    routes/       # /api/v1 router dan endpoint mapping
    utils/        # response helpers, errors, logger, pagination
    app.js
    server.js
  database/       # referensi migrasi/seed yang disepakati
```

Aturan aliran: `routes → middleware → controllers → services → repositories → MySQL`. Controller tidak menulis SQL; repository tidak memutuskan aturan bisnis; service tidak mengakses objek Express.

## Phase 0 — SOT Approval
- Review seluruh dokumen SOT backend, schema/seed MySQL, nama endpoint, aturan auth/role, dan perilaku transaksi historis tanpa item.
- Catat keputusan/amendment dan persetujuan pemilik proyek.
- **Gate:** jangan membuat `src/*.js` atau `package.json` sebelum persetujuan eksplisit SOT. Berhenti setelah persetujuan/penolakan dicatat.

## Phase 1 — Foundation & DB Pool
- Setelah gate Phase 0 disetujui: inspect kondisi repo/backend dan versi Node; hindari menimpa file pengguna.
- Bootstrap package dan app minimal sesuai stack final yang disepakati; pasang konfigurasi environment tervalidasi.
- Buat pool `mysql2/promise`, ping/readiness DB, graceful shutdown; jangan log credential.
- Pasang middleware JSON limit, CORS allowlist, security headers, not-found, error handler dan envelope dasar.
- Implement `GET /api/v1/health` dengan liveness/readiness sebagaimana API spec.
- **Verifikasi:** startup dengan config valid, startup menolak config wajib yang hilang, DB ping, health response, tidak ada credential di output.
- **Gate:** berhenti dan laporkan perubahan/verifikasi; tunggu approval sebelum Phase 2.

## Phase 2 — Auth & Dashboard
- Repository/service/controller/routes untuk login, JWT, role middleware dan dashboard summary.
- Buat mekanisme provisioning akun Admin pertama yang aman; tidak seed password default.
- **Verifikasi:** password salah/akun nonaktif ditolak; token valid/expired; role enforcement; angka dashboard dari query fixture.
- **Gate:** berhenti menunggu approval.

## Phase 3 — Master Data
- CRUD/list/search/pagination untuk spareparts, services, dan users; validasi, soft delete, role policy.
- **Gate:** verifikasi acceptance lalu berhenti menunggu approval.

## Phase 4 — Service Orders
- Customer/vehicle upsert sesuai aturan yang disepakati, registrasi order, transisi status, catat sparepart order.
- Validasi status dan snapshot/foreign key; belum mengurangi stok sampai finalisasi pembayaran.
- **Gate:** berhenti menunggu approval.

## Phase 5 — POS & Atomic Finalization
- Pembuatan transaksi penjualan dan finalisasi servis dalam transaksi SQL.
- Lock/update stok atomik, hitung harga di server, snapshot baris item, larang finalisasi order ganda.
- **Gate:** verifikasi concurrency/rollback dan berhenti menunggu approval.

## Phase 6 — History, Receipts & Reports
- List/detail transaksi, nota, filter periode, laporan pendapatan, alert stok.
- **Gate:** verifikasi output dengan fixture, termasuk transaksi legacy tanpa item; berhenti menunggu approval.

## Phase 7 — Final Verification
- Review otorisasi, parameterized SQL, constraint, envelope, log redaction, seluruh endpoint dan dokumentasi.
- Jalankan verifikasi yang disetujui pemilik proyek; dokumentasikan hasil aktual, keterbatasan, serta migrasi/seed.
- **Final gate:** laporkan siap integrasi; tidak deploy tanpa instruksi terpisah.

## Definition of Done per phase
- Scope phase selesai, perubahan dapat ditinjau, tidak merusak data/pekerjaan pengguna.
- Verifikasi sesuai gate dijalankan dan hasilnya dicatat jujur.
- Agent berhenti. Phase selanjutnya hanya dimulai setelah approval eksplisit.
