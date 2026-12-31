-- Bengkel Radiator Sony Jaya backend SOT demo data
-- MySQL 8.0+, UTF-8. Data comes from frontend src/data.js.
-- Legacy transaction fixtures have no item/payment detail in the source; do not infer it.
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  user_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(64) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  role ENUM('Admin','Kasir') NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(100) PRIMARY KEY,
  setting_value JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS spareparts (
  sparepart_id VARCHAR(24) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  category VARCHAR(40) NOT NULL,
  purchase_price DECIMAL(15,2) NOT NULL DEFAULT 0,
  selling_price DECIMAL(15,2) NOT NULL,
  stock_quantity INT UNSIGNED NOT NULL DEFAULT 0,
  minimum_stock INT UNSIGNED NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CHECK (purchase_price >= 0 AND selling_price >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS services (
  service_id VARCHAR(24) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(240) NOT NULL,
  price DECIMAL(15,2) NOT NULL,
  estimated_duration VARCHAR(40) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CHECK (price >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS customers (
  customer_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  phone VARCHAR(32) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_customers_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS vehicles (
  vehicle_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  customer_id BIGINT UNSIGNED NOT NULL,
  plate_number VARCHAR(20) NOT NULL,
  brand VARCHAR(60) NOT NULL,
  model VARCHAR(60) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_vehicles_plate (plate_number),
  CONSTRAINT fk_vehicles_customer FOREIGN KEY (customer_id) REFERENCES customers(customer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS service_orders (
  service_order_id VARCHAR(32) PRIMARY KEY,
  customer_id BIGINT UNSIGNED NOT NULL,
  vehicle_id BIGINT UNSIGNED NOT NULL,
  service_id VARCHAR(24) NOT NULL,
  complaint VARCHAR(500) NOT NULL,
  service_date DATE NOT NULL,
  status ENUM('Menunggu','Sedang dikerjakan','Selesai') NOT NULL DEFAULT 'Menunggu',
  created_by BIGINT UNSIGNED NULL,
  finalized_transaction_id VARCHAR(32) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES customers(customer_id),
  CONSTRAINT fk_orders_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(vehicle_id),
  CONSTRAINT fk_orders_service FOREIGN KEY (service_id) REFERENCES services(service_id),
  CONSTRAINT fk_orders_user FOREIGN KEY (created_by) REFERENCES users(user_id),
  INDEX idx_orders_status_date (status, service_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS transactions (
  transaction_id VARCHAR(40) PRIMARY KEY,
  customer_id BIGINT UNSIGNED NULL,
  cashier_user_id BIGINT UNSIGNED NULL,
  service_order_id VARCHAR(32) NULL UNIQUE,
  transaction_type ENUM('Penjualan','Servis') NOT NULL,
  transaction_date DATETIME NOT NULL,
  subtotal DECIMAL(15,2) NULL,
  total DECIMAL(15,2) NOT NULL,
  paid_amount DECIMAL(15,2) NULL,
  change_amount DECIMAL(15,2) NULL,
  status ENUM('Lunas','Batal') NOT NULL DEFAULT 'Lunas',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_transactions_customer FOREIGN KEY (customer_id) REFERENCES customers(customer_id),
  CONSTRAINT fk_transactions_cashier FOREIGN KEY (cashier_user_id) REFERENCES users(user_id),
  CONSTRAINT fk_transactions_service_order FOREIGN KEY (service_order_id) REFERENCES service_orders(service_order_id),
  INDEX idx_transactions_date_status (transaction_date, status),
  CHECK (subtotal >= 0 AND total >= 0),
  CHECK (paid_amount IS NULL OR paid_amount >= total),
  CHECK (change_amount IS NULL OR change_amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS transaction_items (
  transaction_item_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  transaction_id VARCHAR(40) NOT NULL,
  item_type ENUM('Sparepart','Jasa Servis') NOT NULL,
  reference_id VARCHAR(24) NULL,
  name_snapshot VARCHAR(120) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price DECIMAL(15,2) NOT NULL,
  line_total DECIMAL(15,2) NOT NULL,
  CONSTRAINT fk_transaction_items_transaction FOREIGN KEY (transaction_id) REFERENCES transactions(transaction_id) ON DELETE CASCADE,
  INDEX idx_transaction_items_type (item_type),
  CHECK (quantity > 0 AND unit_price >= 0 AND line_total >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS service_order_parts (
  service_order_id VARCHAR(32) NOT NULL,
  sparepart_id VARCHAR(24) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  PRIMARY KEY (service_order_id, sparepart_id),
  CONSTRAINT fk_order_parts_order FOREIGN KEY (service_order_id) REFERENCES service_orders(service_order_id) ON DELETE CASCADE,
  CONSTRAINT fk_order_parts_sparepart FOREIGN KEY (sparepart_id) REFERENCES spareparts(sparepart_id),
  CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Stable demo identifiers are retained. Customers/vehicles are seeded solely to
-- represent the three source service-queue rows; phone and plate details absent
-- from src/data.js remain NULL/empty rather than being fabricated.
INSERT INTO spareparts (sparepart_id,name,category,purchase_price,selling_price,stock_quantity,minimum_stock) VALUES
('SP-001','Tutup Radiator 0.9','Sparepart',30000,45000,18,5),
('SP-002','Selang Radiator Universal','Sparepart',60000,85000,3,5),
('SP-003','Coolant Radiator 1L','Cairan',25000,38000,24,8),
('SP-004','Klem Selang Radiator','Sparepart',8000,12000,0,5),
('SP-005','Kipas Radiator','Komponen',200000,275000,7,2)
ON DUPLICATE KEY UPDATE name=VALUES(name), category=VALUES(category), purchase_price=VALUES(purchase_price), selling_price=VALUES(selling_price), stock_quantity=VALUES(stock_quantity), minimum_stock=VALUES(minimum_stock);

INSERT INTO services (service_id,name,description,price,estimated_duration) VALUES
('JS-001','Servis / Kuras Radiator','Pengurasan dan penggantian cairan radiator.',150000,'60–90 menit'),
('JS-002','Pembersihan Radiator','Pembersihan saluran dan kisi radiator.',100000,'45–60 menit'),
('JS-003','Perbaikan Kebocoran','Pemeriksaan dan perbaikan kebocoran radiator.',175000,'60–120 menit'),
('JS-004','Pengecekan Radiator','Pemeriksaan kondisi dan sirkulasi radiator.',50000,'20–30 menit')
ON DUPLICATE KEY UPDATE name=VALUES(name), description=VALUES(description), price=VALUES(price), estimated_duration=VALUES(estimated_duration);

INSERT INTO customers (customer_id,name,phone) VALUES
(261,'Budi Santoso',NULL),(262,'Siti Aminah',NULL),(263,'Rizky Pratama',NULL),
(1201,'Andi Saputra',NULL),(1199,'Dewi Lestari',NULL)
ON DUPLICATE KEY UPDATE name=VALUES(name), phone=VALUES(phone);

INSERT INTO vehicles (vehicle_id,customer_id,plate_number,brand,model) VALUES
(261,261,'L 1234 AB','Toyota','Avanza'),
(262,262,'AG 4567 CD','Honda','Brio'),
(263,263,'AG 8899 EF','Mitsubishi','Xpander')
ON DUPLICATE KEY UPDATE customer_id=VALUES(customer_id), plate_number=VALUES(plate_number), brand=VALUES(brand), model=VALUES(model);

INSERT INTO service_orders (service_order_id,customer_id,vehicle_id,service_id,complaint,service_date,status) VALUES
('SRV-0261',261,261,'JS-001','Radiator cepat panas','2026-12-11','Sedang dikerjakan'),
('SRV-0262',262,262,'JS-004','Air radiator berkurang','2026-12-11','Menunggu'),
('SRV-0263',263,263,'JS-003','Ada rembesan di selang','2026-12-11','Selesai')
ON DUPLICATE KEY UPDATE customer_id=VALUES(customer_id), vehicle_id=VALUES(vehicle_id), service_id=VALUES(service_id), complaint=VALUES(complaint), service_date=VALUES(service_date), status=VALUES(status);

-- The frontend only supplies transaction number, customer label, type, local
-- date/time, total and paid status for these legacy examples. There are no
-- source line items, subtotal, paid amount, change, cashier or service order.
INSERT INTO transactions (transaction_id,customer_id,transaction_type,transaction_date,subtotal,total,status) VALUES
('TRX-1201',1201,'Penjualan','2026-12-11 10:24:00',NULL,128000,'Lunas'),
('TRX-1200',263,'Servis','2026-12-11 09:52:00',NULL,187000,'Lunas'),
('TRX-1199',1199,'Penjualan','2026-12-10 16:41:00',NULL,76000,'Lunas')
ON DUPLICATE KEY UPDATE customer_id=VALUES(customer_id), transaction_type=VALUES(transaction_type), transaction_date=VALUES(transaction_date), subtotal=VALUES(subtotal), total=VALUES(total), status=VALUES(status);

-- No demo users are inserted: the frontend accepts arbitrary credentials and
-- contains no credential fixture. Backend setup must create real password hashes.
