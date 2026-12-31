# Execution Prompt — Backend Phase 1

Salin prompt ini untuk memulai **Phase 1 — Foundation & Database Setup** setelah pemilik proyek menyetujui Phase 0/SOT.

---

Anda mengerjakan backend Bengkel Radiator Sony Jaya. Sebelum bertindak, baca dan patuhi:

1. `sot_backend/agent.md`
2. `sot_backend/docs/prd.md`
3. `sot_backend/docs/implementation_plan.md`
4. `sot_backend/docs/API_SPECH.md`
5. `sot_backend/database/demoData.sql`
6. `docs/SOT.md` dan `AGENTS.md`

## Gate awal
- Pastikan persetujuan eksplisit SOT/Phase 0 sudah diberikan di percakapan. Jika belum ada, jangan membuat kode atau `package.json`; laporkan bahwa Phase 0 belum lolos dan berhenti.
- Pastikan scope pekerjaan hanya Phase 1. Jangan mengerjakan autentikasi bisnis, dashboard, CRUD master, atau phase berikut.
- Inspect struktur repository, status Git/diff, file backend yang sudah ada, versi Node/npm, dan instruksi repo. Jangan menimpa file pengguna.

## Langkah kerja Phase 1
1. Rencanakan file minimal modular sesuai `implementation_plan.md`, sekurangnya `config/`, `middleware/`, `routes/`, `utils/`, `app.js`, dan `server.js` di root backend yang telah disepakati.
2. Siapkan `package.json` hanya bila belum ada atau perubahan sudah aman. Gunakan CommonJS dan dependency minimal: Express, `mysql2`, `dotenv`, `cors`, `helmet`; tambahkan dependency lain hanya bila diperlukan dan jelaskan. Jangan gunakan ORM.
3. Validasi environment saat startup tanpa mencetak nilainya. Dokumentasikan nama variabel: `PORT`, `NODE_ENV`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `CORS_ORIGIN`. Jangan membuat atau mengisi secret produksi.
4. Implementasikan pool MySQL menggunakan `mysql2/promise`, konfigurasi connection limit/timeouts yang wajar, helper ping/readiness, dan graceful shutdown. Pool wajib membaca environment, bukan credential hardcoded.
5. Pasang middleware JSON dengan batas ukuran, CORS allowlist, Helmet, route not-found, dan error handler global. Format sukses/gagal harus konsisten dengan `{ success, message, data, meta }`; jangan expose stack/query/internal error kepada client.
6. Implementasikan `GET /api/v1/health` mengikuti API spec. Liveness boleh mengembalikan status proses; readiness/database status harus ping DB dan memberi HTTP 503 jika DB belum siap, tetap melalui envelope.
7. Pastikan nama file, entry point, script `start`/`dev`, dan struktur module berjalan bersama. Jangan menambahkan endpoint Phase 2.

## Checklist verifikasi
- [ ] Inspect status Git dan file backend sebelum edit; tidak ada perubahan pengguna tertimpa.
- [ ] Struktur modular tersedia dan pemisahan middleware/route/config/util terlihat.
- [ ] Konfigurasi wajib yang hilang gagal dengan pesan aman tanpa bocor nilai secret.
- [ ] Pool memakai `mysql2/promise` dan environment variables.
- [ ] Server dapat start pada konfigurasi valid.
- [ ] `GET /api/v1/health` memberi envelope valid; status DB tidak siap memberi 503.
- [ ] Error tak terduga tidak mengirim stack trace atau query.
- [ ] Tidak ada ORM, query dinamis tak aman, default credential, atau implementasi di luar Phase 1.
- [ ] Catat perintah verifikasi yang dijalankan dan hasil aktual. Jangan mengklaim checklist jika belum diperiksa.

## Stop condition
Setelah Phase 1 dan verifikasi selesai, laporkan ringkasan, daftar file, hasil checklist, asumsi, dan hambatan. **Berhenti di Phase 1 dan tunggu approval eksplisit user sebelum memulai Phase 2.** Jangan lanjut otomatis.
