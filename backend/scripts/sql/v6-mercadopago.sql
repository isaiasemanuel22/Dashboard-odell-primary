-- v6 fase 2 (§29.6): cobro con Mercado Pago (links de pago y QR de feria).
-- NO se ejecuta desde el repo: aplicarlo a mano (primero local, después Heroku con OK de Isaías).
-- Equivale al modelo PaymentLink de backend/prisma/schema.prisma (Float = DOUBLE en MySQL).
-- Es aditivo: solo crea una tabla nueva.

CREATE TABLE payment_links (
  id VARCHAR(64) NOT NULL,
  kind VARCHAR(16) NOT NULL,
  ref_id VARCHAR(64) NOT NULL,
  amount DOUBLE NOT NULL,
  deposit BOOLEAN NOT NULL DEFAULT false,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  mp_preference_id VARCHAR(128) NULL,
  mp_order_id VARCHAR(128) NULL,
  url TEXT NULL,
  qr_data TEXT NULL,
  payload JSON NULL,
  expires_at DATETIME(3) NOT NULL,
  paid_at DATETIME(3) NULL,
  mp_payment_id VARCHAR(64) NULL,
  fee DOUBLE NULL,
  result_ref_id VARCHAR(64) NULL,
  error TEXT NULL,
  created_by_user_id VARCHAR(128) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE INDEX payment_links_mp_payment_id_key (mp_payment_id),
  INDEX payment_links_kind_ref_id_idx (kind, ref_id),
  INDEX payment_links_status_idx (status)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
