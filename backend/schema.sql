-- ============================================================================
-- Mungkang Stock Billing (MSB) — MySQL 8.0 Database Schema
-- บริษัท เจริญทรัพย์มั่งคั่ง จำกัด (ธุรกิจขายเครื่องเขียน • หน่วยนับและตัดสต็อกเป็น 'แพ็ค')
-- ครอบคลุม 5 โมดูลหลักและ 4 บทบาทผู้ใช้งาน (admin, sale_marketing, store, accounting)
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `msb_db`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `msb_db`;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ============================================================================
-- MODULE 1: AUTHENTICATION, RBAC USERS, AUDIT LOGS & SYSTEM BACKUPS
-- ============================================================================

CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(50) NOT NULL,
  `email` VARCHAR(120) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `full_name` VARCHAR(120) NOT NULL,
  `role` ENUM('admin', 'sale_marketing', 'store', 'accounting') NOT NULL DEFAULT 'sale_marketing',
  `department` VARCHAR(100) NULL,
  `phone` VARCHAR(30) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_login_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`),
  KEY `idx_users_role_active` (`role`, `is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='ตารางผู้ใช้งานและบทบาทสิทธิ์ 4 Role (admin, sale_marketing, store, accounting)';

CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NULL,
  `actor_name` VARCHAR(120) NOT NULL,
  `role` ENUM('admin', 'sale_marketing', 'store', 'accounting') NULL,
  `module` VARCHAR(50) NOT NULL COMMENT 'Auth, Users, Stock, Customer, Billing, Report, Backup',
  `action` VARCHAR(60) NOT NULL COMMENT 'USER_LOGIN, RECEIVE_STOCK, CREATE_QT, CREATE_DO, CREATE_IV, DENIED_ACTION ฯลฯ',
  `target_table` VARCHAR(60) NULL,
  `target_id` VARCHAR(64) NULL,
  `detail` TEXT NOT NULL,
  `ip_address` VARCHAR(45) NULL,
  `severity` ENUM('info', 'success', 'warning', 'error') NOT NULL DEFAULT 'info',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_logs_user` (`user_id`),
  KEY `idx_audit_logs_module_created` (`module`, `created_at`),
  KEY `idx_audit_logs_action` (`action`),
  CONSTRAINT `fk_audit_logs_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='ตารางเก็บประวัติการใช้งานระบบ (Audit Log) สำหรับตรวจสอบโดย Admin';

CREATE TABLE IF NOT EXISTS `system_backups` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `filename` VARCHAR(160) NOT NULL,
  `file_size_kb` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  `backup_type` ENUM('manual', 'auto_daily') NOT NULL DEFAULT 'manual',
  `note` VARCHAR(255) NULL,
  `created_by` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_system_backups_created_at` (`created_at`),
  CONSTRAINT `fk_system_backups_user`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='ตารางบันทึกประวัติการสำรองข้อมูลฐานข้อมูล (Backup Log สำหรับ Admin)';

-- ============================================================================
-- MODULE 2: INVENTORY & PACK-BASED STOCK MANAGEMENT (CATEGORIES, PRODUCTS, LOTS, LOGS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `categories` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` VARCHAR(255) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_categories_code` (`code`),
  UNIQUE KEY `uq_categories_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='หมวดหมู่สินค้าเครื่องเขียน';

CREATE TABLE IF NOT EXISTS `products` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sku` VARCHAR(50) NOT NULL,
  `barcode` VARCHAR(64) NULL,
  `name` VARCHAR(200) NOT NULL,
  `category_id` BIGINT UNSIGNED NOT NULL,
  `pack_unit` VARCHAR(30) NOT NULL DEFAULT 'แพ็ค' COMMENT 'หน่วยนับและตัดสต็อกหลัก (แพ็ค)',
  `units_per_pack` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'จำนวนชิ้นย่อยต่อ 1 แพ็ค',
  `sub_unit_name` VARCHAR(30) NOT NULL DEFAULT 'ชิ้น' COMMENT 'ชื่อหน่วยย่อย เช่น ด้าม, รีม, เล่ม, กล่อง',
  `stock_packs` INT NOT NULL DEFAULT 0 COMMENT 'ยอดคงเหลือรวมทุก Lot (หน่วย: แพ็ค)',
  `reorder_point_packs` INT UNSIGNED NOT NULL DEFAULT 10 COMMENT 'จุดแจ้งเตือนสินค้าใกล้หมด (Low Stock Alert)',
  `cost_per_pack` DECIMAL(12, 2) NOT NULL DEFAULT 0.00 COMMENT 'ต้นทุนมาตรฐานต่อแพ็ค (บาท)',
  `price_per_pack` DECIMAL(12, 2) NOT NULL DEFAULT 0.00 COMMENT 'ราคาขายมาตรฐานต่อแพ็ค (บาท)',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_products_sku` (`sku`),
  KEY `idx_products_category` (`category_id`),
  KEY `idx_products_low_stock` (`is_active`, `stock_packs`, `reorder_point_packs`),
  CONSTRAINT `chk_products_stock_non_negative` CHECK (`stock_packs` >= 0),
  CONSTRAINT `chk_products_units_per_pack` CHECK (`units_per_pack` >= 1),
  CONSTRAINT `fk_products_category`
    FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='สินค้าเครื่องเขียน (คุมสต็อกและราคาขายเป็นแพ็ค พร้อมจุดแจ้งเตือน Low Stock)';

CREATE TABLE IF NOT EXISTS `product_lots` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `product_id` BIGINT UNSIGNED NOT NULL,
  `lot_number` VARCHAR(60) NOT NULL COMMENT 'เลขงวด/ล็อตสินค้า เช่น LOT-202612-A1',
  `received_packs` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'จำนวนที่รับเข้าของล็อตนี้ (แพ็ค)',
  `remaining_packs` INT NOT NULL DEFAULT 0 COMMENT 'จำนวนคงเหลือปัจจุบันของล็อตนี้ (แพ็ค)',
  `cost_per_pack` DECIMAL(12, 2) NOT NULL DEFAULT 0.00 COMMENT 'ต้นทุนรับเข้าต่อแพ็คของล็อตนี้',
  `received_date` DATE NOT NULL,
  `expiry_date` DATE NULL COMMENT 'วันหมดอายุ (ถ้ามี เช่น หมึก/กาว)',
  `supplier_name` VARCHAR(160) NULL,
  `note` VARCHAR(255) NULL,
  `received_by` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_product_lots_product_lot` (`product_id`, `lot_number`),
  KEY `idx_product_lots_fifo` (`product_id`, `received_date`, `remaining_packs`),
  CONSTRAINT `chk_product_lots_remaining_non_negative` CHECK (`remaining_packs` >= 0),
  CONSTRAINT `fk_product_lots_product`
    FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_product_lots_user`
    FOREIGN KEY (`received_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='ตารางงวด/ล็อตสินค้า (Lot/Batch Tracking) เพื่อรองรับการรับเข้าและตัดสต็อกแบบ FIFO';

CREATE TABLE IF NOT EXISTS `stock_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `product_id` BIGINT UNSIGNED NOT NULL,
  `product_lot_id` BIGINT UNSIGNED NULL,
  `movement_type` ENUM('IN', 'OUT', 'ADJUST') NOT NULL COMMENT 'IN=รับเข้า, OUT=ตัดออก, ADJUST=ปรับยอด',
  `qty_packs` INT NOT NULL COMMENT 'จำนวนแพ็คที่เปลี่ยนแปลง (+รับเข้า / -ตัดออก)',
  `before_packs` INT NOT NULL COMMENT 'ยอดสต็อกสินค้าก่อนทำรายการ (แพ็ค)',
  `after_packs` INT NOT NULL COMMENT 'ยอดสต็อกสินค้าหลังทำรายการ (แพ็ค)',
  `reference_type` ENUM('INITIAL', 'GOODS_RECEIPT', 'DELIVERY_ORDER', 'INVOICE', 'ADJUSTMENT') NOT NULL DEFAULT 'ADJUSTMENT',
  `reference_no` VARCHAR(40) NULL COMMENT 'เลขที่เอกสารอ้างอิง เช่น GR-202612-001, DO-202612-001, IV-202612-001',
  `note` VARCHAR(255) NULL,
  `created_by` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_stock_logs_product_created` (`product_id`, `created_at`),
  KEY `idx_stock_logs_lot` (`product_lot_id`),
  KEY `idx_stock_logs_ref` (`reference_type`, `reference_no`),
  CONSTRAINT `fk_stock_logs_product`
    FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_stock_logs_lot`
    FOREIGN KEY (`product_lot_id`) REFERENCES `product_lots` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_stock_logs_user`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='ประวัติการรับเข้าและตัดสต็อกสินค้าเป็นแพ็ค (Stock Movement Ledger)';

-- ============================================================================
-- MODULE 3: CUSTOMER & CONTACT DIRECTORY
-- ============================================================================

CREATE TABLE IF NOT EXISTS `customers` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(30) NOT NULL COMMENT 'รหัสลูกค้า เช่น CUS-001',
  `customer_type` ENUM('corporate', 'individual') NOT NULL DEFAULT 'corporate',
  `company_name` VARCHAR(200) NOT NULL,
  `tax_id` VARCHAR(13) NULL COMMENT 'เลขประจำตัวผู้เสียภาษี 13 หลัก',
  `branch_name` VARCHAR(80) NOT NULL DEFAULT 'สำนักงานใหญ่',
  `address` TEXT NOT NULL,
  `contact_name` VARCHAR(120) NOT NULL,
  `contact_position` VARCHAR(100) NULL,
  `phone` VARCHAR(30) NULL,
  `mobile` VARCHAR(30) NULL,
  `email` VARCHAR(120) NULL,
  `line_id` VARCHAR(80) NULL,
  `credit_days` SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'เครดิตเทอม (วัน) 0 = เงินสด',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_customers_code` (`code`),
  KEY `idx_customers_tax_id` (`tax_id`),
  KEY `idx_customers_company_name` (`company_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='ฐานข้อมูลลูกค้าองค์กร/บุคคลธรรมดา และผู้ติดต่อสำหรับออกเอกสารภาษี';

-- ============================================================================
-- MODULE 4: DOCUMENTS & BILLING (QT / DO / IV) + VAT 7% (exclude, include, none)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `document_sequences` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `doc_type` ENUM('QT', 'DO', 'IV') NOT NULL,
  `year_month` CHAR(6) NOT NULL COMMENT 'รูปแบบ YYYYMM เช่น 202612',
  `last_seq` INT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_doc_seq_type_ym` (`doc_type`, `year_month`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='ตารางรันเลขที่เอกสารอัตโนมัติ (QT-YYYYMM-XXX, DO-YYYYMM-XXX, IV-YYYYMM-XXX)';

-- 4.1 ใบเสนอราคา (Quotations — ออกโดย Sale Marketing / Admin, ไม่ตัดสต็อก)
CREATE TABLE IF NOT EXISTS `quotations` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `doc_no` VARCHAR(20) NOT NULL COMMENT 'รูปแบบ QT-YYYYMM-XXX',
  `customer_id` BIGINT UNSIGNED NOT NULL,
  `issue_date` DATE NOT NULL,
  `valid_until` DATE NOT NULL,
  `vat_mode` ENUM('exclude', 'include', 'none') NOT NULL DEFAULT 'exclude',
  `vat_rate` DECIMAL(5, 2) NOT NULL DEFAULT 7.00,
  `subtotal` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `discount_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `before_vat_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `vat_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `grand_total` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `status` ENUM('draft', 'sent', 'approved', 'rejected', 'expired', 'converted') NOT NULL DEFAULT 'sent',
  `note` TEXT NULL,
  `created_by` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_quotations_doc_no` (`doc_no`),
  KEY `idx_quotations_customer_date` (`customer_id`, `issue_date`),
  KEY `idx_quotations_status` (`status`),
  CONSTRAINT `fk_quotations_customer`
    FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_quotations_user`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='ใบเสนอราคา (QT-YYYYMM-XXX)';

CREATE TABLE IF NOT EXISTS `quotation_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `quotation_id` BIGINT UNSIGNED NOT NULL,
  `line_no` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `product_id` BIGINT UNSIGNED NOT NULL,
  `sku_snapshot` VARCHAR(50) NOT NULL,
  `product_name_snapshot` VARCHAR(200) NOT NULL,
  `pack_unit` VARCHAR(30) NOT NULL DEFAULT 'แพ็ค',
  `units_per_pack` INT UNSIGNED NOT NULL DEFAULT 1,
  `sub_unit_name` VARCHAR(30) NOT NULL DEFAULT 'ชิ้น',
  `qty_packs` INT UNSIGNED NOT NULL,
  `price_per_pack` DECIMAL(12, 2) NOT NULL,
  `discount_amount` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  `line_total` DECIMAL(14, 2) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_quotation_items_parent` (`quotation_id`),
  KEY `idx_quotation_items_product` (`product_id`),
  CONSTRAINT `chk_quotation_items_qty` CHECK (`qty_packs` >= 1),
  CONSTRAINT `fk_quotation_items_quotation`
    FOREIGN KEY (`quotation_id`) REFERENCES `quotations` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_quotation_items_product`
    FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='รายการสินค้าย่อยในใบเสนอราคา (หน่วย: แพ็ค)';

-- 4.2 ใบส่งสินค้า (Delivery Orders — ออกโดย Store / Admin, ตัดสต็อกเป็นแพ็ค)
CREATE TABLE IF NOT EXISTS `delivery_orders` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `doc_no` VARCHAR(20) NOT NULL COMMENT 'รูปแบบ DO-YYYYMM-XXX',
  `quotation_id` BIGINT UNSIGNED NULL COMMENT 'อ้างอิงใบเสนอราคา (ถ้ามี)',
  `invoice_id` BIGINT UNSIGNED NULL COMMENT 'อ้างอิงใบกำกับภาษี/ใบแจ้งหนี้ (ถ้ามี)',
  `customer_id` BIGINT UNSIGNED NOT NULL,
  `issue_date` DATE NOT NULL,
  `delivery_date` DATE NOT NULL,
  `shipping_address` TEXT NULL,
  `vat_mode` ENUM('exclude', 'include', 'none') NOT NULL DEFAULT 'exclude',
  `vat_rate` DECIMAL(5, 2) NOT NULL DEFAULT 7.00,
  `subtotal` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `discount_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `before_vat_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `vat_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `grand_total` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `stock_deducted` TINYINT(1) NOT NULL DEFAULT 1,
  `status` ENUM('draft', 'preparing', 'shipped', 'partial_delivered', 'delivered', 'cancelled') NOT NULL DEFAULT 'delivered',
  `note` TEXT NULL,
  `created_by` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_delivery_orders_doc_no` (`doc_no`),
  KEY `idx_delivery_orders_customer_date` (`customer_id`, `issue_date`),
  KEY `idx_delivery_orders_quotation` (`quotation_id`),
  CONSTRAINT `fk_delivery_orders_quotation`
    FOREIGN KEY (`quotation_id`) REFERENCES `quotations` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_delivery_orders_customer`
    FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_delivery_orders_user`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='ใบส่งสินค้า (DO-YYYYMM-XXX) พร้อมตัดสต็อกคลังเป็นแพ็ค';

CREATE TABLE IF NOT EXISTS `delivery_order_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `delivery_order_id` BIGINT UNSIGNED NOT NULL,
  `line_no` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `product_id` BIGINT UNSIGNED NOT NULL,
  `product_lot_id` BIGINT UNSIGNED NULL COMMENT 'ล็อตสินค้าที่ตัดสต็อกออก',
  `sku_snapshot` VARCHAR(50) NOT NULL,
  `product_name_snapshot` VARCHAR(200) NOT NULL,
  `pack_unit` VARCHAR(30) NOT NULL DEFAULT 'แพ็ค',
  `units_per_pack` INT UNSIGNED NOT NULL DEFAULT 1,
  `sub_unit_name` VARCHAR(30) NOT NULL DEFAULT 'ชิ้น',
  `qty_packs` INT UNSIGNED NOT NULL,
  `delivered_packs` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'จำนวนแพ็คที่จัดส่งไปแล้วสะสม (ค้างส่ง = qty_packs - delivered_packs)',
  `price_per_pack` DECIMAL(12, 2) NOT NULL,
  `discount_amount` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  `line_total` DECIMAL(14, 2) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_delivery_order_items_parent` (`delivery_order_id`),
  KEY `idx_delivery_order_items_product` (`product_id`),
  KEY `idx_delivery_order_items_lot` (`product_lot_id`),
  CONSTRAINT `chk_delivery_order_items_qty` CHECK (`qty_packs` >= 1),
  CONSTRAINT `fk_delivery_order_items_do`
    FOREIGN KEY (`delivery_order_id`) REFERENCES `delivery_orders` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_delivery_order_items_product`
    FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_delivery_order_items_lot`
    FOREIGN KEY (`product_lot_id`) REFERENCES `product_lots` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='รายการสินค้าย่อยในใบส่งสินค้า (หน่วย: แพ็ค พร้อมระบุ Lot และยอดส่งสะสม)';

CREATE TABLE IF NOT EXISTS `delivery_order_shipments` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `delivery_order_id` BIGINT UNSIGNED NOT NULL,
  `round_no` SMALLINT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'รอบการจัดส่งครั้งที่ 1, 2, 3...',
  `shipped_date` DATE NOT NULL,
  `total_packs` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'จำนวนแพ็ครวมที่ส่งในรอบนี้',
  `items_summary` TEXT NOT NULL COMMENT 'สรุปรายการสินค้าที่ส่งในรอบนี้',
  `note` VARCHAR(255) NULL,
  `created_by` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_do_shipments_do_round` (`delivery_order_id`, `round_no`),
  CONSTRAINT `fk_do_shipments_do`
    FOREIGN KEY (`delivery_order_id`) REFERENCES `delivery_orders` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_do_shipments_user`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='ประวัติรอบการจัดส่งสินค้า (ทยอยส่ง/ส่งยอดค้างส่ง) อ้างอิงใบส่งสินค้าเดิม';

-- 4.3 ใบเสร็จ / ใบกำกับภาษี / ใบแจ้งหนี้ (Invoices — ออกโดย Accounting / Admin)
CREATE TABLE IF NOT EXISTS `invoices` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `doc_no` VARCHAR(20) NOT NULL COMMENT 'รูปแบบ IV-YYYYMM-XXX',
  `invoice_kind` ENUM('tax_invoice_receipt', 'commercial_invoice') NOT NULL DEFAULT 'tax_invoice_receipt',
  `quotation_id` BIGINT UNSIGNED NULL,
  `delivery_order_id` BIGINT UNSIGNED NULL,
  `customer_id` BIGINT UNSIGNED NOT NULL,
  `issue_date` DATE NOT NULL,
  `due_date` DATE NOT NULL,
  `vat_mode` ENUM('exclude', 'include', 'none') NOT NULL DEFAULT 'exclude',
  `vat_rate` DECIMAL(5, 2) NOT NULL DEFAULT 7.00,
  `subtotal` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `discount_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `before_vat_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `vat_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `grand_total` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  `stock_deducted` TINYINT(1) NOT NULL DEFAULT 1,
  `payment_status` ENUM('unpaid', 'partial', 'paid', 'void') NOT NULL DEFAULT 'paid',
  `paid_at` DATETIME NULL,
  `note` TEXT NULL,
  `created_by` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_invoices_doc_no` (`doc_no`),
  KEY `idx_invoices_customer_date` (`customer_id`, `issue_date`),
  KEY `idx_invoices_issue_date_status` (`issue_date`, `payment_status`),
  KEY `idx_invoices_vat_mode` (`vat_mode`, `issue_date`),
  KEY `idx_invoices_do` (`delivery_order_id`),
  CONSTRAINT `fk_invoices_quotation`
    FOREIGN KEY (`quotation_id`) REFERENCES `quotations` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_invoices_delivery_order`
    FOREIGN KEY (`delivery_order_id`) REFERENCES `delivery_orders` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_invoices_customer`
    FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_invoices_user`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='ใบกำกับภาษี / ใบเสร็จรับเงิน / ใบแจ้งหนี้ (IV-YYYYMM-XXX) รองรับ VAT 7% 3 โหมด';

CREATE TABLE IF NOT EXISTS `invoice_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `invoice_id` BIGINT UNSIGNED NOT NULL,
  `line_no` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `product_id` BIGINT UNSIGNED NOT NULL,
  `product_lot_id` BIGINT UNSIGNED NULL,
  `sku_snapshot` VARCHAR(50) NOT NULL,
  `product_name_snapshot` VARCHAR(200) NOT NULL,
  `pack_unit` VARCHAR(30) NOT NULL DEFAULT 'แพ็ค',
  `units_per_pack` INT UNSIGNED NOT NULL DEFAULT 1,
  `sub_unit_name` VARCHAR(30) NOT NULL DEFAULT 'ชิ้น',
  `qty_packs` INT UNSIGNED NOT NULL,
  `price_per_pack` DECIMAL(12, 2) NOT NULL,
  `discount_amount` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  `line_total` DECIMAL(14, 2) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_invoice_items_parent` (`invoice_id`),
  KEY `idx_invoice_items_product` (`product_id`),
  KEY `idx_invoice_items_lot` (`product_lot_id`),
  CONSTRAINT `chk_invoice_items_qty` CHECK (`qty_packs` >= 1),
  CONSTRAINT `fk_invoice_items_invoice`
    FOREIGN KEY (`invoice_id`) REFERENCES `invoices` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_invoice_items_product`
    FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_invoice_items_lot`
    FOREIGN KEY (`product_lot_id`) REFERENCES `product_lots` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='รายการสินค้าย่อยในใบกำกับภาษี/ใบเสร็จรับเงิน (หน่วย: แพ็ค)';

-- ============================================================================
-- MODULE 5: REPORTING VIEWS (LOW STOCK ALERT, YoY COMPARE REPORT, VAT SUMMARY)
-- ============================================================================

-- 5.1 View แจ้งเตือนสินค้าใกล้หมดสต็อก (Low Stock Alert สำหรับ Store / Admin)
CREATE OR REPLACE VIEW `v_low_stock_products` AS
SELECT
  p.id AS product_id,
  p.sku,
  p.name AS product_name,
  c.name AS category_name,
  p.pack_unit,
  p.units_per_pack,
  p.sub_unit_name,
  p.stock_packs,
  p.reorder_point_packs,
  (p.reorder_point_packs - p.stock_packs) AS deficit_packs,
  CASE
    WHEN p.stock_packs = 0 THEN 'OUT_OF_STOCK'
    ELSE 'LOW_STOCK'
  END AS alert_status
FROM `products` p
JOIN `categories` c ON c.id = p.category_id
WHERE p.is_active = 1
  AND p.stock_packs <= p.reorder_point_packs;

-- 5.2 View สรุปยอดขายรายเดือน-รายปีแยกตามสินค้า (สำหรับ Compare Report YoY)
CREATE OR REPLACE VIEW `v_monthly_product_sales_yoy` AS
SELECT
  YEAR(i.issue_date) AS sales_year,
  MONTH(i.issue_date) AS sales_month,
  c.id AS category_id,
  c.name AS category_name,
  p.id AS product_id,
  p.sku,
  p.name AS product_name,
  SUM(ii.qty_packs) AS total_packs_sold,
  SUM(ii.line_total) AS gross_sales_amount,
  COUNT(DISTINCT i.id) AS invoice_count
FROM `invoices` i
JOIN `invoice_items` ii ON ii.invoice_id = i.id
JOIN `products` p ON p.id = ii.product_id
JOIN `categories` c ON c.id = p.category_id
WHERE i.payment_status <> 'void'
GROUP BY
  YEAR(i.issue_date),
  MONTH(i.issue_date),
  c.id,
  c.name,
  p.id,
  p.sku,
  p.name;

-- 5.3 View สรุปภาษีขาย (Output VAT 7%) และสรุปยอดขายประจำเดือน
CREATE OR REPLACE VIEW `v_monthly_vat_summary` AS
SELECT
  YEAR(i.issue_date) AS tax_year,
  MONTH(i.issue_date) AS tax_month,
  i.vat_mode,
  COUNT(*) AS invoice_count,
  SUM(i.before_vat_amount) AS total_before_vat,
  SUM(i.vat_amount) AS total_vat_amount,
  SUM(i.grand_total) AS total_grand_amount
FROM `invoices` i
WHERE i.payment_status <> 'void'
GROUP BY
  YEAR(i.issue_date),
  MONTH(i.issue_date),
  i.vat_mode;

-- 5.4 View สรุปยอดสต็อกประจำเดือน (5 คอลัมน์: ชื่อสินค้า, ยอดคงเหลือปัจจุบัน, ยอดนำเข้า, ยอดสินค้าออก, ยอดคงเหลือในเดือนนั้นๆ)
CREATE OR REPLACE VIEW `v_monthly_stock_summary` AS
SELECT
  DATE_FORMAT(sl.created_at, '%Y-%m') AS stock_year_month,
  p.id AS product_id,
  p.sku,
  p.name AS product_name,
  p.stock_packs AS current_stock_packs,
  SUM(CASE WHEN sl.qty_packs > 0 THEN sl.qty_packs ELSE 0 END) AS total_in_packs,
  SUM(CASE WHEN sl.qty_packs < 0 THEN ABS(sl.qty_packs) ELSE 0 END) AS total_out_packs,
  SUBSTRING_INDEX(
    GROUP_CONCAT(sl.after_packs ORDER BY sl.created_at DESC, sl.id DESC),
    ',',
    1
  ) + 0 AS month_end_stock_packs
FROM `stock_logs` sl
JOIN `products` p ON p.id = sl.product_id
GROUP BY
  DATE_FORMAT(sl.created_at, '%Y-%m'),
  p.id,
  p.sku,
  p.name,
  p.stock_packs;

SET FOREIGN_KEY_CHECKS = 1;
