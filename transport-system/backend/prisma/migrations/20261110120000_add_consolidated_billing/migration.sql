-- Migration: Add Consolidated Billing Support
-- Created: 2026-11-10
-- Description: Adds InvoiceLineItem model, removes unique constraint on Invoice.trip_id, adds invoice_type enum

-- Create InvoiceType enum
DO $$ BEGIN
    CREATE TYPE "InvoiceType" AS ENUM ('SINGLE_TRIP', 'CONSOLIDATED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Remove unique constraint on invoices.trip_id (idx_invoices_trip is an index, not unique)
-- The unique constraint was on booking_id only, trip_id is just an index
-- So we don't need to drop any unique constraint on trip_id

-- Add invoice_type column to invoices table
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "invoice_type" "InvoiceType" NOT NULL DEFAULT 'SINGLE_TRIP';

-- Create index on invoice_type
CREATE INDEX IF NOT EXISTS "idx_invoices_type" ON "invoices"("invoice_type");

-- Create invoice_line_items table
CREATE TABLE IF NOT EXISTS "invoice_line_items" (
    "line_id" SERIAL PRIMARY KEY,
    "invoice_id" INTEGER NOT NULL,
    "trip_id" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "qty" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "rate" DOUBLE PRECISION NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "sac_code" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Add foreign key constraints
ALTER TABLE "invoice_line_items" 
    ADD CONSTRAINT "invoice_line_items_invoice_id_fkey" 
    FOREIGN KEY ("invoice_id") REFERENCES "invoices"("invoice_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "invoice_line_items" 
    ADD CONSTRAINT "invoice_line_items_trip_id_fkey" 
    FOREIGN KEY ("trip_id") REFERENCES "trips"("trip_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Create indexes
CREATE INDEX IF NOT EXISTS "idx_invoice_line_items_invoice" ON "invoice_line_items"("invoice_id");
CREATE INDEX IF NOT EXISTS "idx_invoice_line_items_trip" ON "invoice_line_items"("trip_id");

-- Update updated_at trigger for invoice_line_items
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_invoice_line_items_updated_at ON "invoice_line_items";
CREATE TRIGGER update_invoice_line_items_updated_at
    BEFORE UPDATE ON "invoice_line_items"
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();