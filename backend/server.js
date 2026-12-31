'use strict';

const env = require('./config/env');
const app = require('./app');
const { pool } = require('./config/database');

const server = app.listen(env.port, () => {
  console.log(`Backend berjalan pada port ${env.port} (${env.nodeEnv}).`);
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Menerima ${signal}; menutup server.`);

  const forceExit = setTimeout(() => {
    console.error('Shutdown melewati batas waktu.');
    process.exit(1);
  }, 10000);
  forceExit.unref();

  server.close(async (serverError) => {
    try {
      await pool.end();
      clearTimeout(forceExit);
      if (serverError) {
        console.error('Server gagal menutup koneksi HTTP dengan bersih.');
        process.exitCode = 1;
      }
    } catch {
      clearTimeout(forceExit);
      console.error('Pool database gagal ditutup dengan bersih.');
      process.exitCode = 1;
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));