--
-- PostgreSQL database dump
--

\restrict srAL92nfhhc2kOnr5bO8GmBj67ecejcCqzJtAhkCWuWqbRhIvmC3EcMDak8J6gQ

-- Dumped from database version 16.14 (Homebrew)
-- Dumped by pg_dump version 16.14 (Homebrew)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: btree_gist; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;


--
-- Name: EXTENSION btree_gist; Type: COMMENT; Schema: -; Owner: 
--

COMMENT ON EXTENSION btree_gist IS 'support for indexing common datatypes in GiST';


--
-- Name: AdminRole; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."AdminRole" AS ENUM (
    'super_admin',
    'admin',
    'operator'
);


ALTER TYPE public."AdminRole" OWNER TO rahulraj;

--
-- Name: AdvanceType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."AdvanceType" AS ENUM (
    'DRIVER_ADVANCE',
    'FUEL_ADVANCE',
    'OWNER_ADVANCE',
    'OTHER'
);


ALTER TYPE public."AdvanceType" OWNER TO rahulraj;

--
-- Name: AssignmentStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."AssignmentStatus" AS ENUM (
    'active'
);


ALTER TYPE public."AssignmentStatus" OWNER TO rahulraj;

--
-- Name: BookingStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."BookingStatus" AS ENUM (
    'pending',
    'confirmed',
    'driver_assigned',
    'pickup_completed',
    'in_transit',
    'delivered',
    'cancelled',
    'completed'
);


ALTER TYPE public."BookingStatus" OWNER TO rahulraj;

--
-- Name: DeliveryStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."DeliveryStatus" AS ENUM (
    'booking_confirmed',
    'driver_assigned',
    'pickup_in_progress',
    'pickup_completed',
    'in_transit',
    'out_for_delivery',
    'delivered'
);


ALTER TYPE public."DeliveryStatus" OWNER TO rahulraj;

--
-- Name: EnquiryActorType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."EnquiryActorType" AS ENUM (
    'CUSTOMER',
    'ADMIN',
    'DRIVER',
    'PARTNER',
    'SYSTEM'
);


ALTER TYPE public."EnquiryActorType" OWNER TO rahulraj;

--
-- Name: EnquiryEventType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."EnquiryEventType" AS ENUM (
    'ENQUIRY_CREATED',
    'ADMIN_VIEWED',
    'STATUS_CHANGED',
    'VEHICLE_ASSIGNED',
    'DRIVER_ASSIGNED',
    'PARTNER_ASSIGNED',
    'REASSIGNED',
    'QUOTE_CREATED',
    'QUOTE_SENT',
    'QUOTE_UPDATED',
    'CUSTOMER_ACCEPTED',
    'CUSTOMER_REJECTED',
    'CUSTOMER_CANCELLED',
    'DRIVER_REASSIGNMENT_REQUESTED',
    'DRIVER_ISSUE_REPORTED',
    'BOOKING_CREATED',
    'TRIP_LINKED',
    'NOTE_ADDED',
    'QUOTATION_SAVED',
    'QUOTATION_DOWNLOADED',
    'QUOTATION_CONFIRMED',
    'ASSIGNMENT_RELEASED',
    'CUSTOMER_REVISION_REQUESTED'
);


ALTER TYPE public."EnquiryEventType" OWNER TO rahulraj;

--
-- Name: EnquiryPriceStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."EnquiryPriceStatus" AS ENUM (
    'NOT_QUOTED',
    'ESTIMATED',
    'QUOTED',
    'SENT',
    'ACCEPTED',
    'REJECTED',
    'CANCELLED'
);


ALTER TYPE public."EnquiryPriceStatus" OWNER TO rahulraj;

--
-- Name: EnquirySource; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."EnquirySource" AS ENUM (
    'ONLINE',
    'ADMIN',
    'PHONE',
    'WHATSAPP',
    'REFERRAL',
    'WALK_IN',
    'OTHER'
);


ALTER TYPE public."EnquirySource" OWNER TO rahulraj;

--
-- Name: EnquiryStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."EnquiryStatus" AS ENUM (
    'ENQUIRY_SUBMITTED',
    'ADMIN_REVIEW',
    'ASSIGNMENT_PENDING',
    'VEHICLE_ASSIGNED',
    'DRIVER_ASSIGNED',
    'QUOTE_READY',
    'AWAITING_CUSTOMER_ACCEPTANCE',
    'CUSTOMER_ACCEPTED',
    'CUSTOMER_REJECTED',
    'CONFIRMED',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED',
    'ON_HOLD',
    'LOST',
    'CONVERTED_TO_ORDER'
);


ALTER TYPE public."EnquiryStatus" OWNER TO rahulraj;

--
-- Name: EnquiryWorkflowType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."EnquiryWorkflowType" AS ENUM (
    'ONLINE_QUOTE_APPROVAL',
    'ADMIN_DIRECT_ORDER'
);


ALTER TYPE public."EnquiryWorkflowType" OWNER TO rahulraj;

--
-- Name: ExpensePaidBy; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."ExpensePaidBy" AS ENUM (
    'BIHAR_TRANSPORT',
    'TRANSPORT_OWNER'
);


ALTER TYPE public."ExpensePaidBy" OWNER TO rahulraj;

--
-- Name: FinancialTransactionType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."FinancialTransactionType" AS ENUM (
    'CUSTOMER_PAYMENT',
    'DRIVER_ADVANCE',
    'FUEL_ADVANCE',
    'OWNER_ADVANCE',
    'DRIVER_SETTLEMENT',
    'OWNER_SETTLEMENT',
    'COMMISSION',
    'ADJUSTMENT',
    'REFUND',
    'CLIENT_PAYMENT',
    'TRIP_EXPENSE',
    'EXPENSE_REIMBURSEMENT',
    'REVERSAL'
);


ALTER TYPE public."FinancialTransactionType" OWNER TO rahulraj;

--
-- Name: FuelType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."FuelType" AS ENUM (
    'DIESEL',
    'PETROL',
    'CNG',
    'OTHER'
);


ALTER TYPE public."FuelType" OWNER TO rahulraj;

--
-- Name: InvoiceStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."InvoiceStatus" AS ENUM (
    'PENDING',
    'GENERATED',
    'PAID',
    'CANCELLED',
    'PARTIALLY_PAID'
);


ALTER TYPE public."InvoiceStatus" OWNER TO rahulraj;

--
-- Name: InvoiceType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."InvoiceType" AS ENUM (
    'SINGLE_TRIP',
    'CONSOLIDATED'
);


ALTER TYPE public."InvoiceType" OWNER TO rahulraj;

--
-- Name: LedgerTransactionType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."LedgerTransactionType" AS ENUM (
    'booking_income',
    'commission',
    'fuel_advance',
    'driver_advance',
    'toll',
    'repair',
    'penalty',
    'bonus',
    'cash',
    'online_transfer',
    'other_expense',
    'partner_payable',
    'partner_receivable',
    'settlement_payment',
    'settlement_receipt'
);


ALTER TYPE public."LedgerTransactionType" OWNER TO rahulraj;

--
-- Name: OpeningBalancePartyType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."OpeningBalancePartyType" AS ENUM (
    'CUSTOMER',
    'VENDOR',
    'DRIVER',
    'PETROL_PUMP'
);


ALTER TYPE public."OpeningBalancePartyType" OWNER TO rahulraj;

--
-- Name: PartnerDocumentType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."PartnerDocumentType" AS ENUM (
    'gst',
    'pan',
    'aadhaar',
    'rc',
    'insurance',
    'bank_details',
    'other'
);


ALTER TYPE public."PartnerDocumentType" OWNER TO rahulraj;

--
-- Name: PartnerStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."PartnerStatus" AS ENUM (
    'active',
    'inactive',
    'suspended'
);


ALTER TYPE public."PartnerStatus" OWNER TO rahulraj;

--
-- Name: PaymentStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."PaymentStatus" AS ENUM (
    'PENDING',
    'PARTIAL',
    'PAID',
    'CANCELLED',
    'REFUNDED'
);


ALTER TYPE public."PaymentStatus" OWNER TO rahulraj;

--
-- Name: PetrolPumpBillStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."PetrolPumpBillStatus" AS ENUM (
    'PENDING',
    'PARTIALLY_PAID',
    'PAID',
    'CANCELLED'
);


ALTER TYPE public."PetrolPumpBillStatus" OWNER TO rahulraj;

--
-- Name: PetrolPumpPaymentMethod; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."PetrolPumpPaymentMethod" AS ENUM (
    'CASH',
    'BANK_TRANSFER',
    'UPI',
    'CHEQUE',
    'OTHER'
);


ALTER TYPE public."PetrolPumpPaymentMethod" OWNER TO rahulraj;

--
-- Name: QuotationGstType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."QuotationGstType" AS ENUM (
    'RCM',
    'FORWARD_CHARGE',
    'EXEMPT'
);


ALTER TYPE public."QuotationGstType" OWNER TO rahulraj;

--
-- Name: QuotationMilestoneAmountType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."QuotationMilestoneAmountType" AS ENUM (
    'FIXED',
    'PERCENTAGE'
);


ALTER TYPE public."QuotationMilestoneAmountType" OWNER TO rahulraj;

--
-- Name: QuotationPaymentScheduleType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."QuotationPaymentScheduleType" AS ENUM (
    'FULL_PAYMENT_IN_ADVANCE',
    'BOOKING_ADVANCE_BALANCE',
    'CUSTOM'
);


ALTER TYPE public."QuotationPaymentScheduleType" OWNER TO rahulraj;

--
-- Name: QuotationRateType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."QuotationRateType" AS ENUM (
    'FIXED',
    'PER_UNIT'
);


ALTER TYPE public."QuotationRateType" OWNER TO rahulraj;

--
-- Name: QuotationStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."QuotationStatus" AS ENUM (
    'DRAFT',
    'RATE_QUOTED',
    'SENT',
    'CONVERTED'
);


ALTER TYPE public."QuotationStatus" OWNER TO rahulraj;

--
-- Name: QuoteStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."QuoteStatus" AS ENUM (
    'PENDING',
    'PREPARING',
    'DRIVER_RESERVED',
    'VEHICLE_RESERVED',
    'QUOTE_SENT',
    'WAITING_CUSTOMER_APPROVAL',
    'ACCEPTED',
    'REJECTED',
    'EXPIRED'
);


ALTER TYPE public."QuoteStatus" OWNER TO rahulraj;

--
-- Name: ReservationStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."ReservationStatus" AS ENUM (
    'ACTIVE',
    'CONVERTED',
    'RELEASED',
    'EXPIRED'
);


ALTER TYPE public."ReservationStatus" OWNER TO rahulraj;

--
-- Name: SettlementStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."SettlementStatus" AS ENUM (
    'pending',
    'paid',
    'partially_paid',
    'cancelled',
    'locked'
);


ALTER TYPE public."SettlementStatus" OWNER TO rahulraj;

--
-- Name: TransactionDirection; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."TransactionDirection" AS ENUM (
    'DEBIT',
    'CREDIT'
);


ALTER TYPE public."TransactionDirection" OWNER TO rahulraj;

--
-- Name: TransactionParty; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."TransactionParty" AS ENUM (
    'BIHAR_TRANSPORT',
    'CUSTOMER',
    'CLIENT',
    'TRANSPORT_OWNER',
    'DRIVER',
    'VENDOR',
    'OTHER'
);


ALTER TYPE public."TransactionParty" OWNER TO rahulraj;

--
-- Name: TripDocumentStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."TripDocumentStatus" AS ENUM (
    'PENDING',
    'PRESENT',
    'VERIFIED',
    'REJECTED',
    'EXPIRED'
);


ALTER TYPE public."TripDocumentStatus" OWNER TO rahulraj;

--
-- Name: TripDocumentType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."TripDocumentType" AS ENUM (
    'LR',
    'GR',
    'INVOICE',
    'E_WAY_BILL',
    'INSURANCE',
    'PERMIT',
    'FITNESS',
    'RC',
    'POD',
    'OTHER'
);


ALTER TYPE public."TripDocumentType" OWNER TO rahulraj;

--
-- Name: TripExpenseType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."TripExpenseType" AS ENUM (
    'DRIVER',
    'DIESEL',
    'TOLL',
    'LOADING',
    'UNLOADING',
    'OWNER',
    'MAINTENANCE',
    'OTHER',
    'LABOUR',
    'DOCUMENTATION',
    'PARKING',
    'LOCAL_TRANSPORT',
    'CUSTOMER_RELATED',
    'COMMUNICATION'
);


ALTER TYPE public."TripExpenseType" OWNER TO rahulraj;

--
-- Name: TripFinancialStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."TripFinancialStatus" AS ENUM (
    'DRAFT',
    'CALCULATED',
    'ADJUSTED',
    'SETTLED',
    'CLOSED'
);


ALTER TYPE public."TripFinancialStatus" OWNER TO rahulraj;

--
-- Name: TripPaymentCategory; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."TripPaymentCategory" AS ENUM (
    'CLIENT_PAYMENT',
    'OWNER_PAYMENT',
    'DRIVER_PAYMENT'
);


ALTER TYPE public."TripPaymentCategory" OWNER TO rahulraj;

--
-- Name: TripPaymentType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."TripPaymentType" AS ENUM (
    'ADVANCE',
    'PARTIAL',
    'FULL',
    'SETTLEMENT',
    'OTHER'
);


ALTER TYPE public."TripPaymentType" OWNER TO rahulraj;

--
-- Name: TripSourceType; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."TripSourceType" AS ENUM (
    'ONLINE_BOOKING',
    'OFFLINE_CLIENT',
    'DIRECT',
    'MANUAL',
    'ADMIN_ASSISTED'
);


ALTER TYPE public."TripSourceType" OWNER TO rahulraj;

--
-- Name: TripStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."TripStatus" AS ENUM (
    'PENDING',
    'ASSIGNED',
    'TO_LOADING_POINT',
    'AT_LOADING_POINT',
    'LOADED',
    'DISPATCHED',
    'IN_TRANSIT',
    'DELIVERED',
    'COMPLETED',
    'CANCELLED'
);


ALTER TYPE public."TripStatus" OWNER TO rahulraj;

--
-- Name: TruckStatus; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."TruckStatus" AS ENUM (
    'available',
    'on_trip',
    'maintenance',
    'off_road'
);


ALTER TYPE public."TruckStatus" OWNER TO rahulraj;

--
-- Name: UserRole; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."UserRole" AS ENUM (
    'customer',
    'driver',
    'admin',
    'partner'
);


ALTER TYPE public."UserRole" OWNER TO rahulraj;

--
-- Name: VehicleHireBillingTo; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."VehicleHireBillingTo" AS ENUM (
    'CONSIGNOR',
    'CONSIGNEE',
    'THIRD_PARTY',
    'VEHICLE_VENDOR'
);


ALTER TYPE public."VehicleHireBillingTo" OWNER TO rahulraj;

--
-- Name: VehicleHireBusinessModel; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."VehicleHireBusinessModel" AS ENUM (
    'COMMISSION',
    'CONTRACT'
);


ALTER TYPE public."VehicleHireBusinessModel" OWNER TO rahulraj;

--
-- Name: VehicleHireRateBasis; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public."VehicleHireRateBasis" AS ENUM (
    'FIXED',
    'PER_TON',
    'PER_KG',
    'PER_DAY',
    'MONTHLY',
    'TRANSPORT_COMMISSION',
    'NET_FREIGHT'
);


ALTER TYPE public."VehicleHireRateBasis" OWNER TO rahulraj;

--
-- Name: trip_expense_type; Type: TYPE; Schema: public; Owner: rahulraj
--

CREATE TYPE public.trip_expense_type AS ENUM (
    'DRIVER',
    'DIESEL',
    'TOLL',
    'LOADING',
    'UNLOADING',
    'OWNER',
    'MAINTENANCE',
    'LABOUR',
    'DOCUMENTATION',
    'PARKING',
    'LOCAL_TRANSPORT',
    'CUSTOMER_RELATED',
    'COMMUNICATION',
    'OTHER'
);


ALTER TYPE public.trip_expense_type OWNER TO rahulraj;

--
-- Name: check_driver_availability_on_trip(); Type: FUNCTION; Schema: public; Owner: rahulraj
--

CREATE FUNCTION public.check_driver_availability_on_trip() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    AS $$
DECLARE
    active_trip_count INTEGER;
BEGIN
    -- Only check when status is being set to 'available' or 'is_available' = true
    IF TG_OP = 'UPDATE' THEN
        IF (NEW.status = 'available' AND OLD.status IS DISTINCT FROM 'available')
           OR (NEW.is_available = true AND OLD.is_available IS DISTINCT FROM true) THEN
            
            -- Check for operational active trips (not completed/cancelled)
            SELECT COUNT(*) INTO active_trip_count
            FROM trips
            WHERE driver_id = NEW.driver_id
              AND status IN ('DISPATCHED', 'IN_TRANSIT', 'LOADED', 'AT_LOADING_POINT', 'TO_LOADING_POINT', 'ASSIGNED');
            
            IF active_trip_count > 0 THEN
                RAISE EXCEPTION 'Cannot set driver to available: driver has % operational active trip(s)', active_trip_count
                USING ERRCODE = 'check_violation';
            END IF;
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.check_driver_availability_on_trip() OWNER TO rahulraj;

--
-- Name: check_driver_license_unique(); Type: FUNCTION; Schema: public; Owner: rahulraj
--

CREATE FUNCTION public.check_driver_license_unique() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    AS $$
DECLARE
    existing_count INTEGER;
BEGIN
    -- Only validate when license_number is provided (not null/empty)
    IF NEW.license_number IS NULL OR NEW.license_number = '' THEN
        RETURN NEW;
    END IF;
    
    -- On INSERT: check if license already exists
    IF TG_OP = 'INSERT' THEN
        SELECT COUNT(*) INTO existing_count
        FROM drivers
        WHERE license_number = NEW.license_number;
        
        IF existing_count > 0 THEN
            RAISE EXCEPTION 'Driver with license number % already exists', NEW.license_number
            USING ERRCODE = 'unique_violation';
        END IF;
    
    -- On UPDATE: only check if license_number field actually changed
    ELSIF TG_OP = 'UPDATE' AND OLD.license_number IS DISTINCT FROM NEW.license_number THEN
        SELECT COUNT(*) INTO existing_count
        FROM drivers
        WHERE license_number = NEW.license_number;
        
        IF existing_count > 0 THEN
            RAISE EXCEPTION 'Driver with license number % already exists', NEW.license_number
            USING ERRCODE = 'unique_violation';
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.check_driver_license_unique() OWNER TO rahulraj;

--
-- Name: check_driver_mobile_unique(); Type: FUNCTION; Schema: public; Owner: rahulraj
--

CREATE FUNCTION public.check_driver_mobile_unique() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    AS $$
DECLARE
    existing_count INTEGER;
BEGIN
    -- On INSERT: check if mobile already exists
    IF TG_OP = 'INSERT' THEN
        SELECT COUNT(*) INTO existing_count
        FROM drivers
        WHERE mobile = NEW.mobile;
        
        IF existing_count > 0 THEN
            RAISE EXCEPTION 'Driver with mobile % already exists', NEW.mobile
            USING ERRCODE = 'unique_violation';
        END IF;
    
    -- On UPDATE: only check if mobile field actually changed
    ELSIF TG_OP = 'UPDATE' AND OLD.mobile IS DISTINCT FROM NEW.mobile THEN
        SELECT COUNT(*) INTO existing_count
        FROM drivers
        WHERE mobile = NEW.mobile;
        
        IF existing_count > 0 THEN
            RAISE EXCEPTION 'Driver with mobile % already exists', NEW.mobile
            USING ERRCODE = 'unique_violation';
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.check_driver_mobile_unique() OWNER TO rahulraj;

--
-- Name: check_driver_vehicle_assignment(); Type: FUNCTION; Schema: public; Owner: rahulraj
--

CREATE FUNCTION public.check_driver_vehicle_assignment() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    AS $$
DECLARE
    existing_vehicle_id INTEGER;
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.current_vehicle_id IS DISTINCT FROM NEW.current_vehicle_id THEN
        IF NEW.current_vehicle_id IS NOT NULL THEN
            -- Check if this vehicle is already assigned to another driver
            SELECT current_vehicle_id INTO existing_vehicle_id
            FROM drivers
            WHERE current_vehicle_id = NEW.current_vehicle_id
              AND driver_id != NEW.driver_id
              AND status IN ('available', 'on_trip', 'assigned');
            
            IF existing_vehicle_id IS NOT NULL THEN
                RAISE EXCEPTION 'Vehicle % is already assigned to another driver', NEW.current_vehicle_id
                USING ERRCODE = 'check_violation';
            END IF;
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.check_driver_vehicle_assignment() OWNER TO rahulraj;

--
-- Name: check_transport_vehicle_number_unique(); Type: FUNCTION; Schema: public; Owner: rahulraj
--

CREATE FUNCTION public.check_transport_vehicle_number_unique() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    AS $$
DECLARE
    existing_count INTEGER;
BEGIN
    -- On INSERT: check if vehicle_number already exists
    IF TG_OP = 'INSERT' THEN
        SELECT COUNT(*) INTO existing_count
        FROM transport_vehicles
        WHERE vehicle_number = NEW.vehicle_number;
        
        IF existing_count > 0 THEN
            RAISE EXCEPTION 'Vehicle with registration number % already exists', NEW.vehicle_number
            USING ERRCODE = 'unique_violation';
        END IF;
    
    -- On UPDATE: only check if vehicle_number field actually changed
    ELSIF TG_OP = 'UPDATE' AND OLD.vehicle_number IS DISTINCT FROM NEW.vehicle_number THEN
        SELECT COUNT(*) INTO existing_count
        FROM transport_vehicles
        WHERE vehicle_number = NEW.vehicle_number;
        
        IF existing_count > 0 THEN
            RAISE EXCEPTION 'Vehicle with registration number % already exists', NEW.vehicle_number
            USING ERRCODE = 'unique_violation';
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.check_transport_vehicle_number_unique() OWNER TO rahulraj;

--
-- Name: check_vehicle_driver_assignment(); Type: FUNCTION; Schema: public; Owner: rahulraj
--

CREATE FUNCTION public.check_vehicle_driver_assignment() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    AS $$
DECLARE
    existing_driver_id INTEGER;
BEGIN
    -- On vehicle assignment change
    IF TG_OP = 'UPDATE' AND OLD.driver_id IS DISTINCT FROM NEW.driver_id THEN
        -- If assigning to a new driver, check if vehicle is already assigned to another active driver
        IF NEW.driver_id IS NOT NULL THEN
            SELECT driver_id INTO existing_driver_id
            FROM drivers
            WHERE current_vehicle_id = NEW.vehicle_id
              AND driver_id != NEW.driver_id
              AND status IN ('available', 'on_trip', 'assigned');
            
            IF existing_driver_id IS NOT NULL THEN
                RAISE EXCEPTION 'Vehicle % is already assigned to driver %', NEW.vehicle_id, existing_driver_id
                USING ERRCODE = 'check_violation';
            END IF;
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.check_vehicle_driver_assignment() OWNER TO rahulraj;

--
-- Name: check_vehicle_owner_delete_dependencies(); Type: FUNCTION; Schema: public; Owner: rahulraj
--

CREATE FUNCTION public.check_vehicle_owner_delete_dependencies() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    AS $$
DECLARE
    dep_count INTEGER;
    dep_type TEXT;
BEGIN
    IF TG_OP = 'DELETE' THEN
        -- Check vehicles
        SELECT COUNT(*) INTO dep_count FROM transport_vehicles WHERE owner_id = OLD.owner_id;
        IF dep_count > 0 THEN
            RAISE EXCEPTION 'Cannot delete owner: % vehicle(s) depend on this owner', dep_count
            USING ERRCODE = 'foreign_key_violation';
        END IF;
        
        -- Check drivers
        SELECT COUNT(*) INTO dep_count FROM drivers WHERE transport_owner_id = OLD.owner_id;
        IF dep_count > 0 THEN
            RAISE EXCEPTION 'Cannot delete owner: % driver(s) depend on this owner', dep_count
            USING ERRCODE = 'foreign_key_violation';
        END IF;
        
        -- Check bookings
        SELECT COUNT(*) INTO dep_count FROM bookings WHERE vehicle_owner_id = OLD.owner_id;
        IF dep_count > 0 THEN
            RAISE EXCEPTION 'Cannot delete owner: % booking(s) depend on this owner', dep_count
            USING ERRCODE = 'foreign_key_violation';
        END IF;
        
        -- Check trips
        SELECT COUNT(*) INTO dep_count FROM trips WHERE transport_owner_id = OLD.owner_id;
        IF dep_count > 0 THEN
            RAISE EXCEPTION 'Cannot delete owner: % trip(s) depend on this owner', dep_count
            USING ERRCODE = 'foreign_key_violation';
        END IF;
        
        -- Check vehicle hires
        SELECT COUNT(*) INTO dep_count FROM vehicle_hires WHERE vendor_id = OLD.owner_id;
        IF dep_count > 0 THEN
            RAISE EXCEPTION 'Cannot delete owner: % vehicle hire(s) depend on this owner', dep_count
            USING ERRCODE = 'foreign_key_violation';
        END IF;
        
        -- Check applications
        SELECT COUNT(*) INTO dep_count FROM partner_applications WHERE vehicle_owner_id = OLD.owner_id;
        IF dep_count > 0 THEN
            RAISE EXCEPTION 'Cannot delete owner: % partner application(s) depend on this owner', dep_count
            USING ERRCODE = 'foreign_key_violation';
        END IF;
    END IF;
    
    RETURN OLD;
END;
$$;


ALTER FUNCTION public.check_vehicle_owner_delete_dependencies() OWNER TO rahulraj;

--
-- Name: check_vehicle_owner_mobile_unique(); Type: FUNCTION; Schema: public; Owner: rahulraj
--

CREATE FUNCTION public.check_vehicle_owner_mobile_unique() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    AS $$
DECLARE
    existing_count INTEGER;
BEGIN
    -- On INSERT: check if mobile already exists among active owners
    IF TG_OP = 'INSERT' THEN
        SELECT COUNT(*) INTO existing_count
        FROM vehicle_owners
        WHERE mobile = NEW.mobile
          AND (deleted_at IS NULL OR deleted_at > NOW());
        
        IF existing_count > 0 THEN
            RAISE EXCEPTION 'Vehicle owner with mobile % already exists', NEW.mobile
            USING ERRCODE = 'unique_violation';
        END IF;
    
    -- On UPDATE: only check if mobile field actually changed
    ELSIF TG_OP = 'UPDATE' AND OLD.mobile IS DISTINCT FROM NEW.mobile THEN
        SELECT COUNT(*) INTO existing_count
        FROM vehicle_owners
        WHERE mobile = NEW.mobile
          AND (deleted_at IS NULL OR deleted_at > NOW())
          AND owner_id != NEW.owner_id;
        
        IF existing_count > 0 THEN
            RAISE EXCEPTION 'Vehicle owner with mobile % already exists', NEW.mobile
            USING ERRCODE = 'unique_violation';
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.check_vehicle_owner_mobile_unique() OWNER TO rahulraj;

--
-- Name: update_updated_at_column(); Type: FUNCTION; Schema: public; Owner: rahulraj
--

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.update_updated_at_column() OWNER TO rahulraj;

--
-- Name: validate_driver_mobile_format(); Type: FUNCTION; Schema: public; Owner: rahulraj
--

CREATE FUNCTION public.validate_driver_mobile_format() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    AS $$
BEGIN
    IF NEW.mobile IS NOT NULL AND NEW.mobile != '' THEN
        -- Normalize: strip non-digits
        DECLARE
            normalized_mobile TEXT := REGEXP_REPLACE(NEW.mobile, '\D', '', 'g');
        BEGIN
            IF LENGTH(normalized_mobile) != 10 OR normalized_mobile !~ '^[6-9]' THEN
                RAISE EXCEPTION 'Invalid mobile number format: must be 10 digits starting with 6-9'
                USING ERRCODE = 'check_violation';
            END IF;
            -- Auto-normalize
            NEW.mobile := normalized_mobile;
        END;
    END IF;
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.validate_driver_mobile_format() OWNER TO rahulraj;

--
-- Name: validate_transport_vehicle_number_format(); Type: FUNCTION; Schema: public; Owner: rahulraj
--

CREATE FUNCTION public.validate_transport_vehicle_number_format() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    AS $_$
BEGIN
    IF NEW.vehicle_number IS NOT NULL AND NEW.vehicle_number != '' THEN
        DECLARE
            normalized_number TEXT := UPPER(REGEXP_REPLACE(NEW.vehicle_number, '[^A-Z0-9]', '', 'g'));
        BEGIN
            -- Indian format: 2 letters, 1-2 digits, 1-3 letters, 4 digits
            IF normalized_number !~ '^[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{4}$' THEN
                RAISE EXCEPTION 'Invalid vehicle number format: expected format like BR01AB1234'
                USING ERRCODE = 'check_violation';
            END IF;
            NEW.vehicle_number := normalized_number;
        END;
    END IF;
    RETURN NEW;
END;
$_$;


ALTER FUNCTION public.validate_transport_vehicle_number_format() OWNER TO rahulraj;

--
-- Name: validate_vehicle_owner_mobile_format(); Type: FUNCTION; Schema: public; Owner: rahulraj
--

CREATE FUNCTION public.validate_vehicle_owner_mobile_format() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    AS $$
BEGIN
    IF NEW.mobile IS NOT NULL AND NEW.mobile != '' THEN
        DECLARE
            normalized_mobile TEXT := REGEXP_REPLACE(NEW.mobile, '\D', '', 'g');
        BEGIN
            IF LENGTH(normalized_mobile) != 10 OR normalized_mobile !~ '^[6-9]' THEN
                RAISE EXCEPTION 'Invalid mobile number format: must be 10 digits starting with 6-9'
                USING ERRCODE = 'check_violation';
            END IF;
            NEW.mobile := normalized_mobile;
        END;
    END IF;
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.validate_vehicle_owner_mobile_format() OWNER TO rahulraj;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: _prisma_migrations; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public._prisma_migrations (
    id character varying(36) NOT NULL,
    checksum character varying(64) NOT NULL,
    finished_at timestamp with time zone,
    migration_name character varying(255) NOT NULL,
    logs text,
    rolled_back_at timestamp with time zone,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    applied_steps_count integer DEFAULT 0 NOT NULL
);


ALTER TABLE public._prisma_migrations OWNER TO rahulraj;

--
-- Name: accounting_accounts; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.accounting_accounts (
    account_id integer NOT NULL,
    account_code text NOT NULL,
    account_name text NOT NULL,
    account_type text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.accounting_accounts OWNER TO rahulraj;

--
-- Name: accounting_accounts_account_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.accounting_accounts_account_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.accounting_accounts_account_id_seq OWNER TO rahulraj;

--
-- Name: accounting_accounts_account_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.accounting_accounts_account_id_seq OWNED BY public.accounting_accounts.account_id;


--
-- Name: admins; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.admins (
    admin_id integer NOT NULL,
    username text NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    full_name text NOT NULL,
    phone text,
    role text DEFAULT 'admin'::text,
    is_active boolean DEFAULT true,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.admins OWNER TO rahulraj;

--
-- Name: admins_admin_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.admins_admin_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.admins_admin_id_seq OWNER TO rahulraj;

--
-- Name: admins_admin_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.admins_admin_id_seq OWNED BY public.admins.admin_id;


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.audit_logs (
    audit_id integer NOT NULL,
    user_id integer,
    user_role text NOT NULL,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id integer NOT NULL,
    previous_value text,
    new_value text,
    reason text,
    ip_address text,
    user_agent text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.audit_logs OWNER TO rahulraj;

--
-- Name: audit_logs_audit_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.audit_logs_audit_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.audit_logs_audit_id_seq OWNER TO rahulraj;

--
-- Name: audit_logs_audit_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.audit_logs_audit_id_seq OWNED BY public.audit_logs.audit_id;


--
-- Name: booking_assignments; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.booking_assignments (
    booking_assignment_id integer NOT NULL,
    booking_id integer NOT NULL,
    assigned_driver_id integer,
    assigned_vehicle_id integer,
    assigned_by_admin_id integer,
    assignment_status text DEFAULT 'active'::text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.booking_assignments OWNER TO rahulraj;

--
-- Name: booking_assignments_booking_assignment_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.booking_assignments_booking_assignment_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.booking_assignments_booking_assignment_id_seq OWNER TO rahulraj;

--
-- Name: booking_assignments_booking_assignment_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.booking_assignments_booking_assignment_id_seq OWNED BY public.booking_assignments.booking_assignment_id;


--
-- Name: booking_events; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.booking_events (
    booking_event_id integer NOT NULL,
    booking_id integer NOT NULL,
    event_type text NOT NULL,
    event_payload text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.booking_events OWNER TO rahulraj;

--
-- Name: booking_events_booking_event_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.booking_events_booking_event_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.booking_events_booking_event_id_seq OWNER TO rahulraj;

--
-- Name: booking_events_booking_event_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.booking_events_booking_event_id_seq OWNED BY public.booking_events.booking_event_id;


--
-- Name: booking_quotation_snapshots; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.booking_quotation_snapshots (
    snapshot_id integer NOT NULL,
    booking_id integer NOT NULL,
    quotation_id integer,
    rate_type public."QuotationRateType" NOT NULL,
    rate double precision,
    freight double precision NOT NULL,
    total_freight double precision NOT NULL,
    gst_type public."QuotationGstType",
    gst_percentage double precision,
    gst_amount double precision,
    total_additional_charges double precision NOT NULL,
    additional_charges_tax double precision NOT NULL,
    total_billing_amount double precision NOT NULL,
    validity_days integer,
    payment_schedule_type public."QuotationPaymentScheduleType" NOT NULL,
    schedule_total double precision NOT NULL,
    schedule_remaining double precision NOT NULL,
    captured_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    discount double precision DEFAULT 0 NOT NULL,
    final_payable_amount double precision DEFAULT 0 NOT NULL,
    payment_terms text,
    internal_remarks text
);


ALTER TABLE public.booking_quotation_snapshots OWNER TO rahulraj;

--
-- Name: booking_quotation_snapshots_snapshot_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.booking_quotation_snapshots_snapshot_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.booking_quotation_snapshots_snapshot_id_seq OWNER TO rahulraj;

--
-- Name: booking_quotation_snapshots_snapshot_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.booking_quotation_snapshots_snapshot_id_seq OWNED BY public.booking_quotation_snapshots.snapshot_id;


--
-- Name: bookings; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.bookings (
    booking_id integer NOT NULL,
    booking_reference text,
    booking_number text NOT NULL,
    user_id integer,
    driver_id integer,
    vehicle_id integer,
    partner_id integer,
    partner_name_snapshot text,
    driver_name_snapshot text,
    truck_number_snapshot text,
    mobile_snapshot text,
    commission_percentage double precision DEFAULT 0,
    commission_amount double precision DEFAULT 0,
    commission_type text DEFAULT 'percentage'::text,
    settlement_status text DEFAULT 'pending'::text,
    settlement_id integer,
    pickup_location text NOT NULL,
    pickup_address text,
    pickup_city text NOT NULL,
    pickup_state text DEFAULT 'Bihar'::text,
    pickup_pincode text,
    pickup_date text NOT NULL,
    pickup_time text NOT NULL,
    drop_location text NOT NULL,
    drop_address text,
    drop_city text NOT NULL,
    drop_state text DEFAULT 'Bihar'::text,
    drop_pincode text,
    goods_description text NOT NULL,
    goods_type text,
    goods_weight_kg double precision,
    goods_volume double precision,
    number_of_items integer DEFAULT 1,
    fragile boolean DEFAULT false,
    vehicle_type_required text NOT NULL,
    estimated_distance_km double precision,
    estimated_price double precision,
    final_price double precision,
    status text DEFAULT 'pending'::text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    confirmed_at timestamp(3) without time zone,
    driver_assigned_at timestamp(3) without time zone,
    pickup_completed_at timestamp(3) without time zone,
    delivered_at timestamp(3) without time zone,
    quote_accepted_at timestamp(3) without time zone,
    quote_rejected_at timestamp(3) without time zone,
    quote_remarks text,
    quote_sent_at timestamp(3) without time zone,
    quote_status text DEFAULT 'PENDING'::text,
    quote_valid_until timestamp(3) without time zone,
    confirmation_source text,
    archived_at timestamp(3) without time zone,
    quantity_unit text,
    weight_unit text,
    special_instructions text,
    driver_payout double precision,
    owner_settlement_amount double precision,
    vehicle_owner_id integer,
    idempotency_key text,
    customer_first_name text,
    customer_last_name text,
    customer_email text,
    customer_phone text,
    customer_address text,
    customer_city text,
    customer_state text DEFAULT 'Bihar'::text,
    customer_pincode text,
    customer_gstin text,
    customer_type text DEFAULT 'guest'::text,
    company_name text,
    contact_person text,
    freight_charge double precision,
    loading_charges double precision,
    unloading_charges double precision,
    packing_charges double precision,
    labour_charges double precision,
    detention_charges double precision,
    toll_charges double precision,
    parking_charges double precision,
    other_charges double precision,
    discount double precision,
    gst_applicable boolean DEFAULT false,
    gst_percentage double precision DEFAULT 5,
    grand_total double precision,
    vendor_hire_cost double precision
);


ALTER TABLE public.bookings OWNER TO rahulraj;

--
-- Name: bookings_booking_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.bookings_booking_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.bookings_booking_id_seq OWNER TO rahulraj;

--
-- Name: bookings_booking_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.bookings_booking_id_seq OWNED BY public.bookings.booking_id;


--
-- Name: clients; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.clients (
    client_id integer NOT NULL,
    client_code text,
    company_name text,
    contact_person text,
    phone text NOT NULL,
    email text,
    address text,
    city text,
    state text DEFAULT 'Bihar'::text,
    gst_number text,
    pan_number text,
    bank_account text,
    bank_ifsc text,
    bank_name text,
    upi_id text,
    status text DEFAULT 'active'::text,
    notes text,
    is_active boolean DEFAULT true,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    deleted_at timestamp(3) without time zone
);


ALTER TABLE public.clients OWNER TO rahulraj;

--
-- Name: clients_client_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.clients_client_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.clients_client_id_seq OWNER TO rahulraj;

--
-- Name: clients_client_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.clients_client_id_seq OWNED BY public.clients.client_id;


--
-- Name: commission_records; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.commission_records (
    commission_id integer NOT NULL,
    trip_financial_id integer NOT NULL,
    booking_id integer NOT NULL,
    commission_rate double precision NOT NULL,
    commission_type text DEFAULT 'percentage'::text NOT NULL,
    commission_base double precision NOT NULL,
    commission_amount double precision NOT NULL,
    applied_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    applied_by integer,
    notes text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.commission_records OWNER TO rahulraj;

--
-- Name: commission_records_commission_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.commission_records_commission_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.commission_records_commission_id_seq OWNER TO rahulraj;

--
-- Name: commission_records_commission_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.commission_records_commission_id_seq OWNED BY public.commission_records.commission_id;


--
-- Name: deliveries; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.deliveries (
    delivery_id integer NOT NULL,
    booking_id integer NOT NULL,
    driver_id integer,
    vehicle_id integer,
    current_status text DEFAULT 'booking_confirmed'::text,
    status_description text,
    current_latitude double precision,
    current_longitude double precision,
    last_location_update timestamp(3) without time zone,
    estimated_pickup_time timestamp(3) without time zone,
    actual_pickup_time timestamp(3) without time zone,
    estimated_delivery_time timestamp(3) without time zone,
    actual_delivery_time timestamp(3) without time zone,
    delivery_otp text,
    otp_verified boolean DEFAULT false,
    delivery_proof_image text,
    delivery_notes text,
    recipient_name text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.deliveries OWNER TO rahulraj;

--
-- Name: deliveries_delivery_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.deliveries_delivery_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.deliveries_delivery_id_seq OWNER TO rahulraj;

--
-- Name: deliveries_delivery_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.deliveries_delivery_id_seq OWNED BY public.deliveries.delivery_id;


--
-- Name: document_sequences; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.document_sequences (
    sequence_id integer NOT NULL,
    document_type text NOT NULL,
    year integer NOT NULL,
    next_value integer DEFAULT 1 NOT NULL,
    updated_at timestamp(3) without time zone NOT NULL
);


ALTER TABLE public.document_sequences OWNER TO rahulraj;

--
-- Name: document_sequences_sequence_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.document_sequences_sequence_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.document_sequences_sequence_id_seq OWNER TO rahulraj;

--
-- Name: document_sequences_sequence_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.document_sequences_sequence_id_seq OWNED BY public.document_sequences.sequence_id;


--
-- Name: driver_assignments; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.driver_assignments (
    assignment_id integer NOT NULL,
    driver_id integer NOT NULL,
    partner_id integer NOT NULL,
    assigned_by integer,
    assigned_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    unassigned_at timestamp(3) without time zone,
    status text DEFAULT 'active'::text,
    notes text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.driver_assignments OWNER TO rahulraj;

--
-- Name: driver_assignments_assignment_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.driver_assignments_assignment_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.driver_assignments_assignment_id_seq OWNER TO rahulraj;

--
-- Name: driver_assignments_assignment_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.driver_assignments_assignment_id_seq OWNED BY public.driver_assignments.assignment_id;


--
-- Name: driver_timeline; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.driver_timeline (
    event_id integer NOT NULL,
    driver_id integer NOT NULL,
    event_type text NOT NULL,
    description text NOT NULL,
    reference_type text,
    reference_id integer,
    metadata text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.driver_timeline OWNER TO rahulraj;

--
-- Name: driver_timeline_event_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.driver_timeline_event_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.driver_timeline_event_id_seq OWNER TO rahulraj;

--
-- Name: driver_timeline_event_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.driver_timeline_event_id_seq OWNED BY public.driver_timeline.event_id;


--
-- Name: driver_transactions; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.driver_transactions (
    transaction_id integer NOT NULL,
    driver_id integer NOT NULL,
    transaction_type text NOT NULL,
    amount double precision NOT NULL,
    balance_before double precision NOT NULL,
    balance_after double precision NOT NULL,
    description text,
    reference_type text,
    reference_id integer,
    payment_mode text,
    transaction_date timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    recorded_by integer,
    notes text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.driver_transactions OWNER TO rahulraj;

--
-- Name: driver_transactions_transaction_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.driver_transactions_transaction_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.driver_transactions_transaction_id_seq OWNER TO rahulraj;

--
-- Name: driver_transactions_transaction_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.driver_transactions_transaction_id_seq OWNED BY public.driver_transactions.transaction_id;


--
-- Name: drivers; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.drivers (
    driver_id integer NOT NULL,
    driver_code text,
    user_id integer NOT NULL,
    driver_name text NOT NULL,
    mobile text NOT NULL,
    alternate_mobile text,
    address text,
    city text,
    state text DEFAULT 'Bihar'::text,
    pincode text,
    partner_id integer,
    license_number text,
    license_expiry text,
    license_class text,
    joining_date text,
    status text DEFAULT 'available'::text,
    profile_image text,
    is_available boolean DEFAULT true,
    is_verified boolean DEFAULT false,
    rating double precision DEFAULT 0,
    total_deliveries integer DEFAULT 0,
    total_advance double precision DEFAULT 0,
    total_paid double precision DEFAULT 0,
    total_expenses double precision DEFAULT 0,
    current_balance double precision DEFAULT 0,
    performance_rating double precision DEFAULT 0,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    transport_owner_id integer,
    current_vehicle_id integer
);


ALTER TABLE public.drivers OWNER TO rahulraj;

--
-- Name: drivers_driver_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.drivers_driver_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.drivers_driver_id_seq OWNER TO rahulraj;

--
-- Name: drivers_driver_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.drivers_driver_id_seq OWNED BY public.drivers.driver_id;


--
-- Name: enquiries; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.enquiries (
    enquiry_id integer NOT NULL,
    enquiry_number text NOT NULL,
    customer_id integer,
    customer_name text NOT NULL,
    customer_mobile text NOT NULL,
    customer_email text,
    session_key text,
    pickup_location text NOT NULL,
    pickup_address text,
    pickup_latitude double precision,
    pickup_longitude double precision,
    drop_location text NOT NULL,
    drop_address text,
    drop_latitude double precision,
    drop_longitude double precision,
    distance_km double precision,
    requested_vehicle_id integer,
    requested_vehicle_name text,
    assigned_vehicle_id integer,
    assigned_driver_id integer,
    assigned_partner_id integer,
    assigned_owner_id integer,
    assigned_vehicle_number text,
    assigned_vehicle_type text,
    assigned_driver_name text,
    driver_assigned_at timestamp(3) without time zone,
    vehicle_assigned_at timestamp(3) without time zone,
    material text,
    quantity double precision,
    quantity_unit text,
    weight double precision,
    weight_unit text,
    goods_category text,
    fragile boolean DEFAULT false NOT NULL,
    special_instructions text,
    pickup_date timestamp(3) without time zone NOT NULL,
    pickup_time text NOT NULL,
    estimated_price_min double precision,
    estimated_price_max double precision,
    final_quoted_price double precision,
    price_status public."EnquiryPriceStatus" DEFAULT 'NOT_QUOTED'::public."EnquiryPriceStatus" NOT NULL,
    quote_remarks text,
    quoted_by_admin_id integer,
    quoted_at timestamp(3) without time zone,
    status public."EnquiryStatus" DEFAULT 'ENQUIRY_SUBMITTED'::public."EnquiryStatus" NOT NULL,
    accepted_at timestamp(3) without time zone,
    rejected_at timestamp(3) without time zone,
    cancelled_at timestamp(3) without time zone,
    cancellation_reason text,
    confirmed_at timestamp(3) without time zone,
    started_at timestamp(3) without time zone,
    completed_at timestamp(3) without time zone,
    booking_id integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    quotation_id integer,
    idempotency_key text,
    payment_terms text,
    internal_remarks text,
    intake_channel text DEFAULT 'ONLINE'::text,
    source public."EnquirySource" DEFAULT 'ONLINE'::public."EnquirySource" NOT NULL,
    workflow_type public."EnquiryWorkflowType" DEFAULT 'ONLINE_QUOTE_APPROVAL'::public."EnquiryWorkflowType" NOT NULL
);


ALTER TABLE public.enquiries OWNER TO rahulraj;

--
-- Name: enquiries_enquiry_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.enquiries_enquiry_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.enquiries_enquiry_id_seq OWNER TO rahulraj;

--
-- Name: enquiries_enquiry_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.enquiries_enquiry_id_seq OWNED BY public.enquiries.enquiry_id;


--
-- Name: enquiry_events; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.enquiry_events (
    enquiry_event_id integer NOT NULL,
    enquiry_id integer NOT NULL,
    event_type public."EnquiryEventType" NOT NULL,
    actor_type public."EnquiryActorType" DEFAULT 'SYSTEM'::public."EnquiryActorType" NOT NULL,
    actor_id integer,
    actor_name text,
    message text NOT NULL,
    metadata jsonb,
    customer_visible boolean DEFAULT true NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.enquiry_events OWNER TO rahulraj;

--
-- Name: enquiry_events_enquiry_event_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.enquiry_events_enquiry_event_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.enquiry_events_enquiry_event_id_seq OWNER TO rahulraj;

--
-- Name: enquiry_events_enquiry_event_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.enquiry_events_enquiry_event_id_seq OWNED BY public.enquiry_events.enquiry_event_id;


--
-- Name: enquiry_followups; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.enquiry_followups (
    followup_id integer NOT NULL,
    enquiry_id integer NOT NULL,
    followup_date timestamp(3) without time zone NOT NULL,
    followup_time text,
    customer_response text,
    remarks text,
    next_followup_date timestamp(3) without time zone,
    assigned_staff_id integer,
    created_by_admin_id integer NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone NOT NULL
);


ALTER TABLE public.enquiry_followups OWNER TO rahulraj;

--
-- Name: enquiry_followups_followup_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.enquiry_followups_followup_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.enquiry_followups_followup_id_seq OWNER TO rahulraj;

--
-- Name: enquiry_followups_followup_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.enquiry_followups_followup_id_seq OWNED BY public.enquiry_followups.followup_id;


--
-- Name: eway_bills; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.eway_bills (
    eway_bill_id integer NOT NULL,
    trip_id integer NOT NULL,
    eway_bill_number text,
    eway_bill_date timestamp(3) without time zone,
    expiry_at timestamp(3) without time zone,
    internal_status text DEFAULT 'RECORDED'::text NOT NULL,
    document_id integer,
    remarks text,
    current_vehicle_number text,
    previous_vehicle_number text,
    vehicle_update_required boolean DEFAULT false NOT NULL,
    created_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.eway_bills OWNER TO rahulraj;

--
-- Name: eway_bills_eway_bill_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.eway_bills_eway_bill_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.eway_bills_eway_bill_id_seq OWNER TO rahulraj;

--
-- Name: eway_bills_eway_bill_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.eway_bills_eway_bill_id_seq OWNED BY public.eway_bills.eway_bill_id;


--
-- Name: financial_transactions; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.financial_transactions (
    transaction_id integer NOT NULL,
    trip_financial_id integer NOT NULL,
    booking_id integer,
    vehicle_id integer,
    driver_id integer,
    transport_owner_id integer,
    transaction_type public."FinancialTransactionType" NOT NULL,
    amount double precision NOT NULL,
    direction public."TransactionDirection" NOT NULL,
    payment_method text,
    reference_number text,
    status public."PaymentStatus" DEFAULT 'PAID'::public."PaymentStatus" NOT NULL,
    metadata text,
    created_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    purpose text,
    transaction_date timestamp(3) without time zone,
    notes text,
    trip_id integer,
    client_id integer,
    from_party public."TransactionParty",
    to_party public."TransactionParty",
    invoice_id integer,
    idempotency_key text,
    voucher_number text,
    reversal_of_transaction_id integer
);


ALTER TABLE public.financial_transactions OWNER TO rahulraj;

--
-- Name: financial_transactions_transaction_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.financial_transactions_transaction_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.financial_transactions_transaction_id_seq OWNER TO rahulraj;

--
-- Name: financial_transactions_transaction_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.financial_transactions_transaction_id_seq OWNED BY public.financial_transactions.transaction_id;


--
-- Name: invoice_line_items; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.invoice_line_items (
    line_id integer NOT NULL,
    invoice_id integer NOT NULL,
    trip_id integer NOT NULL,
    description text NOT NULL,
    qty double precision DEFAULT 1 NOT NULL,
    rate double precision NOT NULL,
    amount double precision NOT NULL,
    sac_code text,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone NOT NULL
);


ALTER TABLE public.invoice_line_items OWNER TO rahulraj;

--
-- Name: invoice_line_items_line_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.invoice_line_items_line_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.invoice_line_items_line_id_seq OWNER TO rahulraj;

--
-- Name: invoice_line_items_line_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.invoice_line_items_line_id_seq OWNED BY public.invoice_line_items.line_id;


--
-- Name: invoices; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.invoices (
    invoice_id integer NOT NULL,
    invoice_number text NOT NULL,
    booking_id integer,
    final_price double precision NOT NULL,
    status public."InvoiceStatus" DEFAULT 'PENDING'::public."InvoiceStatus" NOT NULL,
    goods_amount double precision,
    vehicle_charge double precision,
    extra_charges double precision DEFAULT 0,
    discount double precision DEFAULT 0,
    total_amount double precision,
    tax_amount double precision DEFAULT 0,
    grand_total double precision,
    issued_at timestamp(3) without time zone,
    due_at timestamp(3) without time zone,
    paid_at timestamp(3) without time zone,
    notes text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    trip_id integer,
    invoice_date timestamp(3) without time zone,
    billing_to text,
    gst_number text,
    gst_type text,
    gst_percentage double precision,
    taxable_amount double precision,
    cgst double precision,
    sgst double precision,
    igst double precision,
    payment_status text DEFAULT 'UNPAID'::text NOT NULL,
    document_kind text DEFAULT 'INTERNAL_CUSTOMER_INVOICE'::text,
    irn text,
    gov_ack_json text,
    pdf_generated_at timestamp(3) without time zone,
    invoice_type public."InvoiceType" DEFAULT 'SINGLE_TRIP'::public."InvoiceType" NOT NULL
);


ALTER TABLE public.invoices OWNER TO rahulraj;

--
-- Name: invoices_invoice_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.invoices_invoice_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.invoices_invoice_id_seq OWNER TO rahulraj;

--
-- Name: invoices_invoice_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.invoices_invoice_id_seq OWNED BY public.invoices.invoice_id;


--
-- Name: journal_entries; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.journal_entries (
    journal_id integer NOT NULL,
    reference text NOT NULL,
    posting_date timestamp(3) without time zone NOT NULL,
    source_type text NOT NULL,
    source_id integer,
    currency text DEFAULT 'INR'::text NOT NULL,
    status text DEFAULT 'POSTED'::text NOT NULL,
    created_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.journal_entries OWNER TO rahulraj;

--
-- Name: journal_entries_journal_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.journal_entries_journal_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.journal_entries_journal_id_seq OWNER TO rahulraj;

--
-- Name: journal_entries_journal_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.journal_entries_journal_id_seq OWNED BY public.journal_entries.journal_id;


--
-- Name: journal_lines; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.journal_lines (
    line_id integer NOT NULL,
    journal_id integer NOT NULL,
    account_id integer NOT NULL,
    direction text NOT NULL,
    amount numeric(14,2) NOT NULL,
    description text
);


ALTER TABLE public.journal_lines OWNER TO rahulraj;

--
-- Name: journal_lines_line_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.journal_lines_line_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.journal_lines_line_id_seq OWNER TO rahulraj;

--
-- Name: journal_lines_line_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.journal_lines_line_id_seq OWNED BY public.journal_lines.line_id;


--
-- Name: otp_verifications; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.otp_verifications (
    id integer NOT NULL,
    user_id integer,
    phone text NOT NULL,
    otp_hash text NOT NULL,
    expires_at timestamp(3) without time zone NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    max_attempts integer DEFAULT 3 NOT NULL,
    verified_at timestamp(3) without time zone,
    consumed boolean DEFAULT false NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.otp_verifications OWNER TO rahulraj;

--
-- Name: otp_verifications_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.otp_verifications_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.otp_verifications_id_seq OWNER TO rahulraj;

--
-- Name: otp_verifications_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.otp_verifications_id_seq OWNED BY public.otp_verifications.id;


--
-- Name: partner_applications; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.partner_applications (
    application_id integer NOT NULL,
    application_code text,
    first_name text NOT NULL,
    last_name text NOT NULL,
    email text NOT NULL,
    phone text NOT NULL,
    password_hash text NOT NULL,
    partnership_type text NOT NULL,
    company_name text,
    gst_number text,
    pan_number text,
    city text,
    state text DEFAULT 'Bihar'::text,
    address text,
    vehicle_number text,
    vehicle_type text,
    number_of_vehicles integer,
    available_capacity text,
    network_locations text,
    status text DEFAULT 'pending'::text NOT NULL,
    reviewed_by integer,
    reviewed_at timestamp(3) without time zone,
    rejection_reason text,
    admin_notes text,
    partner_id integer,
    vehicle_owner_id integer,
    user_id integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    transport_name text
);


ALTER TABLE public.partner_applications OWNER TO rahulraj;

--
-- Name: partner_applications_application_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.partner_applications_application_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.partner_applications_application_id_seq OWNER TO rahulraj;

--
-- Name: partner_applications_application_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.partner_applications_application_id_seq OWNED BY public.partner_applications.application_id;


--
-- Name: partner_documents; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.partner_documents (
    document_id integer NOT NULL,
    partner_id integer NOT NULL,
    document_type public."PartnerDocumentType" NOT NULL,
    document_name text NOT NULL,
    file_url text NOT NULL,
    file_size integer,
    mime_type text,
    expiry_date timestamp(3) without time zone,
    is_verified boolean DEFAULT false,
    notes text,
    uploaded_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.partner_documents OWNER TO rahulraj;

--
-- Name: partner_documents_document_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.partner_documents_document_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.partner_documents_document_id_seq OWNER TO rahulraj;

--
-- Name: partner_documents_document_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.partner_documents_document_id_seq OWNED BY public.partner_documents.document_id;


--
-- Name: partner_ledger; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.partner_ledger (
    ledger_id integer NOT NULL,
    partner_id integer NOT NULL,
    booking_id integer,
    transaction_id text NOT NULL,
    transaction_type public."LedgerTransactionType" NOT NULL,
    date timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    description text,
    debit double precision DEFAULT 0,
    credit double precision DEFAULT 0,
    running_balance double precision DEFAULT 0 NOT NULL,
    payment_mode text,
    remarks text,
    reference_number text,
    created_by integer,
    is_reversal boolean DEFAULT false,
    reversal_of text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.partner_ledger OWNER TO rahulraj;

--
-- Name: partner_ledger_ledger_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.partner_ledger_ledger_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.partner_ledger_ledger_id_seq OWNER TO rahulraj;

--
-- Name: partner_ledger_ledger_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.partner_ledger_ledger_id_seq OWNED BY public.partner_ledger.ledger_id;


--
-- Name: partner_payments; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.partner_payments (
    payment_id integer NOT NULL,
    payment_number text NOT NULL,
    partner_id integer NOT NULL,
    amount double precision NOT NULL,
    payment_method text NOT NULL,
    reference_number text,
    date timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    created_by integer,
    status text DEFAULT 'pending'::text,
    remarks text,
    settlement_id integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.partner_payments OWNER TO rahulraj;

--
-- Name: partner_payments_payment_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.partner_payments_payment_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.partner_payments_payment_id_seq OWNER TO rahulraj;

--
-- Name: partner_payments_payment_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.partner_payments_payment_id_seq OWNED BY public.partner_payments.payment_id;


--
-- Name: partners; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.partners (
    partner_id integer NOT NULL,
    partner_code text,
    partner_name text NOT NULL,
    owner_name text NOT NULL,
    company_name text,
    email text,
    mobile text NOT NULL,
    alternate_mobile text,
    city text,
    state text DEFAULT 'Bihar'::text,
    gst_number text,
    pan_number text,
    bank_account text,
    bank_ifsc text,
    bank_name text,
    upi_id text,
    address text,
    status public."PartnerStatus" DEFAULT 'active'::public."PartnerStatus" NOT NULL,
    notes text,
    commission_percentage double precision DEFAULT 10,
    commission_type text DEFAULT 'percentage'::text,
    fixed_commission double precision DEFAULT 0,
    is_active boolean DEFAULT true,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    deleted_at timestamp(3) without time zone,
    partner_capability text DEFAULT 'PARTNER_ONLY'::text,
    available_capacity text,
    network_locations text,
    transport_name text
);


ALTER TABLE public.partners OWNER TO rahulraj;

--
-- Name: partners_partner_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.partners_partner_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.partners_partner_id_seq OWNER TO rahulraj;

--
-- Name: partners_partner_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.partners_partner_id_seq OWNED BY public.partners.partner_id;


--
-- Name: party_opening_balances; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.party_opening_balances (
    opening_id integer NOT NULL,
    party_type public."OpeningBalancePartyType" NOT NULL,
    party_id integer NOT NULL,
    amount double precision NOT NULL,
    as_of_date timestamp(3) without time zone NOT NULL,
    notes text,
    created_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public.party_opening_balances OWNER TO rahulraj;

--
-- Name: party_opening_balances_opening_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.party_opening_balances_opening_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.party_opening_balances_opening_id_seq OWNER TO rahulraj;

--
-- Name: party_opening_balances_opening_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.party_opening_balances_opening_id_seq OWNED BY public.party_opening_balances.opening_id;


--
-- Name: password_reset_tokens; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.password_reset_tokens (
    id integer NOT NULL,
    user_id integer NOT NULL,
    token_hash text NOT NULL,
    expires_at timestamp(3) without time zone NOT NULL,
    used_at timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.password_reset_tokens OWNER TO rahulraj;

--
-- Name: password_reset_tokens_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.password_reset_tokens_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.password_reset_tokens_id_seq OWNER TO rahulraj;

--
-- Name: password_reset_tokens_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.password_reset_tokens_id_seq OWNED BY public.password_reset_tokens.id;


--
-- Name: petrol_pump_bills; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.petrol_pump_bills (
    bill_id integer NOT NULL,
    bill_number text NOT NULL,
    pump_id integer NOT NULL,
    bill_date timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    period_start timestamp(3) without time zone NOT NULL,
    period_end timestamp(3) without time zone NOT NULL,
    fuel_total numeric(14,2) DEFAULT 0 NOT NULL,
    adjustment_amount numeric(14,2) DEFAULT 0 NOT NULL,
    bill_amount numeric(14,2) DEFAULT 0 NOT NULL,
    paid_amount numeric(14,2) DEFAULT 0 NOT NULL,
    outstanding_amount numeric(14,2) DEFAULT 0 NOT NULL,
    status public."PetrolPumpBillStatus" DEFAULT 'PENDING'::public."PetrolPumpBillStatus" NOT NULL,
    due_date timestamp(3) without time zone,
    remarks text,
    approved_by integer,
    approved_at timestamp(3) without time zone,
    created_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.petrol_pump_bills OWNER TO rahulraj;

--
-- Name: petrol_pump_bills_bill_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.petrol_pump_bills_bill_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.petrol_pump_bills_bill_id_seq OWNER TO rahulraj;

--
-- Name: petrol_pump_bills_bill_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.petrol_pump_bills_bill_id_seq OWNED BY public.petrol_pump_bills.bill_id;


--
-- Name: petrol_pump_fuel_transactions; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.petrol_pump_fuel_transactions (
    transaction_id integer NOT NULL,
    pump_id integer NOT NULL,
    trip_id integer,
    vehicle_id integer,
    driver_id integer,
    fuel_date timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    fuel_type public."FuelType" DEFAULT 'DIESEL'::public."FuelType" NOT NULL,
    litres numeric(10,3) NOT NULL,
    rate_per_litre numeric(10,2) NOT NULL,
    total_amount numeric(14,2) NOT NULL,
    invoice_number text,
    receipt_number text,
    bill_id integer,
    is_billed boolean DEFAULT false NOT NULL,
    remarks text,
    supporting_doc text,
    created_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.petrol_pump_fuel_transactions OWNER TO rahulraj;

--
-- Name: petrol_pump_fuel_transactions_transaction_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.petrol_pump_fuel_transactions_transaction_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.petrol_pump_fuel_transactions_transaction_id_seq OWNER TO rahulraj;

--
-- Name: petrol_pump_fuel_transactions_transaction_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.petrol_pump_fuel_transactions_transaction_id_seq OWNED BY public.petrol_pump_fuel_transactions.transaction_id;


--
-- Name: petrol_pump_payments; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.petrol_pump_payments (
    payment_id integer NOT NULL,
    payment_number text NOT NULL,
    pump_id integer NOT NULL,
    bill_id integer,
    amount numeric(14,2) NOT NULL,
    payment_date timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    payment_method public."PetrolPumpPaymentMethod" DEFAULT 'BANK_TRANSFER'::public."PetrolPumpPaymentMethod" NOT NULL,
    reference_number text,
    bank_name text,
    voucher_number text,
    remarks text,
    idempotency_key text,
    created_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.petrol_pump_payments OWNER TO rahulraj;

--
-- Name: petrol_pump_payments_payment_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.petrol_pump_payments_payment_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.petrol_pump_payments_payment_id_seq OWNER TO rahulraj;

--
-- Name: petrol_pump_payments_payment_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.petrol_pump_payments_payment_id_seq OWNED BY public.petrol_pump_payments.payment_id;


--
-- Name: petrol_pumps; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.petrol_pumps (
    pump_id integer NOT NULL,
    pump_name text NOT NULL,
    pump_code text,
    owner_name text,
    contact_number text,
    address text,
    city text,
    state text DEFAULT 'Bihar'::text,
    gst_number text,
    pan_number text,
    bank_name text,
    bank_account text,
    bank_ifsc text,
    credit_limit numeric(14,2) DEFAULT 0,
    opening_balance numeric(14,2) DEFAULT 0,
    current_balance numeric(14,2) DEFAULT 0,
    status text DEFAULT 'active'::text,
    is_active boolean DEFAULT true,
    notes text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.petrol_pumps OWNER TO rahulraj;

--
-- Name: petrol_pumps_pump_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.petrol_pumps_pump_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.petrol_pumps_pump_id_seq OWNER TO rahulraj;

--
-- Name: petrol_pumps_pump_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.petrol_pumps_pump_id_seq OWNED BY public.petrol_pumps.pump_id;


--
-- Name: quotation_charges; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.quotation_charges (
    charge_id integer NOT NULL,
    quotation_id integer NOT NULL,
    charges_name text NOT NULL,
    rate double precision NOT NULL,
    quantity double precision NOT NULL,
    quantity_unit text,
    total double precision NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone NOT NULL
);


ALTER TABLE public.quotation_charges OWNER TO rahulraj;

--
-- Name: quotation_charges_charge_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.quotation_charges_charge_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.quotation_charges_charge_id_seq OWNER TO rahulraj;

--
-- Name: quotation_charges_charge_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.quotation_charges_charge_id_seq OWNED BY public.quotation_charges.charge_id;


--
-- Name: quotation_milestones; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.quotation_milestones (
    milestone_id integer NOT NULL,
    quotation_id integer NOT NULL,
    due_point text NOT NULL,
    amount_type public."QuotationMilestoneAmountType" DEFAULT 'FIXED'::public."QuotationMilestoneAmountType" NOT NULL,
    amount_value double precision NOT NULL,
    computed_amount double precision NOT NULL,
    remaining_balance double precision NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone NOT NULL
);


ALTER TABLE public.quotation_milestones OWNER TO rahulraj;

--
-- Name: quotation_milestones_milestone_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.quotation_milestones_milestone_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.quotation_milestones_milestone_id_seq OWNER TO rahulraj;

--
-- Name: quotation_milestones_milestone_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.quotation_milestones_milestone_id_seq OWNED BY public.quotation_milestones.milestone_id;


--
-- Name: quotation_versions; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.quotation_versions (
    version_id integer NOT NULL,
    quotation_id integer NOT NULL,
    version_number integer NOT NULL,
    rate_type public."QuotationRateType" NOT NULL,
    rate double precision,
    freight double precision NOT NULL,
    total_freight double precision NOT NULL,
    gst_type public."QuotationGstType",
    gst_percentage double precision,
    gst_amount double precision,
    total_additional_charges double precision NOT NULL,
    additional_charges_tax double precision NOT NULL,
    total_billing_amount double precision NOT NULL,
    validity_days integer,
    payment_schedule_type public."QuotationPaymentScheduleType" NOT NULL,
    booking_amount double precision,
    advance_after_loading_percentage double precision,
    schedule_total double precision NOT NULL,
    schedule_remaining double precision NOT NULL,
    remarks text,
    changed_by_admin_id integer,
    change_reason text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    discount double precision DEFAULT 0 NOT NULL,
    final_payable_amount double precision DEFAULT 0 NOT NULL,
    payment_terms text,
    internal_remarks text
);


ALTER TABLE public.quotation_versions OWNER TO rahulraj;

--
-- Name: quotation_versions_version_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.quotation_versions_version_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.quotation_versions_version_id_seq OWNER TO rahulraj;

--
-- Name: quotation_versions_version_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.quotation_versions_version_id_seq OWNED BY public.quotation_versions.version_id;


--
-- Name: quotations; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.quotations (
    quotation_id integer NOT NULL,
    enquiry_id integer NOT NULL,
    quotation_number text NOT NULL,
    rate_type public."QuotationRateType" DEFAULT 'FIXED'::public."QuotationRateType" NOT NULL,
    rate double precision,
    freight double precision NOT NULL,
    total_freight double precision NOT NULL,
    gst_type public."QuotationGstType",
    gst_percentage double precision,
    gst_amount double precision DEFAULT 0,
    total_additional_charges double precision DEFAULT 0 NOT NULL,
    additional_charges_tax double precision DEFAULT 0 NOT NULL,
    total_billing_amount double precision DEFAULT 0 NOT NULL,
    validity_days integer,
    valid_until timestamp(3) without time zone,
    payment_schedule_type public."QuotationPaymentScheduleType" DEFAULT 'FULL_PAYMENT_IN_ADVANCE'::public."QuotationPaymentScheduleType" NOT NULL,
    booking_amount double precision,
    advance_after_loading_percentage double precision,
    schedule_total double precision DEFAULT 0 NOT NULL,
    schedule_remaining double precision DEFAULT 0 NOT NULL,
    remarks text,
    status public."QuotationStatus" DEFAULT 'DRAFT'::public."QuotationStatus" NOT NULL,
    quoted_at timestamp(3) without time zone,
    sent_at timestamp(3) without time zone,
    confirmed_at timestamp(3) without time zone,
    confirmed_total_billing_amount double precision,
    quoted_by_admin_id integer,
    sent_by_admin_id integer,
    updated_by_admin_id integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone NOT NULL,
    discount double precision DEFAULT 0 NOT NULL,
    final_payable_amount double precision DEFAULT 0 NOT NULL,
    payment_terms text,
    internal_remarks text,
    confirmed_final_payable_amount double precision
);


ALTER TABLE public.quotations OWNER TO rahulraj;

--
-- Name: quotations_quotation_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.quotations_quotation_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.quotations_quotation_id_seq OWNER TO rahulraj;

--
-- Name: quotations_quotation_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.quotations_quotation_id_seq OWNED BY public.quotations.quotation_id;


--
-- Name: reservations; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.reservations (
    reservation_id integer NOT NULL,
    booking_id integer,
    driver_id integer,
    vehicle_id integer,
    status public."ReservationStatus" DEFAULT 'ACTIVE'::public."ReservationStatus" NOT NULL,
    expires_at timestamp(3) without time zone,
    released_at timestamp(3) without time zone,
    converted_at timestamp(3) without time zone,
    reserved_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    enquiry_id integer,
    CONSTRAINT reservations_have_a_parent CHECK (((booking_id IS NOT NULL) OR (enquiry_id IS NOT NULL)))
);


ALTER TABLE public.reservations OWNER TO rahulraj;

--
-- Name: reservations_reservation_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.reservations_reservation_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.reservations_reservation_id_seq OWNER TO rahulraj;

--
-- Name: reservations_reservation_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.reservations_reservation_id_seq OWNED BY public.reservations.reservation_id;


--
-- Name: settlements; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.settlements (
    settlement_id integer NOT NULL,
    settlement_number text NOT NULL,
    partner_id integer NOT NULL,
    month integer NOT NULL,
    year integer NOT NULL,
    total_bookings integer DEFAULT 0,
    gross_revenue double precision DEFAULT 0,
    commission double precision DEFAULT 0,
    fuel_advance double precision DEFAULT 0,
    driver_advance double precision DEFAULT 0,
    repair_amount double precision DEFAULT 0,
    toll_amount double precision DEFAULT 0,
    penalty_amount double precision DEFAULT 0,
    bonus_amount double precision DEFAULT 0,
    other_expenses double precision DEFAULT 0,
    net_payable double precision DEFAULT 0,
    amount_paid double precision DEFAULT 0,
    balance_due double precision DEFAULT 0,
    status public."SettlementStatus" DEFAULT 'pending'::public."SettlementStatus" NOT NULL,
    locked_at timestamp(3) without time zone,
    settled_at timestamp(3) without time zone,
    notes text,
    pdf_url text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.settlements OWNER TO rahulraj;

--
-- Name: settlements_settlement_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.settlements_settlement_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.settlements_settlement_id_seq OWNER TO rahulraj;

--
-- Name: settlements_settlement_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.settlements_settlement_id_seq OWNED BY public.settlements.settlement_id;


--
-- Name: transport_vehicles; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.transport_vehicles (
    vehicle_id integer NOT NULL,
    driver_id integer,
    partner_id integer,
    vehicle_number text NOT NULL,
    vehicle_type text NOT NULL,
    vehicle_name text,
    capacity_kg double precision,
    capacity_volume double precision,
    body_type text,
    vehicle_make text,
    vehicle_model text,
    manufacturing_year integer,
    registration_date text,
    insurance_number text,
    insurance_expiry text,
    permit_number text,
    permit_expiry text,
    pollution_certificate text,
    pollution_expiry text,
    is_available boolean DEFAULT true,
    is_verified boolean DEFAULT false,
    current_status text DEFAULT 'available'::text,
    base_location text,
    hourly_rate double precision,
    per_km_rate double precision,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    tax_number text,
    tax_expiry text,
    fitness_number text,
    fitness_expiry text,
    national_permit_number text,
    national_permit_expiry text,
    owner_id integer,
    vehicle_code text
);


ALTER TABLE public.transport_vehicles OWNER TO rahulraj;

--
-- Name: transport_vehicles_vehicle_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.transport_vehicles_vehicle_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.transport_vehicles_vehicle_id_seq OWNER TO rahulraj;

--
-- Name: transport_vehicles_vehicle_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.transport_vehicles_vehicle_id_seq OWNED BY public.transport_vehicles.vehicle_id;


--
-- Name: trip_advances; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.trip_advances (
    advance_id integer NOT NULL,
    trip_financial_id integer,
    booking_id integer,
    driver_id integer,
    vehicle_id integer,
    transport_owner_id integer,
    amount double precision NOT NULL,
    advance_type public."AdvanceType" NOT NULL,
    payment_method text NOT NULL,
    reference_number text,
    given_by integer,
    given_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    notes text,
    status text DEFAULT 'pending'::text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    trip_id integer,
    adjusted_amount double precision DEFAULT 0,
    adjusted_at timestamp(3) without time zone,
    adjustment_reference text
);


ALTER TABLE public.trip_advances OWNER TO rahulraj;

--
-- Name: trip_advances_advance_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.trip_advances_advance_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.trip_advances_advance_id_seq OWNER TO rahulraj;

--
-- Name: trip_advances_advance_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.trip_advances_advance_id_seq OWNED BY public.trip_advances.advance_id;


--
-- Name: trip_dispatches; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.trip_dispatches (
    dispatch_id integer NOT NULL,
    trip_id integer NOT NULL,
    dispatched_at timestamp(3) without time zone NOT NULL,
    dispatch_origin text DEFAULT 'ADMIN'::text NOT NULL,
    lr_gr_number text,
    lr_gr_document_id integer,
    lr_gr_remarks text,
    delivery_number text,
    consignee_name text,
    consignee_contact text,
    consignee_address text,
    value_of_goods double precision,
    actual_quantity double precision,
    actual_quantity_unit text,
    actual_weight_kg double precision,
    eway_bill_id integer,
    insurance_id integer,
    pod_required boolean DEFAULT false NOT NULL,
    status text DEFAULT 'DISPATCHED'::text NOT NULL,
    created_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    invoice_id integer
);


ALTER TABLE public.trip_dispatches OWNER TO rahulraj;

--
-- Name: trip_dispatches_dispatch_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.trip_dispatches_dispatch_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.trip_dispatches_dispatch_id_seq OWNER TO rahulraj;

--
-- Name: trip_dispatches_dispatch_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.trip_dispatches_dispatch_id_seq OWNED BY public.trip_dispatches.dispatch_id;


--
-- Name: trip_documents; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.trip_documents (
    document_id integer NOT NULL,
    trip_id integer NOT NULL,
    document_type public."TripDocumentType" NOT NULL,
    document_status public."TripDocumentStatus" DEFAULT 'PENDING'::public."TripDocumentStatus" NOT NULL,
    reference_number character varying,
    issued_at timestamp(3) without time zone,
    expires_at timestamp(3) without time zone,
    file_url text,
    is_uploaded boolean DEFAULT false NOT NULL,
    is_verified boolean DEFAULT false NOT NULL,
    verified_by integer,
    verified_at timestamp(3) without time zone,
    remarks text,
    created_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    file_name text
);


ALTER TABLE public.trip_documents OWNER TO rahulraj;

--
-- Name: trip_documents_document_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.trip_documents_document_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.trip_documents_document_id_seq OWNER TO rahulraj;

--
-- Name: trip_documents_document_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.trip_documents_document_id_seq OWNED BY public.trip_documents.document_id;


--
-- Name: trip_expenses; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.trip_expenses (
    expense_id integer NOT NULL,
    trip_id integer NOT NULL,
    expense_type public."TripExpenseType" NOT NULL,
    amount double precision NOT NULL,
    expense_date timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    description text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    paid_by public."ExpensePaidBy" DEFAULT 'BIHAR_TRANSPORT'::public."ExpensePaidBy" NOT NULL,
    receipt text,
    payment_method text,
    reference_number text,
    paid_to public."TransactionParty" DEFAULT 'VENDOR'::public."TransactionParty"
);


ALTER TABLE public.trip_expenses OWNER TO rahulraj;

--
-- Name: trip_expenses_expense_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.trip_expenses_expense_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.trip_expenses_expense_id_seq OWNER TO rahulraj;

--
-- Name: trip_expenses_expense_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.trip_expenses_expense_id_seq OWNED BY public.trip_expenses.expense_id;


--
-- Name: trip_financials; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.trip_financials (
    trip_financial_id integer NOT NULL,
    booking_id integer,
    status public."TripFinancialStatus" DEFAULT 'DRAFT'::public."TripFinancialStatus" NOT NULL,
    customer_fare double precision NOT NULL,
    driver_payout double precision,
    total_advance double precision DEFAULT 0,
    total_fuel_advance double precision DEFAULT 0,
    remaining_driver_settlement double precision DEFAULT 0,
    owner_settlement_amount double precision,
    total_owner_advance double precision DEFAULT 0,
    remaining_owner_settlement double precision DEFAULT 0,
    commission_rate double precision DEFAULT 5,
    commission_amount double precision DEFAULT 0,
    bt_margin double precision DEFAULT 0,
    calculated_at timestamp(3) without time zone,
    calculated_by integer,
    notes text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    trip_id integer
);


ALTER TABLE public.trip_financials OWNER TO rahulraj;

--
-- Name: trip_financials_trip_financial_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.trip_financials_trip_financial_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.trip_financials_trip_financial_id_seq OWNER TO rahulraj;

--
-- Name: trip_financials_trip_financial_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.trip_financials_trip_financial_id_seq OWNED BY public.trip_financials.trip_financial_id;


--
-- Name: trip_incidents; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.trip_incidents (
    incident_id integer NOT NULL,
    trip_id integer NOT NULL,
    incident_type text NOT NULL,
    description text,
    location text,
    vehicle_can_continue boolean,
    expected_repair_at timestamp(3) without time zone,
    photos jsonb,
    resolution text DEFAULT 'ONGOING'::text NOT NULL,
    resolution_remarks text,
    resolved_at timestamp(3) without time zone,
    reported_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.trip_incidents OWNER TO rahulraj;

--
-- Name: trip_incidents_incident_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.trip_incidents_incident_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.trip_incidents_incident_id_seq OWNER TO rahulraj;

--
-- Name: trip_incidents_incident_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.trip_incidents_incident_id_seq OWNED BY public.trip_incidents.incident_id;


--
-- Name: trip_insurances; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.trip_insurances (
    insurance_id integer NOT NULL,
    trip_id integer NOT NULL,
    insured boolean DEFAULT false NOT NULL,
    insurance_company text,
    policy_number text,
    sum_insured double precision,
    goods_value double precision,
    claim_contact text,
    valid_from timestamp(3) without time zone,
    valid_to timestamp(3) without time zone,
    document_id integer,
    status text DEFAULT 'NOT_APPLICABLE'::text NOT NULL,
    remarks text,
    created_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.trip_insurances OWNER TO rahulraj;

--
-- Name: trip_insurances_insurance_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.trip_insurances_insurance_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.trip_insurances_insurance_id_seq OWNER TO rahulraj;

--
-- Name: trip_insurances_insurance_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.trip_insurances_insurance_id_seq OWNED BY public.trip_insurances.insurance_id;


--
-- Name: trip_payments; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.trip_payments (
    payment_id integer NOT NULL,
    trip_id integer NOT NULL,
    amount double precision NOT NULL,
    payment_type public."TripPaymentType" NOT NULL,
    payment_category public."TripPaymentCategory" DEFAULT 'CLIENT_PAYMENT'::public."TripPaymentCategory" NOT NULL,
    payment_date timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    payment_method text,
    reference text,
    notes text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.trip_payments OWNER TO rahulraj;

--
-- Name: trip_payments_payment_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.trip_payments_payment_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.trip_payments_payment_id_seq OWNER TO rahulraj;

--
-- Name: trip_payments_payment_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.trip_payments_payment_id_seq OWNED BY public.trip_payments.payment_id;


--
-- Name: trip_settlements; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.trip_settlements (
    settlement_id integer NOT NULL,
    trip_financial_id integer NOT NULL,
    booking_id integer,
    driver_settlement_amount double precision,
    driver_settlement_status public."PaymentStatus" DEFAULT 'PENDING'::public."PaymentStatus" NOT NULL,
    driver_settlement_paid_at timestamp(3) without time zone,
    driver_settlement_payment_method text,
    driver_settlement_reference text,
    driver_settlement_notes text,
    owner_settlement_amount double precision,
    owner_settlement_status public."PaymentStatus" DEFAULT 'PENDING'::public."PaymentStatus" NOT NULL,
    owner_settlement_paid_at timestamp(3) without time zone,
    owner_settlement_payment_method text,
    owner_settlement_reference text,
    owner_settlement_notes text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    trip_id integer
);


ALTER TABLE public.trip_settlements OWNER TO rahulraj;

--
-- Name: trip_settlements_settlement_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.trip_settlements_settlement_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.trip_settlements_settlement_id_seq OWNER TO rahulraj;

--
-- Name: trip_settlements_settlement_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.trip_settlements_settlement_id_seq OWNED BY public.trip_settlements.settlement_id;


--
-- Name: trip_timeline; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.trip_timeline (
    timeline_id integer NOT NULL,
    trip_id integer NOT NULL,
    event_type text NOT NULL,
    description text NOT NULL,
    reference_type text,
    reference_id integer,
    metadata text,
    created_by integer,
    created_at timestamp(3) without time zone DEFAULT now()
);


ALTER TABLE public.trip_timeline OWNER TO rahulraj;

--
-- Name: trip_timeline_timeline_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.trip_timeline_timeline_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.trip_timeline_timeline_id_seq OWNER TO rahulraj;

--
-- Name: trip_timeline_timeline_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.trip_timeline_timeline_id_seq OWNED BY public.trip_timeline.timeline_id;


--
-- Name: trip_vehicle_changes; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.trip_vehicle_changes (
    change_id integer NOT NULL,
    trip_id integer NOT NULL,
    sequence integer DEFAULT 1 NOT NULL,
    old_vehicle_id integer,
    old_vehicle_number text,
    new_vehicle_id integer,
    new_vehicle_number text,
    old_driver_id integer,
    old_driver_name text,
    new_driver_id integer,
    new_driver_name text,
    reason text NOT NULL,
    remarks text,
    location text,
    occurred_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    proof_document_id integer,
    incident_id integer,
    created_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.trip_vehicle_changes OWNER TO rahulraj;

--
-- Name: trip_vehicle_changes_change_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.trip_vehicle_changes_change_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.trip_vehicle_changes_change_id_seq OWNER TO rahulraj;

--
-- Name: trip_vehicle_changes_change_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.trip_vehicle_changes_change_id_seq OWNED BY public.trip_vehicle_changes.change_id;


--
-- Name: trips; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.trips (
    trip_id integer NOT NULL,
    trip_number text NOT NULL,
    booking_id integer,
    user_id integer,
    transport_owner_id integer,
    vehicle_id integer,
    driver_id integer,
    pickup_location text NOT NULL,
    pickup_city text NOT NULL,
    drop_location text NOT NULL,
    drop_city text NOT NULL,
    distance_km double precision,
    expected_delivery_date timestamp(3) without time zone,
    trip_delivered_date timestamp(3) without time zone,
    freight_amount double precision NOT NULL,
    driver_payment double precision,
    owner_payment double precision,
    notes text,
    status public."TripStatus" DEFAULT 'PENDING'::public."TripStatus" NOT NULL,
    trip_date timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    completed_at timestamp(3) without time zone,
    cancelled_at timestamp(3) without time zone,
    client_id integer,
    source_type public."TripSourceType" DEFAULT 'ONLINE_BOOKING'::public."TripSourceType" NOT NULL,
    sent_to_loading_at timestamp(3) without time zone,
    arrived_at_loading_at timestamp(3) without time zone,
    loading_started_at timestamp(3) without time zone,
    loading_completed_at timestamp(3) without time zone,
    loading_remarks text,
    loaded_by text,
    dispatched_at timestamp(3) without time zone,
    actual_quantity double precision,
    actual_quantity_unit text,
    actual_weight_kg double precision,
    documents_required jsonb,
    current_latitude double precision,
    current_longitude double precision,
    location_updated_at timestamp(3) without time zone,
    location_source text,
    location_accuracy_m double precision,
    estimated_arrival_at timestamp(3) without time zone,
    eta_calculated_at timestamp(3) without time zone,
    distance_remaining_km double precision,
    arrived_at_destination_at timestamp(3) without time zone,
    arrival_remarks text,
    delivered_receiver_name text,
    delivery_remarks text,
    delivered_quantity double precision,
    delivered_quantity_unit text,
    delivered_weight_kg double precision,
    enquiry_id integer,
    pod_required boolean,
    insurance_required boolean,
    value_of_goods double precision,
    billing_to public."VehicleHireBillingTo",
    business_model public."VehicleHireBusinessModel",
    rate_basis public."VehicleHireRateBasis",
    commission_type text,
    commission_percentage double precision,
    assignment_start_at timestamp with time zone,
    assignment_end_at timestamp with time zone,
    commercial_terms jsonb
);


ALTER TABLE public.trips OWNER TO rahulraj;

--
-- Name: trips_trip_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.trips_trip_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.trips_trip_id_seq OWNER TO rahulraj;

--
-- Name: trips_trip_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.trips_trip_id_seq OWNED BY public.trips.trip_id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.users (
    user_id integer NOT NULL,
    first_name text NOT NULL,
    last_name text NOT NULL,
    email text NOT NULL,
    phone text NOT NULL,
    password_hash text NOT NULL,
    address text,
    city text,
    state text DEFAULT 'Bihar'::text,
    pincode text,
    role public."UserRole" DEFAULT 'customer'::public."UserRole",
    is_active boolean DEFAULT true,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.users OWNER TO rahulraj;

--
-- Name: users_user_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.users_user_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.users_user_id_seq OWNER TO rahulraj;

--
-- Name: users_user_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.users_user_id_seq OWNED BY public.users.user_id;


--
-- Name: vehicle_assignments; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.vehicle_assignments (
    assignment_id integer NOT NULL,
    vehicle_id integer NOT NULL,
    driver_id integer NOT NULL,
    assigned_by integer,
    assigned_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    unassigned_at timestamp(3) without time zone,
    status text DEFAULT 'active'::text,
    notes text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    owner_override boolean DEFAULT false NOT NULL,
    owner_override_reason text,
    owner_override_by integer,
    owner_override_at timestamp(3) without time zone
);


ALTER TABLE public.vehicle_assignments OWNER TO rahulraj;

--
-- Name: COLUMN vehicle_assignments.owner_override; Type: COMMENT; Schema: public; Owner: rahulraj
--

COMMENT ON COLUMN public.vehicle_assignments.owner_override IS 'True when a System Administrator explicitly approved an ownerless assignment. Ownership fields are not modified.';


--
-- Name: COLUMN vehicle_assignments.owner_override_reason; Type: COMMENT; Schema: public; Owner: rahulraj
--

COMMENT ON COLUMN public.vehicle_assignments.owner_override_reason IS 'Mandatory written reason supplied by the authorising System Administrator.';


--
-- Name: COLUMN vehicle_assignments.owner_override_by; Type: COMMENT; Schema: public; Owner: rahulraj
--

COMMENT ON COLUMN public.vehicle_assignments.owner_override_by IS 'Admin id that authorised the ownerless override.';


--
-- Name: COLUMN vehicle_assignments.owner_override_at; Type: COMMENT; Schema: public; Owner: rahulraj
--

COMMENT ON COLUMN public.vehicle_assignments.owner_override_at IS 'Timestamp of the ownerless override authorisation.';


--
-- Name: vehicle_assignments_assignment_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.vehicle_assignments_assignment_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.vehicle_assignments_assignment_id_seq OWNER TO rahulraj;

--
-- Name: vehicle_assignments_assignment_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.vehicle_assignments_assignment_id_seq OWNED BY public.vehicle_assignments.assignment_id;


--
-- Name: vehicle_hires; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.vehicle_hires (
    hire_id integer NOT NULL,
    trip_id integer NOT NULL,
    booking_id integer,
    vehicle_id integer NOT NULL,
    vendor_id integer NOT NULL,
    driver_id integer NOT NULL,
    billing_to public."VehicleHireBillingTo" NOT NULL,
    business_model public."VehicleHireBusinessModel" NOT NULL,
    business_model_overridden boolean DEFAULT false NOT NULL,
    rate_basis public."VehicleHireRateBasis" NOT NULL,
    rate_value numeric(14,2) NOT NULL,
    rate_quantity numeric(14,3),
    rate_unit text,
    gross_hire numeric(14,2) NOT NULL,
    commission_type text NOT NULL,
    commission_rate numeric(12,4) NOT NULL,
    commission_amount numeric(14,2) NOT NULL,
    net_vendor_payable numeric(14,2) NOT NULL,
    remarks text,
    documents_snapshot jsonb,
    documents_expired_ack boolean DEFAULT false NOT NULL,
    documents_expired_ack_by integer,
    documents_expired_ack_at timestamp(3) without time zone,
    challan_number text,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    created_by integer,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT vehicle_hires_commission_non_negative CHECK ((commission_amount >= (0)::numeric)),
    CONSTRAINT vehicle_hires_commission_within_gross CHECK ((commission_amount <= gross_hire)),
    CONSTRAINT vehicle_hires_gross_non_negative CHECK ((gross_hire >= (0)::numeric)),
    CONSTRAINT vehicle_hires_net_equals_gross_minus_commission CHECK ((net_vendor_payable = (gross_hire - commission_amount))),
    CONSTRAINT vehicle_hires_net_non_negative CHECK ((net_vendor_payable >= (0)::numeric))
);


ALTER TABLE public.vehicle_hires OWNER TO rahulraj;

--
-- Name: vehicle_hires_hire_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.vehicle_hires_hire_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.vehicle_hires_hire_id_seq OWNER TO rahulraj;

--
-- Name: vehicle_hires_hire_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.vehicle_hires_hire_id_seq OWNED BY public.vehicle_hires.hire_id;


--
-- Name: vehicle_owners; Type: TABLE; Schema: public; Owner: rahulraj
--

CREATE TABLE public.vehicle_owners (
    owner_id integer NOT NULL,
    owner_code text,
    owner_name text NOT NULL,
    company_name text,
    email text,
    mobile text NOT NULL,
    alternate_mobile text,
    city text,
    state text DEFAULT 'Bihar'::text,
    gst_number text,
    pan_number text,
    bank_account text,
    bank_ifsc text,
    bank_name text,
    upi_id text,
    address text,
    status text DEFAULT 'active'::text,
    owner_type text DEFAULT 'TRANSPORT_COMPANY'::text,
    notes text,
    is_active boolean DEFAULT true,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP,
    deleted_at timestamp(3) without time zone,
    partner_link integer
);


ALTER TABLE public.vehicle_owners OWNER TO rahulraj;

--
-- Name: vehicle_owners_owner_id_seq; Type: SEQUENCE; Schema: public; Owner: rahulraj
--

CREATE SEQUENCE public.vehicle_owners_owner_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.vehicle_owners_owner_id_seq OWNER TO rahulraj;

--
-- Name: vehicle_owners_owner_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: rahulraj
--

ALTER SEQUENCE public.vehicle_owners_owner_id_seq OWNED BY public.vehicle_owners.owner_id;


--
-- Name: accounting_accounts account_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.accounting_accounts ALTER COLUMN account_id SET DEFAULT nextval('public.accounting_accounts_account_id_seq'::regclass);


--
-- Name: admins admin_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.admins ALTER COLUMN admin_id SET DEFAULT nextval('public.admins_admin_id_seq'::regclass);


--
-- Name: audit_logs audit_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.audit_logs ALTER COLUMN audit_id SET DEFAULT nextval('public.audit_logs_audit_id_seq'::regclass);


--
-- Name: booking_assignments booking_assignment_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.booking_assignments ALTER COLUMN booking_assignment_id SET DEFAULT nextval('public.booking_assignments_booking_assignment_id_seq'::regclass);


--
-- Name: booking_events booking_event_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.booking_events ALTER COLUMN booking_event_id SET DEFAULT nextval('public.booking_events_booking_event_id_seq'::regclass);


--
-- Name: booking_quotation_snapshots snapshot_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.booking_quotation_snapshots ALTER COLUMN snapshot_id SET DEFAULT nextval('public.booking_quotation_snapshots_snapshot_id_seq'::regclass);


--
-- Name: bookings booking_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.bookings ALTER COLUMN booking_id SET DEFAULT nextval('public.bookings_booking_id_seq'::regclass);


--
-- Name: clients client_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.clients ALTER COLUMN client_id SET DEFAULT nextval('public.clients_client_id_seq'::regclass);


--
-- Name: commission_records commission_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.commission_records ALTER COLUMN commission_id SET DEFAULT nextval('public.commission_records_commission_id_seq'::regclass);


--
-- Name: deliveries delivery_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.deliveries ALTER COLUMN delivery_id SET DEFAULT nextval('public.deliveries_delivery_id_seq'::regclass);


--
-- Name: document_sequences sequence_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.document_sequences ALTER COLUMN sequence_id SET DEFAULT nextval('public.document_sequences_sequence_id_seq'::regclass);


--
-- Name: driver_assignments assignment_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.driver_assignments ALTER COLUMN assignment_id SET DEFAULT nextval('public.driver_assignments_assignment_id_seq'::regclass);


--
-- Name: driver_timeline event_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.driver_timeline ALTER COLUMN event_id SET DEFAULT nextval('public.driver_timeline_event_id_seq'::regclass);


--
-- Name: driver_transactions transaction_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.driver_transactions ALTER COLUMN transaction_id SET DEFAULT nextval('public.driver_transactions_transaction_id_seq'::regclass);


--
-- Name: drivers driver_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.drivers ALTER COLUMN driver_id SET DEFAULT nextval('public.drivers_driver_id_seq'::regclass);


--
-- Name: enquiries enquiry_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiries ALTER COLUMN enquiry_id SET DEFAULT nextval('public.enquiries_enquiry_id_seq'::regclass);


--
-- Name: enquiry_events enquiry_event_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiry_events ALTER COLUMN enquiry_event_id SET DEFAULT nextval('public.enquiry_events_enquiry_event_id_seq'::regclass);


--
-- Name: enquiry_followups followup_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiry_followups ALTER COLUMN followup_id SET DEFAULT nextval('public.enquiry_followups_followup_id_seq'::regclass);


--
-- Name: eway_bills eway_bill_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.eway_bills ALTER COLUMN eway_bill_id SET DEFAULT nextval('public.eway_bills_eway_bill_id_seq'::regclass);


--
-- Name: financial_transactions transaction_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.financial_transactions ALTER COLUMN transaction_id SET DEFAULT nextval('public.financial_transactions_transaction_id_seq'::regclass);


--
-- Name: invoice_line_items line_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.invoice_line_items ALTER COLUMN line_id SET DEFAULT nextval('public.invoice_line_items_line_id_seq'::regclass);


--
-- Name: invoices invoice_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.invoices ALTER COLUMN invoice_id SET DEFAULT nextval('public.invoices_invoice_id_seq'::regclass);


--
-- Name: journal_entries journal_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.journal_entries ALTER COLUMN journal_id SET DEFAULT nextval('public.journal_entries_journal_id_seq'::regclass);


--
-- Name: journal_lines line_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.journal_lines ALTER COLUMN line_id SET DEFAULT nextval('public.journal_lines_line_id_seq'::regclass);


--
-- Name: otp_verifications id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.otp_verifications ALTER COLUMN id SET DEFAULT nextval('public.otp_verifications_id_seq'::regclass);


--
-- Name: partner_applications application_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_applications ALTER COLUMN application_id SET DEFAULT nextval('public.partner_applications_application_id_seq'::regclass);


--
-- Name: partner_documents document_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_documents ALTER COLUMN document_id SET DEFAULT nextval('public.partner_documents_document_id_seq'::regclass);


--
-- Name: partner_ledger ledger_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_ledger ALTER COLUMN ledger_id SET DEFAULT nextval('public.partner_ledger_ledger_id_seq'::regclass);


--
-- Name: partner_payments payment_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_payments ALTER COLUMN payment_id SET DEFAULT nextval('public.partner_payments_payment_id_seq'::regclass);


--
-- Name: partners partner_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partners ALTER COLUMN partner_id SET DEFAULT nextval('public.partners_partner_id_seq'::regclass);


--
-- Name: party_opening_balances opening_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.party_opening_balances ALTER COLUMN opening_id SET DEFAULT nextval('public.party_opening_balances_opening_id_seq'::regclass);


--
-- Name: password_reset_tokens id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.password_reset_tokens ALTER COLUMN id SET DEFAULT nextval('public.password_reset_tokens_id_seq'::regclass);


--
-- Name: petrol_pump_bills bill_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pump_bills ALTER COLUMN bill_id SET DEFAULT nextval('public.petrol_pump_bills_bill_id_seq'::regclass);


--
-- Name: petrol_pump_fuel_transactions transaction_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pump_fuel_transactions ALTER COLUMN transaction_id SET DEFAULT nextval('public.petrol_pump_fuel_transactions_transaction_id_seq'::regclass);


--
-- Name: petrol_pump_payments payment_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pump_payments ALTER COLUMN payment_id SET DEFAULT nextval('public.petrol_pump_payments_payment_id_seq'::regclass);


--
-- Name: petrol_pumps pump_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pumps ALTER COLUMN pump_id SET DEFAULT nextval('public.petrol_pumps_pump_id_seq'::regclass);


--
-- Name: quotation_charges charge_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotation_charges ALTER COLUMN charge_id SET DEFAULT nextval('public.quotation_charges_charge_id_seq'::regclass);


--
-- Name: quotation_milestones milestone_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotation_milestones ALTER COLUMN milestone_id SET DEFAULT nextval('public.quotation_milestones_milestone_id_seq'::regclass);


--
-- Name: quotation_versions version_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotation_versions ALTER COLUMN version_id SET DEFAULT nextval('public.quotation_versions_version_id_seq'::regclass);


--
-- Name: quotations quotation_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotations ALTER COLUMN quotation_id SET DEFAULT nextval('public.quotations_quotation_id_seq'::regclass);


--
-- Name: reservations reservation_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.reservations ALTER COLUMN reservation_id SET DEFAULT nextval('public.reservations_reservation_id_seq'::regclass);


--
-- Name: settlements settlement_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.settlements ALTER COLUMN settlement_id SET DEFAULT nextval('public.settlements_settlement_id_seq'::regclass);


--
-- Name: transport_vehicles vehicle_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.transport_vehicles ALTER COLUMN vehicle_id SET DEFAULT nextval('public.transport_vehicles_vehicle_id_seq'::regclass);


--
-- Name: trip_advances advance_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_advances ALTER COLUMN advance_id SET DEFAULT nextval('public.trip_advances_advance_id_seq'::regclass);


--
-- Name: trip_dispatches dispatch_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_dispatches ALTER COLUMN dispatch_id SET DEFAULT nextval('public.trip_dispatches_dispatch_id_seq'::regclass);


--
-- Name: trip_documents document_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_documents ALTER COLUMN document_id SET DEFAULT nextval('public.trip_documents_document_id_seq'::regclass);


--
-- Name: trip_expenses expense_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_expenses ALTER COLUMN expense_id SET DEFAULT nextval('public.trip_expenses_expense_id_seq'::regclass);


--
-- Name: trip_financials trip_financial_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_financials ALTER COLUMN trip_financial_id SET DEFAULT nextval('public.trip_financials_trip_financial_id_seq'::regclass);


--
-- Name: trip_incidents incident_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_incidents ALTER COLUMN incident_id SET DEFAULT nextval('public.trip_incidents_incident_id_seq'::regclass);


--
-- Name: trip_insurances insurance_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_insurances ALTER COLUMN insurance_id SET DEFAULT nextval('public.trip_insurances_insurance_id_seq'::regclass);


--
-- Name: trip_payments payment_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_payments ALTER COLUMN payment_id SET DEFAULT nextval('public.trip_payments_payment_id_seq'::regclass);


--
-- Name: trip_settlements settlement_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_settlements ALTER COLUMN settlement_id SET DEFAULT nextval('public.trip_settlements_settlement_id_seq'::regclass);


--
-- Name: trip_timeline timeline_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_timeline ALTER COLUMN timeline_id SET DEFAULT nextval('public.trip_timeline_timeline_id_seq'::regclass);


--
-- Name: trip_vehicle_changes change_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_vehicle_changes ALTER COLUMN change_id SET DEFAULT nextval('public.trip_vehicle_changes_change_id_seq'::regclass);


--
-- Name: trips trip_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trips ALTER COLUMN trip_id SET DEFAULT nextval('public.trips_trip_id_seq'::regclass);


--
-- Name: users user_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.users ALTER COLUMN user_id SET DEFAULT nextval('public.users_user_id_seq'::regclass);


--
-- Name: vehicle_assignments assignment_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_assignments ALTER COLUMN assignment_id SET DEFAULT nextval('public.vehicle_assignments_assignment_id_seq'::regclass);


--
-- Name: vehicle_hires hire_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_hires ALTER COLUMN hire_id SET DEFAULT nextval('public.vehicle_hires_hire_id_seq'::regclass);


--
-- Name: vehicle_owners owner_id; Type: DEFAULT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_owners ALTER COLUMN owner_id SET DEFAULT nextval('public.vehicle_owners_owner_id_seq'::regclass);


--
-- Data for Name: _prisma_migrations; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public._prisma_migrations (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count) FROM stdin;
a7b2dbac-9549-4f4d-996f-0643a692a327	2515d0b86fc1c9fbd357ab9ae88e3f5c55196d7276bfbbca9306641eb4c4bd35	2026-11-26 17:17:33.229261+05:30	20260929140000_phase4_trip_loading_dispatch_statuses	\N	\N	2026-11-26 17:17:33.227492+05:30	1
ba8f92b3-ec40-4e43-9608-8dbdcc98e923	43e47fb0941eba58008e4eef12e3da95057d2f121d32e5a080de37879b15f290	2026-11-26 17:17:33.066874+05:30	0_init	\N	\N	2026-11-26 17:17:33.003397+05:30	1
929e03df-ef3c-4452-8541-fd6b1787d5ae	4dc316ab4806c92247c48f876088a876c35dd598ecb4e99221bb1aff4c4915f2	2026-11-26 17:17:33.159601+05:30	20260904120000_require_driver_transport_owner	\N	\N	2026-11-26 17:17:33.158563+05:30	1
3ff9aceb-d707-4d00-8cb1-b01e12123d4e	ad997fc2bed5295ecdabcf37d276a488a3ee1958f8337d47c3cbd51a1292d15d	2026-11-26 17:17:33.077626+05:30	20260803060304_add_quote_workflow	\N	\N	2026-11-26 17:17:33.06747+05:30	1
7f7c22c9-dee3-44a7-b206-dd5dc94b75ec	665d3bde89abf961260f0cfdd850846ae08c56c9e2b1d063f5661055f83840c0	2026-11-26 17:17:33.080088+05:30	20260805000000_add_driver_vehicle_fields	\N	\N	2026-11-26 17:17:33.078102+05:30	1
7e5a9025-0e1c-4f5d-9a13-aa827e284f95	9d24d7da66eec8e9b517fd7a16e24b7bf9fbcc4aa970471ada7e2d8426eb40ee	2026-11-26 17:17:33.194481+05:30	20260911000000_make_driver_transport_owner_optional	\N	\N	2026-11-26 17:17:33.193767+05:30	1
5f870e9d-84b8-4681-94c9-ec1d9c93e1a2	cd08d88ebd8fb879b88a80d166f4a3cb0189b723b975c03a7f9724c7eb7dfe9a	2026-11-26 17:17:33.087432+05:30	20260807000000_fix_missing_quote_workflow	\N	\N	2026-11-26 17:17:33.080681+05:30	1
fa43d51a-05ba-4a48-afce-2f075cd65278	2635fd26763f1619da4aa72f05e08fccc22cc3619cc17babed4a26bb52ac96df	2026-11-26 17:17:33.161617+05:30	20260904120100_enforce_driver_owner_not_null	\N	\N	2026-11-26 17:17:33.160085+05:30	1
c8be379f-41bc-4f3b-bd41-591c823ac43e	215f344aa0ae5029f2bdc7530d3c59157ee5b009d95bf1b600f198c08b0b7db8	2026-11-26 17:17:33.089005+05:30	20260808000000_add_confirmation_source	\N	\N	2026-11-26 17:17:33.088079+05:30	1
8167006e-468b-475f-9bd1-2efd8da14bf4	a8f841ff40df25c86b9ed1946ab0f6fc861454949f36fe463891f0ab55e344db	2026-11-26 17:17:33.090239+05:30	20260809000000_add_missing_booking_columns	\N	\N	2026-11-26 17:17:33.089382+05:30	1
55b15402-4852-4578-81dc-d653149da21a	865efd27dd4226197b5f54371418eb0efb95fdc0e6b838b04866f3a607399dd1	2026-11-26 17:17:33.106188+05:30	20260810000000_canonical_booking_number	\N	\N	2026-11-26 17:17:33.090829+05:30	1
6ac0dd0d-2f50-42fa-8e30-51fa5e9874e3	c635a280fc4bceb86c6c2d4192718c05ac13480c0437eca44e6c1848f3b66c4c	2026-11-26 17:17:33.163505+05:30	20260905000000_add_trip_expense_paid_by_receipt	\N	\N	2026-11-26 17:17:33.161922+05:30	1
b3999ee0-5501-4614-a1c5-3759e6259d77	eb46145e30fdb42870921b2085c155327204d446cf83d7f903ba893581b71284	2026-11-26 17:17:33.108277+05:30	20260810120000_add_booking_archive	\N	\N	2026-11-26 17:17:33.106845+05:30	1
caa32e08-1d5e-423c-a6d3-1f9b11581d1b	e997f1ca4f98691270b8bbf863fe0f802d28b71ddb41a9f2bbe920bfd4f6d928	2026-11-26 17:17:33.114071+05:30	20260815000000_create_vehicle_owners	\N	\N	2026-11-26 17:17:33.108703+05:30	1
31d3d4af-eea2-40cc-bb6d-ac44fc3e5807	4302556145219e741c9d9a46d45989d27e6a00f20b0114dfe50a9684ee8279c9	2026-11-26 17:17:33.223707+05:30	20260926120000_add_enquiry_intake_module	\N	\N	2026-11-26 17:17:33.209943+05:30	1
59bfab8a-2ae7-4016-ad81-2c3ef161ee3f	cf3c16b2fdb96c919debdae7978536980bd2609d82e0009ecf485a3bcd243f83	2026-11-26 17:17:33.117737+05:30	20260818000000_add_transport_owner_to_driver	\N	\N	2026-11-26 17:17:33.114827+05:30	1
9594ab47-dc46-4cf5-994c-dbb50ea39a2b	14294adc1b2af6262c8e8c3f9045ca6551401e667e06c469e939e4f4eddd4688	2026-11-26 17:17:33.169762+05:30	20260905180000_add_client_and_trip_source	\N	\N	2026-11-26 17:17:33.163822+05:30	1
c6e66627-d105-4d72-8624-840116443d5c	7da07e8cefff97829e35dd0d29108a950c193e0900901730e677ee958fe60e2a	2026-11-26 17:17:33.149118+05:30	20260820000000_create_missing_tables	\N	\N	2026-11-26 17:17:33.118587+05:30	1
c5fcfa1b-cfb2-4456-a707-dfce44b5ae06	97358dd1e73118606cc26bbf0334dbc231bd9bb596d5b2449ff8b45d0832a475	2026-11-26 17:17:33.153709+05:30	20260824000000_enhance_trip_management	\N	\N	2026-11-26 17:17:33.149843+05:30	1
ded2a8cd-cb1e-44a2-904f-1fa38498179c	3eaf52c3950243b521909c759cb16fa1115197f01229f5fd53c29fd7e397114e	2026-11-26 17:17:33.199858+05:30	20260918000000_add_password_reset_token	\N	\N	2026-11-26 17:17:33.194741+05:30	1
596afeb4-2862-45ed-8763-9c59bf6838a2	e5d7ddd27b9148e611c232d995192fae8249515c63777c45e1c92c3d6388bf0c	2026-11-26 17:17:33.158175+05:30	20260830000000_add_partner_vehicleowner_link	\N	\N	2026-11-26 17:17:33.154385+05:30	1
703d411a-728d-4af8-83ff-542f73033985	6d61e6ff7b0409e658a21ccd15c1f56cf2267b49e5ad7b99a1d70b880da5280d	2026-11-26 17:17:33.18589+05:30	20260909000000_extend_financial_ledger	\N	\N	2026-11-26 17:17:33.170161+05:30	1
dcaccf18-f554-4a28-b5ac-086a47791bf3	7434d2cd1a6de4acdbd2ce9c63131da45501add15fa0ec531751d43662679636	2026-11-26 17:17:33.190168+05:30	20260909120000_standalone_trip_financials	\N	\N	2026-11-26 17:17:33.186279+05:30	1
f8e6c80f-8561-4da4-95e0-878da7cb23ea	5722509439d3c15d4ca10fdf87608053bc4311b2af23b62680e080e812bba31c	2026-11-26 17:17:33.192409+05:30	20260910000000_add_trip_settlement_trip_id	\N	\N	2026-11-26 17:17:33.190489+05:30	1
4058b172-403f-4b29-8bdb-c476059b4e89	2adc53dc800fe1aefff387007761bc1bc34b20f983b9e0178c8fbf3076298aa9	2026-11-26 17:17:33.205522+05:30	20260922000000_add_otp_verification	\N	\N	2026-11-26 17:17:33.200144+05:30	1
6ce0d15e-c4b0-4563-9e91-8ad5381bbaa6	f46998e04683ef0dc3e5e8c4c6a593366c3c1890b045f310a21ac85f3edaa526	2026-11-26 17:17:33.193503+05:30	20260910010000_make_financial_tx_booking_nullable	\N	\N	2026-11-26 17:17:33.192731+05:30	1
81f14458-58d9-444e-93dc-76ad9ccb5853	30102b79cd25dd18b94c50f9e946c8369aa206ca29c18992bb8bf33857fdc7e9	2026-11-26 17:17:33.207726+05:30	20260924000000_add_material_quantity_weight_units	\N	\N	2026-11-26 17:17:33.206419+05:30	1
a9feba7f-ea7a-4a20-8ec8-c61ea6ae48fa	1c235f4d62c3ef4d0a80dec97116bd3e8165ce6b64295733bb25defed57fc261	2026-11-26 17:17:33.225261+05:30	20260928000000_make_enquiry_material_optional	\N	\N	2026-11-26 17:17:33.224229+05:30	1
32653e18-67ba-45f5-b8c3-c41c50289f82	a3dd902ae53761613444e031942c9d452bc1fbd52931546695ab30a6bd3fc3d6	2026-11-26 17:17:33.209292+05:30	20260926000000_add_booking_special_instructions	\N	\N	2026-11-26 17:17:33.2081+05:30	1
babfa769-8d86-4665-9b4a-6f2d6e999dca	0cc4daf18dec9548cb7041df5a0e490a8907f1c32bec0d866f20e7817f57cc54	2026-11-26 17:17:33.239438+05:30	20260929150000_phase5_trip_transit_location_eta	\N	\N	2026-11-26 17:17:33.238268+05:30	1
a4a3842d-d383-4b1c-b422-8f642b67742e	3eed402637c8cb62962364933c5b181c25a6f346030d1bdbfaaa53823b088a99	2026-11-26 17:17:33.227128+05:30	20260929120000_add_vehicle_hire_commercial_terms	\N	\N	2026-11-26 17:17:33.225778+05:30	1
bfb743e7-cd81-4f01-a985-fae6f5cd09c1	ed19f55064f4729686bcb6f85986a0f5f41727e127eb4c3ecd25473503cba6dc	2026-11-26 17:17:33.237035+05:30	20260929140001_phase4_trip_documents_and_loading_fields	\N	\N	2026-11-26 17:17:33.230214+05:30	1
c749374d-59f7-45aa-9756-1d1f435a0723	449a0de3575f45df597a45ab6139e5048f512b633cf56d48ee6ee32a4129dbca	2026-11-26 17:17:33.265014+05:30	20260929170000_phase7_customer_billing_integrity	\N	\N	2026-11-26 17:17:33.241563+05:30	1
a9ec6180-dca6-44d4-b7fe-2f4db76c003f	c61ea400c8fe916493140065d7a2cc895f5083767c7393449ca3c8b8dee563ed	2026-11-26 17:17:33.241219+05:30	20260929160000_phase6_trip_delivery_pod	\N	\N	2026-11-26 17:17:33.240089+05:30	1
8820707f-071b-42a1-86f3-4700e67754cd	a0c1aa898ad2a8900b0414fb9d9accb3cc6aac107f9dd9a8bd34f60e82af1664	2026-11-26 17:17:33.344018+05:30	20260930000000_phase_b_quotation_module	\N	\N	2026-11-26 17:17:33.266588+05:30	1
171026bb-5860-4de7-ad93-b8b276ef6bd7	1f3e2f28f0ad4d04ee190d6ca46349905a2d2dcdb749dc471d77d72df68706ab	2026-11-26 17:17:33.346045+05:30	20260930120000_vehicle_hire_rate_basis_and_documents	\N	\N	2026-11-26 17:17:33.344392+05:30	1
f1645939-b17b-400f-86bd-016cdd1cab20	fd6e46b04f59ceb6330525f411373133642086a93a1135b92954c44be1a5fa60	2026-11-26 17:17:33.35197+05:30	20260930120100_create_vehicle_hires	\N	\N	2026-11-26 17:17:33.346479+05:30	1
d94950e7-20af-4d34-bfbf-f3bcac739120	1798435336e7bbffcfa067a8a3dc99b1347468297af116247a036f4922e58010	2026-11-26 17:17:33.354773+05:30	20261001120000_universal_vehicle_hire_trip_resources	\N	\N	2026-11-26 17:17:33.352327+05:30	1
6e1b8abb-3b97-4d46-ab95-bc1bdc44d689	adc758bf93d9f80b701c8bc5e4419f83c96e44b66ceeddbc0fa7749f402df879	2026-11-26 17:17:33.494049+05:30	20261102120000_accounting_journal_engine	\N	\N	2026-11-26 17:17:33.48659+05:30	1
19f5890e-cf71-4795-bfc2-7846660bc0c6	adc63bbde75416cf4e66970cfb786cfd01a15cdd4f8f4c6d1d1d348b1b70b1e0	2026-11-26 17:17:33.35704+05:30	20261003120000_enquiry_trip_reservation	\N	\N	2026-11-26 17:17:33.355206+05:30	1
e3adfe19-52eb-46d8-b120-dca214b0a54e	c55a402ebea66623620825cee8b4c7f19aa87c74ed279f9dfed015da26c875c3	2026-11-26 17:17:33.368441+05:30	20261004120000_phase9_dispatch_workspace	\N	\N	2026-11-26 17:17:33.35766+05:30	1
c67ded6a-ddb7-4aa6-9b1f-84bf350ccecf	69f80a23547a484b02b91882eab6edbfbf9a88f8645911155365a7e0fc41bfb0	2026-11-26 17:17:33.555147+05:30	20261107120000_add_duplicate_guard_triggers	\N	\N	2026-11-26 17:17:33.551554+05:30	1
dec427ae-6eca-404c-96ae-fbb850c5f420	875b4ccfb6d7e7180f48e626d5981bc78e1365e85b90275c9005914e19e9821d	2026-11-26 17:17:33.376172+05:30	20261004120100_phase9_transit_workspace	\N	\N	2026-11-26 17:17:33.368706+05:30	1
e9a4dc1a-5958-451a-95aa-6e46b5f69553	7ee9ef1e723f3babb46eeb6f8e19d6c973e12307f71e4666ebf8bfea87076d42	2026-11-26 17:17:33.496092+05:30	20261103120000_drop_assignment_global_unique_constraints	\N	\N	2026-11-26 17:17:33.494653+05:30	1
ef85c4e7-7f4d-46e2-b7d1-d72eea3f487e	0dde568d8c701287b4d8d664d2a2ccc18c362c96a2a599eac5cc8495df7afd64	2026-11-26 17:17:33.381554+05:30	20261004120200_phase9_trip_invoice_linkage	\N	\N	2026-11-26 17:17:33.37672+05:30	1
47d4398a-d46b-42be-9f88-d1bad98d28c2	6b957ddebf70b7297bbf238ec552bd6041551294466cf4826f144720a5658f42	2026-11-26 17:17:33.385362+05:30	20261005120000_enquiry_stage_reservations	\N	\N	2026-11-26 17:17:33.382022+05:30	1
88e8501c-a1d4-41b9-918d-70580a26c133	138174594273b125669a228c2b96494a4cea0f0c279a5afc4b3f21fd4a331b10	2026-11-26 17:17:33.38684+05:30	20261008120000_eway_bill_internal_record_file_name	\N	\N	2026-11-26 17:17:33.385607+05:30	1
c5617802-6156-46ad-924d-da3a804ea21d	41af880f712dd37c70740202bb7abdfdd0ab23b1404ced2b8a2cf5de649c93b1	2026-11-26 17:17:33.526041+05:30	20261104120000_add_assignment_time_windows	\N	\N	2026-11-26 17:17:33.496662+05:30	1
66fd33a8-1936-4868-a264-1f0a2dee65ec	19d4db72a84b4242ee0b4bd4a6b956be9ebb2fbb030eaaf65f2ee98edad032aa	2026-11-26 17:17:33.389358+05:30	20261008130000_remove_eway_bill_government_fields	\N	\N	2026-11-26 17:17:33.387429+05:30	1
63b5ebae-7633-42a0-8b47-b5e9f6367a99	fb35420999a8c79e25a1d6a7f3576e427d0d4885eceb9fb4c971ea5512641ea5	2026-11-26 17:17:33.391564+05:30	20261018120000_add_assignment_released_event	\N	\N	2026-11-26 17:17:33.389804+05:30	1
7990cf54-5a9c-48c9-9050-2751e9b915ec	0946369b60418c9f6424e2fba91aaedb9691c2e114ee395ed6cd61e6e53f3150	2026-11-26 17:17:33.392614+05:30	20261028140000_add_partially_paid_invoice_status	\N	\N	2026-11-26 17:17:33.392028+05:30	1
4908fb39-baf3-43b7-9d0c-90a5e97d2298	c2f1c8d7a77bef1e47cec444d3a1a62c7abbcf50e0f00207af037d9c9d9a0a23	2026-11-26 17:17:33.532782+05:30	20261104130000_reconcile_fresh_replay_equivalence	\N	\N	2026-11-26 17:17:33.526697+05:30	1
8703ceee-5c68-4a70-9f63-0f7bd97e318d	a0b7ec433c8894db892c3fba3984a184c305e2a22fcbb92bb6935daaec2bb50d	2026-11-26 17:17:33.455265+05:30	20261028150000_reconcile_schema_equivalence	\N	\N	2026-11-26 17:17:33.393176+05:30	1
6da6f19a-7f2b-47e6-a43a-25530659bb20	47a922273ce70c331e9d00a434ab3e32766df004f04a007f07076c3bc639bf6f	2026-11-26 17:17:33.458533+05:30	20261031130000_add_assignment_unique_constraints	\N	\N	2026-11-26 17:17:33.455911+05:30	1
8000e407-c13c-4f3d-8852-ec2e38e94214	513b60f976e6552d19e63aaea71bd750c0e077a881f034028d809e936a5b6d3e	2026-11-26 17:17:33.557808+05:30	20261108130000_add_active_vehicle_assignment_unique_indexes	\N	\N	2026-11-26 17:17:33.555571+05:30	1
9a693614-81f6-497d-b1a8-cec85376d97b	baa35422e70dc00ab32d82997d585c4eb871c918911b92695ab0ea14dde8fe29	2026-11-26 17:17:33.485762+05:30	20261101120000_finance_module_petrol_pump_and_sequences	\N	\N	2026-11-26 17:17:33.459057+05:30	1
e908ed39-bc50-4498-9792-d3f523992b91	c6021d7311d85b416002187fe487fe0a5c2e879538329d055fb68bfb9c1ee3ee	2026-11-26 17:17:33.535907+05:30	20261104140000_add_manual_trip_source	\N	\N	2026-11-26 17:17:33.533144+05:30	1
2fbc0e28-72e2-4c66-8893-bb46d93fed79	32efd0b113742afe7c9d8402f31aa8a8be98114ebbc8f033267ef0ffb4d3b4a2	2026-11-26 17:17:33.538994+05:30	20261105120000_enquiry_idempotency_key	\N	\N	2026-11-26 17:17:33.53674+05:30	1
9c4c6290-64c5-4a99-ab7a-afdf6c855173	4d33dd6c1719635b61668b805d3dd8713a26bb250cdedd9e372bed500aa4fd29	2026-11-26 17:17:33.559883+05:30	20261109120000_add_ownerless_assignment_override	\N	\N	2026-11-26 17:17:33.558254+05:30	1
4b2819b9-29e4-43ec-9ed9-04cd1497193c	70ab87f98b4239af9124506d19580067d60d3b3b27f8f8fb3ac497b88173c165	2026-11-26 17:17:33.542711+05:30	20261106120000_add_reversal_transaction_id	\N	\N	2026-11-26 17:17:33.539572+05:30	1
2162c6ee-fd3a-4f5b-83ac-5e80c61b0de8	f0fde821eea67ba29308e77a2f66ee899aae766d041d30fb5c364d227e43bb1b	2026-11-26 17:17:33.551006+05:30	20261106130000_fix_commercial_terms_json_type	\N	\N	2026-11-26 17:17:33.543101+05:30	1
a65692fc-2f02-4d9f-870d-4a33ffd3d097	e65b2ee883fdc0d3d52d9e934bc4dd8c98bf06057798fb76deb5caec1581c23d	2026-11-26 17:17:33.566442+05:30	20261110120000_add_consolidated_billing	\N	\N	2026-11-26 17:17:33.560593+05:30	1
473b76e7-4123-4fe7-af4d-f09c989d7dd9	bfb81602a6ebfc09a3b0bbfb6c9cfca122f15d60b25424287e767651f8438ac3	2026-11-26 17:17:33.570597+05:30	20261116120000_add_admin_direct_order_financial_fields	\N	\N	2026-11-26 17:17:33.566823+05:30	1
f862f3b5-d7d8-47a8-9bc4-91897304cb5d	930afe9d696693ac2f0df12975ab384f97b2f408be5eb12c2ed8c651dca5cb2b	\N	20261126114610_add_customer_name_fields	A migration failed to apply. New migrations cannot be applied before the error is recovered from. Read more about how to resolve migration issues in a production database: https://pris.ly/d/migrate-resolve\n\nMigration name: 20261126114610_add_customer_name_fields\n\nDatabase error code: 42P07\n\nDatabase error:\nERROR: relation "idx_veh_assign_owner_override" already exists\n\nDbError { severity: "ERROR", parsed_severity: Some(Error), code: SqlState(E42P07), message: "relation \\"idx_veh_assign_owner_override\\" already exists", detail: None, hint: None, position: None, where_: None, schema: None, table: None, column: None, datatype: None, constraint: None, file: Some("index.c"), line: Some(888), routine: Some("index_create") }\n\n   0: sql_schema_connector::apply_migration::apply_script\n           with migration_name="20261126114610_add_customer_name_fields"\n             at schema-engine/connectors/sql-schema-connector/src/apply_migration.rs:106\n   1: schema_core::commands::apply_migrations::Applying migration\n           with migration_name="20261126114610_add_customer_name_fields"\n             at schema-engine/core/src/commands/apply_migrations.rs:91\n   2: schema_core::state::ApplyMigrations\n             at schema-engine/core/src/state.rs:226	2026-11-26 17:18:09.705563+05:30	2026-11-26 17:17:33.5715+05:30	0
6acbc878-a081-4d01-83ed-566c2068dfc8	930afe9d696693ac2f0df12975ab384f97b2f408be5eb12c2ed8c651dca5cb2b	2026-11-26 17:18:09.707091+05:30	20261126114610_add_customer_name_fields		\N	2026-11-26 17:18:09.707091+05:30	0
\.


--
-- Data for Name: accounting_accounts; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.accounting_accounts (account_id, account_code, account_name, account_type, is_active, created_at) FROM stdin;
1	CASH	Cash	ASSET	t	2026-11-27 10:08:09.017
2	BANK	Bank	ASSET	t	2026-11-27 10:08:09.023
3	ACCOUNTS_RECEIVABLE	Accounts Receivable	ASSET	t	2026-11-27 10:08:09.032
4	VENDOR_PAYABLE	Vendor Payable	LIABILITY	t	2026-11-27 10:08:09.037
5	PETROL_PUMP_PAYABLE	Petrol Pump Payable	LIABILITY	t	2026-11-27 10:08:09.042
6	ADVANCE_ASSET	Advances	ASSET	t	2026-11-27 10:08:09.05
7	COMMISSION_INCOME	Commission Income	INCOME	t	2026-11-27 10:08:09.053
8	CUSTOMER_ADVANCE_PAYABLE	Customer Advances	LIABILITY	t	2026-11-27 10:08:09.056
9	FUEL_EXPENSE	Fuel Expense	EXPENSE	t	2026-11-27 10:08:09.058
10	SETTLEMENT_ADJUSTMENT	Settlement Adjustment	ASSET	t	2026-11-27 10:08:09.064
\.


--
-- Data for Name: admins; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.admins (admin_id, username, email, password_hash, full_name, phone, role, is_active, created_at, updated_at) FROM stdin;
1	admin	admin@bihartransport.com	$2a$10$.SyHZoTdfH8dabO0j0SW2.Ae.ClUTHJrdd4JwO8BkMpKON6VcaxDu	Administrator	9876543210	super_admin	t	2026-11-26 11:49:08.357	2026-11-26 11:49:08.357
\.


--
-- Data for Name: audit_logs; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.audit_logs (audit_id, user_id, user_role, action, entity_type, entity_id, previous_value, new_value, reason, ip_address, user_agent, created_at) FROM stdin;
1	1	admin	MANUAL_ORDER_CREATED	booking	1	\N	{"booking_number":"BTB-2026-00001","trip_number":"BTBT-2026-00001","client_id":1,"client_name":null,"client_phone":"9876543210","final_price":5250,"grand_total":null,"freight_charge":null,"discount":null,"gst_percentage":null,"gst_applicable":false,"quote_remarks":null,"other_charges":null,"final_quote_provided":false,"source":"MANUAL","pickup":"Patna","drop":"Gaya","goods":"Test Goods","freight":5250,"total_billing":5250}	Manual order created by Test Admin via Create Order	127.0.0.1	test	2026-11-27 08:29:18.625
2	1	admin	MANUAL_ORDER_CREATED	booking	2	\N	{"booking_number":"BTB-2026-00002","trip_number":"BTBT-2026-00002","client_id":1,"client_name":null,"client_phone":"9876543210","final_price":5250,"grand_total":null,"freight_charge":null,"discount":null,"gst_percentage":null,"gst_applicable":false,"quote_remarks":null,"other_charges":null,"final_quote_provided":false,"source":"MANUAL","pickup":"Patna","drop":"Gaya","goods":"Test Goods","freight":5250,"total_billing":5250}	Manual order created by Test Admin via Create Order	127.0.0.1	test	2026-11-27 08:34:26.892
3	1	admin	MANUAL_ORDER_CREATED	booking	3	\N	{"booking_number":"BTB-2026-00003","trip_number":"BTBT-2026-00003","client_id":1,"client_name":null,"client_phone":"9876543210","final_price":5250,"grand_total":null,"freight_charge":null,"discount":null,"gst_percentage":null,"gst_applicable":false,"quote_remarks":null,"other_charges":null,"final_quote_provided":false,"source":"MANUAL","pickup":"Patna","drop":"Gaya","goods":"Test Goods","freight":5250,"total_billing":5250}	Manual order created by Test Admin via Create Order	127.0.0.1	test	2026-11-27 09:26:20.041
4	\N	admin	petrol_pump_created	PetrolPump	1	\N	{"pump_name":"PUMP-1795774088918","pump_code":null,"opening_balance":0}	\N	\N	\N	2026-11-27 10:08:08.939
5	\N	admin	customer_advance_posted	FinancialTransaction	1	\N	{"voucher_number":"AV-2026-00001","amount":1000,"booking_id":null,"trip_id":4}	\N	\N	\N	2026-11-27 10:08:09.091
6	\N	admin	petrol_pump_created	PetrolPump	2	\N	{"pump_name":"PUMP2-1795774089105","pump_code":null,"opening_balance":0}	\N	\N	\N	2026-11-27 10:08:09.117
7	\N	admin	customer_receipt_posted	FinancialTransaction	3	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00001","amount":20000,"invoice_number":"FPCR-INV-28988179577408908754861801","payment_status":"PARTIALLY_PAID","balance":30000}	\N	\N	\N	2026-11-27 10:08:09.299
8	\N	admin	customer_receipt_posted	FinancialTransaction	4	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00002","amount":40000,"invoice_number":"FPCR-INV-28988179577408936925465417","payment_status":"PARTIALLY_PAID","balance":10000}	\N	\N	\N	2026-11-27 10:08:09.547
9	\N	admin	customer_receipt_posted	FinancialTransaction	5	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00003","amount":10000,"invoice_number":"REV-INV-29001179577408940713612813","payment_status":"PARTIALLY_PAID","balance":40000}	\N	\N	\N	2026-11-27 10:08:09.696
10	\N	admin	vendor_payment_posted	FinancialTransaction	9	\N	{"voucher_number":"PV-2026-00003","vendor_id":29,"trip_id":11,"cash_amount":1000,"fuel_amount":0,"total_benefit":1000,"pump_id":null}	\N	\N	\N	2026-11-27 10:08:09.855
11	\N	admin	customer_receipt_posted	FinancialTransaction	8	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00004","amount":1000,"invoice_number":"SET-INV-29003179577408950162454621","payment_status":"PARTIALLY_PAID","balance":49000}	Customer settlement	\N	\N	2026-11-27 10:08:09.854
12	\N	admin	transaction_reversed	FinancialTransaction	5	{"status":"PAID","amount":10000,"direction":"CREDIT"}	{"reversal_transaction_id":7,"voucher_number":"RV-2026-00001","direction":"DEBIT"}	test reversal reason	\N	\N	2026-11-27 10:08:09.858
13	\N	admin	customer_receipt_posted	FinancialTransaction	10	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00005","amount":30000,"invoice_number":"FPCR-INV-28988179577408978690451210","payment_status":"PARTIALLY_PAID","balance":20000}	\N	\N	\N	2026-11-27 10:08:09.906
14	\N	admin	customer_receipt_posted	FinancialTransaction	12	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00006","amount":10000,"invoice_number":"REV-INV-29001179577408987340520744","payment_status":"PARTIALLY_PAID","balance":40000}	\N	\N	\N	2026-11-27 10:08:09.974
15	\N	admin	transaction_reversed	FinancialTransaction	12	{"status":"PAID","amount":10000,"direction":"CREDIT"}	{"reversal_transaction_id":14,"voucher_number":"RV-2026-00002","direction":"DEBIT"}	first reversal	\N	\N	2026-11-27 10:08:10.058
16	\N	admin	customer_receipt_posted	FinancialTransaction	15	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00007","amount":25000,"invoice_number":"REV-INV-29001179577409007233991194","payment_status":"PARTIALLY_PAID","balance":25000}	\N	\N	\N	2026-11-27 10:08:10.205
17	\N	admin	customer_receipt_posted	FinancialTransaction	16	{"invoice_status":"PARTIALLY_PAID","payment_status":"PARTIALLY_PAID"}	{"voucher_number":"MR-2026-00008","amount":25000,"invoice_number":"REV-INV-29001179577409007233991194","payment_status":"PAID","balance":0}	\N	\N	\N	2026-11-27 10:08:10.307
18	\N	admin	transaction_reversed	FinancialTransaction	15	{"status":"PAID","amount":25000,"direction":"CREDIT"}	{"reversal_transaction_id":17,"voucher_number":"RV-2026-00003","direction":"DEBIT"}	partial reversal	\N	\N	2026-11-27 10:08:10.466
19	\N	admin	customer_receipt_posted	FinancialTransaction	18	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00009","amount":50000,"invoice_number":"REV-INV-29001179577409048708638884","payment_status":"PAID","balance":0}	\N	\N	\N	2026-11-27 10:08:10.754
20	\N	admin	transaction_reversed	FinancialTransaction	18	{"status":"PAID","amount":50000,"direction":"CREDIT"}	{"reversal_transaction_id":19,"voucher_number":"RV-2026-00004","direction":"DEBIT"}	full reversal	\N	\N	2026-11-27 10:08:10.92
24	\N	admin	trip_payment_added	TripPayment	1	\N	{"payment_id":1,"trip_id":31,"amount":20000,"payment_type":"PARTIAL","payment_date":"2026-11-27T10:08:14.484Z","payment_method":"upi","reference":"P729111-TS","notes":null,"created_at":"2026-11-27T10:08:14.485Z","updated_at":"2026-11-27T10:08:14.485Z","payment_category":"CLIENT_PAYMENT"}	\N	\N	\N	2026-11-27 10:08:14.503
25	\N	admin	trip_payment_added	TripPayment	1	\N	{"payment_id":1,"trip_id":31,"amount":20000,"payment_type":"PARTIAL","payment_date":"2026-11-27T10:08:14.484Z","payment_method":"upi","reference":"P729111-TS","notes":null,"created_at":"2026-11-27T10:08:14.485Z","updated_at":"2026-11-27T10:08:14.485Z","payment_category":"CLIENT_PAYMENT"}	\N	\N	\N	2026-11-27 10:08:14.528
56	\N	admin	petrol_pump_created	PetrolPump	6	\N	{"pump_name":"PUMP2-1795783195405","pump_code":null,"opening_balance":0}	\N	\N	\N	2026-11-27 12:39:55.41
26	\N	admin	trip_payment_added	TripPayment	1	\N	{"payment_id":1,"trip_id":31,"amount":20000,"payment_type":"PARTIAL","payment_date":"2026-11-27T10:08:14.484Z","payment_method":"upi","reference":"P729111-TS","notes":null,"created_at":"2026-11-27T10:08:14.485Z","updated_at":"2026-11-27T10:08:14.485Z","payment_category":"CLIENT_PAYMENT"}	\N	\N	\N	2026-11-27 10:08:14.546
27	\N	admin	petrol_pump_created	PetrolPump	3	\N	{"pump_name":"PUMP-1795783134955","pump_code":null,"opening_balance":0}	\N	\N	\N	2026-11-27 12:38:54.965
28	\N	admin	customer_advance_posted	FinancialTransaction	35	\N	{"voucher_number":"AV-2026-00002","amount":1000,"booking_id":null,"trip_id":45}	\N	\N	\N	2026-11-27 12:38:55.012
29	\N	admin	petrol_pump_payment_posted	PetrolPumpPayment	3	\N	{"voucher_number":"PV-2026-00004","payment_number":"PP-2026-00003","amount":1000,"pump_id":3}	\N	\N	\N	2026-11-27 12:38:55.041
30	\N	admin	petrol_pump_payment_posted	PetrolPumpPayment	3	\N	{"voucher_number":"PV-2026-00005","payment_number":"PP-2026-00004","amount":1000,"pump_id":3}	\N	\N	\N	2026-11-27 12:38:55.052
31	\N	admin	petrol_pump_created	PetrolPump	4	\N	{"pump_name":"PUMP2-1795783135054","pump_code":null,"opening_balance":0}	\N	\N	\N	2026-11-27 12:38:55.058
32	\N	admin	customer_receipt_posted	FinancialTransaction	37	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00010","amount":20000,"invoice_number":"FPCR-INV-57713179578313502481472415","payment_status":"PARTIALLY_PAID","balance":30000}	\N	\N	\N	2026-11-27 12:38:55.171
33	\N	admin	customer_receipt_posted	FinancialTransaction	38	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00011","amount":40000,"invoice_number":"FPCR-INV-57713179578313528162733081","payment_status":"PARTIALLY_PAID","balance":10000}	\N	\N	\N	2026-11-27 12:38:55.422
34	\N	admin	customer_receipt_posted	FinancialTransaction	40	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00012","amount":10000,"invoice_number":"REV-INV-57728179578313538874102121","payment_status":"PARTIALLY_PAID","balance":40000}	\N	\N	\N	2026-11-27 12:38:55.578
35	\N	admin	vendor_payment_posted	FinancialTransaction	41	\N	{"voucher_number":"PV-2026-00007","vendor_id":101,"trip_id":52,"cash_amount":1000,"fuel_amount":0,"total_benefit":1000,"pump_id":null}	\N	\N	\N	2026-11-27 12:38:55.58
36	\N	admin	transaction_reversed	FinancialTransaction	40	{"status":"PAID","amount":10000,"direction":"CREDIT"}	{"reversal_transaction_id":43,"voucher_number":"RV-2026-00005","direction":"DEBIT"}	test reversal reason	\N	\N	2026-11-27 12:38:55.639
37	\N	admin	customer_receipt_posted	FinancialTransaction	42	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00013","amount":30000,"invoice_number":"FPCR-INV-57713179578313552262797272","payment_status":"PARTIALLY_PAID","balance":20000}	\N	\N	\N	2026-11-27 12:38:55.639
38	\N	admin	customer_receipt_posted	FinancialTransaction	44	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00014","amount":1000,"invoice_number":"SET-INV-57729179578313539948499521","payment_status":"PARTIALLY_PAID","balance":49000}	Customer settlement	\N	\N	2026-11-27 12:38:55.721
39	\N	admin	customer_receipt_posted	FinancialTransaction	46	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00015","amount":10000,"invoice_number":"REV-INV-57728179578313565338262853","payment_status":"PARTIALLY_PAID","balance":40000}	\N	\N	\N	2026-11-27 12:38:55.759
40	\N	admin	transaction_reversed	FinancialTransaction	46	{"status":"PAID","amount":10000,"direction":"CREDIT"}	{"reversal_transaction_id":47,"voucher_number":"RV-2026-00006","direction":"DEBIT"}	first reversal	\N	\N	2026-11-27 12:38:55.824
41	\N	admin	customer_receipt_posted	FinancialTransaction	49	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00016","amount":25000,"invoice_number":"REV-INV-57728179578313585788782170","payment_status":"PARTIALLY_PAID","balance":25000}	\N	\N	\N	2026-11-27 12:38:56.162
42	\N	admin	customer_receipt_posted	FinancialTransaction	50	{"invoice_status":"PARTIALLY_PAID","payment_status":"PARTIALLY_PAID"}	{"voucher_number":"MR-2026-00017","amount":25000,"invoice_number":"REV-INV-57728179578313585788782170","payment_status":"PAID","balance":0}	\N	\N	\N	2026-11-27 12:38:56.287
43	\N	admin	transaction_reversed	FinancialTransaction	49	{"status":"PAID","amount":25000,"direction":"CREDIT"}	{"reversal_transaction_id":51,"voucher_number":"RV-2026-00007","direction":"DEBIT"}	partial reversal	\N	\N	2026-11-27 12:38:56.379
44	\N	admin	customer_receipt_posted	FinancialTransaction	52	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00018","amount":50000,"invoice_number":"REV-INV-57728179578313638662056566","payment_status":"PAID","balance":0}	\N	\N	\N	2026-11-27 12:38:56.647
45	\N	admin	transaction_reversed	FinancialTransaction	52	{"status":"PAID","amount":50000,"direction":"CREDIT"}	{"reversal_transaction_id":53,"voucher_number":"RV-2026-00008","direction":"DEBIT"}	full reversal	\N	\N	2026-11-27 12:38:56.757
49	\N	admin	trip_payment_added	TripPayment	2	\N	{"payment_id":2,"trip_id":72,"amount":20000,"payment_type":"PARTIAL","payment_date":"2026-11-27T12:39:00.091Z","payment_method":"upi","reference":"P757818-TS","notes":null,"created_at":"2026-11-27T12:39:00.092Z","updated_at":"2026-11-27T12:39:00.092Z","payment_category":"CLIENT_PAYMENT"}	\N	\N	\N	2026-11-27 12:39:00.109
50	\N	admin	trip_payment_added	TripPayment	2	\N	{"payment_id":2,"trip_id":72,"amount":20000,"payment_type":"PARTIAL","payment_date":"2026-11-27T12:39:00.091Z","payment_method":"upi","reference":"P757818-TS","notes":null,"created_at":"2026-11-27T12:39:00.092Z","updated_at":"2026-11-27T12:39:00.092Z","payment_category":"CLIENT_PAYMENT"}	\N	\N	\N	2026-11-27 12:39:00.127
51	\N	admin	trip_payment_added	TripPayment	2	\N	{"payment_id":2,"trip_id":72,"amount":20000,"payment_type":"PARTIAL","payment_date":"2026-11-27T12:39:00.091Z","payment_method":"upi","reference":"P757818-TS","notes":null,"created_at":"2026-11-27T12:39:00.092Z","updated_at":"2026-11-27T12:39:00.092Z","payment_category":"CLIENT_PAYMENT"}	\N	\N	\N	2026-11-27 12:39:00.149
52	\N	admin	petrol_pump_created	PetrolPump	5	\N	{"pump_name":"PUMP-1795783195182","pump_code":null,"opening_balance":0}	\N	\N	\N	2026-11-27 12:39:55.194
53	\N	admin	customer_advance_posted	FinancialTransaction	69	\N	{"voucher_number":"AV-2026-00003","amount":1000,"booking_id":null,"trip_id":86}	\N	\N	\N	2026-11-27 12:39:55.37
54	\N	admin	petrol_pump_payment_posted	PetrolPumpPayment	5	\N	{"voucher_number":"PV-2026-00008","payment_number":"PP-2026-00006","amount":1000,"pump_id":5}	\N	\N	\N	2026-11-27 12:39:55.394
55	\N	admin	petrol_pump_payment_posted	PetrolPumpPayment	5	\N	{"voucher_number":"PV-2026-00009","payment_number":"PP-2026-00007","amount":1000,"pump_id":5}	\N	\N	\N	2026-11-27 12:39:55.403
57	\N	admin	customer_receipt_posted	FinancialTransaction	71	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00019","amount":20000,"invoice_number":"FPCR-INV-58435179578319538604118085","payment_status":"PARTIALLY_PAID","balance":30000}	\N	\N	\N	2026-11-27 12:39:55.734
58	\N	admin	customer_receipt_posted	FinancialTransaction	72	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00020","amount":40000,"invoice_number":"FPCR-INV-58435179578319587940423262","payment_status":"PARTIALLY_PAID","balance":10000}	\N	\N	\N	2026-11-27 12:39:56.047
59	\N	admin	vendor_payment_posted	FinancialTransaction	73	\N	{"voucher_number":"PV-2026-00011","vendor_id":174,"trip_id":92,"cash_amount":1000,"fuel_amount":0,"total_benefit":1000,"pump_id":null}	\N	\N	\N	2026-11-27 12:39:56.074
60	\N	admin	customer_receipt_posted	FinancialTransaction	74	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00021","amount":1000,"invoice_number":"SET-INV-58449179578319582150585035","payment_status":"PARTIALLY_PAID","balance":49000}	Customer settlement	\N	\N	2026-11-27 12:39:56.098
61	\N	admin	customer_receipt_posted	FinancialTransaction	75	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00022","amount":10000,"invoice_number":"REV-INV-58448179578319582835646085","payment_status":"PARTIALLY_PAID","balance":40000}	\N	\N	\N	2026-11-27 12:39:56.169
62	\N	admin	transaction_reversed	FinancialTransaction	75	{"status":"PAID","amount":10000,"direction":"CREDIT"}	{"reversal_transaction_id":78,"voucher_number":"RV-2026-00009","direction":"DEBIT"}	test reversal reason	\N	\N	2026-11-27 12:39:56.254
63	\N	admin	customer_receipt_posted	FinancialTransaction	80	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00023","amount":30000,"invoice_number":"FPCR-INV-58435179578319619006729056","payment_status":"PARTIALLY_PAID","balance":20000}	\N	\N	\N	2026-11-27 12:39:56.344
64	\N	admin	customer_receipt_posted	FinancialTransaction	81	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00024","amount":10000,"invoice_number":"REV-INV-58448179578319627900166529","payment_status":"PARTIALLY_PAID","balance":40000}	\N	\N	\N	2026-11-27 12:39:56.481
65	\N	admin	transaction_reversed	FinancialTransaction	81	{"status":"PAID","amount":10000,"direction":"CREDIT"}	{"reversal_transaction_id":82,"voucher_number":"RV-2026-00010","direction":"DEBIT"}	first reversal	\N	\N	2026-11-27 12:39:56.579
66	\N	admin	customer_receipt_posted	FinancialTransaction	83	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00025","amount":25000,"invoice_number":"REV-INV-58448179578319661825158966","payment_status":"PARTIALLY_PAID","balance":25000}	\N	\N	\N	2026-11-27 12:39:56.932
67	\N	admin	customer_receipt_posted	FinancialTransaction	84	{"invoice_status":"PARTIALLY_PAID","payment_status":"PARTIALLY_PAID"}	{"voucher_number":"MR-2026-00026","amount":25000,"invoice_number":"REV-INV-58448179578319661825158966","payment_status":"PAID","balance":0}	\N	\N	\N	2026-11-27 12:39:57.058
68	\N	admin	transaction_reversed	FinancialTransaction	83	{"status":"PAID","amount":25000,"direction":"CREDIT"}	{"reversal_transaction_id":85,"voucher_number":"RV-2026-00011","direction":"DEBIT"}	partial reversal	\N	\N	2026-11-27 12:39:57.158
69	\N	admin	customer_receipt_posted	FinancialTransaction	86	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00027","amount":50000,"invoice_number":"REV-INV-58448179578319716565397344","payment_status":"PAID","balance":0}	\N	\N	\N	2026-11-27 12:39:57.279
70	\N	admin	transaction_reversed	FinancialTransaction	86	{"status":"PAID","amount":50000,"direction":"CREDIT"}	{"reversal_transaction_id":87,"voucher_number":"RV-2026-00012","direction":"DEBIT"}	full reversal	\N	\N	2026-11-27 12:39:57.405
74	\N	admin	trip_payment_added	TripPayment	3	\N	{"payment_id":3,"trip_id":113,"amount":20000,"payment_type":"PARTIAL","payment_date":"2026-11-27T12:40:00.404Z","payment_method":"upi","reference":"P758525-TS","notes":null,"created_at":"2026-11-27T12:40:00.405Z","updated_at":"2026-11-27T12:40:00.405Z","payment_category":"CLIENT_PAYMENT"}	\N	\N	\N	2026-11-27 12:40:00.419
75	\N	admin	trip_payment_added	TripPayment	3	\N	{"payment_id":3,"trip_id":113,"amount":20000,"payment_type":"PARTIAL","payment_date":"2026-11-27T12:40:00.404Z","payment_method":"upi","reference":"P758525-TS","notes":null,"created_at":"2026-11-27T12:40:00.405Z","updated_at":"2026-11-27T12:40:00.405Z","payment_category":"CLIENT_PAYMENT"}	\N	\N	\N	2026-11-27 12:40:00.445
76	\N	admin	trip_payment_added	TripPayment	3	\N	{"payment_id":3,"trip_id":113,"amount":20000,"payment_type":"PARTIAL","payment_date":"2026-11-27T12:40:00.404Z","payment_method":"upi","reference":"P758525-TS","notes":null,"created_at":"2026-11-27T12:40:00.405Z","updated_at":"2026-11-27T12:40:00.405Z","payment_category":"CLIENT_PAYMENT"}	\N	\N	\N	2026-11-27 12:40:00.467
77	1	admin	MANUAL_ORDER_CREATED	booking	85	\N	{"booking_number":"BTB-2026-00085","trip_number":"BTBT-2026-00127","client_id":1,"client_name":"Test Individual","client_phone":"9876543210","final_price":16000,"grand_total":16000,"freight_charge":15000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Agreed price","other_charges":500,"final_quote_provided":true,"source":"MANUAL","pickup":"Begusarai Depot","drop":"Khagaria Market","goods":"Pipes","freight":16000,"total_billing":16000}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-27 12:44:56.853
78	1	admin	MANUAL_ORDER_CREATED	booking	86	\N	{"booking_number":"BTB-2026-00086","trip_number":"BTBT-2026-00128","client_id":1,"client_name":"Test Individual","client_phone":"9876543210","final_price":5500,"grand_total":5500,"freight_charge":5000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":null,"other_charges":200,"final_quote_provided":true,"source":"MANUAL","pickup":"Patna","drop":"Gaya","goods":"Cement","freight":5500,"total_billing":5500}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-27 12:46:27.117
79	1	admin	MANUAL_ORDER_CREATED	booking	87	\N	{"booking_number":"BTB-2026-00087","trip_number":"BTBT-2026-00129","client_id":2,"client_name":null,"client_phone":"9876543211","final_price":8500,"grand_total":8500,"freight_charge":8000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":null,"other_charges":null,"final_quote_provided":true,"source":"MANUAL","pickup":"Muzaffarpur","drop":"Darbhanga","goods":"Furniture","freight":8500,"total_billing":8500}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-27 12:47:02.128
101	\N	admin	customer_receipt_posted	FinancialTransaction	117	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00034","amount":25000,"invoice_number":"REV-INV-75179179578508749773301072","payment_status":"PARTIALLY_PAID","balance":25000}	\N	\N	\N	2026-11-27 13:11:27.619
80	1	admin	MANUAL_ORDER_CREATED	booking	88	\N	{"booking_number":"BTB-2026-00088","trip_number":"BTBT-2026-00130","client_id":3,"client_name":null,"client_phone":"9876543213","final_price":11000,"grand_total":11000,"freight_charge":10000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":null,"other_charges":null,"final_quote_provided":true,"source":"MANUAL","pickup":"Begusarai","drop":"Patna","goods":"Goods","freight":11000,"total_billing":11000}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-27 12:50:11.087
81	1	admin	MANUAL_ORDER_CREATED	booking	89	\N	{"booking_number":"BTB-2026-00089","trip_number":"BTBT-2026-00131","client_id":4,"client_name":null,"client_phone":"9876543216","final_price":5500,"grand_total":5500,"freight_charge":5000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":null,"other_charges":null,"final_quote_provided":true,"source":"MANUAL","pickup":"Test","drop":"Test2","goods":"Test","freight":5500,"total_billing":5500}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-27 12:51:17.627
82	1	admin	MANUAL_ORDER_CREATED	booking	90	\N	{"booking_number":"BTB-2026-00090","trip_number":"BTBT-2026-00132","client_id":5,"client_name":null,"client_phone":"9876543217","final_price":3500,"grand_total":3500,"freight_charge":3000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":null,"other_charges":null,"final_quote_provided":true,"source":"MANUAL","pickup":"Begusarai","drop":"Patna","goods":"Electronics","freight":3500,"total_billing":3500}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-27 12:54:22.765
83	1	admin	MANUAL_ORDER_CREATED	booking	91	\N	{"booking_number":"BTB-2026-00091","trip_number":"BTBT-2026-00133","client_id":1,"client_name":"Test Individual","client_phone":"9876543210","final_price":5500,"grand_total":5500,"freight_charge":5000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Agreed price","other_charges":200,"final_quote_provided":true,"source":"MANUAL","pickup":"Begusarai","drop":"Patna","goods":"Electronics","freight":5500,"total_billing":5500}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-27 13:06:22.717
84	1	admin	MANUAL_ORDER_CREATED	booking	92	\N	{"booking_number":"BTB-2026-00092","trip_number":"BTBT-2026-00134","client_id":2,"client_name":null,"client_phone":"9876543211","final_price":8500,"grand_total":8500,"freight_charge":8000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Fixed price","other_charges":null,"final_quote_provided":true,"source":"MANUAL","pickup":"Muzaffarpur","drop":"Darbhanga","goods":"Furniture","freight":8500,"total_billing":8500}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-27 13:09:36.5
85	1	admin	MANUAL_ORDER_CREATED	booking	93	\N	{"booking_number":"BTB-2026-00093","trip_number":"BTBT-2026-00135","client_id":1,"client_name":"Test Individual","client_phone":"9876543210","final_price":11000,"grand_total":11000,"freight_charge":10000,"discount":null,"gst_percentage":null,"gst_applicable":false,"quote_remarks":"GST exempt","other_charges":800,"final_quote_provided":true,"source":"MANUAL","pickup":"Patna","drop":"Gaya","goods":"Cement","freight":11000,"total_billing":11000}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-27 13:10:08.761
86	1	admin	MANUAL_ORDER_CREATED	booking	94	\N	{"booking_number":"BTB-2026-00094","trip_number":"BTBT-2026-00136","client_id":6,"client_name":"ABC Corp","client_phone":"9876543212","final_price":16000,"grand_total":16000,"freight_charge":15000,"discount":750,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Volume discount","other_charges":1000,"final_quote_provided":true,"source":"MANUAL","pickup":"Bhagalpur","drop":"Munger","goods":"Steel","freight":16000,"total_billing":16000}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-27 13:10:33.639
87	\N	admin	petrol_pump_created	PetrolPump	7	\N	{"pump_name":"PUMP-1795785086673","pump_code":null,"opening_balance":0}	\N	\N	\N	2026-11-27 13:11:26.684
88	\N	admin	customer_advance_posted	FinancialTransaction	103	\N	{"voucher_number":"AV-2026-00004","amount":1000,"booking_id":null,"trip_id":137}	\N	\N	\N	2026-11-27 13:11:26.753
89	\N	admin	petrol_pump_payment_posted	PetrolPumpPayment	7	\N	{"voucher_number":"PV-2026-00012","payment_number":"PP-2026-00009","amount":1000,"pump_id":7}	\N	\N	\N	2026-11-27 13:11:26.774
90	\N	admin	petrol_pump_payment_posted	PetrolPumpPayment	7	\N	{"voucher_number":"PV-2026-00013","payment_number":"PP-2026-00010","amount":1000,"pump_id":7}	\N	\N	\N	2026-11-27 13:11:26.783
91	\N	admin	petrol_pump_created	PetrolPump	8	\N	{"pump_name":"PUMP2-1795785086785","pump_code":null,"opening_balance":0}	\N	\N	\N	2026-11-27 13:11:26.788
92	\N	admin	customer_receipt_posted	FinancialTransaction	105	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00028","amount":20000,"invoice_number":"FPCR-INV-75168179578508681906466642","payment_status":"PARTIALLY_PAID","balance":30000}	\N	\N	\N	2026-11-27 13:11:27.041
93	\N	admin	customer_receipt_posted	FinancialTransaction	106	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00029","amount":40000,"invoice_number":"FPCR-INV-75168179578508708844184413","payment_status":"PARTIALLY_PAID","balance":10000}	\N	\N	\N	2026-11-27 13:11:27.184
94	\N	admin	customer_receipt_posted	FinancialTransaction	107	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00030","amount":10000,"invoice_number":"REV-INV-75179179578508706165388424","payment_status":"PARTIALLY_PAID","balance":40000}	\N	\N	\N	2026-11-27 13:11:27.251
95	\N	admin	vendor_payment_posted	FinancialTransaction	108	\N	{"voucher_number":"PV-2026-00015","vendor_id":249,"trip_id":143,"cash_amount":1000,"fuel_amount":0,"total_benefit":1000,"pump_id":null}	\N	\N	\N	2026-11-27 13:11:27.263
96	\N	admin	transaction_reversed	FinancialTransaction	107	{"status":"PAID","amount":10000,"direction":"CREDIT"}	{"reversal_transaction_id":110,"voucher_number":"RV-2026-00013","direction":"DEBIT"}	test reversal reason	\N	\N	2026-11-27 13:11:27.321
97	\N	admin	customer_receipt_posted	FinancialTransaction	111	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00031","amount":1000,"invoice_number":"SET-INV-75182179578508711046366405","payment_status":"PARTIALLY_PAID","balance":49000}	Customer settlement	\N	\N	2026-11-27 13:11:27.331
98	\N	admin	customer_receipt_posted	FinancialTransaction	112	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00032","amount":30000,"invoice_number":"FPCR-INV-75168179578508726684736558","payment_status":"PARTIALLY_PAID","balance":20000}	\N	\N	\N	2026-11-27 13:11:27.375
99	\N	admin	customer_receipt_posted	FinancialTransaction	114	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00033","amount":10000,"invoice_number":"REV-INV-75179179578508733654597276","payment_status":"PARTIALLY_PAID","balance":40000}	\N	\N	\N	2026-11-27 13:11:27.427
100	\N	admin	transaction_reversed	FinancialTransaction	114	{"status":"PAID","amount":10000,"direction":"CREDIT"}	{"reversal_transaction_id":116,"voucher_number":"RV-2026-00014","direction":"DEBIT"}	first reversal	\N	\N	2026-11-27 13:11:27.49
102	\N	admin	customer_receipt_posted	FinancialTransaction	118	{"invoice_status":"PARTIALLY_PAID","payment_status":"PARTIALLY_PAID"}	{"voucher_number":"MR-2026-00035","amount":25000,"invoice_number":"REV-INV-75179179578508749773301072","payment_status":"PAID","balance":0}	\N	\N	\N	2026-11-27 13:11:27.689
103	\N	admin	transaction_reversed	FinancialTransaction	117	{"status":"PAID","amount":25000,"direction":"CREDIT"}	{"reversal_transaction_id":119,"voucher_number":"RV-2026-00015","direction":"DEBIT"}	partial reversal	\N	\N	2026-11-27 13:11:27.761
104	\N	admin	customer_receipt_posted	FinancialTransaction	120	{"invoice_status":"GENERATED","payment_status":"UNPAID"}	{"voucher_number":"MR-2026-00036","amount":50000,"invoice_number":"REV-INV-75179179578508778446590116","payment_status":"PAID","balance":0}	\N	\N	\N	2026-11-27 13:11:27.948
105	\N	admin	transaction_reversed	FinancialTransaction	120	{"status":"PAID","amount":50000,"direction":"CREDIT"}	{"reversal_transaction_id":121,"voucher_number":"RV-2026-00016","direction":"DEBIT"}	full reversal	\N	\N	2026-11-27 13:11:28.037
109	\N	admin	trip_payment_added	TripPayment	4	\N	{"payment_id":4,"trip_id":164,"amount":20000,"payment_type":"PARTIAL","payment_date":"2026-11-27T13:11:31.029Z","payment_method":"upi","reference":"P775289-TS","notes":null,"created_at":"2026-11-27T13:11:31.030Z","updated_at":"2026-11-27T13:11:31.030Z","payment_category":"CLIENT_PAYMENT"}	\N	\N	\N	2026-11-27 13:11:31.04
110	\N	admin	trip_payment_added	TripPayment	4	\N	{"payment_id":4,"trip_id":164,"amount":20000,"payment_type":"PARTIAL","payment_date":"2026-11-27T13:11:31.029Z","payment_method":"upi","reference":"P775289-TS","notes":null,"created_at":"2026-11-27T13:11:31.030Z","updated_at":"2026-11-27T13:11:31.030Z","payment_category":"CLIENT_PAYMENT"}	\N	\N	\N	2026-11-27 13:11:31.066
111	\N	admin	trip_payment_added	TripPayment	4	\N	{"payment_id":4,"trip_id":164,"amount":20000,"payment_type":"PARTIAL","payment_date":"2026-11-27T13:11:31.029Z","payment_method":"upi","reference":"P775289-TS","notes":null,"created_at":"2026-11-27T13:11:31.030Z","updated_at":"2026-11-27T13:11:31.030Z","payment_category":"CLIENT_PAYMENT"}	\N	\N	\N	2026-11-27 13:11:31.084
112	1	admin	MANUAL_ORDER_CREATED	booking	122	\N	{"booking_number":"BTB-2026-00122","trip_number":"BTBT-2026-00178","client_id":2,"client_name":null,"client_phone":"9876543211","final_price":8500,"grand_total":8500,"freight_charge":8000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Fixed price","other_charges":null,"final_quote_provided":true,"source":"MANUAL","pickup":"Muzaffarpur","drop":"Darbhanga","goods":"Furniture","freight":8500,"total_billing":8500}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-28 12:24:54.424
113	1	admin	MANUAL_ORDER_CREATED	booking	123	\N	{"booking_number":"BTB-2026-00123","trip_number":"BTBT-2026-00179","client_id":3,"client_name":"XYZ Ltd","client_phone":"9876543213","final_price":22000,"grand_total":22000,"freight_charge":20000,"discount":300,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Bulk order discount","other_charges":1300,"final_quote_provided":true,"source":"MANUAL","pickup":"Bhagalpur","drop":"Munger","goods":"Cement","freight":22000,"total_billing":22000}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-28 12:27:27.341
114	1	admin	MANUAL_ORDER_CREATED	booking	124	\N	{"booking_number":"BTB-2026-00124","trip_number":"BTBT-2026-00180","client_id":7,"client_name":"Fresh Customer","client_phone":"9876543214","final_price":22000,"grand_total":22000,"freight_charge":20000,"discount":300,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Bulk order discount","other_charges":1300,"final_quote_provided":true,"source":"MANUAL","pickup":"Bhagalpur","drop":"Munger","goods":"Cement","freight":22000,"total_billing":22000}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-28 12:35:14.172
115	1	admin	MANUAL_ORDER_CREATED	booking	125	\N	{"booking_number":"BTB-2026-00125","trip_number":"BTBT-2026-00181","client_id":8,"client_name":"Rahul treasury","client_phone":"9709907415","final_price":53025,"grand_total":null,"freight_charge":null,"discount":null,"gst_percentage":null,"gst_applicable":false,"quote_remarks":null,"other_charges":null,"final_quote_provided":false,"source":"MANUAL","pickup":"patna","drop":"begusari","goods":"goods","freight":53025,"total_billing":53025}	Manual order created by Administrator via Create Order	127.0.0.1	Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36	2026-11-28 13:08:10.006
116	1	admin	MANUAL_ORDER_CREATED	booking	126	\N	{"booking_number":"BTB-2026-00126","trip_number":"BTBT-2026-00182","client_id":9,"client_name":"Integration Test Corp","client_phone":"9876543215","final_price":20000,"grand_total":20000,"freight_charge":18000,"discount":400,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Volume discount","other_charges":1500,"final_quote_provided":true,"source":"MANUAL","pickup":"Patna","drop":"Begusarai","goods":"Electronics","freight":20000,"total_billing":20000}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-28 13:18:19.316
117	1	admin	MANUAL_ORDER_CREATED	booking	127	\N	{"booking_number":"BTB-2026-00127","trip_number":"BTBT-2026-00183","client_id":4,"client_name":null,"client_phone":"9876543216","final_price":5500,"grand_total":5500,"freight_charge":5000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Fixed price","other_charges":null,"final_quote_provided":true,"source":"MANUAL","pickup":"Muzaffarpur","drop":"Darbhanga","goods":"Furniture","freight":5500,"total_billing":5500}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-28 13:19:13.545
118	1	admin	MANUAL_ORDER_CREATED	booking	128	\N	{"booking_number":"BTB-2026-00128","trip_number":"BTBT-2026-00184","client_id":8,"client_name":"Rahul treasury","client_phone":"9709907415","final_price":5775,"grand_total":null,"freight_charge":null,"discount":null,"gst_percentage":null,"gst_applicable":false,"quote_remarks":null,"other_charges":null,"final_quote_provided":false,"source":"MANUAL","pickup":"PATNA","drop":"CHANDIGHARD","goods":"GOODS","freight":5775,"total_billing":5775}	Manual order created by Administrator via Create Order	127.0.0.1	Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36	2026-11-28 14:06:28.122
119	1	admin	MANUAL_ORDER_CREATED	booking	129	\N	{"booking_number":"BTB-2026-00129","trip_number":"BTBT-2026-00185","client_id":10,"client_name":"Final Integration Test","client_phone":"9876543220","final_price":21000,"grand_total":21000,"freight_charge":20000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Agreed price","other_charges":500,"final_quote_provided":true,"source":"MANUAL","pickup":"Patna","drop":"Begusarai","goods":"Steel","freight":21000,"total_billing":21000}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-28 14:18:40.046
120	1	admin	MANUAL_ORDER_CREATED	booking	130	\N	{"booking_number":"BTB-2026-00130","trip_number":"BTBT-2026-00186","client_id":11,"client_name":"Idempotency Test","client_phone":"9876543230","final_price":21000,"grand_total":21000,"freight_charge":20000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Agreed price","other_charges":500,"final_quote_provided":true,"source":"MANUAL","pickup":"Patna","drop":"Begusarai","goods":"Steel","freight":21000,"total_billing":21000}	Manual order created by Administrator via Create Order	127.0.0.1	curl/8.19.0	2026-11-28 14:32:53.359
\.


--
-- Data for Name: booking_assignments; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.booking_assignments (booking_assignment_id, booking_id, assigned_driver_id, assigned_vehicle_id, assigned_by_admin_id, assignment_status, created_at) FROM stdin;
\.


--
-- Data for Name: booking_events; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.booking_events (booking_event_id, booking_id, event_type, event_payload, created_at) FROM stdin;
1	1	booking_created	{"booking_number":"BTB-2026-00001","source":"MANUAL","created_by":"Test Admin","client":null}	2026-11-27 08:29:18.626
2	1	booking_confirmed_by_admin	{"confirmed_at":"2026-11-27T08:29:18.625Z","admin_id":1,"admin_name":"Test Admin","final_price":5250,"source_type":"MANUAL"}	2026-11-27 08:29:18.63
3	2	booking_created	{"booking_number":"BTB-2026-00002","source":"MANUAL","created_by":"Test Admin","client":null}	2026-11-27 08:34:26.893
4	2	booking_confirmed_by_admin	{"confirmed_at":"2026-11-27T08:34:26.892Z","admin_id":1,"admin_name":"Test Admin","final_price":5250,"source_type":"MANUAL"}	2026-11-27 08:34:26.895
5	3	booking_created	{"booking_number":"BTB-2026-00003","source":"MANUAL","created_by":"Test Admin","client":null}	2026-11-27 09:26:20.042
6	3	booking_confirmed_by_admin	{"confirmed_at":"2026-11-27T09:26:20.041Z","admin_id":1,"admin_name":"Test Admin","final_price":5250,"source_type":"MANUAL"}	2026-11-27 09:26:20.045
43	85	booking_created	{"booking_number":"BTB-2026-00085","source":"MANUAL","created_by":"Administrator","client":"Test Individual"}	2026-11-27 12:44:56.854
44	85	booking_confirmed_by_admin	{"confirmed_at":"2026-11-27T12:44:56.853Z","admin_id":1,"admin_name":"Administrator","final_price":16000,"source_type":"MANUAL"}	2026-11-27 12:44:56.855
45	85	quote_created	{"booking_number":"BTB-2026-00085","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":16000,"freight_charge":15000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Agreed price","additional_charges":500,"created_at":"2026-11-27T12:44:56.853Z"}	2026-11-27 12:44:56.856
46	86	booking_created	{"booking_number":"BTB-2026-00086","source":"MANUAL","created_by":"Administrator","client":"Test Individual"}	2026-11-27 12:46:27.117
47	86	booking_confirmed_by_admin	{"confirmed_at":"2026-11-27T12:46:27.117Z","admin_id":1,"admin_name":"Administrator","final_price":5500,"source_type":"MANUAL"}	2026-11-27 12:46:27.119
48	86	quote_created	{"booking_number":"BTB-2026-00086","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":5500,"freight_charge":5000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":null,"additional_charges":200,"created_at":"2026-11-27T12:46:27.117Z"}	2026-11-27 12:46:27.12
49	87	booking_created	{"booking_number":"BTB-2026-00087","source":"MANUAL","created_by":"Administrator","client":null}	2026-11-27 12:47:02.129
50	87	booking_confirmed_by_admin	{"confirmed_at":"2026-11-27T12:47:02.128Z","admin_id":1,"admin_name":"Administrator","final_price":8500,"source_type":"MANUAL"}	2026-11-27 12:47:02.13
51	87	quote_created	{"booking_number":"BTB-2026-00087","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":8500,"freight_charge":8000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":null,"additional_charges":null,"created_at":"2026-11-27T12:47:02.128Z"}	2026-11-27 12:47:02.13
52	88	booking_created	{"booking_number":"BTB-2026-00088","source":"MANUAL","created_by":"Administrator","client":null}	2026-11-27 12:50:11.087
53	88	booking_confirmed_by_admin	{"confirmed_at":"2026-11-27T12:50:11.087Z","admin_id":1,"admin_name":"Administrator","final_price":11000,"source_type":"MANUAL"}	2026-11-27 12:50:11.088
54	88	quote_created	{"booking_number":"BTB-2026-00088","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":11000,"freight_charge":10000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":null,"additional_charges":null,"created_at":"2026-11-27T12:50:11.087Z"}	2026-11-27 12:50:11.089
55	89	booking_created	{"booking_number":"BTB-2026-00089","source":"MANUAL","created_by":"Administrator","client":null}	2026-11-27 12:51:17.628
56	89	booking_confirmed_by_admin	{"confirmed_at":"2026-11-27T12:51:17.627Z","admin_id":1,"admin_name":"Administrator","final_price":5500,"source_type":"MANUAL"}	2026-11-27 12:51:17.629
57	89	quote_created	{"booking_number":"BTB-2026-00089","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":5500,"freight_charge":5000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":null,"additional_charges":null,"created_at":"2026-11-27T12:51:17.627Z"}	2026-11-27 12:51:17.629
58	90	booking_created	{"booking_number":"BTB-2026-00090","source":"MANUAL","created_by":"Administrator","client":null}	2026-11-27 12:54:22.766
59	90	booking_confirmed_by_admin	{"confirmed_at":"2026-11-27T12:54:22.765Z","admin_id":1,"admin_name":"Administrator","final_price":3500,"source_type":"MANUAL"}	2026-11-27 12:54:22.769
60	90	quote_created	{"booking_number":"BTB-2026-00090","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":3500,"freight_charge":3000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":null,"additional_charges":null,"created_at":"2026-11-27T12:54:22.765Z"}	2026-11-27 12:54:22.77
61	91	booking_created	{"booking_number":"BTB-2026-00091","source":"MANUAL","created_by":"Administrator","client":"Test Individual"}	2026-11-27 13:06:22.718
62	91	booking_confirmed_by_admin	{"confirmed_at":"2026-11-27T13:06:22.717Z","admin_id":1,"admin_name":"Administrator","final_price":5500,"source_type":"MANUAL"}	2026-11-27 13:06:22.719
63	91	quote_created	{"booking_number":"BTB-2026-00091","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":5500,"freight_charge":5000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Agreed price","additional_charges":200,"created_at":"2026-11-27T13:06:22.717Z"}	2026-11-27 13:06:22.72
64	92	booking_created	{"booking_number":"BTB-2026-00092","source":"MANUAL","created_by":"Administrator","client":null}	2026-11-27 13:09:36.501
65	92	booking_confirmed_by_admin	{"confirmed_at":"2026-11-27T13:09:36.500Z","admin_id":1,"admin_name":"Administrator","final_price":8500,"source_type":"MANUAL"}	2026-11-27 13:09:36.515
66	92	quote_created	{"booking_number":"BTB-2026-00092","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":8500,"freight_charge":8000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Fixed price","additional_charges":null,"created_at":"2026-11-27T13:09:36.500Z"}	2026-11-27 13:09:36.516
67	93	booking_created	{"booking_number":"BTB-2026-00093","source":"MANUAL","created_by":"Administrator","client":"Test Individual"}	2026-11-27 13:10:08.762
68	93	booking_confirmed_by_admin	{"confirmed_at":"2026-11-27T13:10:08.761Z","admin_id":1,"admin_name":"Administrator","final_price":11000,"source_type":"MANUAL"}	2026-11-27 13:10:08.762
69	93	quote_created	{"booking_number":"BTB-2026-00093","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":11000,"freight_charge":10000,"discount":null,"gst_percentage":null,"gst_applicable":false,"quote_remarks":"GST exempt","additional_charges":800,"created_at":"2026-11-27T13:10:08.761Z"}	2026-11-27 13:10:08.764
70	94	booking_created	{"booking_number":"BTB-2026-00094","source":"MANUAL","created_by":"Administrator","client":"ABC Corp"}	2026-11-27 13:10:33.639
71	94	booking_confirmed_by_admin	{"confirmed_at":"2026-11-27T13:10:33.639Z","admin_id":1,"admin_name":"Administrator","final_price":16000,"source_type":"MANUAL"}	2026-11-27 13:10:33.641
72	94	quote_created	{"booking_number":"BTB-2026-00094","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":16000,"freight_charge":15000,"discount":750,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Volume discount","additional_charges":1000,"created_at":"2026-11-27T13:10:33.639Z"}	2026-11-27 13:10:33.642
85	122	booking_created	{"booking_number":"BTB-2026-00122","source":"MANUAL","created_by":"Administrator","client":null}	2026-11-28 12:24:54.425
86	122	booking_confirmed_by_admin	{"confirmed_at":"2026-11-28T12:24:54.424Z","admin_id":1,"admin_name":"Administrator","final_price":8500,"source_type":"MANUAL"}	2026-11-28 12:24:54.427
87	122	quote_created	{"booking_number":"BTB-2026-00122","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":8500,"freight_charge":8000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Fixed price","additional_charges":null,"created_at":"2026-11-28T12:24:54.424Z"}	2026-11-28 12:24:54.428
88	123	booking_created	{"booking_number":"BTB-2026-00123","source":"MANUAL","created_by":"Administrator","client":"XYZ Ltd"}	2026-11-28 12:27:27.342
89	123	booking_confirmed_by_admin	{"confirmed_at":"2026-11-28T12:27:27.341Z","admin_id":1,"admin_name":"Administrator","final_price":22000,"source_type":"MANUAL"}	2026-11-28 12:27:27.343
90	123	quote_created	{"booking_number":"BTB-2026-00123","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":22000,"freight_charge":20000,"discount":300,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Bulk order discount","additional_charges":1300,"created_at":"2026-11-28T12:27:27.341Z"}	2026-11-28 12:27:27.344
91	124	booking_created	{"booking_number":"BTB-2026-00124","source":"MANUAL","created_by":"Administrator","client":"Fresh Customer"}	2026-11-28 12:35:14.173
92	124	booking_confirmed_by_admin	{"confirmed_at":"2026-11-28T12:35:14.172Z","admin_id":1,"admin_name":"Administrator","final_price":22000,"source_type":"MANUAL"}	2026-11-28 12:35:14.174
93	124	quote_created	{"booking_number":"BTB-2026-00124","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":22000,"freight_charge":20000,"discount":300,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Bulk order discount","additional_charges":1300,"created_at":"2026-11-28T12:35:14.172Z"}	2026-11-28 12:35:14.175
94	125	booking_created	{"booking_number":"BTB-2026-00125","source":"MANUAL","created_by":"Administrator","client":"Rahul treasury"}	2026-11-28 13:08:10.006
95	125	booking_confirmed_by_admin	{"confirmed_at":"2026-11-28T13:08:10.006Z","admin_id":1,"admin_name":"Administrator","final_price":53025,"source_type":"MANUAL"}	2026-11-28 13:08:10.008
96	126	booking_created	{"booking_number":"BTB-2026-00126","source":"MANUAL","created_by":"Administrator","client":"Integration Test Corp"}	2026-11-28 13:18:19.317
97	126	booking_confirmed_by_admin	{"confirmed_at":"2026-11-28T13:18:19.316Z","admin_id":1,"admin_name":"Administrator","final_price":20000,"source_type":"MANUAL"}	2026-11-28 13:18:19.318
98	126	quote_created	{"booking_number":"BTB-2026-00126","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":20000,"freight_charge":18000,"discount":400,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Volume discount","additional_charges":1500,"created_at":"2026-11-28T13:18:19.316Z"}	2026-11-28 13:18:19.319
99	127	booking_created	{"booking_number":"BTB-2026-00127","source":"MANUAL","created_by":"Administrator","client":null}	2026-11-28 13:19:13.546
100	127	booking_confirmed_by_admin	{"confirmed_at":"2026-11-28T13:19:13.545Z","admin_id":1,"admin_name":"Administrator","final_price":5500,"source_type":"MANUAL"}	2026-11-28 13:19:13.547
101	127	quote_created	{"booking_number":"BTB-2026-00127","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":5500,"freight_charge":5000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Fixed price","additional_charges":null,"created_at":"2026-11-28T13:19:13.545Z"}	2026-11-28 13:19:13.548
102	128	booking_created	{"booking_number":"BTB-2026-00128","source":"MANUAL","created_by":"Administrator","client":"Rahul treasury"}	2026-11-28 14:06:28.122
103	128	booking_confirmed_by_admin	{"confirmed_at":"2026-11-28T14:06:28.122Z","admin_id":1,"admin_name":"Administrator","final_price":5775,"source_type":"MANUAL"}	2026-11-28 14:06:28.124
104	129	booking_created	{"booking_number":"BTB-2026-00129","source":"MANUAL","created_by":"Administrator","client":"Final Integration Test"}	2026-11-28 14:18:40.046
105	129	booking_confirmed_by_admin	{"confirmed_at":"2026-11-28T14:18:40.046Z","admin_id":1,"admin_name":"Administrator","final_price":21000,"source_type":"MANUAL"}	2026-11-28 14:18:40.048
106	129	quote_created	{"booking_number":"BTB-2026-00129","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":21000,"freight_charge":20000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Agreed price","additional_charges":500,"created_at":"2026-11-28T14:18:40.046Z"}	2026-11-28 14:18:40.049
107	130	booking_created	{"booking_number":"BTB-2026-00130","source":"MANUAL","created_by":"Administrator","client":"Idempotency Test"}	2026-11-28 14:32:53.359
108	130	booking_confirmed_by_admin	{"confirmed_at":"2026-11-28T14:32:53.359Z","admin_id":1,"admin_name":"Administrator","final_price":21000,"source_type":"MANUAL"}	2026-11-28 14:32:53.361
109	130	quote_created	{"booking_number":"BTB-2026-00130","source":"MANUAL","created_by":"Administrator","quote_type":"ADMIN_MANUAL","final_amount":21000,"freight_charge":20000,"discount":null,"gst_percentage":5,"gst_applicable":true,"quote_remarks":"Agreed price","additional_charges":500,"created_at":"2026-11-28T14:32:53.359Z"}	2026-11-28 14:32:53.361
\.


--
-- Data for Name: booking_quotation_snapshots; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.booking_quotation_snapshots (snapshot_id, booking_id, quotation_id, rate_type, rate, freight, total_freight, gst_type, gst_percentage, gst_amount, total_additional_charges, additional_charges_tax, total_billing_amount, validity_days, payment_schedule_type, schedule_total, schedule_remaining, captured_at, discount, final_payable_amount, payment_terms, internal_remarks) FROM stdin;
\.


--
-- Data for Name: bookings; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.bookings (booking_id, booking_reference, booking_number, user_id, driver_id, vehicle_id, partner_id, partner_name_snapshot, driver_name_snapshot, truck_number_snapshot, mobile_snapshot, commission_percentage, commission_amount, commission_type, settlement_status, settlement_id, pickup_location, pickup_address, pickup_city, pickup_state, pickup_pincode, pickup_date, pickup_time, drop_location, drop_address, drop_city, drop_state, drop_pincode, goods_description, goods_type, goods_weight_kg, goods_volume, number_of_items, fragile, vehicle_type_required, estimated_distance_km, estimated_price, final_price, status, created_at, updated_at, confirmed_at, driver_assigned_at, pickup_completed_at, delivered_at, quote_accepted_at, quote_rejected_at, quote_remarks, quote_sent_at, quote_status, quote_valid_until, confirmation_source, archived_at, quantity_unit, weight_unit, special_instructions, driver_payout, owner_settlement_amount, vehicle_owner_id, idempotency_key, customer_first_name, customer_last_name, customer_email, customer_phone, customer_address, customer_city, customer_state, customer_pincode, customer_gstin, customer_type, company_name, contact_person, freight_charge, loading_charges, unloading_charges, packing_charges, labour_charges, detention_charges, toll_charges, parking_charges, other_charges, discount, gst_applicable, gst_percentage, grand_total, vendor_hire_cost) FROM stdin;
58	\N	T-RES-B-17957831945223	184	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Test Pickup	\N	Test	Bihar	\N	2026-11-30T12:39:54.521Z	10:00	Test Drop	\N	Test	Bihar	\N	Reservation test goods	\N	\N	\N	1	f	truck	\N	\N	\N	pending	2026-11-27 12:39:54.523	2026-11-27 12:39:54.523	\N	\N	\N	\N	\N	\N	\N	\N	PENDING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	5	\N	\N
1	BTB-2026-00001	BTB-2026-00001	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Patna	Gandhi Maidan	Patna	Bihar	800001	2026-11-27	09:00	Gaya	Station Road	Gaya	Bihar	823001	Test Goods	General	100	\N	10	f	Truck	100	5000	5250	confirmed	2026-11-27 08:29:18.578	2026-11-27 08:29:18.578	2026-11-27 00:00:00	\N	\N	\N	\N	\N	\N	\N	ACCEPTED	\N	MANUAL	\N	Pieces	Kg	Pickup contact: John (9876543210) | Drop contact: Jane (9876543211)	\N	\N	\N	test-individual-customer-1795768157703	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N
59	\N	T-RES-B-179578319469832	187	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Test Pickup	\N	Test	Bihar	\N	2026-11-30T12:39:54.697Z	10:00	Test Drop	\N	Test	Bihar	\N	Reservation test goods	\N	\N	\N	1	f	truck	\N	\N	\N	confirmed	2026-11-27 12:39:54.7	2026-11-27 12:39:54.7	\N	\N	\N	\N	\N	\N	\N	\N	PENDING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	5	\N	\N
2	BTB-2026-00002	BTB-2026-00002	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Patna	Gandhi Maidan	Patna	Bihar	800001	2026-11-27	09:00	Gaya	Station Road	Gaya	Bihar	823001	Test Goods	General	100	\N	10	f	Truck	100	5000	5250	confirmed	2026-11-27 08:34:26.858	2026-11-27 08:34:26.858	2026-11-27 00:00:00	\N	\N	\N	\N	\N	\N	\N	ACCEPTED	\N	MANUAL	\N	Pieces	Kg	Pickup contact: John (9876543210) | Drop contact: Jane (9876543211)	\N	\N	\N	test-individual-customer-1795768466766	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N
3	BTB-2026-00003	BTB-2026-00003	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Patna	Gandhi Maidan	Patna	Bihar	800001	2026-11-27	09:00	Gaya	Station Road	Gaya	Bihar	823001	Test Goods	General	100	\N	10	f	Truck	100	5000	5250	confirmed	2026-11-27 09:26:20.004	2026-11-27 09:26:20.004	2026-11-27 00:00:00	\N	\N	\N	\N	\N	\N	\N	ACCEPTED	\N	MANUAL	\N	Pieces	Kg	Pickup contact: John (9876543210) | Drop contact: Jane (9876543211)	\N	\N	\N	test-contact-person-1795771579892	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N
4	\N	T-RES-B-17957740884463	12	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Test Pickup	\N	Test	Bihar	\N	2026-11-30T10:08:08.443Z	10:00	Test Drop	\N	Test	Bihar	\N	Reservation test goods	\N	\N	\N	1	f	truck	\N	\N	\N	pending	2026-11-27 10:08:08.447	2026-11-27 10:08:08.447	\N	\N	\N	\N	\N	\N	\N	\N	PENDING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	5	\N	\N
5	\N	T-RES-B-179577408856932	14	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Test Pickup	\N	Test	Bihar	\N	2026-11-30T10:08:08.568Z	10:00	Test Drop	\N	Test	Bihar	\N	Reservation test goods	\N	\N	\N	1	f	truck	\N	\N	\N	confirmed	2026-11-27 10:08:08.57	2026-11-27 10:08:08.57	\N	\N	\N	\N	\N	\N	\N	\N	PENDING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	5	\N	\N
31	\N	T-RES-B-17957831344713	99	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Test Pickup	\N	Test	Bihar	\N	2026-11-30T12:38:54.469Z	10:00	Test Drop	\N	Test	Bihar	\N	Reservation test goods	\N	\N	\N	1	f	truck	\N	\N	\N	pending	2026-11-27 12:38:54.473	2026-11-27 12:38:54.473	\N	\N	\N	\N	\N	\N	\N	\N	PENDING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	5	\N	\N
32	\N	T-RES-B-179578313470132	102	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Test Pickup	\N	Test	Bihar	\N	2026-11-30T12:38:54.700Z	10:00	Test Drop	\N	Test	Bihar	\N	Reservation test goods	\N	\N	\N	1	f	truck	\N	\N	\N	confirmed	2026-11-27 12:38:54.702	2026-11-27 12:38:54.702	\N	\N	\N	\N	\N	\N	\N	\N	PENDING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	5	\N	\N
85	BTB-2026-00085	BTB-2026-00085	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Begusarai Depot	Near Chowk, Begusarai	Begusarai	Bihar	\N	2026-11-27	09:00	Khagaria Market	Main Bazar, Khagaria	Khagaria	Bihar	\N	Pipes	Building Material	7000	\N	100	f	Truck	45	15000	16000	confirmed	2026-11-27 12:44:56.821	2026-11-27 12:44:56.821	2026-11-27 00:00:00	\N	\N	\N	\N	\N	Agreed price	\N	ACCEPTED	\N	MANUAL	\N	PCS	KG	Handle with care	\N	\N	\N	direct_order_1_test123456789012345678901234	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	15000	\N	\N	\N	\N	\N	\N	\N	500	\N	t	5	16000	\N
86	BTB-2026-00086	BTB-2026-00086	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Patna	Gandhi Maidan, Patna	Patna	Bihar	\N	2026-11-27	09:00	Gaya	Station Road, Gaya	Gaya	Bihar	\N	Cement	Construction Material	2500	\N	50	f	Truck	100	5000	5500	confirmed	2026-11-27 12:46:27.078	2026-11-27 12:46:27.078	2026-11-27 00:00:00	\N	\N	\N	\N	\N	\N	\N	ACCEPTED	\N	MANUAL	\N	Bags	KG	\N	\N	\N	\N	direct_order_1_test123456789012345678901235	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	5000	\N	\N	\N	\N	\N	\N	\N	200	\N	t	5	5500	\N
87	BTB-2026-00087	BTB-2026-00087	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Muzaffarpur	Station Road, Muzaffarpur	Muzaffarpur	Bihar	\N	2026-11-27	09:00	Darbhanga	Main Market, Darbhanga	Darbhanga	Bihar	\N	Furniture	Household Goods	500	\N	10	f	Pickup Truck	60	8000	8500	confirmed	2026-11-27 12:47:02.098	2026-11-27 12:47:02.098	2026-11-27 00:00:00	\N	\N	\N	\N	\N	\N	\N	ACCEPTED	\N	MANUAL	\N	PCS	KG	\N	\N	\N	\N	direct_order_1_test123456789012345678901236	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	8000	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	5	8500	\N
88	BTB-2026-00088	BTB-2026-00088	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Begusarai	Begusarai	Begusarai	Bihar	\N	2026-11-27	09:00	Patna	Patna	Patna	Bihar	\N	Goods	General	100	\N	1	f	Truck	0	10000	11000	confirmed	2026-11-27 12:50:11.039	2026-11-27 12:50:11.039	2026-11-27 00:00:00	\N	\N	\N	\N	\N	\N	\N	ACCEPTED	\N	MANUAL	\N	PCS	KG	\N	\N	\N	\N	direct_order_1_test123456789012345678901237	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	10000	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	5	11000	\N
89	BTB-2026-00089	BTB-2026-00089	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Test	Test Pickup	Test	Bihar	\N	2026-11-27	09:00	Test2	Test Drop	Test2	Bihar	\N	Test	General	100	\N	1	f	Truck	50	5000	5500	confirmed	2026-11-27 12:51:17.587	2026-11-27 12:51:17.587	2026-11-27 00:00:00	\N	\N	\N	\N	\N	\N	\N	ACCEPTED	\N	MANUAL	\N	PCS	KG	\N	\N	\N	\N	retry_test_key_abcdefghijklmnopqrst	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	5000	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	5	5500	\N
90	BTB-2026-00090	BTB-2026-00090	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Begusarai	Begusarai Stand	Begusarai	Bihar	\N	2026-11-27	09:00	Patna	Patna Junction	Patna	Bihar	\N	Electronics	Electronics	50	\N	5	f	Pickup Truck	0	3000	3500	confirmed	2026-11-27 12:54:22.727	2026-11-27 12:54:22.727	2026-11-27 00:00:00	\N	\N	\N	\N	\N	\N	\N	ACCEPTED	\N	MANUAL	\N	PCS	KG	\N	\N	\N	\N	final_test_key_abcdefghijklmnopqrst	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	3000	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	5	3500	\N
91	BTB-2026-00091	BTB-2026-00091	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Begusarai	Begusarai Stand	Begusarai	Bihar	\N	2026-11-27	09:00	Patna	Patna Junction	Patna	Bihar	\N	Electronics	Electronics	50	\N	5	f	Pickup Truck	100	5000	5500	confirmed	2026-11-27 13:06:22.661	2026-11-27 13:06:22.661	2026-11-27 00:00:00	\N	\N	\N	\N	\N	Agreed price	\N	ACCEPTED	\N	MANUAL	\N	PCS	KG	\N	\N	\N	\N	test_key_abcdefghijklmnopqrstuvwxyz123456	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	5000	\N	\N	\N	\N	\N	\N	\N	200	\N	t	5	5500	\N
92	BTB-2026-00092	BTB-2026-00092	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Muzaffarpur	Muzaffarpur Station	Muzaffarpur	Bihar	\N	2026-11-27	09:00	Darbhanga	Darbhanga Junction	Darbhanga	Bihar	\N	Furniture	Household	500	\N	10	f	Truck	60	8000	8500	confirmed	2026-11-27 13:09:36.473	2026-11-27 13:09:36.473	2026-11-27 00:00:00	\N	\N	\N	\N	\N	Fixed price	\N	ACCEPTED	\N	MANUAL	\N	PCS	KG	\N	\N	\N	\N	test_key_individual_customer_abcdefghijklmnop	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	8000	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	5	8500	\N
93	BTB-2026-00093	BTB-2026-00093	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Patna	Gandhi Maidan	Patna	Bihar	\N	2026-11-27	09:00	Gaya	Station Road	Gaya	Bihar	\N	Cement	Construction	2500	\N	50	f	Truck	100	10000	11000	confirmed	2026-11-27 13:10:08.741	2026-11-27 13:10:08.741	2026-11-27 00:00:00	\N	\N	\N	\N	\N	GST exempt	\N	ACCEPTED	\N	MANUAL	\N	Bags	KG	\N	\N	\N	\N	test_key_gst_exempt_abcdefghijklmnopqrst	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	10000	\N	\N	\N	\N	\N	\N	\N	800	\N	f	\N	11000	\N
95	\N	T-RES-B-17957850862453	270	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Test Pickup	\N	Test	Bihar	\N	2026-11-30T13:11:26.240Z	10:00	Test Drop	\N	Test	Bihar	\N	Reservation test goods	\N	\N	\N	1	f	truck	\N	\N	\N	pending	2026-11-27 13:11:26.247	2026-11-27 13:11:26.247	\N	\N	\N	\N	\N	\N	\N	\N	PENDING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	5	\N	\N
96	\N	T-RES-B-179578508636532	273	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Test Pickup	\N	Test	Bihar	\N	2026-11-30T13:11:26.365Z	10:00	Test Drop	\N	Test	Bihar	\N	Reservation test goods	\N	\N	\N	1	f	truck	\N	\N	\N	confirmed	2026-11-27 13:11:26.366	2026-11-27 13:11:26.366	\N	\N	\N	\N	\N	\N	\N	\N	PENDING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	5	\N	\N
94	BTB-2026-00094	BTB-2026-00094	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Bhagalpur	Bhagalpur Station	Bhagalpur	Bihar	\N	2026-11-27	09:00	Munger	Munger Junction	Munger	Bihar	\N	Steel	Industrial	5000	\N	100	f	Truck	50	15000	16000	confirmed	2026-11-27 13:10:33.605	2026-11-27 13:10:33.605	2026-11-27 00:00:00	\N	\N	\N	\N	\N	Volume discount	\N	ACCEPTED	\N	MANUAL	\N	PCS	KG	POD required	\N	\N	\N	test_key_with_discount_abcdefghijklmnopqrst	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	15000	\N	\N	\N	\N	\N	\N	\N	1000	750	t	5	16000	\N
122	BTB-2026-00122	BTB-2026-00122	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Muzaffarpur	Muzaffarpur Station	Muzaffarpur	Bihar	\N	2026-11-28	09:00	Darbhanga	Darbhanga Junction	Darbhanga	Bihar	\N	Furniture	Household	500	\N	10	f	Truck	60	8000	8500	confirmed	2026-11-28 12:24:54.387	2026-11-28 12:24:54.387	2026-11-28 00:00:00	\N	\N	\N	\N	\N	Fixed price	\N	ACCEPTED	\N	MANUAL	\N	PCS	KG	\N	\N	\N	\N	test_key_new_customer_abcdefghijklmnopqrst	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	8000	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	5	8500	\N
123	BTB-2026-00123	BTB-2026-00123	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Bhagalpur	Bhagalpur Station	Bhagalpur	Bihar	\N	2026-11-28	09:00	Munger	Munger Junction	Munger	Bihar	\N	Cement	Construction	10000	\N	200	f	Truck	50	20000	22000	confirmed	2026-11-28 12:27:27.318	2026-11-28 12:27:27.318	2026-11-28 00:00:00	\N	\N	\N	\N	\N	Bulk order discount	\N	ACCEPTED	\N	MANUAL	\N	Bags	KG	POD required	\N	\N	\N	test_key_new_enterprise_abcdefghijklmnopqrst	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	20000	\N	\N	\N	\N	\N	\N	\N	1300	300	t	5	22000	\N
124	BTB-2026-00124	BTB-2026-00124	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Bhagalpur	Bhagalpur Station	Bhagalpur	Bihar	\N	2026-11-28	09:00	Munger	Munger Junction	Munger	Bihar	\N	Cement	Construction	10000	\N	200	f	Truck	50	20000	22000	confirmed	2026-11-28 12:35:14.135	2026-11-28 12:35:14.135	2026-11-28 00:00:00	\N	\N	\N	\N	\N	Bulk order discount	\N	ACCEPTED	\N	MANUAL	\N	Bags	KG	POD required	\N	\N	\N	direct_order_1_abcdefghijklmnopqrstuvwxyz	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	20000	\N	\N	\N	\N	\N	\N	\N	1300	300	t	5	22000	\N
125	BTB-2026-00125	BTB-2026-00125	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	patna	patna	Patna	Bihar	\N	2026-11-28	09:00	begusari	begusari	Bihar	Bihar	\N	goods	General Cargo	5000	\N	100	f	tata-ace	100	50500	53025	confirmed	2026-11-28 13:08:09.962	2026-11-28 13:08:09.962	2026-11-28 00:00:00	\N	\N	\N	\N	\N	\N	\N	ACCEPTED	\N	MANUAL	\N	Bags	KG	\N	\N	\N	\N	direct_order_admin_99ab37db-59d3-4f08-9231-2ba6d61b2f37	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N
126	BTB-2026-00126	BTB-2026-00126	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Patna	Patna Airport	Patna	Bihar	\N	2026-11-28	09:00	Begusarai	Begusarai Station	Begusarai	Bihar	\N	Electronics	Electronics	500	\N	50	f	Truck	120	18000	20000	confirmed	2026-11-28 13:18:19.287	2026-11-28 13:18:19.287	2026-11-28 00:00:00	\N	\N	\N	\N	\N	Volume discount	\N	ACCEPTED	\N	MANUAL	\N	PCS	KG	POD required	\N	\N	\N	integration_test_abcdefghijklmnopqrstuvwxyz	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	18000	\N	\N	\N	\N	\N	\N	\N	1500	400	t	5	20000	\N
127	BTB-2026-00127	BTB-2026-00127	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Muzaffarpur	Muzaffarpur Station	Muzaffarpur	Bihar	\N	2026-11-28	09:00	Darbhanga	Darbhanga Junction	Darbhanga	Bihar	\N	Furniture	Household	250	\N	5	f	Pickup Truck	60	5000	5500	confirmed	2026-11-28 13:19:13.523	2026-11-28 13:19:13.523	2026-11-28 00:00:00	\N	\N	\N	\N	\N	Fixed price	\N	ACCEPTED	\N	MANUAL	\N	PCS	KG	\N	\N	\N	\N	individual_test_abcdefghijklmnopqrstuvwxyz	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	5000	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	5	5500	\N
128	BTB-2026-00128	BTB-2026-00128	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	PATNA	PATNA	Patna	Bihar	\N	2026-11-28	09:00	CHANDIGHARD	CHANDIGHARD	Bihar	Bihar	\N	GOODS	General Cargo	5000	\N	100	f	tata-ace	1600	5500	5775	confirmed	2026-11-28 14:06:28.085	2026-11-28 14:06:28.085	2026-11-28 00:00:00	\N	\N	\N	\N	\N	\N	\N	ACCEPTED	\N	MANUAL	\N	PCS	KG	\N	\N	\N	\N	direct_order_admin_981294a5-3ed0-41af-ab17-d6f6184db78d	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N
129	BTB-2026-00129	BTB-2026-00129	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Patna	Patna Junction	Patna	Bihar	\N	2026-11-28	09:00	Begusarai	Begusarai Station	Begusarai	Bihar	\N	Steel	Industrial	5000	\N	100	f	Truck	120	20000	21000	confirmed	2026-11-28 14:18:40.01	2026-11-28 14:18:40.01	2026-11-28 00:00:00	\N	\N	\N	\N	\N	Agreed price	\N	ACCEPTED	\N	MANUAL	\N	PCS	KG	POD required	\N	\N	\N	final_integration_test_abcdefghijklmnopqrst	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	20000	\N	\N	\N	\N	\N	\N	\N	500	\N	t	5	21000	\N
130	BTB-2026-00130	BTB-2026-00130	1	\N	\N	\N	\N	\N	\N	\N	0	0	percentage	pending	\N	Patna	Patna Junction	Patna	Bihar	\N	2026-11-28	09:00	Begusarai	Begusarai Station	Begusarai	Bihar	\N	Steel	Industrial	5000	\N	100	f	Truck	120	20000	21000	confirmed	2026-11-28 14:32:53.328	2026-11-28 14:32:53.328	2026-11-28 00:00:00	\N	\N	\N	\N	\N	Agreed price	\N	ACCEPTED	\N	MANUAL	\N	PCS	KG	POD required	\N	\N	\N	idempotency_test_abcdefghijklmnopqrstuvwxyz	\N	\N	\N	\N	\N	\N	Bihar	\N	\N	guest	\N	\N	20000	\N	\N	\N	\N	\N	\N	\N	500	\N	t	5	21000	\N
\.


--
-- Data for Name: clients; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.clients (client_id, client_code, company_name, contact_person, phone, email, address, city, state, gst_number, pan_number, bank_account, bank_ifsc, bank_name, upi_id, status, notes, is_active, created_at, updated_at, deleted_at) FROM stdin;
5	\N	\N	Final Test	9876543217	\N	\N	Bihar	Bihar	\N	\N	\N	\N	\N	\N	active	\N	t	2026-11-27 12:54:22.724	2026-11-27 12:54:22.724	\N
1	\N	Test Individual	Test Customer	9876543210	test@example.com	123 Main St	Patna	Bihar	\N	\N	\N	\N	\N	\N	active	\N	t	2026-11-27 08:29:18.571	2026-11-27 13:06:22.651	\N
6	\N	ABC Corp	Manager	9876543212	mgr@abc.com	\N	Bihar	Bihar	GST123	PAN123	\N	\N	\N	\N	active	\N	t	2026-11-27 13:10:33.6	2026-11-27 13:10:33.6	\N
2	\N	\N	New Test Customer	9876543211	new@example.com	\N	Bihar	Bihar	\N	\N	\N	\N	\N	\N	active	\N	t	2026-11-27 12:47:02.091	2026-11-28 12:24:54.376	\N
3	\N	XYZ Ltd	Director	9876543213	dir@xyz.com	\N	Bihar	Bihar	GST456	PAN456	\N	\N	\N	\N	active	\N	t	2026-11-27 12:50:11.01	2026-11-28 12:27:27.314	\N
7	\N	Fresh Customer	Contact	9876543214	fresh@example.com	\N	Bihar	Bihar	\N	\N	\N	\N	\N	\N	active	\N	t	2026-11-28 12:35:14.128	2026-11-28 12:35:14.128	\N
9	\N	Integration Test Corp	Test Manager	9876543215	test@integration.com	\N	Bihar	Bihar	GST999	PAN999	\N	\N	\N	\N	active	\N	t	2026-11-28 13:18:19.284	2026-11-28 13:18:19.284	\N
4	\N	\N	Individual Customer	9876543216	individual@test.com	\N	Bihar	Bihar	\N	\N	\N	\N	\N	\N	active	\N	t	2026-11-27 12:51:17.584	2026-11-28 13:19:13.52	\N
8	\N	Rahul treasury	Rahul treasury	9709907415	rahulraj3042003@gmail.com	\N	Bihar	Bihar	\N	\N	\N	\N	\N	\N	active	\N	t	2026-11-28 13:08:09.952	2026-11-28 14:06:28.075	\N
10	\N	Final Integration Test	Test Manager	9876543220	final@test.com	\N	Bihar	Bihar	GST999	PAN999	\N	\N	\N	\N	active	\N	t	2026-11-28 14:18:39.99	2026-11-28 14:18:39.99	\N
11	\N	Idempotency Test	Test Manager	9876543230	test@idempotency.com	\N	Bihar	Bihar	\N	\N	\N	\N	\N	\N	active	\N	t	2026-11-28 14:32:53.322	2026-11-28 14:32:53.322	\N
\.


--
-- Data for Name: commission_records; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.commission_records (commission_id, trip_financial_id, booking_id, commission_rate, commission_type, commission_base, commission_amount, applied_at, applied_by, notes, created_at) FROM stdin;
\.


--
-- Data for Name: deliveries; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.deliveries (delivery_id, booking_id, driver_id, vehicle_id, current_status, status_description, current_latitude, current_longitude, last_location_update, estimated_pickup_time, actual_pickup_time, estimated_delivery_time, actual_delivery_time, delivery_otp, otp_verified, delivery_proof_image, delivery_notes, recipient_name, created_at, updated_at) FROM stdin;
1	1	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-29 00:00:00	\N	\N	f	\N	\N	\N	2026-11-27 08:29:18.621	2026-11-27 08:29:18.621
2	2	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-29 00:00:00	\N	\N	f	\N	\N	\N	2026-11-27 08:34:26.89	2026-11-27 08:34:26.89
3	3	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-29 00:00:00	\N	\N	f	\N	\N	\N	2026-11-27 09:26:20.039	2026-11-27 09:26:20.039
40	85	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-29 00:00:00	\N	\N	f	\N	\N	\N	2026-11-27 12:44:56.852	2026-11-27 12:44:56.852
41	86	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-30 00:00:00	\N	\N	f	\N	\N	\N	2026-11-27 12:46:27.115	2026-11-27 12:46:27.115
42	87	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-12-01 00:00:00	\N	\N	f	\N	\N	\N	2026-11-27 12:47:02.128	2026-11-27 12:47:02.128
43	88	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	2026-11-27 12:50:11.085	2026-11-27 12:50:11.085
44	89	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	2026-11-27 12:51:17.626	2026-11-27 12:51:17.626
45	90	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	2026-11-27 12:54:22.764	2026-11-27 12:54:22.764
46	91	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-29 00:00:00	\N	\N	f	\N	\N	\N	2026-11-27 13:06:22.716	2026-11-27 13:06:22.716
47	92	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-29 00:00:00	\N	\N	f	\N	\N	\N	2026-11-27 13:09:36.499	2026-11-27 13:09:36.499
48	93	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-29 00:00:00	\N	\N	f	\N	\N	\N	2026-11-27 13:10:08.761	2026-11-27 13:10:08.761
49	94	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-29 00:00:00	\N	\N	f	\N	\N	\N	2026-11-27 13:10:33.638	2026-11-27 13:10:33.638
62	122	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-30 00:00:00	\N	\N	f	\N	\N	\N	2026-11-28 12:24:54.422	2026-11-28 12:24:54.422
63	123	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-30 00:00:00	\N	\N	f	\N	\N	\N	2026-11-28 12:27:27.34	2026-11-28 12:27:27.34
64	124	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-30 00:00:00	\N	\N	f	\N	\N	\N	2026-11-28 12:35:14.17	2026-11-28 12:35:14.17
65	125	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-30 00:00:00	\N	\N	f	\N	\N	\N	2026-11-28 13:08:10.004	2026-11-28 13:08:10.004
66	126	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-30 00:00:00	\N	\N	f	\N	\N	\N	2026-11-28 13:18:19.315	2026-11-28 13:18:19.315
67	127	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-30 00:00:00	\N	\N	f	\N	\N	\N	2026-11-28 13:19:13.544	2026-11-28 13:19:13.544
68	128	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-30 00:00:00	\N	\N	f	\N	\N	\N	2026-11-28 14:06:28.12	2026-11-28 14:06:28.12
69	129	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-30 00:00:00	\N	\N	f	\N	\N	\N	2026-11-28 14:18:40.045	2026-11-28 14:18:40.045
70	130	\N	\N	booking_confirmed	Manual order created - awaiting vehicle assignment	\N	\N	\N	\N	\N	2026-11-30 00:00:00	\N	\N	f	\N	\N	\N	2026-11-28 14:32:53.358	2026-11-28 14:32:53.358
\.


--
-- Data for Name: document_sequences; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.document_sequences (sequence_id, document_type, year, next_value, updated_at) FROM stdin;
3	ADVANCE_VOUCHER	2026	5	2026-11-27 18:41:26.689
1	PUMP_PAYMENT	2026	12	2026-11-27 18:41:26.792
2	PAYMENT_VOUCHER	2026	16	2026-11-27 18:41:27.201
7	MONEY_RECEIPT	2026	37	2026-11-27 18:41:27.871
12	REVERSAL_VOUCHER	2026	17	2026-11-27 18:41:27.954
\.


--
-- Data for Name: driver_assignments; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.driver_assignments (assignment_id, driver_id, partner_id, assigned_by, assigned_at, unassigned_at, status, notes, created_at) FROM stdin;
\.


--
-- Data for Name: driver_timeline; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.driver_timeline (event_id, driver_id, event_type, description, reference_type, reference_id, metadata, created_at) FROM stdin;
10	42	driver_created	Driver Duplicate Driver registered with code DRV000003	\N	\N	\N	2026-11-27 12:38:54.875
\.


--
-- Data for Name: driver_transactions; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.driver_transactions (transaction_id, driver_id, transaction_type, amount, balance_before, balance_after, description, reference_type, reference_id, payment_mode, transaction_date, recorded_by, notes, created_at) FROM stdin;
\.


--
-- Data for Name: drivers; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.drivers (driver_id, driver_code, user_id, driver_name, mobile, alternate_mobile, address, city, state, pincode, partner_id, license_number, license_expiry, license_class, joining_date, status, profile_image, is_available, is_verified, rating, total_deliveries, total_advance, total_paid, total_expenses, current_balance, performance_rating, created_at, updated_at, transport_owner_id, current_vehicle_id) FROM stdin;
42	DRV000003	103	Duplicate Driver	9831342131	\N	\N	Patna	Bihar	\N	\N	BR957831345152	2030-12-31	\N	\N	available	\N	t	f	0	0	0	0	0	0	0	2026-11-27 12:38:54.838	2026-11-27 12:38:54.838	92	\N
\.


--
-- Data for Name: enquiries; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.enquiries (enquiry_id, enquiry_number, customer_id, customer_name, customer_mobile, customer_email, session_key, pickup_location, pickup_address, pickup_latitude, pickup_longitude, drop_location, drop_address, drop_latitude, drop_longitude, distance_km, requested_vehicle_id, requested_vehicle_name, assigned_vehicle_id, assigned_driver_id, assigned_partner_id, assigned_owner_id, assigned_vehicle_number, assigned_vehicle_type, assigned_driver_name, driver_assigned_at, vehicle_assigned_at, material, quantity, quantity_unit, weight, weight_unit, goods_category, fragile, special_instructions, pickup_date, pickup_time, estimated_price_min, estimated_price_max, final_quoted_price, price_status, quote_remarks, quoted_by_admin_id, quoted_at, status, accepted_at, rejected_at, cancelled_at, cancellation_reason, confirmed_at, started_at, completed_at, booking_id, created_at, updated_at, quotation_id, idempotency_key, payment_terms, internal_remarks, intake_channel, source, workflow_type) FROM stdin;
1	T-RES-E-17957740884695	\N	Reservation Test Customer 5	817957740884696	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 10:08:08.469	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 10:08:08.471	2026-11-27 10:08:08.471	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
2	T-RES-E-17957740884958	\N	Reservation Test Customer 8	817957740884959	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 10:08:08.495	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 10:08:08.496	2026-11-27 10:08:08.496	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
3	T-RES-E-179577408851112	\N	Reservation Test Customer 12	8179577408851113	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 10:08:08.511	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 10:08:08.512	2026-11-27 10:08:08.512	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
4	T-RES-E-179577408855022	\N	Reservation Test Customer 22	8179577408855023	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 10:08:08.55	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 10:08:08.551	2026-11-27 10:08:08.551	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
5	T-RES-E-179577408855525	\N	Reservation Test Customer 25	8179577408855526	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 10:08:08.555	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 10:08:08.556	2026-11-27 10:08:08.556	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
6	T-RES-E-179577408856328	\N	Reservation Test Customer 28	8179577408856329	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 10:08:08.563	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 10:08:08.565	2026-11-27 10:08:08.565	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
7	T-RES-E-179577408857934	\N	Reservation Test Customer 34	8179577408857935	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 10:08:08.579	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 10:08:08.581	2026-11-27 10:08:08.581	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
84	T-RES-E-17957831345625	\N	Reservation Test Customer 5	817957831345626	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 12:38:54.562	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 12:38:54.564	2026-11-27 12:38:54.564	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
85	T-RES-E-17957831345778	\N	Reservation Test Customer 8	817957831345779	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 12:38:54.577	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 12:38:54.578	2026-11-27 12:38:54.578	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
86	T-RES-E-179578313459012	\N	Reservation Test Customer 12	8179578313459013	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 12:38:54.59	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 12:38:54.591	2026-11-27 12:38:54.591	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
87	T-RES-E-179578313466222	\N	Reservation Test Customer 22	8179578313466223	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 12:38:54.662	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 12:38:54.666	2026-11-27 12:38:54.666	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
88	T-RES-E-179578313467225	\N	Reservation Test Customer 25	8179578313467226	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 12:38:54.672	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 12:38:54.673	2026-11-27 12:38:54.673	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
89	T-RES-E-179578313468128	\N	Reservation Test Customer 28	8179578313468129	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 12:38:54.681	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 12:38:54.687	2026-11-27 12:38:54.687	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
90	T-RES-E-179578313471634	\N	Reservation Test Customer 34	8179578313471635	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 12:38:54.716	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 12:38:54.718	2026-11-27 12:38:54.718	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
167	T-RES-E-17957831945565	\N	Reservation Test Customer 5	817957831945566	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 12:39:54.556	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 12:39:54.559	2026-11-27 12:39:54.559	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
168	T-RES-E-17957831945718	\N	Reservation Test Customer 8	817957831945719	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 12:39:54.571	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 12:39:54.572	2026-11-27 12:39:54.572	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
169	T-RES-E-179578319458812	\N	Reservation Test Customer 12	8179578319458813	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 12:39:54.588	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 12:39:54.591	2026-11-27 12:39:54.591	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
170	T-RES-E-179578319465622	\N	Reservation Test Customer 22	8179578319465623	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 12:39:54.656	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 12:39:54.663	2026-11-27 12:39:54.663	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
171	T-RES-E-179578319467225	\N	Reservation Test Customer 25	8179578319467226	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 12:39:54.672	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 12:39:54.677	2026-11-27 12:39:54.677	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
172	T-RES-E-179578319468528	\N	Reservation Test Customer 28	8179578319468529	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 12:39:54.685	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 12:39:54.687	2026-11-27 12:39:54.687	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
173	T-RES-E-179578319471234	\N	Reservation Test Customer 34	8179578319471235	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 12:39:54.712	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 12:39:54.713	2026-11-27 12:39:54.713	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
250	T-RES-E-17957850862735	\N	Reservation Test Customer 5	817957850862736	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 13:11:26.273	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 13:11:26.275	2026-11-27 13:11:26.275	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
251	T-RES-E-17957850862888	\N	Reservation Test Customer 8	817957850862889	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 13:11:26.288	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 13:11:26.29	2026-11-27 13:11:26.29	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
252	T-RES-E-179578508630012	\N	Reservation Test Customer 12	8179578508630013	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 13:11:26.3	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 13:11:26.301	2026-11-27 13:11:26.301	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
253	T-RES-E-179578508634122	\N	Reservation Test Customer 22	8179578508634123	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 13:11:26.341	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 13:11:26.342	2026-11-27 13:11:26.342	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
254	T-RES-E-179578508635025	\N	Reservation Test Customer 25	8179578508635026	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 13:11:26.35	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 13:11:26.352	2026-11-27 13:11:26.352	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
255	T-RES-E-179578508635828	\N	Reservation Test Customer 28	8179578508635829	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 13:11:26.358	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 13:11:26.359	2026-11-27 13:11:26.359	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
256	T-RES-E-179578508637234	\N	Reservation Test Customer 34	8179578508637235	\N	\N	Test Pickup	\N	\N	\N	Test Drop	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	2026-11-30 13:11:26.372	10:00	\N	\N	\N	NOT_QUOTED	\N	\N	\N	AWAITING_CUSTOMER_ACCEPTANCE	\N	\N	\N	\N	\N	\N	\N	\N	2026-11-27 13:11:26.373	2026-11-27 13:11:26.373	\N	\N	\N	\N	ONLINE	ONLINE	ONLINE_QUOTE_APPROVAL
\.


--
-- Data for Name: enquiry_events; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.enquiry_events (enquiry_event_id, enquiry_id, event_type, actor_type, actor_id, actor_name, message, metadata, customer_visible, created_at) FROM stdin;
\.


--
-- Data for Name: enquiry_followups; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.enquiry_followups (followup_id, enquiry_id, followup_date, followup_time, customer_response, remarks, next_followup_date, assigned_staff_id, created_by_admin_id, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: eway_bills; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.eway_bills (eway_bill_id, trip_id, eway_bill_number, eway_bill_date, expiry_at, internal_status, document_id, remarks, current_vehicle_number, previous_vehicle_number, vehicle_update_required, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: financial_transactions; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.financial_transactions (transaction_id, trip_financial_id, booking_id, vehicle_id, driver_id, transport_owner_id, transaction_type, amount, direction, payment_method, reference_number, status, metadata, created_by, created_at, updated_at, purpose, transaction_date, notes, trip_id, client_id, from_party, to_party, invoice_id, idempotency_key, voucher_number, reversal_of_transaction_id) FROM stdin;
68	117	\N	\N	\N	\N	DRIVER_ADVANCE	5000	DEBIT	CASH	\N	PAID	\N	\N	2026-11-27 12:39:40.514	2026-11-27 12:39:40.514	\N	\N	\N	\N	\N	BIHAR_TRANSPORT	DRIVER	\N	\N	\N	\N
34	60	\N	\N	\N	\N	DRIVER_ADVANCE	5000	DEBIT	CASH	\N	PAID	\N	\N	2026-11-27 10:08:55.227	2026-11-27 10:08:55.227	\N	\N	\N	\N	\N	BIHAR_TRANSPORT	DRIVER	\N	\N	\N	\N
102	174	\N	\N	\N	\N	DRIVER_ADVANCE	5000	DEBIT	CASH	\N	PAID	\N	\N	2026-11-27 12:40:41.045	2026-11-27 12:40:41.045	\N	\N	\N	\N	\N	BIHAR_TRANSPORT	DRIVER	\N	\N	\N	\N
136	241	\N	\N	\N	\N	DRIVER_ADVANCE	5000	DEBIT	CASH	\N	PAID	\N	\N	2026-11-27 13:12:11.701	2026-11-27 13:12:11.701	\N	\N	\N	\N	\N	BIHAR_TRANSPORT	DRIVER	\N	\N	\N	\N
\.


--
-- Data for Name: invoice_line_items; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.invoice_line_items (line_id, invoice_id, trip_id, description, qty, rate, amount, sac_code, sort_order, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: invoices; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.invoices (invoice_id, invoice_number, booking_id, final_price, status, goods_amount, vehicle_charge, extra_charges, discount, total_amount, tax_amount, grand_total, issued_at, due_at, paid_at, notes, created_at, updated_at, trip_id, invoice_date, billing_to, gst_number, gst_type, gst_percentage, taxable_amount, cgst, sgst, igst, payment_status, document_kind, irn, gov_ack_json, pdf_generated_at, invoice_type) FROM stdin;
\.


--
-- Data for Name: journal_entries; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.journal_entries (journal_id, reference, posting_date, source_type, source_id, currency, status, created_by, created_at) FROM stdin;
1	JRN-AV-2026-00001	2026-11-27 10:08:08.936	CUSTOMER_ADVANCE	1	INR	POSTED	\N	2026-11-27 10:08:09.08
3	JRN-MR-2026-00001	2026-11-27 10:08:09.177	CUSTOMER_RECEIPT	3	INR	POSTED	\N	2026-11-27 10:08:09.283
4	JRN-MR-2026-00002	2026-11-27 10:08:09.432	CUSTOMER_RECEIPT	4	INR	POSTED	\N	2026-11-27 10:08:09.537
5	JRN-MR-2026-00003	2026-11-27 10:08:09.568	CUSTOMER_RECEIPT	5	INR	POSTED	\N	2026-11-27 10:08:09.688
6	JRN-MR-2026-00004	2026-11-27 10:08:09.624	CUSTOMER_RECEIPT	8	INR	POSTED	\N	2026-11-27 10:08:09.842
7	JRN-PV-2026-00003	2026-11-27 10:08:09.673	VENDOR_PAYMENT	9	INR	POSTED	\N	2026-11-27 10:08:09.841
8	JRN-REV-7	2026-11-27 10:08:09.774	REVERSAL	7	INR	POSTED	\N	2026-11-27 10:08:09.849
9	JRN-MR-2026-00005	2026-11-27 10:08:09.826	CUSTOMER_RECEIPT	10	INR	POSTED	\N	2026-11-27 10:08:09.898
10	JRN-MR-2026-00006	2026-11-27 10:08:09.912	CUSTOMER_RECEIPT	12	INR	POSTED	\N	2026-11-27 10:08:09.971
11	JRN-REV-14	2026-11-27 10:08:09.987	REVERSAL	14	INR	POSTED	\N	2026-11-27 10:08:10.039
12	JRN-MR-2026-00007	2026-11-27 10:08:10.112	CUSTOMER_RECEIPT	15	INR	POSTED	\N	2026-11-27 10:08:10.202
13	JRN-MR-2026-00008	2026-11-27 10:08:10.212	CUSTOMER_RECEIPT	16	INR	POSTED	\N	2026-11-27 10:08:10.295
14	JRN-REV-17	2026-11-27 10:08:10.378	REVERSAL	17	INR	POSTED	\N	2026-11-27 10:08:10.46
16	JRN-MR-2026-00009	2026-11-27 10:08:10.532	CUSTOMER_RECEIPT	18	INR	POSTED	\N	2026-11-27 10:08:10.738
17	JRN-REV-19	2026-11-27 10:08:10.801	REVERSAL	19	INR	POSTED	\N	2026-11-27 10:08:10.906
18	JRN-AV-2026-00002	2026-11-27 12:38:54.948	CUSTOMER_ADVANCE	35	INR	POSTED	\N	2026-11-27 12:38:55.004
19	JRN-PP-3	2026-11-27 12:38:54.972	PUMP_PAYMENT	3	INR	POSTED	\N	2026-11-27 12:38:55.036
21	JRN-MR-2026-00010	2026-11-27 12:38:55.086	CUSTOMER_RECEIPT	37	INR	POSTED	\N	2026-11-27 12:38:55.164
22	JRN-MR-2026-00011	2026-11-27 12:38:55.339	CUSTOMER_RECEIPT	38	INR	POSTED	\N	2026-11-27 12:38:55.419
23	JRN-MR-2026-00012	2026-11-27 12:38:55.465	CUSTOMER_RECEIPT	40	INR	POSTED	\N	2026-11-27 12:38:55.57
24	JRN-PV-2026-00007	2026-11-27 12:38:55.484	VENDOR_PAYMENT	41	INR	POSTED	\N	2026-11-27 12:38:55.572
25	JRN-MR-2026-00013	2026-11-27 12:38:55.554	CUSTOMER_RECEIPT	42	INR	POSTED	\N	2026-11-27 12:38:55.614
26	JRN-REV-43	2026-11-27 12:38:55.589	REVERSAL	43	INR	POSTED	\N	2026-11-27 12:38:55.629
27	JRN-MR-2026-00014	2026-11-27 12:38:55.468	CUSTOMER_RECEIPT	44	INR	POSTED	\N	2026-11-27 12:38:55.712
28	JRN-MR-2026-00015	2026-11-27 12:38:55.707	CUSTOMER_RECEIPT	46	INR	POSTED	\N	2026-11-27 12:38:55.754
29	JRN-REV-47	2026-11-27 12:38:55.772	REVERSAL	47	INR	POSTED	\N	2026-11-27 12:38:55.819
30	JRN-MR-2026-00016	2026-11-27 12:38:55.929	CUSTOMER_RECEIPT	49	INR	POSTED	\N	2026-11-27 12:38:56.14
31	JRN-MR-2026-00017	2026-11-27 12:38:56.172	CUSTOMER_RECEIPT	50	INR	POSTED	\N	2026-11-27 12:38:56.282
33	JRN-REV-51	2026-11-27 12:38:56.3	REVERSAL	51	INR	POSTED	\N	2026-11-27 12:38:56.374
34	JRN-MR-2026-00018	2026-11-27 12:38:56.418	CUSTOMER_RECEIPT	52	INR	POSTED	\N	2026-11-27 12:38:56.638
35	JRN-REV-53	2026-11-27 12:38:56.666	REVERSAL	53	INR	POSTED	\N	2026-11-27 12:38:56.753
36	JRN-AV-2026-00003	2026-11-27 12:39:55.191	CUSTOMER_ADVANCE	69	INR	POSTED	\N	2026-11-27 12:39:55.35
37	JRN-PP-5	2026-11-27 12:39:55.217	PUMP_PAYMENT	5	INR	POSTED	\N	2026-11-27 12:39:55.386
39	JRN-MR-2026-00019	2026-11-27 12:39:55.464	CUSTOMER_RECEIPT	71	INR	POSTED	\N	2026-11-27 12:39:55.698
40	JRN-MR-2026-00020	2026-11-27 12:39:55.978	CUSTOMER_RECEIPT	72	INR	POSTED	\N	2026-11-27 12:39:56.042
41	JRN-PV-2026-00011	2026-11-27 12:39:55.997	VENDOR_PAYMENT	73	INR	POSTED	\N	2026-11-27 12:39:56.068
42	JRN-MR-2026-00021	2026-11-27 12:39:55.948	CUSTOMER_RECEIPT	74	INR	POSTED	\N	2026-11-27 12:39:56.087
43	JRN-MR-2026-00022	2026-11-27 12:39:56.012	CUSTOMER_RECEIPT	75	INR	POSTED	\N	2026-11-27 12:39:56.161
44	JRN-REV-78	2026-11-27 12:39:56.186	REVERSAL	78	INR	POSTED	\N	2026-11-27 12:39:56.246
45	JRN-MR-2026-00023	2026-11-27 12:39:56.227	CUSTOMER_RECEIPT	80	INR	POSTED	\N	2026-11-27 12:39:56.327
46	JRN-MR-2026-00024	2026-11-27 12:39:56.368	CUSTOMER_RECEIPT	81	INR	POSTED	\N	2026-11-27 12:39:56.471
47	JRN-REV-82	2026-11-27 12:39:56.496	REVERSAL	82	INR	POSTED	\N	2026-11-27 12:39:56.568
49	JRN-MR-2026-00025	2026-11-27 12:39:56.75	CUSTOMER_RECEIPT	83	INR	POSTED	\N	2026-11-27 12:39:56.916
50	JRN-MR-2026-00026	2026-11-27 12:39:56.942	CUSTOMER_RECEIPT	84	INR	POSTED	\N	2026-11-27 12:39:57.053
51	JRN-REV-85	2026-11-27 12:39:57.081	REVERSAL	85	INR	POSTED	\N	2026-11-27 12:39:57.152
52	JRN-MR-2026-00027	2026-11-27 12:39:57.198	CUSTOMER_RECEIPT	86	INR	POSTED	\N	2026-11-27 12:39:57.272
53	JRN-REV-87	2026-11-27 12:39:57.298	REVERSAL	87	INR	POSTED	\N	2026-11-27 12:39:57.402
54	JRN-AV-2026-00004	2026-11-27 13:11:26.677	CUSTOMER_ADVANCE	103	INR	POSTED	\N	2026-11-27 13:11:26.743
55	JRN-PP-7	2026-11-27 13:11:26.699	PUMP_PAYMENT	7	INR	POSTED	\N	2026-11-27 13:11:26.763
57	JRN-MR-2026-00028	2026-11-27 13:11:26.885	CUSTOMER_RECEIPT	105	INR	POSTED	\N	2026-11-27 13:11:27.02
58	JRN-MR-2026-00029	2026-11-27 13:11:27.124	CUSTOMER_RECEIPT	106	INR	POSTED	\N	2026-11-27 13:11:27.179
59	JRN-MR-2026-00030	2026-11-27 13:11:27.138	CUSTOMER_RECEIPT	107	INR	POSTED	\N	2026-11-27 13:11:27.244
60	JRN-PV-2026-00015	2026-11-27 13:11:27.182	VENDOR_PAYMENT	108	INR	POSTED	\N	2026-11-27 13:11:27.256
61	JRN-REV-110	2026-11-27 13:11:27.263	REVERSAL	110	INR	POSTED	\N	2026-11-27 13:11:27.314
62	JRN-MR-2026-00031	2026-11-27 13:11:27.18	CUSTOMER_RECEIPT	111	INR	POSTED	\N	2026-11-27 13:11:27.315
63	JRN-MR-2026-00032	2026-11-27 13:11:27.298	CUSTOMER_RECEIPT	112	INR	POSTED	\N	2026-11-27 13:11:27.37
64	JRN-MR-2026-00033	2026-11-27 13:11:27.37	CUSTOMER_RECEIPT	114	INR	POSTED	\N	2026-11-27 13:11:27.423
65	JRN-REV-116	2026-11-27 13:11:27.441	REVERSAL	116	INR	POSTED	\N	2026-11-27 13:11:27.484
66	JRN-MR-2026-00034	2026-11-27 13:11:27.556	CUSTOMER_RECEIPT	117	INR	POSTED	\N	2026-11-27 13:11:27.616
67	JRN-MR-2026-00035	2026-11-27 13:11:27.624	CUSTOMER_RECEIPT	118	INR	POSTED	\N	2026-11-27 13:11:27.686
68	JRN-REV-119	2026-11-27 13:11:27.707	REVERSAL	119	INR	POSTED	\N	2026-11-27 13:11:27.755
69	JRN-MR-2026-00036	2026-11-27 13:11:27.864	CUSTOMER_RECEIPT	120	INR	POSTED	\N	2026-11-27 13:11:27.934
71	JRN-REV-121	2026-11-27 13:11:27.96	REVERSAL	121	INR	POSTED	\N	2026-11-27 13:11:28.03
\.


--
-- Data for Name: journal_lines; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.journal_lines (line_id, journal_id, account_id, direction, amount, description) FROM stdin;
1	1	1	DEBIT	1000.00	\N
2	1	8	CREDIT	1000.00	\N
5	3	1	DEBIT	20000.00	\N
6	3	3	CREDIT	20000.00	\N
7	4	1	DEBIT	40000.00	\N
8	4	3	CREDIT	40000.00	\N
9	5	1	DEBIT	10000.00	\N
10	5	3	CREDIT	10000.00	\N
11	6	10	DEBIT	1000.00	\N
12	6	3	CREDIT	1000.00	\N
13	7	4	DEBIT	1000.00	\N
14	7	1	CREDIT	1000.00	\N
15	8	1	CREDIT	10000.00	\N
16	8	3	DEBIT	10000.00	\N
17	9	1	DEBIT	30000.00	\N
18	9	3	CREDIT	30000.00	\N
19	10	1	DEBIT	10000.00	\N
20	10	3	CREDIT	10000.00	\N
21	11	1	CREDIT	10000.00	\N
22	11	3	DEBIT	10000.00	\N
23	12	1	DEBIT	25000.00	\N
24	12	3	CREDIT	25000.00	\N
25	13	1	DEBIT	25000.00	\N
26	13	3	CREDIT	25000.00	\N
27	14	1	CREDIT	25000.00	\N
28	14	3	DEBIT	25000.00	\N
31	16	1	DEBIT	50000.00	\N
32	16	3	CREDIT	50000.00	\N
33	17	1	CREDIT	50000.00	\N
34	17	3	DEBIT	50000.00	\N
35	18	1	DEBIT	1000.00	\N
36	18	8	CREDIT	1000.00	\N
37	19	5	DEBIT	1000.00	\N
38	19	2	CREDIT	1000.00	\N
41	21	1	DEBIT	20000.00	\N
42	21	3	CREDIT	20000.00	\N
43	22	1	DEBIT	40000.00	\N
44	22	3	CREDIT	40000.00	\N
45	23	1	DEBIT	10000.00	\N
46	23	3	CREDIT	10000.00	\N
47	24	4	DEBIT	1000.00	\N
48	24	1	CREDIT	1000.00	\N
49	25	1	DEBIT	30000.00	\N
50	25	3	CREDIT	30000.00	\N
51	26	1	CREDIT	10000.00	\N
52	26	3	DEBIT	10000.00	\N
53	27	10	DEBIT	1000.00	\N
54	27	3	CREDIT	1000.00	\N
55	28	1	DEBIT	10000.00	\N
56	28	3	CREDIT	10000.00	\N
57	29	1	CREDIT	10000.00	\N
58	29	3	DEBIT	10000.00	\N
59	30	1	DEBIT	25000.00	\N
60	30	3	CREDIT	25000.00	\N
61	31	1	DEBIT	25000.00	\N
62	31	3	CREDIT	25000.00	\N
65	33	1	CREDIT	25000.00	\N
66	33	3	DEBIT	25000.00	\N
67	34	1	DEBIT	50000.00	\N
68	34	3	CREDIT	50000.00	\N
69	35	1	CREDIT	50000.00	\N
70	35	3	DEBIT	50000.00	\N
71	36	1	DEBIT	1000.00	\N
72	36	8	CREDIT	1000.00	\N
73	37	5	DEBIT	1000.00	\N
74	37	2	CREDIT	1000.00	\N
77	39	1	DEBIT	20000.00	\N
78	39	3	CREDIT	20000.00	\N
79	40	1	DEBIT	40000.00	\N
80	40	3	CREDIT	40000.00	\N
81	41	4	DEBIT	1000.00	\N
82	41	1	CREDIT	1000.00	\N
83	42	10	DEBIT	1000.00	\N
84	42	3	CREDIT	1000.00	\N
85	43	1	DEBIT	10000.00	\N
86	43	3	CREDIT	10000.00	\N
87	44	1	CREDIT	10000.00	\N
88	44	3	DEBIT	10000.00	\N
89	45	1	DEBIT	30000.00	\N
90	45	3	CREDIT	30000.00	\N
91	46	1	DEBIT	10000.00	\N
92	46	3	CREDIT	10000.00	\N
93	47	1	CREDIT	10000.00	\N
94	47	3	DEBIT	10000.00	\N
97	49	1	DEBIT	25000.00	\N
98	49	3	CREDIT	25000.00	\N
99	50	1	DEBIT	25000.00	\N
100	50	3	CREDIT	25000.00	\N
101	51	1	CREDIT	25000.00	\N
102	51	3	DEBIT	25000.00	\N
103	52	1	DEBIT	50000.00	\N
104	52	3	CREDIT	50000.00	\N
105	53	1	CREDIT	50000.00	\N
106	53	3	DEBIT	50000.00	\N
107	54	1	DEBIT	1000.00	\N
108	54	8	CREDIT	1000.00	\N
109	55	5	DEBIT	1000.00	\N
110	55	2	CREDIT	1000.00	\N
113	57	1	DEBIT	20000.00	\N
114	57	3	CREDIT	20000.00	\N
115	58	1	DEBIT	40000.00	\N
116	58	3	CREDIT	40000.00	\N
117	59	1	DEBIT	10000.00	\N
118	59	3	CREDIT	10000.00	\N
119	60	4	DEBIT	1000.00	\N
120	60	1	CREDIT	1000.00	\N
121	61	1	CREDIT	10000.00	\N
122	61	3	DEBIT	10000.00	\N
123	62	10	DEBIT	1000.00	\N
124	62	3	CREDIT	1000.00	\N
125	63	1	DEBIT	30000.00	\N
126	63	3	CREDIT	30000.00	\N
127	64	1	DEBIT	10000.00	\N
128	64	3	CREDIT	10000.00	\N
129	65	1	CREDIT	10000.00	\N
130	65	3	DEBIT	10000.00	\N
131	66	1	DEBIT	25000.00	\N
132	66	3	CREDIT	25000.00	\N
133	67	1	DEBIT	25000.00	\N
134	67	3	CREDIT	25000.00	\N
135	68	1	CREDIT	25000.00	\N
136	68	3	DEBIT	25000.00	\N
137	69	1	DEBIT	50000.00	\N
138	69	3	CREDIT	50000.00	\N
141	71	1	CREDIT	50000.00	\N
142	71	3	DEBIT	50000.00	\N
\.


--
-- Data for Name: otp_verifications; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.otp_verifications (id, user_id, phone, otp_hash, expires_at, attempts, max_attempts, verified_at, consumed, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: partner_applications; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.partner_applications (application_id, application_code, first_name, last_name, email, phone, password_hash, partnership_type, company_name, gst_number, pan_number, city, state, address, vehicle_number, vehicle_type, number_of_vehicles, available_capacity, network_locations, status, reviewed_by, reviewed_at, rejection_reason, admin_notes, partner_id, vehicle_owner_id, user_id, created_at, updated_at, transport_name) FROM stdin;
\.


--
-- Data for Name: partner_documents; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.partner_documents (document_id, partner_id, document_type, document_name, file_url, file_size, mime_type, expiry_date, is_verified, notes, uploaded_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: partner_ledger; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.partner_ledger (ledger_id, partner_id, booking_id, transaction_id, transaction_type, date, description, debit, credit, running_balance, payment_mode, remarks, reference_number, created_by, is_reversal, reversal_of, created_at) FROM stdin;
\.


--
-- Data for Name: partner_payments; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.partner_payments (payment_id, payment_number, partner_id, amount, payment_method, reference_number, date, created_by, status, remarks, settlement_id, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: partners; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.partners (partner_id, partner_code, partner_name, owner_name, company_name, email, mobile, alternate_mobile, city, state, gst_number, pan_number, bank_account, bank_ifsc, bank_name, upi_id, address, status, notes, commission_percentage, commission_type, fixed_commission, is_active, created_at, updated_at, deleted_at, partner_capability, available_capacity, network_locations, transport_name) FROM stdin;
\.


--
-- Data for Name: party_opening_balances; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.party_opening_balances (opening_id, party_type, party_id, amount, as_of_date, notes, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: password_reset_tokens; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.password_reset_tokens (id, user_id, token_hash, expires_at, used_at, created_at) FROM stdin;
\.


--
-- Data for Name: petrol_pump_bills; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.petrol_pump_bills (bill_id, bill_number, pump_id, bill_date, period_start, period_end, fuel_total, adjustment_amount, bill_amount, paid_amount, outstanding_amount, status, due_date, remarks, approved_by, approved_at, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: petrol_pump_fuel_transactions; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.petrol_pump_fuel_transactions (transaction_id, pump_id, trip_id, vehicle_id, driver_id, fuel_date, fuel_type, litres, rate_per_litre, total_amount, invoice_number, receipt_number, bill_id, is_billed, remarks, supporting_doc, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: petrol_pump_payments; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.petrol_pump_payments (payment_id, payment_number, pump_id, bill_id, amount, payment_date, payment_method, reference_number, bank_name, voucher_number, remarks, idempotency_key, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: petrol_pumps; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.petrol_pumps (pump_id, pump_name, pump_code, owner_name, contact_number, address, city, state, gst_number, pan_number, bank_name, bank_account, bank_ifsc, credit_limit, opening_balance, current_balance, status, is_active, notes, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: quotation_charges; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.quotation_charges (charge_id, quotation_id, charges_name, rate, quantity, quantity_unit, total, sort_order, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: quotation_milestones; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.quotation_milestones (milestone_id, quotation_id, due_point, amount_type, amount_value, computed_amount, remaining_balance, sort_order, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: quotation_versions; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.quotation_versions (version_id, quotation_id, version_number, rate_type, rate, freight, total_freight, gst_type, gst_percentage, gst_amount, total_additional_charges, additional_charges_tax, total_billing_amount, validity_days, payment_schedule_type, booking_amount, advance_after_loading_percentage, schedule_total, schedule_remaining, remarks, changed_by_admin_id, change_reason, created_at, discount, final_payable_amount, payment_terms, internal_remarks) FROM stdin;
\.


--
-- Data for Name: quotations; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.quotations (quotation_id, enquiry_id, quotation_number, rate_type, rate, freight, total_freight, gst_type, gst_percentage, gst_amount, total_additional_charges, additional_charges_tax, total_billing_amount, validity_days, valid_until, payment_schedule_type, booking_amount, advance_after_loading_percentage, schedule_total, schedule_remaining, remarks, status, quoted_at, sent_at, confirmed_at, confirmed_total_billing_amount, quoted_by_admin_id, sent_by_admin_id, updated_by_admin_id, created_at, updated_at, discount, final_payable_amount, payment_terms, internal_remarks, confirmed_final_payable_amount) FROM stdin;
\.


--
-- Data for Name: reservations; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.reservations (reservation_id, booking_id, driver_id, vehicle_id, status, expires_at, released_at, converted_at, reserved_by, created_at, updated_at, enquiry_id) FROM stdin;
\.


--
-- Data for Name: settlements; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.settlements (settlement_id, settlement_number, partner_id, month, year, total_bookings, gross_revenue, commission, fuel_advance, driver_advance, repair_amount, toll_amount, penalty_amount, bonus_amount, other_expenses, net_payable, amount_paid, balance_due, status, locked_at, settled_at, notes, pdf_url, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: transport_vehicles; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.transport_vehicles (vehicle_id, driver_id, partner_id, vehicle_number, vehicle_type, vehicle_name, capacity_kg, capacity_volume, body_type, vehicle_make, vehicle_model, manufacturing_year, registration_date, insurance_number, insurance_expiry, permit_number, permit_expiry, pollution_certificate, pollution_expiry, is_available, is_verified, current_status, base_location, hourly_rate, per_km_rate, created_at, updated_at, tax_number, tax_expiry, fitness_number, fitness_expiry, national_permit_number, national_permit_expiry, owner_id, vehicle_code) FROM stdin;
18	8	\N	BR41DL3551	TRUCK	Test Truck	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	f	available	\N	\N	\N	2026-11-27 10:08:09.429	2026-11-27 10:08:09.429	\N	\N	\N	\N	\N	\N	22	\N
107	86	\N	BR32DR7301	TRUCK	Test Truck	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	f	available	\N	\N	\N	2026-11-27 12:39:55.852	2026-11-27 12:39:55.852	\N	\N	\N	\N	\N	\N	171	\N
24	15	\N	BR41DL8301	TRUCK	Test Truck One	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	f	available	\N	\N	\N	2026-11-27 10:08:09.853	2026-11-27 10:08:09.853	\N	\N	\N	\N	\N	\N	27	\N
116	94	\N	BR32DS2011	TRUCK	Test Truck One	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	f	available	\N	\N	\N	2026-11-27 12:39:56.225	2026-11-27 12:39:56.225	\N	\N	\N	\N	\N	\N	176	\N
154	125	\N	BR51DJ0581	TRUCK	Test Truck	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	f	available	\N	\N	\N	2026-11-27 13:11:27.105	2026-11-27 13:11:27.105	\N	\N	\N	\N	\N	\N	245	\N
67	48	\N	BR32BJ4131	TRUCK	Test Truck	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	f	available	\N	\N	\N	2026-11-27 12:38:55.449	2026-11-27 12:38:55.449	\N	\N	\N	\N	\N	\N	97	\N
71	56	\N	BR32BJ7121	TRUCK	Test Truck One	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	f	available	\N	\N	\N	2026-11-27 12:38:55.731	2026-11-27 12:38:55.731	\N	\N	\N	\N	\N	\N	103	\N
162	135	\N	BR51DJ3821	TRUCK	Test Truck One	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	f	available	\N	\N	\N	2026-11-27 13:11:27.401	2026-11-27 13:11:27.401	\N	\N	\N	\N	\N	\N	250	\N
\.


--
-- Data for Name: trip_advances; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.trip_advances (advance_id, trip_financial_id, booking_id, driver_id, vehicle_id, transport_owner_id, amount, advance_type, payment_method, reference_number, given_by, given_at, notes, status, created_at, updated_at, trip_id, adjusted_amount, adjusted_at, adjustment_reference) FROM stdin;
\.


--
-- Data for Name: trip_dispatches; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.trip_dispatches (dispatch_id, trip_id, dispatched_at, dispatch_origin, lr_gr_number, lr_gr_document_id, lr_gr_remarks, delivery_number, consignee_name, consignee_contact, consignee_address, value_of_goods, actual_quantity, actual_quantity_unit, actual_weight_kg, eway_bill_id, insurance_id, pod_required, status, created_by, created_at, updated_at, invoice_id) FROM stdin;
\.


--
-- Data for Name: trip_documents; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.trip_documents (document_id, trip_id, document_type, document_status, reference_number, issued_at, expires_at, file_url, is_uploaded, is_verified, verified_by, verified_at, remarks, created_by, created_at, updated_at, file_name) FROM stdin;
\.


--
-- Data for Name: trip_expenses; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.trip_expenses (expense_id, trip_id, expense_type, amount, expense_date, description, created_at, updated_at, paid_by, receipt, payment_method, reference_number, paid_to) FROM stdin;
\.


--
-- Data for Name: trip_financials; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.trip_financials (trip_financial_id, booking_id, status, customer_fare, driver_payout, total_advance, total_fuel_advance, remaining_driver_settlement, owner_settlement_amount, total_owner_advance, remaining_owner_settlement, commission_rate, commission_amount, bt_margin, calculated_at, calculated_by, notes, created_at, updated_at, trip_id) FROM stdin;
1	1	DRAFT	5250	\N	0	0	0	\N	0	0	0	0	0	2026-11-27 08:29:18.609	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":5000,"freightAmount":5000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":250,"additionalCharges":[],"additionalChargesTax":0,"totalBillingAmount":5250,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":5250,"finalQuoteData":null}	2026-11-27 08:29:18.611	2026-11-27 08:29:18.611	1
2	2	DRAFT	5250	\N	0	0	0	\N	0	0	0	0	0	2026-11-27 08:34:26.883	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":5000,"freightAmount":5000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":250,"additionalCharges":[],"additionalChargesTax":0,"totalBillingAmount":5250,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":5250,"finalQuoteData":null}	2026-11-27 08:34:26.885	2026-11-27 08:34:26.885	2
3	3	DRAFT	5250	\N	0	0	0	\N	0	0	0	0	0	2026-11-27 09:26:20.031	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":5000,"freightAmount":5000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":250,"additionalCharges":[],"additionalChargesTax":0,"totalBillingAmount":5250,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":5250,"finalQuoteData":null}	2026-11-27 09:26:20.033	2026-11-27 09:26:20.033	3
60	\N	DRAFT	0	\N	0	0	0	\N	0	0	5	0	0	\N	\N	\N	2026-11-27 10:08:55.224	2026-11-27 10:08:55.224	\N
117	\N	DRAFT	0	\N	0	0	0	\N	0	0	5	0	0	\N	\N	\N	2026-11-27 12:39:40.51	2026-11-27 12:39:40.51	\N
174	\N	DRAFT	0	\N	0	0	0	\N	0	0	5	0	0	\N	\N	\N	2026-11-27 12:40:41.042	2026-11-27 12:40:41.042	\N
175	85	DRAFT	16000	\N	0	0	0	\N	0	0	0	0	0	2026-11-27 12:44:56.845	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":15000,"freightAmount":15000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":750,"additionalCharges":[{"name":"Toll","rate":500,"quantity":1,"total":500}],"additionalChargesTax":0,"totalBillingAmount":16250,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":"Advance paid","finalPrice":16000,"finalQuoteData":{"enabled":true,"finalAmount":16000,"ratePerKm":null,"freightCharges":15000,"gstType":"FORWARD_CHARGE","additionalCharges":500,"discount":null,"gstPercentage":5,"gstAmount":750,"remarks":"Agreed price"}}	2026-11-27 12:44:56.846	2026-11-27 12:44:56.846	127
176	86	DRAFT	5500	\N	0	0	0	\N	0	0	0	0	0	2026-11-27 12:46:27.105	1	{"rateType":"per_km","rateAsPer":"per_km","rate":50,"freightAmount":5000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":250,"additionalCharges":[{"name":"Loading","rate":200,"quantity":1,"total":200}],"additionalChargesTax":0,"totalBillingAmount":5450,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":5500,"finalQuoteData":{"enabled":true,"finalAmount":5500,"ratePerKm":50,"freightCharges":5000,"gstType":"FORWARD_CHARGE","additionalCharges":200,"discount":null,"gstPercentage":5,"gstAmount":250,"remarks":null}}	2026-11-27 12:46:27.106	2026-11-27 12:46:27.106	128
177	87	DRAFT	8500	\N	0	0	0	\N	0	0	0	0	0	2026-11-27 12:47:02.124	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":8000,"freightAmount":8000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":400,"additionalCharges":[],"additionalChargesTax":0,"totalBillingAmount":8400,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":8500,"finalQuoteData":{"enabled":true,"finalAmount":8500,"ratePerKm":null,"freightCharges":8000,"gstType":"FORWARD_CHARGE","additionalCharges":null,"discount":null,"gstPercentage":5,"gstAmount":400,"remarks":null}}	2026-11-27 12:47:02.125	2026-11-27 12:47:02.125	129
178	88	DRAFT	11000	\N	0	0	0	\N	0	0	0	0	0	2026-11-27 12:50:11.074	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":10000,"freightAmount":10000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":500,"additionalCharges":[],"additionalChargesTax":0,"totalBillingAmount":10500,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":11000,"finalQuoteData":{"enabled":true,"finalAmount":11000,"ratePerKm":null,"freightCharges":10000,"gstType":"FORWARD_CHARGE","additionalCharges":null,"discount":null,"gstPercentage":5,"gstAmount":500,"remarks":null}}	2026-11-27 12:50:11.075	2026-11-27 12:50:11.075	130
179	89	DRAFT	5500	\N	0	0	0	\N	0	0	0	0	0	2026-11-27 12:51:17.619	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":5000,"freightAmount":5000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":250,"additionalCharges":[],"additionalChargesTax":0,"totalBillingAmount":5250,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":5500,"finalQuoteData":{"enabled":true,"finalAmount":5500,"ratePerKm":null,"freightCharges":5000,"gstType":"FORWARD_CHARGE","additionalCharges":null,"discount":null,"gstPercentage":5,"gstAmount":250,"remarks":null}}	2026-11-27 12:51:17.62	2026-11-27 12:51:17.62	131
180	90	DRAFT	3500	\N	0	0	0	\N	0	0	0	0	0	2026-11-27 12:54:22.756	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":3000,"freightAmount":3000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":150,"additionalCharges":[],"additionalChargesTax":0,"totalBillingAmount":3150,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":3500,"finalQuoteData":{"enabled":true,"finalAmount":3500,"ratePerKm":null,"freightCharges":3000,"gstType":"FORWARD_CHARGE","additionalCharges":null,"discount":null,"gstPercentage":5,"gstAmount":150,"remarks":null}}	2026-11-27 12:54:22.758	2026-11-27 12:54:22.758	132
181	91	DRAFT	5500	\N	0	0	0	\N	0	0	0	0	0	2026-11-27 13:06:22.694	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":5000,"freightAmount":5000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":250,"additionalCharges":[{"name":"Loading","rate":200,"quantity":1,"total":200}],"additionalChargesTax":0,"totalBillingAmount":5450,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":5500,"finalQuoteData":{"enabled":true,"finalAmount":5500,"ratePerKm":null,"freightCharges":5000,"gstType":"FORWARD_CHARGE","additionalCharges":200,"discount":null,"gstPercentage":5,"gstAmount":250,"remarks":"Agreed price"}}	2026-11-27 13:06:22.695	2026-11-27 13:06:22.695	133
182	92	DRAFT	8500	\N	0	0	0	\N	0	0	0	0	0	2026-11-27 13:09:36.49	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":8000,"freightAmount":8000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":400,"additionalCharges":[],"additionalChargesTax":0,"totalBillingAmount":8400,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":8500,"finalQuoteData":{"enabled":true,"finalAmount":8500,"ratePerKm":null,"freightCharges":8000,"gstType":"FORWARD_CHARGE","additionalCharges":null,"discount":null,"gstPercentage":5,"gstAmount":400,"remarks":"Fixed price"}}	2026-11-27 13:09:36.491	2026-11-27 13:09:36.491	134
183	93	DRAFT	11000	\N	0	0	0	\N	0	0	0	0	0	2026-11-27 13:10:08.755	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":10000,"freightAmount":10000,"gstType":"EXEMPT","gstPercentage":0,"gstAmount":0,"additionalCharges":[{"name":"Loading","rate":500,"quantity":1,"total":500},{"name":"Unloading","rate":300,"quantity":1,"total":300}],"additionalChargesTax":0,"totalBillingAmount":10800,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":11000,"finalQuoteData":{"enabled":true,"finalAmount":11000,"ratePerKm":null,"freightCharges":10000,"gstType":"EXEMPT","additionalCharges":800,"discount":null,"gstPercentage":null,"gstAmount":null,"remarks":"GST exempt"}}	2026-11-27 13:10:08.756	2026-11-27 13:10:08.756	135
184	94	DRAFT	16000	\N	0	0	0	\N	0	0	0	0	0	2026-11-27 13:10:33.633	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":15000,"freightAmount":15000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":750,"additionalCharges":[{"name":"Toll","rate":1000,"quantity":1,"total":1000}],"additionalChargesTax":0,"totalBillingAmount":16750,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":16000,"finalQuoteData":{"enabled":true,"finalAmount":16000,"ratePerKm":null,"freightCharges":15000,"gstType":"FORWARD_CHARGE","additionalCharges":1000,"discount":750,"gstPercentage":5,"gstAmount":750,"remarks":"Volume discount"}}	2026-11-27 13:10:33.634	2026-11-27 13:10:33.634	136
243	122	DRAFT	8500	\N	0	0	0	\N	0	0	0	0	0	2026-11-28 12:24:54.413	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":8000,"freightAmount":8000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":400,"additionalCharges":[],"additionalChargesTax":0,"totalBillingAmount":8400,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":8500,"finalQuoteData":{"enabled":true,"finalAmount":8500,"ratePerKm":null,"freightCharges":8000,"gstType":"FORWARD_CHARGE","additionalCharges":null,"discount":null,"gstPercentage":5,"gstAmount":400,"remarks":"Fixed price"}}	2026-11-28 12:24:54.414	2026-11-28 12:24:54.414	178
248	126	DRAFT	20000	\N	0	0	0	\N	0	0	0	0	0	2026-11-28 13:18:19.308	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":18000,"freightAmount":18000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":900,"additionalCharges":[{"name":"Loading","rate":300,"quantity":1,"total":300},{"name":"Toll","rate":1200,"quantity":1,"total":1200}],"additionalChargesTax":0,"totalBillingAmount":20400,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":20000,"finalQuoteData":{"enabled":true,"finalAmount":20000,"ratePerKm":null,"freightCharges":18000,"gstType":"FORWARD_CHARGE","additionalCharges":1500,"discount":400,"gstPercentage":5,"gstAmount":900,"remarks":"Volume discount"}}	2026-11-28 13:18:19.31	2026-11-28 13:18:19.31	182
252	130	DRAFT	21000	\N	0	0	0	\N	0	0	0	0	0	2026-11-28 14:32:53.35	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":20000,"freightAmount":20000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":1000,"additionalCharges":[{"name":"Loading","rate":500,"quantity":1,"total":500}],"additionalChargesTax":0,"totalBillingAmount":21500,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":21000,"finalQuoteData":{"enabled":true,"finalAmount":21000,"ratePerKm":null,"freightCharges":20000,"gstType":"FORWARD_CHARGE","additionalCharges":500,"discount":null,"gstPercentage":5,"gstAmount":1000,"remarks":"Agreed price"}}	2026-11-28 14:32:53.351	2026-11-28 14:32:53.351	186
244	123	DRAFT	22000	\N	0	0	0	\N	0	0	0	0	0	2026-11-28 12:27:27.333	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":20000,"freightAmount":20000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":1000,"additionalCharges":[{"name":"Loading","rate":500,"quantity":1,"total":500},{"name":"Toll","rate":800,"quantity":1,"total":800}],"additionalChargesTax":0,"totalBillingAmount":22300,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":22000,"finalQuoteData":{"enabled":true,"finalAmount":22000,"ratePerKm":null,"freightCharges":20000,"gstType":"FORWARD_CHARGE","additionalCharges":1300,"discount":300,"gstPercentage":5,"gstAmount":1000,"remarks":"Bulk order discount"}}	2026-11-28 12:27:27.334	2026-11-28 12:27:27.334	179
249	127	DRAFT	5500	\N	0	0	0	\N	0	0	0	0	0	2026-11-28 13:19:13.537	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":5000,"freightAmount":5000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":250,"additionalCharges":[],"additionalChargesTax":0,"totalBillingAmount":5250,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":5500,"finalQuoteData":{"enabled":true,"finalAmount":5500,"ratePerKm":null,"freightCharges":5000,"gstType":"FORWARD_CHARGE","additionalCharges":null,"discount":null,"gstPercentage":5,"gstAmount":250,"remarks":"Fixed price"}}	2026-11-28 13:19:13.538	2026-11-28 13:19:13.538	183
245	124	DRAFT	22000	\N	0	0	0	\N	0	0	0	0	0	2026-11-28 12:35:14.161	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":20000,"freightAmount":20000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":1000,"additionalCharges":[{"name":"Loading","rate":500,"quantity":1,"total":500},{"name":"Toll","rate":800,"quantity":1,"total":800}],"additionalChargesTax":0,"totalBillingAmount":22300,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":22000,"finalQuoteData":{"enabled":true,"finalAmount":22000,"ratePerKm":null,"freightCharges":20000,"gstType":"FORWARD_CHARGE","additionalCharges":1300,"discount":300,"gstPercentage":5,"gstAmount":1000,"remarks":"Bulk order discount"}}	2026-11-28 12:35:14.161	2026-11-28 12:35:14.161	180
250	128	DRAFT	5775	\N	0	0	0	\N	0	0	0	0	0	2026-11-28 14:06:28.109	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":5000,"freightAmount":5500,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":275,"additionalCharges":[],"additionalChargesTax":0,"totalBillingAmount":5775,"paymentTerms":null,"paymentRemarks":null,"finalPrice":5775,"finalQuoteData":null}	2026-11-28 14:06:28.11	2026-11-28 14:06:28.11	184
246	125	DRAFT	53025	\N	0	0	0	\N	0	0	0	0	0	2026-11-28 13:08:09.992	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":50000,"freightAmount":50500,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":2525,"additionalCharges":[],"additionalChargesTax":0,"totalBillingAmount":53025,"paymentTerms":null,"paymentRemarks":null,"finalPrice":53025,"finalQuoteData":null}	2026-11-28 13:08:09.994	2026-11-28 13:08:09.994	181
251	129	DRAFT	21000	\N	0	0	0	\N	0	0	0	0	0	2026-11-28 14:18:40.034	1	{"rateType":"per_trip","rateAsPer":"per_trip","rate":20000,"freightAmount":20000,"gstType":"FORWARD_CHARGE","gstPercentage":5,"gstAmount":1000,"additionalCharges":[{"name":"Loading","rate":500,"quantity":1,"total":500}],"additionalChargesTax":0,"totalBillingAmount":21500,"paymentTerms":"FULL_PAYMENT_IN_ADVANCE","paymentRemarks":null,"finalPrice":21000,"finalQuoteData":{"enabled":true,"finalAmount":21000,"ratePerKm":null,"freightCharges":20000,"gstType":"FORWARD_CHARGE","additionalCharges":500,"discount":null,"gstPercentage":5,"gstAmount":1000,"remarks":"Agreed price"}}	2026-11-28 14:18:40.035	2026-11-28 14:18:40.035	185
241	\N	DRAFT	0	\N	0	0	0	\N	0	0	5	0	0	\N	\N	\N	2026-11-27 13:12:11.698	2026-11-27 13:12:11.698	\N
\.


--
-- Data for Name: trip_incidents; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.trip_incidents (incident_id, trip_id, incident_type, description, location, vehicle_can_continue, expected_repair_at, photos, resolution, resolution_remarks, resolved_at, reported_at, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: trip_insurances; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.trip_insurances (insurance_id, trip_id, insured, insurance_company, policy_number, sum_insured, goods_value, claim_contact, valid_from, valid_to, document_id, status, remarks, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: trip_payments; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.trip_payments (payment_id, trip_id, amount, payment_type, payment_category, payment_date, payment_method, reference, notes, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: trip_settlements; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.trip_settlements (settlement_id, trip_financial_id, booking_id, driver_settlement_amount, driver_settlement_status, driver_settlement_paid_at, driver_settlement_payment_method, driver_settlement_reference, driver_settlement_notes, owner_settlement_amount, owner_settlement_status, owner_settlement_paid_at, owner_settlement_payment_method, owner_settlement_reference, owner_settlement_notes, created_at, updated_at, trip_id) FROM stdin;
\.


--
-- Data for Name: trip_timeline; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.trip_timeline (timeline_id, trip_id, event_type, description, reference_type, reference_id, metadata, created_by, created_at) FROM stdin;
1	1	TRIP_CREATED	Operational trip created for manual order BTB-2026-00001	trip	1	"{\\"trip_number\\":\\"BTBT-2026-00001\\",\\"booking_id\\":1,\\"booking_number\\":\\"BTB-2026-00001\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Test Admin\\"}"	1	2026-11-27 08:29:18.631
2	1	ORDER_CONFIRMED	Manual order confirmed	booking	1	"{\\"order_number\\":\\"BTB-2026-00001\\",\\"client\\":null,\\"pickup\\":\\"Patna, Patna\\",\\"drop\\":\\"Gaya, Gaya\\",\\"goods\\":\\"Test Goods\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-28\\",\\"freight\\":5250,\\"created_by\\":\\"Test Admin\\"}"	1	2026-11-27 08:29:18.635
3	2	TRIP_CREATED	Operational trip created for manual order BTB-2026-00002	trip	2	"{\\"trip_number\\":\\"BTBT-2026-00002\\",\\"booking_id\\":2,\\"booking_number\\":\\"BTB-2026-00002\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Test Admin\\"}"	1	2026-11-27 08:34:26.896
4	2	ORDER_CONFIRMED	Manual order confirmed	booking	2	"{\\"order_number\\":\\"BTB-2026-00002\\",\\"client\\":null,\\"pickup\\":\\"Patna, Patna\\",\\"drop\\":\\"Gaya, Gaya\\",\\"goods\\":\\"Test Goods\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-28\\",\\"freight\\":5250,\\"created_by\\":\\"Test Admin\\"}"	1	2026-11-27 08:34:26.898
5	3	TRIP_CREATED	Operational trip created for manual order BTB-2026-00003	trip	3	"{\\"trip_number\\":\\"BTBT-2026-00003\\",\\"booking_id\\":3,\\"booking_number\\":\\"BTB-2026-00003\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Test Admin\\"}"	1	2026-11-27 09:26:20.046
6	3	ORDER_CONFIRMED	Manual order confirmed	booking	3	"{\\"order_number\\":\\"BTB-2026-00003\\",\\"client\\":null,\\"pickup\\":\\"Patna, Patna\\",\\"drop\\":\\"Gaya, Gaya\\",\\"goods\\":\\"Test Goods\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-28\\",\\"freight\\":5250,\\"created_by\\":\\"Test Admin\\"}"	1	2026-11-27 09:26:20.048
10	33	trip_created	Trip BTBT-2026-00033 provisioned for booking 19	trip	33	{"booking_id":19,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 10:08:16.318
11	34	trip_created	Trip BTBT-2026-00034 provisioned for booking 20	trip	34	{"booking_id":20,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 10:08:16.628
12	35	trip_created	Trip BTBT-2026-00035 provisioned for booking 21	trip	35	{"booking_id":21,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 10:08:16.913
13	36	trip_created	Trip BTBT-2026-00036 provisioned for booking 22	trip	36	{"booking_id":22,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 10:08:17.108
14	37	trip_created	Trip BTBT-2026-00037 provisioned for booking 23	trip	37	{"booking_id":23,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 10:08:17.108
15	38	trip_created	Trip BTBT-2026-00038 provisioned for booking 24	trip	38	{"booking_id":24,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 10:08:17.118
16	39	trip_created	Trip BTBT-2026-00039 provisioned for booking 25	trip	39	{"booking_id":25,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 10:08:17.273
17	40	trip_created	Trip BTBT-2026-00040 provisioned for booking 26	trip	40	{"booking_id":26,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 10:08:17.463
18	41	trip_created	Trip BTBT-2026-00041 provisioned for booking 27	trip	41	{"booking_id":27,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 10:08:17.522
19	43	trip_created	Trip BTBT-2026-00043 provisioned for booking 29	trip	43	{"booking_id":29,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 10:08:17.732
20	42	trip_created	Trip BTBT-2026-00042 provisioned for booking 28	trip	42	{"booking_id":28,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 10:08:17.732
21	44	trip_created	Trip BTBT-2026-00044 provisioned for booking 30	trip	44	{"booking_id":30,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 10:08:17.992
25	74	trip_created	Trip BTBT-2026-00074 provisioned for booking 46	trip	74	{"booking_id":46,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:39:01.21
26	75	trip_created	Trip BTBT-2026-00075 provisioned for booking 47	trip	75	{"booking_id":47,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:39:01.345
27	76	trip_created	Trip BTBT-2026-00076 provisioned for booking 48	trip	76	{"booking_id":48,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:39:01.504
28	77	trip_created	Trip BTBT-2026-00077 provisioned for booking 49	trip	77	{"booking_id":49,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:39:01.657
29	78	trip_created	Trip BTBT-2026-00078 provisioned for booking 50	trip	78	{"booking_id":50,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:39:01.949
30	79	trip_created	Trip BTBT-2026-00079 provisioned for booking 51	trip	79	{"booking_id":51,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:39:02.068
31	80	trip_created	Trip BTBT-2026-00080 provisioned for booking 52	trip	80	{"booking_id":52,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:39:02.214
32	81	trip_created	Trip BTBT-2026-00081 provisioned for booking 53	trip	81	{"booking_id":53,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:39:02.258
33	82	trip_created	Trip BTBT-2026-00082 provisioned for booking 54	trip	82	{"booking_id":54,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:39:02.338
34	83	trip_created	Trip BTBT-2026-00083 provisioned for booking 56	trip	83	{"booking_id":56,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:39:02.451
35	84	trip_created	Trip BTBT-2026-00084 provisioned for booking 55	trip	84	{"booking_id":55,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:39:02.452
36	85	trip_created	Trip BTBT-2026-00085 provisioned for booking 57	trip	85	{"booking_id":57,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:39:02.622
40	115	trip_created	Trip BTBT-2026-00115 provisioned for booking 73	trip	115	{"booking_id":73,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:40:01.757
41	116	trip_created	Trip BTBT-2026-00116 provisioned for booking 74	trip	116	{"booking_id":74,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:40:01.891
42	117	trip_created	Trip BTBT-2026-00117 provisioned for booking 75	trip	117	{"booking_id":75,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:40:02.064
43	118	trip_created	Trip BTBT-2026-00118 provisioned for booking 76	trip	118	{"booking_id":76,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:40:02.185
44	119	trip_created	Trip BTBT-2026-00119 provisioned for booking 77	trip	119	{"booking_id":77,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:40:02.319
45	120	trip_created	Trip BTBT-2026-00120 provisioned for booking 78	trip	120	{"booking_id":78,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:40:02.422
46	121	trip_created	Trip BTBT-2026-00121 provisioned for booking 79	trip	121	{"booking_id":79,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:40:02.548
47	122	trip_created	Trip BTBT-2026-00122 provisioned for booking 80	trip	122	{"booking_id":80,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:40:02.564
48	123	trip_created	Trip BTBT-2026-00123 provisioned for booking 81	trip	123	{"booking_id":81,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:40:02.663
49	124	trip_created	Trip BTBT-2026-00124 provisioned for booking 82	trip	124	{"booking_id":82,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:40:02.765
50	125	trip_created	Trip BTBT-2026-00125 provisioned for booking 83	trip	125	{"booking_id":83,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:40:02.777
51	126	trip_created	Trip BTBT-2026-00126 provisioned for booking 84	trip	126	{"booking_id":84,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 12:40:02.927
52	127	TRIP_CREATED	Operational trip created for manual order BTB-2026-00085	trip	127	"{\\"trip_number\\":\\"BTBT-2026-00127\\",\\"booking_id\\":85,\\"booking_number\\":\\"BTB-2026-00085\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 12:44:56.857
53	127	ORDER_CONFIRMED	Manual order confirmed	booking	85	"{\\"order_number\\":\\"BTB-2026-00085\\",\\"client\\":\\"Test Individual\\",\\"pickup\\":\\"Begusarai Depot, Begusarai\\",\\"drop\\":\\"Khagaria Market, Khagaria\\",\\"goods\\":\\"Pipes\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-28\\",\\"freight\\":16000,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 12:44:56.859
54	128	TRIP_CREATED	Operational trip created for manual order BTB-2026-00086	trip	128	"{\\"trip_number\\":\\"BTBT-2026-00128\\",\\"booking_id\\":86,\\"booking_number\\":\\"BTB-2026-00086\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 12:46:27.121
55	128	ORDER_CONFIRMED	Manual order confirmed	booking	86	"{\\"order_number\\":\\"BTB-2026-00086\\",\\"client\\":\\"Test Individual\\",\\"pickup\\":\\"Patna, Patna\\",\\"drop\\":\\"Gaya, Gaya\\",\\"goods\\":\\"Cement\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-29\\",\\"freight\\":5500,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 12:46:27.123
56	129	TRIP_CREATED	Operational trip created for manual order BTB-2026-00087	trip	129	"{\\"trip_number\\":\\"BTBT-2026-00129\\",\\"booking_id\\":87,\\"booking_number\\":\\"BTB-2026-00087\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 12:47:02.134
57	129	ORDER_CONFIRMED	Manual order confirmed	booking	87	"{\\"order_number\\":\\"BTB-2026-00087\\",\\"client\\":null,\\"pickup\\":\\"Muzaffarpur, Muzaffarpur\\",\\"drop\\":\\"Darbhanga, Darbhanga\\",\\"goods\\":\\"Furniture\\",\\"vehicle_required\\":\\"Pickup Truck\\",\\"trip_date\\":\\"2026-11-30\\",\\"freight\\":8500,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 12:47:02.135
58	130	TRIP_CREATED	Operational trip created for manual order BTB-2026-00088	trip	130	"{\\"trip_number\\":\\"BTBT-2026-00130\\",\\"booking_id\\":88,\\"booking_number\\":\\"BTB-2026-00088\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 12:50:11.09
59	130	ORDER_CONFIRMED	Manual order confirmed	booking	88	"{\\"order_number\\":\\"BTB-2026-00088\\",\\"client\\":null,\\"pickup\\":\\"Begusarai, Begusarai\\",\\"drop\\":\\"Patna, Patna\\",\\"goods\\":\\"Goods\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-28\\",\\"freight\\":11000,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 12:50:11.091
60	131	TRIP_CREATED	Operational trip created for manual order BTB-2026-00089	trip	131	"{\\"trip_number\\":\\"BTBT-2026-00131\\",\\"booking_id\\":89,\\"booking_number\\":\\"BTB-2026-00089\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 12:51:17.63
61	131	ORDER_CONFIRMED	Manual order confirmed	booking	89	"{\\"order_number\\":\\"BTB-2026-00089\\",\\"client\\":null,\\"pickup\\":\\"Test, Test\\",\\"drop\\":\\"Test2, Test2\\",\\"goods\\":\\"Test\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-28\\",\\"freight\\":5500,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 12:51:17.631
62	132	TRIP_CREATED	Operational trip created for manual order BTB-2026-00090	trip	132	"{\\"trip_number\\":\\"BTBT-2026-00132\\",\\"booking_id\\":90,\\"booking_number\\":\\"BTB-2026-00090\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 12:54:22.771
63	132	ORDER_CONFIRMED	Manual order confirmed	booking	90	"{\\"order_number\\":\\"BTB-2026-00090\\",\\"client\\":null,\\"pickup\\":\\"Begusarai, Begusarai\\",\\"drop\\":\\"Patna, Patna\\",\\"goods\\":\\"Electronics\\",\\"vehicle_required\\":\\"Pickup Truck\\",\\"trip_date\\":\\"2026-11-28\\",\\"freight\\":3500,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 12:54:22.772
64	133	TRIP_CREATED	Operational trip created for manual order BTB-2026-00091	trip	133	"{\\"trip_number\\":\\"BTBT-2026-00133\\",\\"booking_id\\":91,\\"booking_number\\":\\"BTB-2026-00091\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 13:06:22.72
65	133	ORDER_CONFIRMED	Manual order confirmed	booking	91	"{\\"order_number\\":\\"BTB-2026-00091\\",\\"client\\":\\"Test Individual\\",\\"pickup\\":\\"Begusarai, Begusarai\\",\\"drop\\":\\"Patna, Patna\\",\\"goods\\":\\"Electronics\\",\\"vehicle_required\\":\\"Pickup Truck\\",\\"trip_date\\":\\"2026-11-28\\",\\"freight\\":5500,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 13:06:22.722
66	134	TRIP_CREATED	Operational trip created for manual order BTB-2026-00092	trip	134	"{\\"trip_number\\":\\"BTBT-2026-00134\\",\\"booking_id\\":92,\\"booking_number\\":\\"BTB-2026-00092\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 13:09:36.516
67	134	ORDER_CONFIRMED	Manual order confirmed	booking	92	"{\\"order_number\\":\\"BTB-2026-00092\\",\\"client\\":null,\\"pickup\\":\\"Muzaffarpur, Muzaffarpur\\",\\"drop\\":\\"Darbhanga, Darbhanga\\",\\"goods\\":\\"Furniture\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-28\\",\\"freight\\":8500,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 13:09:36.519
68	135	TRIP_CREATED	Operational trip created for manual order BTB-2026-00093	trip	135	"{\\"trip_number\\":\\"BTBT-2026-00135\\",\\"booking_id\\":93,\\"booking_number\\":\\"BTB-2026-00093\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 13:10:08.765
69	135	ORDER_CONFIRMED	Manual order confirmed	booking	93	"{\\"order_number\\":\\"BTB-2026-00093\\",\\"client\\":\\"Test Individual\\",\\"pickup\\":\\"Patna, Patna\\",\\"drop\\":\\"Gaya, Gaya\\",\\"goods\\":\\"Cement\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-28\\",\\"freight\\":11000,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 13:10:08.766
70	136	TRIP_CREATED	Operational trip created for manual order BTB-2026-00094	trip	136	"{\\"trip_number\\":\\"BTBT-2026-00136\\",\\"booking_id\\":94,\\"booking_number\\":\\"BTB-2026-00094\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 13:10:33.642
71	136	ORDER_CONFIRMED	Manual order confirmed	booking	94	"{\\"order_number\\":\\"BTB-2026-00094\\",\\"client\\":\\"ABC Corp\\",\\"pickup\\":\\"Bhagalpur, Bhagalpur\\",\\"drop\\":\\"Munger, Munger\\",\\"goods\\":\\"Steel\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-28\\",\\"freight\\":16000,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-27 13:10:33.643
75	166	trip_created	Trip BTBT-2026-00166 provisioned for booking 110	trip	166	{"booking_id":110,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 13:11:32.306
76	167	trip_created	Trip BTBT-2026-00167 provisioned for booking 111	trip	167	{"booking_id":111,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 13:11:32.455
77	168	trip_created	Trip BTBT-2026-00168 provisioned for booking 112	trip	168	{"booking_id":112,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 13:11:32.63
78	169	trip_created	Trip BTBT-2026-00169 provisioned for booking 113	trip	169	{"booking_id":113,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 13:11:32.785
79	170	trip_created	Trip BTBT-2026-00170 provisioned for booking 114	trip	170	{"booking_id":114,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 13:11:33.069
80	171	trip_created	Trip BTBT-2026-00171 provisioned for booking 115	trip	171	{"booking_id":115,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 13:11:33.195
81	172	trip_created	Trip BTBT-2026-00172 provisioned for booking 116	trip	172	{"booking_id":116,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 13:11:33.253
82	173	trip_created	Trip BTBT-2026-00173 provisioned for booking 117	trip	173	{"booking_id":117,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 13:11:33.32
83	174	trip_created	Trip BTBT-2026-00174 provisioned for booking 119	trip	174	{"booking_id":119,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 13:11:33.454
84	175	trip_created	Trip BTBT-2026-00175 provisioned for booking 118	trip	175	{"booking_id":118,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 13:11:33.454
85	176	trip_created	Trip BTBT-2026-00176 provisioned for booking 120	trip	176	{"booking_id":120,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 13:11:33.56
86	177	trip_created	Trip BTBT-2026-00177 provisioned for booking 121	trip	177	{"booking_id":121,"source_type":"ONLINE_BOOKING","status":"PENDING","actor_id":null}	\N	2026-11-27 13:11:33.656
87	178	TRIP_CREATED	Operational trip created for manual order BTB-2026-00122	trip	178	"{\\"trip_number\\":\\"BTBT-2026-00178\\",\\"booking_id\\":122,\\"booking_number\\":\\"BTB-2026-00122\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 12:24:54.428
88	178	ORDER_CONFIRMED	Manual order confirmed	booking	122	"{\\"order_number\\":\\"BTB-2026-00122\\",\\"client\\":null,\\"pickup\\":\\"Muzaffarpur, Muzaffarpur\\",\\"drop\\":\\"Darbhanga, Darbhanga\\",\\"goods\\":\\"Furniture\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-29\\",\\"freight\\":8500,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 12:24:54.43
89	179	TRIP_CREATED	Operational trip created for manual order BTB-2026-00123	trip	179	"{\\"trip_number\\":\\"BTBT-2026-00179\\",\\"booking_id\\":123,\\"booking_number\\":\\"BTB-2026-00123\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 12:27:27.345
90	179	ORDER_CONFIRMED	Manual order confirmed	booking	123	"{\\"order_number\\":\\"BTB-2026-00123\\",\\"client\\":\\"XYZ Ltd\\",\\"pickup\\":\\"Bhagalpur, Bhagalpur\\",\\"drop\\":\\"Munger, Munger\\",\\"goods\\":\\"Cement\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-29\\",\\"freight\\":22000,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 12:27:27.346
91	180	TRIP_CREATED	Operational trip created for manual order BTB-2026-00124	trip	180	"{\\"trip_number\\":\\"BTBT-2026-00180\\",\\"booking_id\\":124,\\"booking_number\\":\\"BTB-2026-00124\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 12:35:14.176
92	180	ORDER_CONFIRMED	Manual order confirmed	booking	124	"{\\"order_number\\":\\"BTB-2026-00124\\",\\"client\\":\\"Fresh Customer\\",\\"pickup\\":\\"Bhagalpur, Bhagalpur\\",\\"drop\\":\\"Munger, Munger\\",\\"goods\\":\\"Cement\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-29\\",\\"freight\\":22000,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 12:35:14.177
93	181	TRIP_CREATED	Operational trip created for manual order BTB-2026-00125	trip	181	"{\\"trip_number\\":\\"BTBT-2026-00181\\",\\"booking_id\\":125,\\"booking_number\\":\\"BTB-2026-00125\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 13:08:10.009
94	181	ORDER_CONFIRMED	Manual order confirmed	booking	125	"{\\"order_number\\":\\"BTB-2026-00125\\",\\"client\\":\\"Rahul treasury\\",\\"pickup\\":\\"patna, Patna\\",\\"drop\\":\\"begusari, Bihar\\",\\"goods\\":\\"goods\\",\\"vehicle_required\\":\\"tata-ace\\",\\"trip_date\\":\\"2026-11-29\\",\\"freight\\":53025,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 13:08:10.011
95	182	TRIP_CREATED	Operational trip created for manual order BTB-2026-00126	trip	182	"{\\"trip_number\\":\\"BTBT-2026-00182\\",\\"booking_id\\":126,\\"booking_number\\":\\"BTB-2026-00126\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 13:18:19.32
96	182	ORDER_CONFIRMED	Manual order confirmed	booking	126	"{\\"order_number\\":\\"BTB-2026-00126\\",\\"client\\":\\"Integration Test Corp\\",\\"pickup\\":\\"Patna, Patna\\",\\"drop\\":\\"Begusarai, Begusarai\\",\\"goods\\":\\"Electronics\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-29\\",\\"freight\\":20000,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 13:18:19.322
97	183	TRIP_CREATED	Operational trip created for manual order BTB-2026-00127	trip	183	"{\\"trip_number\\":\\"BTBT-2026-00183\\",\\"booking_id\\":127,\\"booking_number\\":\\"BTB-2026-00127\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 13:19:13.548
98	183	ORDER_CONFIRMED	Manual order confirmed	booking	127	"{\\"order_number\\":\\"BTB-2026-00127\\",\\"client\\":null,\\"pickup\\":\\"Muzaffarpur, Muzaffarpur\\",\\"drop\\":\\"Darbhanga, Darbhanga\\",\\"goods\\":\\"Furniture\\",\\"vehicle_required\\":\\"Pickup Truck\\",\\"trip_date\\":\\"2026-11-29\\",\\"freight\\":5500,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 13:19:13.55
99	184	TRIP_CREATED	Operational trip created for manual order BTB-2026-00128	trip	184	"{\\"trip_number\\":\\"BTBT-2026-00184\\",\\"booking_id\\":128,\\"booking_number\\":\\"BTB-2026-00128\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 14:06:28.125
100	184	ORDER_CONFIRMED	Manual order confirmed	booking	128	"{\\"order_number\\":\\"BTB-2026-00128\\",\\"client\\":\\"Rahul treasury\\",\\"pickup\\":\\"PATNA, Patna\\",\\"drop\\":\\"CHANDIGHARD, Bihar\\",\\"goods\\":\\"GOODS\\",\\"vehicle_required\\":\\"tata-ace\\",\\"trip_date\\":\\"2026-11-29\\",\\"freight\\":5775,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 14:06:28.127
101	185	TRIP_CREATED	Operational trip created for manual order BTB-2026-00129	trip	185	"{\\"trip_number\\":\\"BTBT-2026-00185\\",\\"booking_id\\":129,\\"booking_number\\":\\"BTB-2026-00129\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 14:18:40.05
102	185	ORDER_CONFIRMED	Manual order confirmed	booking	129	"{\\"order_number\\":\\"BTB-2026-00129\\",\\"client\\":\\"Final Integration Test\\",\\"pickup\\":\\"Patna, Patna\\",\\"drop\\":\\"Begusarai, Begusarai\\",\\"goods\\":\\"Steel\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-29\\",\\"freight\\":21000,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 14:18:40.052
103	186	TRIP_CREATED	Operational trip created for manual order BTB-2026-00130	trip	186	"{\\"trip_number\\":\\"BTBT-2026-00186\\",\\"booking_id\\":130,\\"booking_number\\":\\"BTB-2026-00130\\",\\"source_type\\":\\"MANUAL\\",\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 14:32:53.362
104	186	ORDER_CONFIRMED	Manual order confirmed	booking	130	"{\\"order_number\\":\\"BTB-2026-00130\\",\\"client\\":\\"Idempotency Test\\",\\"pickup\\":\\"Patna, Patna\\",\\"drop\\":\\"Begusarai, Begusarai\\",\\"goods\\":\\"Steel\\",\\"vehicle_required\\":\\"Truck\\",\\"trip_date\\":\\"2026-11-29\\",\\"freight\\":21000,\\"created_by\\":\\"Administrator\\"}"	1	2026-11-28 14:32:53.364
\.


--
-- Data for Name: trip_vehicle_changes; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.trip_vehicle_changes (change_id, trip_id, sequence, old_vehicle_id, old_vehicle_number, new_vehicle_id, new_vehicle_number, old_driver_id, old_driver_name, new_driver_id, new_driver_name, reason, remarks, location, occurred_at, proof_document_id, incident_id, created_by, created_at) FROM stdin;
\.


--
-- Data for Name: trips; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.trips (trip_id, trip_number, booking_id, user_id, transport_owner_id, vehicle_id, driver_id, pickup_location, pickup_city, drop_location, drop_city, distance_km, expected_delivery_date, trip_delivered_date, freight_amount, driver_payment, owner_payment, notes, status, trip_date, created_at, updated_at, completed_at, cancelled_at, client_id, source_type, sent_to_loading_at, arrived_at_loading_at, loading_started_at, loading_completed_at, loading_remarks, loaded_by, dispatched_at, actual_quantity, actual_quantity_unit, actual_weight_kg, documents_required, current_latitude, current_longitude, location_updated_at, location_source, location_accuracy_m, estimated_arrival_at, eta_calculated_at, distance_remaining_km, arrived_at_destination_at, arrival_remarks, delivered_receiver_name, delivery_remarks, delivered_quantity, delivered_quantity_unit, delivered_weight_kg, enquiry_id, pod_required, insurance_required, value_of_goods, billing_to, business_model, rate_basis, commission_type, commission_percentage, assignment_start_at, assignment_end_at, commercial_terms) FROM stdin;
1	BTBT-2026-00001	1	1	\N	\N	\N	Patna	Patna	Gaya	Gaya	100	2026-11-29 00:00:00	\N	5250	\N	\N	Manual order created via phone/offline channel.\nTrip type: One Way\nDistance: 100 km\nPOD required: Yes\nParty invoice: yes\nE-way bill: no\nLR/GR: no	PENDING	2026-11-28 00:00:00	2026-11-27 08:29:18.595	2026-11-27 08:29:18.595	\N	\N	1	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": true, "lrGrRequired": "no", "ewayBillRequired": "no", "specialDocuments": null, "partyInvoiceRequired": "yes"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	\N	10000	\N	\N	\N	\N	\N	\N	\N	\N
2	BTBT-2026-00002	2	1	\N	\N	\N	Patna	Patna	Gaya	Gaya	100	2026-11-29 00:00:00	\N	5250	\N	\N	Manual order created via phone/offline channel.\nTrip type: One Way\nDistance: 100 km\nPOD required: Yes\nParty invoice: yes\nE-way bill: no\nLR/GR: no	PENDING	2026-11-28 00:00:00	2026-11-27 08:34:26.869	2026-11-27 08:34:26.869	\N	\N	1	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": true, "lrGrRequired": "no", "ewayBillRequired": "no", "specialDocuments": null, "partyInvoiceRequired": "yes"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	\N	10000	\N	\N	\N	\N	\N	\N	\N	\N
3	BTBT-2026-00003	3	1	\N	\N	\N	Patna	Patna	Gaya	Gaya	100	2026-11-29 00:00:00	\N	5250	\N	\N	Manual order created via phone/offline channel.\nTrip type: One Way\nDistance: 100 km\nPOD required: Yes\nParty invoice: yes\nE-way bill: no\nLR/GR: no	PENDING	2026-11-28 00:00:00	2026-11-27 09:26:20.019	2026-11-27 09:26:20.019	\N	\N	1	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": true, "lrGrRequired": "no", "ewayBillRequired": "no", "specialDocuments": null, "partyInvoiceRequired": "yes"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	\N	10000	\N	\N	\N	\N	\N	\N	\N	\N
74	BTBT-2026-00074	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:39:01.194	2026-11-27 12:39:01.194	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
75	BTBT-2026-00075	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:39:01.336	2026-11-27 12:39:01.336	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
76	BTBT-2026-00076	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:39:01.496	2026-11-27 12:39:01.496	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
77	BTBT-2026-00077	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:39:01.649	2026-11-27 12:39:01.649	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
115	BTBT-2026-00115	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:40:01.743	2026-11-27 12:40:01.743	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
116	BTBT-2026-00116	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:40:01.883	2026-11-27 12:40:01.883	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
117	BTBT-2026-00117	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:40:02.056	2026-11-27 12:40:02.056	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
33	BTBT-2026-00033	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 10:08:16.256	2026-11-27 10:08:16.256	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
34	BTBT-2026-00034	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 10:08:16.613	2026-11-27 10:08:16.613	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
35	BTBT-2026-00035	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 10:08:16.891	2026-11-27 10:08:16.891	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
38	BTBT-2026-00038	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 10:08:17.107	2026-11-27 10:08:17.107	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
118	BTBT-2026-00118	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:40:02.176	2026-11-27 12:40:02.176	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
37	BTBT-2026-00037	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 10:08:17.093	2026-11-27 10:08:17.093	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
39	BTBT-2026-00039	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 10:08:17.256	2026-11-27 10:08:17.256	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
41	BTBT-2026-00041	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 10:08:17.508	2026-11-27 10:08:17.508	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
42	BTBT-2026-00042	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 10:08:17.699	2026-11-27 10:08:17.699	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
44	BTBT-2026-00044	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 10:08:17.954	2026-11-27 10:08:17.954	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
36	BTBT-2026-00036	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 10:08:17.094	2026-11-27 10:08:17.094	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
40	BTBT-2026-00040	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 10:08:17.423	2026-11-27 10:08:17.423	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
43	BTBT-2026-00043	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 10:08:17.703	2026-11-27 10:08:17.703	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
78	BTBT-2026-00078	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:39:01.937	2026-11-27 12:39:01.937	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
79	BTBT-2026-00079	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:39:02.056	2026-11-27 12:39:02.056	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
80	BTBT-2026-00080	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:39:02.201	2026-11-27 12:39:02.201	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
82	BTBT-2026-00082	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:39:02.328	2026-11-27 12:39:02.328	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
83	BTBT-2026-00083	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:39:02.443	2026-11-27 12:39:02.443	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
81	BTBT-2026-00081	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:39:02.244	2026-11-27 12:39:02.244	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
84	BTBT-2026-00084	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:39:02.444	2026-11-27 12:39:02.444	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
85	BTBT-2026-00085	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:39:02.609	2026-11-27 12:39:02.609	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
119	BTBT-2026-00119	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:40:02.307	2026-11-27 12:40:02.307	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
120	BTBT-2026-00120	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:40:02.413	2026-11-27 12:40:02.413	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
121	BTBT-2026-00121	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:40:02.538	2026-11-27 12:40:02.538	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
123	BTBT-2026-00123	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:40:02.654	2026-11-27 12:40:02.654	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
125	BTBT-2026-00125	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:40:02.767	2026-11-27 12:40:02.767	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
122	BTBT-2026-00122	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:40:02.55	2026-11-27 12:40:02.55	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
124	BTBT-2026-00124	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:40:02.751	2026-11-27 12:40:02.751	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
126	BTBT-2026-00126	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 12:40:02.916	2026-11-27 12:40:02.916	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
127	BTBT-2026-00127	85	1	\N	\N	\N	Begusarai Depot	Begusarai	Khagaria Market	Khagaria	45	2026-11-29 00:00:00	\N	16250	\N	\N	Manual order created via phone/offline channel.\nTrip type: One Way\nDistance: 45 km\nPOD required: No\nParty invoice: to_be_confirmed\nE-way bill: to_be_confirmed\nLR/GR: to_be_confirmed	PENDING	2026-11-28 00:00:00	2026-11-27 12:44:56.832	2026-11-27 12:44:56.832	\N	\N	1	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": false, "lrGrRequired": "to_be_confirmed", "ewayBillRequired": "to_be_confirmed", "specialDocuments": null, "partyInvoiceRequired": "to_be_confirmed"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
131	BTBT-2026-00131	89	1	\N	\N	\N	Test	Test	Test2	Test2	50	\N	\N	5250	\N	\N	Manual order created via phone/offline channel.\nTrip type: One Way\nDistance: 50 km\nPOD required: No\nParty invoice: to_be_confirmed\nE-way bill: to_be_confirmed\nLR/GR: to_be_confirmed	PENDING	2026-11-28 00:00:00	2026-11-27 12:51:17.61	2026-11-27 12:51:17.61	\N	\N	4	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": false, "lrGrRequired": "to_be_confirmed", "ewayBillRequired": "to_be_confirmed", "specialDocuments": null, "partyInvoiceRequired": "to_be_confirmed"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
128	BTBT-2026-00128	86	1	\N	\N	\N	Patna	Patna	Gaya	Gaya	100	2026-11-30 00:00:00	\N	5450	\N	\N	Manual order created via phone/offline channel.\nTrip type: One Way\nDistance: 100 km\nPOD required: No\nParty invoice: to_be_confirmed\nE-way bill: to_be_confirmed\nLR/GR: to_be_confirmed	PENDING	2026-11-29 00:00:00	2026-11-27 12:46:27.099	2026-11-27 12:46:27.099	\N	\N	1	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": false, "lrGrRequired": "to_be_confirmed", "ewayBillRequired": "to_be_confirmed", "specialDocuments": null, "partyInvoiceRequired": "to_be_confirmed"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
178	BTBT-2026-00178	122	1	\N	\N	\N	Muzaffarpur	Muzaffarpur	Darbhanga	Darbhanga	60	2026-11-30 00:00:00	\N	8400	\N	\N	Manual order created via phone/offline channel.\nTrip type: ONE_WAY\nDistance: 60 km\nPOD required: No\nParty invoice: to_be_confirmed\nE-way bill: to_be_confirmed\nLR/GR: to_be_confirmed	PENDING	2026-11-29 00:00:00	2026-11-28 12:24:54.403	2026-11-28 12:24:54.403	\N	\N	2	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": false, "lrGrRequired": "to_be_confirmed", "ewayBillRequired": "to_be_confirmed", "specialDocuments": null, "partyInvoiceRequired": "to_be_confirmed"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
129	BTBT-2026-00129	87	1	\N	\N	\N	Muzaffarpur	Muzaffarpur	Darbhanga	Darbhanga	60	2026-12-01 00:00:00	\N	8400	\N	\N	Manual order created via phone/offline channel.\nTrip type: One Way\nDistance: 60 km\nPOD required: No\nParty invoice: to_be_confirmed\nE-way bill: to_be_confirmed\nLR/GR: to_be_confirmed	PENDING	2026-11-30 00:00:00	2026-11-27 12:47:02.113	2026-11-27 12:47:02.113	\N	\N	2	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": false, "lrGrRequired": "to_be_confirmed", "ewayBillRequired": "to_be_confirmed", "specialDocuments": null, "partyInvoiceRequired": "to_be_confirmed"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
132	BTBT-2026-00132	90	1	\N	\N	\N	Begusarai	Begusarai	Patna	Patna	0	\N	\N	3150	\N	\N	Manual order created via phone/offline channel.\nTrip type: One Way\nDistance: 0 km\nPOD required: No\nParty invoice: to_be_confirmed\nE-way bill: to_be_confirmed\nLR/GR: to_be_confirmed	PENDING	2026-11-28 00:00:00	2026-11-27 12:54:22.736	2026-11-27 12:54:22.736	\N	\N	5	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": false, "lrGrRequired": "to_be_confirmed", "ewayBillRequired": "to_be_confirmed", "specialDocuments": null, "partyInvoiceRequired": "to_be_confirmed"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
130	BTBT-2026-00130	88	1	\N	\N	\N	Begusarai	Begusarai	Patna	Patna	0	\N	\N	10500	\N	\N	Manual order created via phone/offline channel.\nTrip type: One Way\nDistance: 0 km\nPOD required: No\nParty invoice: to_be_confirmed\nE-way bill: to_be_confirmed\nLR/GR: to_be_confirmed	PENDING	2026-11-28 00:00:00	2026-11-27 12:50:11.062	2026-11-27 12:50:11.062	\N	\N	3	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": false, "lrGrRequired": "to_be_confirmed", "ewayBillRequired": "to_be_confirmed", "specialDocuments": null, "partyInvoiceRequired": "to_be_confirmed"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
133	BTBT-2026-00133	91	1	\N	\N	\N	Begusarai	Begusarai	Patna	Patna	100	2026-11-29 00:00:00	\N	5450	\N	\N	Manual order created via phone/offline channel.\nTrip type: ONE_WAY\nDistance: 100 km\nPOD required: No\nParty invoice: to_be_confirmed\nE-way bill: to_be_confirmed\nLR/GR: to_be_confirmed	PENDING	2026-11-28 00:00:00	2026-11-27 13:06:22.678	2026-11-27 13:06:22.678	\N	\N	1	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": false, "lrGrRequired": "to_be_confirmed", "ewayBillRequired": "to_be_confirmed", "specialDocuments": null, "partyInvoiceRequired": "to_be_confirmed"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
134	BTBT-2026-00134	92	1	\N	\N	\N	Muzaffarpur	Muzaffarpur	Darbhanga	Darbhanga	60	2026-11-29 00:00:00	\N	8400	\N	\N	Manual order created via phone/offline channel.\nTrip type: ONE_WAY\nDistance: 60 km\nPOD required: No\nParty invoice: to_be_confirmed\nE-way bill: to_be_confirmed\nLR/GR: to_be_confirmed	PENDING	2026-11-28 00:00:00	2026-11-27 13:09:36.483	2026-11-27 13:09:36.483	\N	\N	2	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": false, "lrGrRequired": "to_be_confirmed", "ewayBillRequired": "to_be_confirmed", "specialDocuments": null, "partyInvoiceRequired": "to_be_confirmed"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
135	BTBT-2026-00135	93	1	\N	\N	\N	Patna	Patna	Gaya	Gaya	100	2026-11-29 00:00:00	\N	10800	\N	\N	Manual order created via phone/offline channel.\nTrip type: ONE_WAY\nDistance: 100 km\nPOD required: No\nParty invoice: to_be_confirmed\nE-way bill: to_be_confirmed\nLR/GR: to_be_confirmed	PENDING	2026-11-28 00:00:00	2026-11-27 13:10:08.75	2026-11-27 13:10:08.75	\N	\N	1	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": false, "lrGrRequired": "to_be_confirmed", "ewayBillRequired": "to_be_confirmed", "specialDocuments": null, "partyInvoiceRequired": "to_be_confirmed"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
136	BTBT-2026-00136	94	1	\N	\N	\N	Bhagalpur	Bhagalpur	Munger	Munger	50	2026-11-29 00:00:00	\N	16750	\N	\N	Manual order created via phone/offline channel.\nTrip type: ONE_WAY\nDistance: 50 km\nPOD required: Yes\nParty invoice: yes\nE-way bill: yes\nLR/GR: yes	PENDING	2026-11-28 00:00:00	2026-11-27 13:10:33.615	2026-11-27 13:10:33.615	\N	\N	6	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": true, "lrGrRequired": "yes", "ewayBillRequired": "yes", "specialDocuments": null, "partyInvoiceRequired": "yes"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
166	BTBT-2026-00166	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 13:11:32.273	2026-11-27 13:11:32.273	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
167	BTBT-2026-00167	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 13:11:32.447	2026-11-27 13:11:32.447	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
168	BTBT-2026-00168	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 13:11:32.617	2026-11-27 13:11:32.617	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
169	BTBT-2026-00169	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 13:11:32.776	2026-11-27 13:11:32.776	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
170	BTBT-2026-00170	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 13:11:33.056	2026-11-27 13:11:33.056	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
171	BTBT-2026-00171	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 13:11:33.185	2026-11-27 13:11:33.185	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
173	BTBT-2026-00173	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 13:11:33.308	2026-11-27 13:11:33.308	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
174	BTBT-2026-00174	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 13:11:33.443	2026-11-27 13:11:33.443	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
176	BTBT-2026-00176	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 13:11:33.551	2026-11-27 13:11:33.551	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
172	BTBT-2026-00172	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 13:11:33.24	2026-11-27 13:11:33.24	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
175	BTBT-2026-00175	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 13:11:33.444	2026-11-27 13:11:33.444	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
177	BTBT-2026-00177	\N	79	\N	\N	\N	Begusarai	Begusarai	Khagaria	Khagaria	60	\N	\N	9000	\N	\N	\N	PENDING	2026-12-02 00:00:00	2026-11-27 13:11:33.636	2026-11-27 13:11:33.636	\N	\N	\N	ONLINE_BOOKING	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
179	BTBT-2026-00179	123	1	\N	\N	\N	Bhagalpur	Bhagalpur	Munger	Munger	50	2026-11-30 00:00:00	\N	22300	\N	\N	Manual order created via phone/offline channel.\nTrip type: ONE_WAY\nDistance: 50 km\nPOD required: Yes\nParty invoice: yes\nE-way bill: yes\nLR/GR: yes	PENDING	2026-11-29 00:00:00	2026-11-28 12:27:27.328	2026-11-28 12:27:27.328	\N	\N	3	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": true, "lrGrRequired": "yes", "ewayBillRequired": "yes", "specialDocuments": null, "partyInvoiceRequired": "yes"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
180	BTBT-2026-00180	124	1	\N	\N	\N	Bhagalpur	Bhagalpur	Munger	Munger	50	2026-11-30 00:00:00	\N	22300	\N	\N	Manual order created via phone/offline channel.\nTrip type: ONE_WAY\nDistance: 50 km\nPOD required: Yes\nParty invoice: yes\nE-way bill: yes\nLR/GR: yes	PENDING	2026-11-29 00:00:00	2026-11-28 12:35:14.15	2026-11-28 12:35:14.15	\N	\N	7	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": true, "lrGrRequired": "yes", "ewayBillRequired": "yes", "specialDocuments": null, "partyInvoiceRequired": "yes"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
181	BTBT-2026-00181	125	1	\N	\N	\N	patna	Patna	begusari	Bihar	100	2026-11-30 00:00:00	\N	53025	\N	\N	Manual order created via phone/offline channel.\nTrip type: ONE_WAY\nDistance: 100 km\nPOD required: No\nParty invoice: to_be_confirmed\nE-way bill: to_be_confirmed\nLR/GR: to_be_confirmed	PENDING	2026-11-29 00:00:00	2026-11-28 13:08:09.983	2026-11-28 13:08:09.983	\N	\N	8	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": false, "lrGrRequired": "to_be_confirmed", "ewayBillRequired": "to_be_confirmed", "specialDocuments": null, "partyInvoiceRequired": "to_be_confirmed"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
182	BTBT-2026-00182	126	1	\N	\N	\N	Patna	Patna	Begusarai	Begusarai	120	2026-11-30 00:00:00	\N	20400	\N	\N	Manual order created via phone/offline channel.\nTrip type: ONE_WAY\nDistance: 120 km\nPOD required: Yes\nParty invoice: yes\nE-way bill: yes\nLR/GR: yes	PENDING	2026-11-29 00:00:00	2026-11-28 13:18:19.299	2026-11-28 13:18:19.299	\N	\N	9	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": true, "lrGrRequired": "yes", "ewayBillRequired": "yes", "specialDocuments": null, "partyInvoiceRequired": "yes"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
183	BTBT-2026-00183	127	1	\N	\N	\N	Muzaffarpur	Muzaffarpur	Darbhanga	Darbhanga	60	2026-11-30 00:00:00	\N	5250	\N	\N	Manual order created via phone/offline channel.\nTrip type: ONE_WAY\nDistance: 60 km\nPOD required: No\nParty invoice: to_be_confirmed\nE-way bill: to_be_confirmed\nLR/GR: to_be_confirmed	PENDING	2026-11-29 00:00:00	2026-11-28 13:19:13.531	2026-11-28 13:19:13.531	\N	\N	4	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": false, "lrGrRequired": "to_be_confirmed", "ewayBillRequired": "to_be_confirmed", "specialDocuments": null, "partyInvoiceRequired": "to_be_confirmed"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
184	BTBT-2026-00184	128	1	\N	\N	\N	PATNA	Patna	CHANDIGHARD	Bihar	1600	2026-11-30 00:00:00	\N	5775	\N	\N	Manual order created via phone/offline channel.\nTrip type: ONE_WAY\nDistance: 1600 km\nPOD required: No\nParty invoice: to_be_confirmed\nE-way bill: to_be_confirmed\nLR/GR: to_be_confirmed	PENDING	2026-11-29 00:00:00	2026-11-28 14:06:28.1	2026-11-28 14:06:28.1	\N	\N	8	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": false, "lrGrRequired": "to_be_confirmed", "ewayBillRequired": "to_be_confirmed", "specialDocuments": null, "partyInvoiceRequired": "to_be_confirmed"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	f	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
185	BTBT-2026-00185	129	1	\N	\N	\N	Patna	Patna	Begusarai	Begusarai	120	2026-11-30 00:00:00	\N	21500	\N	\N	Manual order created via phone/offline channel.\nTrip type: ONE_WAY\nDistance: 120 km\nPOD required: Yes\nParty invoice: yes\nE-way bill: yes\nLR/GR: yes	PENDING	2026-11-29 00:00:00	2026-11-28 14:18:40.025	2026-11-28 14:18:40.025	\N	\N	10	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": true, "lrGrRequired": "yes", "ewayBillRequired": "yes", "specialDocuments": null, "partyInvoiceRequired": "yes"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
186	BTBT-2026-00186	130	1	\N	\N	\N	Patna	Patna	Begusarai	Begusarai	120	2026-11-30 00:00:00	\N	21500	\N	\N	Manual order created via phone/offline channel.\nTrip type: ONE_WAY\nDistance: 120 km\nPOD required: Yes\nParty invoice: yes\nE-way bill: yes\nLR/GR: yes	PENDING	2026-11-29 00:00:00	2026-11-28 14:32:53.34	2026-11-28 14:32:53.34	\N	\N	11	MANUAL	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	{"podRequired": true, "lrGrRequired": "yes", "ewayBillRequired": "yes", "specialDocuments": null, "partyInvoiceRequired": "yes"}	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N	t	\N	\N	\N	\N	\N	\N	\N	\N	\N	\N
\.


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.users (user_id, first_name, last_name, email, phone, password_hash, address, city, state, pincode, role, is_active, created_at, updated_at) FROM stdin;
1	System	Customer	system@btb.local	0000000000	hash	\N	\N	Bihar	\N	customer	t	2026-11-27 13:58:00.197	2026-11-27 13:58:00.197
166	HAcust	Http	ha.cust.166404@example.test	81166404	not-used	\N	\N	Bihar	\N	customer	t	2026-11-27 12:39:26.405	2026-11-27 12:39:26.405
167	HAother	Http	ha.other.166404@example.test	82166404	not-used	\N	\N	Bihar	\N	customer	t	2026-11-27 12:39:26.409	2026-11-27 12:39:26.409
168	HAdrv	Http	ha.drv.166404@example.test	83166404	not-used	\N	\N	Bihar	\N	customer	t	2026-11-27 12:39:26.411	2026-11-27 12:39:26.411
251	HAcust	Http	ha.cust.226696@example.test	81226696	not-used	\N	\N	Bihar	\N	customer	t	2026-11-27 12:40:26.697	2026-11-27 12:40:26.697
252	HAother	Http	ha.other.226696@example.test	82226696	not-used	\N	\N	Bihar	\N	customer	t	2026-11-27 12:40:26.701	2026-11-27 12:40:26.701
253	HAdrv	Http	ha.drv.226696@example.test	83226696	not-used	\N	\N	Bihar	\N	customer	t	2026-11-27 12:40:26.702	2026-11-27 12:40:26.702
271	Test	Driver a1	9850858431@driver.bihar-transport.com	9850858431	$2a$10$g0s9svOgg4jPWQXI85.7.uid.6rEXe0OcMEqEyBLGo7TqwMaVufoG	\N	\N	Bihar	\N	driver	t	2026-11-27 13:11:26.298	2026-11-27 13:11:26.298
274	Test	Driver b1	9850863401@driver.bihar-transport.com	9850863401	$2a$10$q0PkW85sk7rdL8scYG1cz.nVyC5SkOTQaVK31dQ9Wug4Kdy1/3XvC	\N	\N	Bihar	\N	driver	t	2026-11-27 13:11:26.543	2026-11-27 13:11:26.543
279	Test	Driver c1	9850865941@driver.bihar-transport.com	9850865941	$2a$10$j4gQNE6aNAN5VQVwSYonlOu/s7C7.k/Wy/I6OecftN4/HTekxXN6m	\N	\N	Bihar	\N	driver	t	2026-11-27 13:11:26.816	2026-11-27 13:11:26.816
282	Test	Driver d1	9850868341@driver.bihar-transport.com	9850868341	$2a$10$wK/1WcEkiLjK4f9tQmlnFuEoU7XYQ77iJNOReKNkO4hcIyfNvwBjK	\N	\N	Bihar	\N	driver	t	2026-11-27 13:11:27.049	2026-11-27 13:11:27.049
11	Test	Driver a1	9740880671@driver.bihar-transport.com	9740880671	$2a$10$A/ShJZ9d5sS.uvfpxw04G.fBCpFov/saVkipL0wDicPEj2wqm.06y	\N	\N	Bihar	\N	driver	t	2026-11-27 10:08:08.436	2026-11-27 10:08:08.436
12	Reservation Test 0	Harness	res.test.17957740883451@example.invalid	7740883452	not-a-real-hash-tests-only	\N	\N	Bihar	\N	customer	t	2026-11-27 10:08:08.439	2026-11-27 10:08:08.439
13	Reservation Test 15	Harness	res.test.179577408852316@example.invalid	7408852317	not-a-real-hash-tests-only	\N	\N	Bihar	\N	driver	t	2026-11-27 10:08:08.524	2026-11-27 10:08:08.524
14	Reservation Test 29	Harness	res.test.179577408856630@example.invalid	7408856631	not-a-real-hash-tests-only	\N	\N	Bihar	\N	customer	t	2026-11-27 10:08:08.567	2026-11-27 10:08:08.567
15	Test	Driver b1	9740884781@driver.bihar-transport.com	9740884781	$2a$10$QAr.mJiAMCs4mzz.DHuuUu5gtHLpESpdWh93r1buFbJya72ERKCfy	\N	\N	Bihar	\N	driver	t	2026-11-27 10:08:08.771	2026-11-27 10:08:08.771
301	Test	Driver e1	9850871451@driver.bihar-transport.com	9850871451	$2a$10$gzLlMQOEoEVnlXXJ72hYkuCY6xIMuVZuoSluWqoGNy3EbiPuIC6Ny	\N	\N	Bihar	\N	driver	t	2026-11-27 13:11:27.372	2026-11-27 13:11:27.372
18	Test	Driver c1	9740888531@driver.bihar-transport.com	9740888531	$2a$10$DHnlw0B1AqJBmBqg8byg4./RkRkhBCNINfW/mNjhbKoc6ZByR4u2K	\N	\N	Bihar	\N	driver	t	2026-11-27 10:08:09.082	2026-11-27 10:08:09.082
98	Test	Driver a1	9831337811@driver.bihar-transport.com	9831337811	$2a$10$y9FeaYNGddZN364D2qsN7uPeSXjVziCB3v00WQtt4jjPQcVYxsY7G	\N	\N	Bihar	\N	driver	t	2026-11-27 12:38:54.154	2026-11-27 12:38:54.154
99	Reservation Test 0	Harness	res.test.17957831343471@example.invalid	7831343472	not-a-real-hash-tests-only	\N	\N	Bihar	\N	customer	t	2026-11-27 12:38:54.399	2026-11-27 12:38:54.399
100	Test	Driver b1	9831342141@driver.bihar-transport.com	9831342141	$2a$10$fjLoVw307HMIScA5XyFkteow0iJS/0iKROHdQ/TfDu5VReoyC3TS.	\N	\N	Bihar	\N	driver	t	2026-11-27 12:38:54.479	2026-11-27 12:38:54.479
101	Reservation Test 15	Harness	res.test.179578313460816@example.invalid	8313460817	not-a-real-hash-tests-only	\N	\N	Bihar	\N	driver	t	2026-11-27 12:38:54.609	2026-11-27 12:38:54.609
23	Test	Driver d1	9740891171@driver.bihar-transport.com	9740891171	$2a$10$sqoJMisfnsCsnCXenUJCmuooAtHj/3v6mu/iXzGcGwh4kW5fq2Dbm	\N	\N	Bihar	\N	driver	t	2026-11-27 10:08:09.346	2026-11-27 10:08:09.346
102	Reservation Test 29	Harness	res.test.179578313469530@example.invalid	8313469531	not-a-real-hash-tests-only	\N	\N	Bihar	\N	customer	t	2026-11-27 12:38:54.697	2026-11-27 12:38:54.697
103	Duplicate	Driver	9831342131@driver.bihar-transport.com	9831342131	$2a$10$njkpzovQYdQoU1IlA/QuD.V9KPVnjPdcpw1qwvHXeAzTpQFglutBC	\N	\N	Bihar	\N	driver	t	2026-11-27 12:38:54.819	2026-11-27 12:38:54.819
110	Test	Driver c1	9831349051@driver.bihar-transport.com	9831349051	$2a$10$ueA9B4AMdGFQEfntlFA1PebjFNbIWOuERhgD09qN84FHgpVpCndHq	\N	\N	Bihar	\N	driver	t	2026-11-27 12:38:55.121	2026-11-27 12:38:55.121
184	Reservation Test 0	Harness	res.test.17957831944371@example.invalid	7831944372	not-a-real-hash-tests-only	\N	\N	Bihar	\N	customer	t	2026-11-27 12:39:54.515	2026-11-27 12:39:54.515
185	Reservation Test 15	Harness	res.test.179578319460716@example.invalid	8319460717	not-a-real-hash-tests-only	\N	\N	Bihar	\N	driver	t	2026-11-27 12:39:54.613	2026-11-27 12:39:54.613
113	Test	Driver d1	9831351391@driver.bihar-transport.com	9831351391	$2a$10$kDZEvQXDuJOYOtVo3.SzF.eNTTwftaqdu.K1nvCOBXLhFNi6XALMG	\N	\N	Bihar	\N	driver	t	2026-11-27 12:38:55.404	2026-11-27 12:38:55.404
36	Test	Driver e1	9740895181@driver.bihar-transport.com	9740895181	$2a$10$mKRNuh7ILRwrzLnLmFFh3.d7aTvWa53mMxvBZRKN5dwwRIKgF1J1.	\N	\N	Bihar	\N	driver	t	2026-11-27 10:08:09.819	2026-11-27 10:08:09.819
186	Test	Driver a1	9831943621@driver.bihar-transport.com	9831943621	$2a$10$W5MRboYTXzEYR/UlVBfW.eL5uPz5nxhiO.sBWoGqqrvC05urNO00u	\N	\N	Bihar	\N	driver	t	2026-11-27 12:39:54.656	2026-11-27 12:39:54.656
187	Reservation Test 29	Harness	res.test.179578319468930@example.invalid	8319468931	not-a-real-hash-tests-only	\N	\N	Bihar	\N	customer	t	2026-11-27 12:39:54.691	2026-11-27 12:39:54.691
188	Test	Driver b1	9831947351@driver.bihar-transport.com	9831947351	$2a$10$Y6YyBL4R9X/hgxQZm0y3iuYXC0usrwfgQyAhulFmfIjIzwEDIoSNW	\N	\N	Bihar	\N	driver	t	2026-11-27 12:39:55.135	2026-11-27 12:39:55.135
191	Test	Driver c1	9831951561@driver.bihar-transport.com	9831951561	$2a$10$B3fmVasYD.0UeYMkzfphFeNXvpInRiXo82QvZZlaQLupZ9TcBLpae	\N	\N	Bihar	\N	driver	t	2026-11-27 12:39:55.389	2026-11-27 12:39:55.389
45	Concurrent	One	9740899281@driver.bihar-transport.com	9740899281	$2a$10$8W5dr24mdvdkGhYqb/03Hu1f6FgblnDpR1sEab.sflOA6w.L.rghq	\N	\N	Bihar	\N	driver	t	2026-11-27 10:08:10.152	2026-11-27 10:08:10.152
196	Test	Driver d1	9831954111@driver.bihar-transport.com	9831954111	$2a$10$MTYwCDRledgOJZkeEMPzNuXA03/KwLuJ44x7qzG2ZcyXy8scJXPq6	\N	\N	Bihar	\N	driver	t	2026-11-27 12:39:55.696	2026-11-27 12:39:55.696
49	Test	Driver fmt3	9740905683@driver.bihar-transport.com	9740905683	$2a$10$2m5yg6LG6hrPfSmcnw4lk.TAPg9ld6M8ra.8WJj7XfSnp0jcL3NiC	\N	\N	Bihar	\N	driver	t	2026-11-27 10:08:10.829	2026-11-27 10:08:10.829
128	Test	Driver e1	9831354851@driver.bihar-transport.com	9831354851	$2a$10$qK6Y8xzP8S5CthlD5R5jzu00MlePm.wDKBZBP/PXhaHycDadP51Vm	\N	\N	Bihar	\N	driver	t	2026-11-27 12:38:55.702	2026-11-27 12:38:55.702
133	Concurrent	One	9831357971@driver.bihar-transport.com	9831357971	$2a$10$ibeeYv4ZgVQv1Rzvrh.y7OkpUhbqLQBSzaW0GtPYXHQKtONQvrkv.	\N	\N	Bihar	\N	driver	t	2026-11-27 12:38:56.005	2026-11-27 12:38:56.005
136	Test	Driver fmt3	9831362663@driver.bihar-transport.com	9831362663	$2a$10$76qGseNtsfvXssy04GJNreWfM0BqhTbRu2OP67rB8qxQiIq/m6aVC	\N	\N	Bihar	\N	driver	t	2026-11-27 12:38:56.512	2026-11-27 12:38:56.512
79	Aasan	OPD	guest_9798203741@btb.local	9798203741	$2a$10$xekGRz8t6vLwh2hTAXFGuOBrKzcgf73B9s67ulHn5SUoJWQBe1qtK	\N	\N	Bihar	\N	customer	t	2026-11-27 10:08:16.204	2026-11-27 10:08:16.204
80	HAcust	Http	ha.cust.120753@example.test	81120753	not-used	\N	\N	Bihar	\N	customer	t	2026-11-27 10:08:40.754	2026-11-27 10:08:40.754
81	HAother	Http	ha.other.120753@example.test	82120753	not-used	\N	\N	Bihar	\N	customer	t	2026-11-27 10:08:40.757	2026-11-27 10:08:40.757
82	HAdrv	Http	ha.drv.120753@example.test	83120753	not-used	\N	\N	Bihar	\N	customer	t	2026-11-27 10:08:40.759	2026-11-27 10:08:40.759
304	Concurrent	One	9850874561@driver.bihar-transport.com	9850874561	$2a$10$VNsqHpKJQSeU/hRdFn.QdOiZZ3ow30Ggb5lowRN1RJeFp7hD1xe/S	\N	\N	Bihar	\N	driver	t	2026-11-27 13:11:27.698	2026-11-27 13:11:27.698
308	Test	Driver fmt3	9850880983@driver.bihar-transport.com	9850880983	$2a$10$B1eYCsmGVyj6idSzBLF0Mue/Y0SgL0nY2EWnF4s/JikbhZhMs9w/2	\N	\N	Bihar	\N	driver	t	2026-11-27 13:11:28.438	2026-11-27 13:11:28.438
259	Guest	Customer	guest_9876543214@btb.local	9876543214	$2a$10$Kan6iSW7Kz8ZpMY3YRvW2eJMco6A5aWKg10TvKX1xyIKUwYoFObGK	\N	\N	Bihar	\N	customer	t	2026-11-27 12:50:54.746	2026-11-27 12:50:54.746
211	Test	Driver e1	9831959421@driver.bihar-transport.com	9831959421	$2a$10$dro0irYHjr7rwHJuthW4oO4tD4SzzC4XjFtKcdNlwjXoOgEqKU/mi	\N	\N	Bihar	\N	driver	t	2026-11-27 12:39:56.19	2026-11-27 12:39:56.19
216	Concurrent	One	9831963511@driver.bihar-transport.com	9831963511	$2a$10$xypu/ll2PcVtGjFi92KZMOHKVHFg2B.6NKty59gV/H7X0/pe9XoEy	\N	\N	Bihar	\N	driver	t	2026-11-27 12:39:56.605	2026-11-27 12:39:56.605
270	Reservation Test 0	Harness	res.test.17957850861811@example.invalid	7850861812	not-a-real-hash-tests-only	\N	\N	Bihar	\N	customer	t	2026-11-27 13:11:26.236	2026-11-27 13:11:26.236
272	Reservation Test 15	Harness	res.test.179578508631316@example.invalid	8508631317	not-a-real-hash-tests-only	\N	\N	Bihar	\N	driver	t	2026-11-27 13:11:26.314	2026-11-27 13:11:26.314
273	Reservation Test 29	Harness	res.test.179578508636330@example.invalid	8508636331	not-a-real-hash-tests-only	\N	\N	Bihar	\N	customer	t	2026-11-27 13:11:26.364	2026-11-27 13:11:26.364
221	Test	Driver fmt3	9831969613@driver.bihar-transport.com	9831969613	$2a$10$J7dEg6moUzrTpBE7KBfDZOCqODKsylcXwhBVnSLJC9gbBJUYmHVuu	\N	\N	Bihar	\N	driver	t	2026-11-27 12:39:57.263	2026-11-27 12:39:57.263
338	HAcust	Http	ha.cust.118173@example.test	81118173	not-used	\N	\N	Bihar	\N	customer	t	2026-11-27 13:11:58.175	2026-11-27 13:11:58.175
339	HAother	Http	ha.other.118173@example.test	82118173	not-used	\N	\N	Bihar	\N	customer	t	2026-11-27 13:11:58.187	2026-11-27 13:11:58.187
340	HAdrv	Http	ha.drv.118173@example.test	83118173	not-used	\N	\N	Bihar	\N	customer	t	2026-11-27 13:11:58.189	2026-11-27 13:11:58.189
\.


--
-- Data for Name: vehicle_assignments; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.vehicle_assignments (assignment_id, vehicle_id, driver_id, assigned_by, assigned_at, unassigned_at, status, notes, created_at, owner_override, owner_override_reason, owner_override_by, owner_override_at) FROM stdin;
\.


--
-- Data for Name: vehicle_hires; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.vehicle_hires (hire_id, trip_id, booking_id, vehicle_id, vendor_id, driver_id, billing_to, business_model, business_model_overridden, rate_basis, rate_value, rate_quantity, rate_unit, gross_hire, commission_type, commission_rate, commission_amount, net_vendor_payable, remarks, documents_snapshot, documents_expired_ack, documents_expired_ack_by, documents_expired_ack_at, challan_number, status, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: vehicle_owners; Type: TABLE DATA; Schema: public; Owner: rahulraj
--

COPY public.vehicle_owners (owner_id, owner_code, owner_name, company_name, email, mobile, alternate_mobile, city, state, gst_number, pan_number, bank_account, bank_ifsc, bank_name, upi_id, address, status, owner_type, notes, is_active, created_at, updated_at, deleted_at, partner_link) FROM stdin;
17	VOW000001	Test Owner a1	\N	\N	9740879681	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 10:08:07.995	2026-11-27 10:08:07.995	\N	\N
18	VOW000002	Test Owner b1	\N	\N	9740884651	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 10:08:08.474	2026-11-27 10:08:08.474	\N	\N
19	VOW000003	Test Owner c1	\N	\N	9740888401	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 10:08:08.85	2026-11-27 10:08:08.85	\N	\N
165	VOW000023	Test Owner a1	\N	\N	9831939731	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:39:54.121	2026-11-27 12:39:54.121	\N	\N
166	VOW000024	Test Owner b1	\N	\N	9831947031	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:39:54.719	2026-11-27 12:39:54.719	\N	\N
22	VOW000004	Test Owner d1	\N	\N	9740890961	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 10:08:09.105	2026-11-27 10:08:09.105	\N	\N
168	VOW000025	Test Owner c1	\N	\N	9831951491	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:39:55.154	2026-11-27 12:39:55.154	\N	\N
27	VOW000005	Test Owner e1	\N	\N	9740895001	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 10:08:09.509	2026-11-27 10:08:09.509	\N	\N
171	VOW000026	Test Owner d1	\N	\N	9831954021	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:39:55.409	2026-11-27 12:39:55.409	\N	\N
176	VOW000027	Test Owner e1	\N	\N	9831959181	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:39:55.936	2026-11-27 12:39:55.936	\N	\N
34	VOW000006	Owner One	\N	\N	9740898871	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 10:08:09.897	2026-11-27 10:08:09.897	\N	\N
35	VOW000007	Owner Two	\N	\N	9740899021	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 10:08:09.912	2026-11-27 10:08:09.912	\N	\N
36	VOW000008	Test Owner conc1	\N	\N	9740899181	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 10:08:09.925	2026-11-27 10:08:09.925	\N	\N
38	VOW000009	Test Owner fmt1	\N	\N	9740904591	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 10:08:10.482	2026-11-27 10:08:10.482	\N	\N
40	VOW000010	Test Owner fmt2	\N	\N	9740904922	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 10:08:10.52	2026-11-27 10:08:10.52	\N	\N
41	VOW000011	Test Owner fmt3	\N	\N	9740905293	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 10:08:10.558	2026-11-27 10:08:10.558	\N	\N
182	VOW000028	Owner One	\N	\N	9831962651	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:39:56.283	2026-11-27 12:39:56.283	\N	\N
183	VOW000029	Owner Two	\N	\N	9831962941	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:39:56.306	2026-11-27 12:39:56.306	\N	\N
184	VOW000030	Test Owner conc1	\N	\N	9831963191	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:39:56.346	2026-11-27 12:39:56.346	\N	\N
186	VOW000031	Test Owner fmt1	\N	\N	9831968841	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:39:56.915	2026-11-27 12:39:56.915	\N	\N
187	VOW000032	Test Owner fmt2	\N	\N	9831969242	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:39:56.941	2026-11-27 12:39:56.941	\N	\N
188	VOW000033	Test Owner fmt3	\N	\N	9831969473	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:39:56.957	2026-11-27 12:39:56.957	\N	\N
91	VOW000012	Test Owner a1	\N	\N	9831337081	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:38:53.766	2026-11-27 12:38:53.766	\N	\N
92	VOW000013	Test Owner b1	\N	\N	9831341851	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:38:54.202	2026-11-27 12:38:54.202	\N	\N
93	VOW000014	Test Owner c1	\N	\N	9831348851	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:38:54.897	2026-11-27 12:38:54.897	\N	\N
97	VOW000015	Test Owner d1	\N	\N	9831351311	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:38:55.137	2026-11-27 12:38:55.137	\N	\N
103	VOW000016	Test Owner e1	\N	\N	9831354761	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:38:55.481	2026-11-27 12:38:55.481	\N	\N
239	VOW000034	Test Owner a1	\N	\N	9850858061	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 13:11:25.827	2026-11-27 13:11:25.827	\N	\N
108	VOW000017	Owner One	\N	\N	9831357561	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:38:55.764	2026-11-27 12:38:55.764	\N	\N
109	VOW000018	Owner Two	\N	\N	9831357711	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:38:55.778	2026-11-27 12:38:55.778	\N	\N
110	VOW000019	Test Owner conc1	\N	\N	9831357831	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:38:55.789	2026-11-27 12:38:55.789	\N	\N
240	VOW000035	Test Owner b1	\N	\N	9850863241	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 13:11:26.334	2026-11-27 13:11:26.334	\N	\N
112	VOW000020	Test Owner fmt1	\N	\N	9831361681	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:38:56.187	2026-11-27 12:38:56.187	\N	\N
113	VOW000021	Test Owner fmt2	\N	\N	9831361972	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:38:56.214	2026-11-27 12:38:56.214	\N	\N
114	VOW000022	Test Owner fmt3	\N	\N	9831362193	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 12:38:56.264	2026-11-27 12:38:56.264	\N	\N
241	VOW000036	Test Owner c1	\N	\N	9850865721	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 13:11:26.591	2026-11-27 13:11:26.591	\N	\N
245	VOW000037	Test Owner d1	\N	\N	9850868261	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 13:11:26.832	2026-11-27 13:11:26.832	\N	\N
250	VOW000038	Test Owner e1	\N	\N	9850871351	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 13:11:27.141	2026-11-27 13:11:27.141	\N	\N
256	VOW000039	Owner One	\N	\N	9850874231	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 13:11:27.429	2026-11-27 13:11:27.429	\N	\N
257	VOW000040	Owner Two	\N	\N	9850874331	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 13:11:27.44	2026-11-27 13:11:27.44	\N	\N
258	VOW000041	Test Owner conc1	\N	\N	9850874471	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 13:11:27.454	2026-11-27 13:11:27.454	\N	\N
261	VOW000042	Test Owner fmt1	\N	\N	9850880281	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 13:11:28.038	2026-11-27 13:11:28.038	\N	\N
262	VOW000043	Test Owner fmt2	\N	\N	9850880512	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 13:11:28.059	2026-11-27 13:11:28.059	\N	\N
263	VOW000044	Test Owner fmt3	\N	\N	9850880813	\N	Patna	Bihar	\N	\N	\N	\N	\N	\N	\N	active	TRANSPORT_COMPANY	\N	t	2026-11-27 13:11:28.092	2026-11-27 13:11:28.092	\N	\N
\.


--
-- Name: accounting_accounts_account_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.accounting_accounts_account_id_seq', 11, true);


--
-- Name: admins_admin_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.admins_admin_id_seq', 1, true);


--
-- Name: audit_logs_audit_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.audit_logs_audit_id_seq', 120, true);


--
-- Name: booking_assignments_booking_assignment_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.booking_assignments_booking_assignment_id_seq', 1, false);


--
-- Name: booking_events_booking_event_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.booking_events_booking_event_id_seq', 109, true);


--
-- Name: booking_quotation_snapshots_snapshot_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.booking_quotation_snapshots_snapshot_id_seq', 48, true);


--
-- Name: bookings_booking_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.bookings_booking_id_seq', 130, true);


--
-- Name: clients_client_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.clients_client_id_seq', 11, true);


--
-- Name: commission_records_commission_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.commission_records_commission_id_seq', 1, false);


--
-- Name: deliveries_delivery_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.deliveries_delivery_id_seq', 70, true);


--
-- Name: document_sequences_sequence_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.document_sequences_sequence_id_seq', 98, true);


--
-- Name: driver_assignments_assignment_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.driver_assignments_assignment_id_seq', 1, false);


--
-- Name: driver_timeline_event_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.driver_timeline_event_id_seq', 29, true);


--
-- Name: driver_transactions_transaction_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.driver_transactions_transaction_id_seq', 1, false);


--
-- Name: drivers_driver_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.drivers_driver_id_seq', 155, true);


--
-- Name: enquiries_enquiry_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.enquiries_enquiry_id_seq', 332, true);


--
-- Name: enquiry_events_enquiry_event_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.enquiry_events_enquiry_event_id_seq', 732, true);


--
-- Name: enquiry_followups_followup_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.enquiry_followups_followup_id_seq', 1, false);


--
-- Name: eway_bills_eway_bill_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.eway_bills_eway_bill_id_seq', 1, false);


--
-- Name: financial_transactions_transaction_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.financial_transactions_transaction_id_seq', 136, true);


--
-- Name: invoice_line_items_line_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.invoice_line_items_line_id_seq', 1, false);


--
-- Name: invoices_invoice_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.invoices_invoice_id_seq', 104, true);


--
-- Name: journal_entries_journal_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.journal_entries_journal_id_seq', 71, true);


--
-- Name: journal_lines_line_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.journal_lines_line_id_seq', 142, true);


--
-- Name: otp_verifications_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.otp_verifications_id_seq', 1, false);


--
-- Name: partner_applications_application_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.partner_applications_application_id_seq', 1, false);


--
-- Name: partner_documents_document_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.partner_documents_document_id_seq', 1, false);


--
-- Name: partner_ledger_ledger_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.partner_ledger_ledger_id_seq', 1, false);


--
-- Name: partner_payments_payment_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.partner_payments_payment_id_seq', 1, false);


--
-- Name: partners_partner_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.partners_partner_id_seq', 1, false);


--
-- Name: party_opening_balances_opening_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.party_opening_balances_opening_id_seq', 1, false);


--
-- Name: password_reset_tokens_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.password_reset_tokens_id_seq', 1, false);


--
-- Name: petrol_pump_bills_bill_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.petrol_pump_bills_bill_id_seq', 1, false);


--
-- Name: petrol_pump_fuel_transactions_transaction_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.petrol_pump_fuel_transactions_transaction_id_seq', 1, false);


--
-- Name: petrol_pump_payments_payment_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.petrol_pump_payments_payment_id_seq', 8, true);


--
-- Name: petrol_pumps_pump_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.petrol_pumps_pump_id_seq', 8, true);


--
-- Name: quotation_charges_charge_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.quotation_charges_charge_id_seq', 248, true);


--
-- Name: quotation_milestones_milestone_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.quotation_milestones_milestone_id_seq', 304, true);


--
-- Name: quotation_versions_version_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.quotation_versions_version_id_seq', 1, false);


--
-- Name: quotations_quotation_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.quotations_quotation_id_seq', 252, true);


--
-- Name: reservations_reservation_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.reservations_reservation_id_seq', 1, false);


--
-- Name: settlements_settlement_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.settlements_settlement_id_seq', 1, false);


--
-- Name: transport_vehicles_vehicle_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.transport_vehicles_vehicle_id_seq', 180, true);


--
-- Name: trip_advances_advance_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.trip_advances_advance_id_seq', 1, false);


--
-- Name: trip_dispatches_dispatch_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.trip_dispatches_dispatch_id_seq', 1, false);


--
-- Name: trip_documents_document_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.trip_documents_document_id_seq', 1, false);


--
-- Name: trip_expenses_expense_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.trip_expenses_expense_id_seq', 1, false);


--
-- Name: trip_financials_trip_financial_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.trip_financials_trip_financial_id_seq', 252, true);


--
-- Name: trip_incidents_incident_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.trip_incidents_incident_id_seq', 1, false);


--
-- Name: trip_insurances_insurance_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.trip_insurances_insurance_id_seq', 1, false);


--
-- Name: trip_payments_payment_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.trip_payments_payment_id_seq', 4, true);


--
-- Name: trip_settlements_settlement_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.trip_settlements_settlement_id_seq', 1, false);


--
-- Name: trip_timeline_timeline_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.trip_timeline_timeline_id_seq', 104, true);


--
-- Name: trip_vehicle_changes_change_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.trip_vehicle_changes_change_id_seq', 1, false);


--
-- Name: trips_trip_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.trips_trip_id_seq', 186, true);


--
-- Name: users_user_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.users_user_id_seq', 345, true);


--
-- Name: vehicle_assignments_assignment_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.vehicle_assignments_assignment_id_seq', 8, true);


--
-- Name: vehicle_hires_hire_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.vehicle_hires_hire_id_seq', 1, false);


--
-- Name: vehicle_owners_owner_id_seq; Type: SEQUENCE SET; Schema: public; Owner: rahulraj
--

SELECT pg_catalog.setval('public.vehicle_owners_owner_id_seq', 295, true);


--
-- Name: _prisma_migrations _prisma_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public._prisma_migrations
    ADD CONSTRAINT _prisma_migrations_pkey PRIMARY KEY (id);


--
-- Name: accounting_accounts accounting_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.accounting_accounts
    ADD CONSTRAINT accounting_accounts_pkey PRIMARY KEY (account_id);


--
-- Name: admins admins_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.admins
    ADD CONSTRAINT admins_pkey PRIMARY KEY (admin_id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (audit_id);


--
-- Name: booking_assignments booking_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.booking_assignments
    ADD CONSTRAINT booking_assignments_pkey PRIMARY KEY (booking_assignment_id);


--
-- Name: booking_events booking_events_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.booking_events
    ADD CONSTRAINT booking_events_pkey PRIMARY KEY (booking_event_id);


--
-- Name: booking_quotation_snapshots booking_quotation_snapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.booking_quotation_snapshots
    ADD CONSTRAINT booking_quotation_snapshots_pkey PRIMARY KEY (snapshot_id);


--
-- Name: bookings bookings_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_pkey PRIMARY KEY (booking_id);


--
-- Name: clients clients_client_code_key; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.clients
    ADD CONSTRAINT clients_client_code_key UNIQUE (client_code);


--
-- Name: clients clients_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.clients
    ADD CONSTRAINT clients_pkey PRIMARY KEY (client_id);


--
-- Name: commission_records commission_records_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.commission_records
    ADD CONSTRAINT commission_records_pkey PRIMARY KEY (commission_id);


--
-- Name: deliveries deliveries_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_pkey PRIMARY KEY (delivery_id);


--
-- Name: document_sequences document_sequences_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.document_sequences
    ADD CONSTRAINT document_sequences_pkey PRIMARY KEY (sequence_id);


--
-- Name: driver_assignments driver_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.driver_assignments
    ADD CONSTRAINT driver_assignments_pkey PRIMARY KEY (assignment_id);


--
-- Name: driver_timeline driver_timeline_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.driver_timeline
    ADD CONSTRAINT driver_timeline_pkey PRIMARY KEY (event_id);


--
-- Name: driver_transactions driver_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.driver_transactions
    ADD CONSTRAINT driver_transactions_pkey PRIMARY KEY (transaction_id);


--
-- Name: drivers drivers_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_pkey PRIMARY KEY (driver_id);


--
-- Name: enquiries enquiries_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiries
    ADD CONSTRAINT enquiries_pkey PRIMARY KEY (enquiry_id);


--
-- Name: enquiry_events enquiry_events_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiry_events
    ADD CONSTRAINT enquiry_events_pkey PRIMARY KEY (enquiry_event_id);


--
-- Name: enquiry_followups enquiry_followups_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiry_followups
    ADD CONSTRAINT enquiry_followups_pkey PRIMARY KEY (followup_id);


--
-- Name: eway_bills eway_bills_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.eway_bills
    ADD CONSTRAINT eway_bills_pkey PRIMARY KEY (eway_bill_id);


--
-- Name: financial_transactions financial_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.financial_transactions
    ADD CONSTRAINT financial_transactions_pkey PRIMARY KEY (transaction_id);


--
-- Name: invoice_line_items invoice_line_items_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.invoice_line_items
    ADD CONSTRAINT invoice_line_items_pkey PRIMARY KEY (line_id);


--
-- Name: invoices invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_pkey PRIMARY KEY (invoice_id);


--
-- Name: journal_entries journal_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.journal_entries
    ADD CONSTRAINT journal_entries_pkey PRIMARY KEY (journal_id);


--
-- Name: journal_lines journal_lines_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.journal_lines
    ADD CONSTRAINT journal_lines_pkey PRIMARY KEY (line_id);


--
-- Name: otp_verifications otp_verifications_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.otp_verifications
    ADD CONSTRAINT otp_verifications_pkey PRIMARY KEY (id);


--
-- Name: partner_applications partner_applications_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_applications
    ADD CONSTRAINT partner_applications_pkey PRIMARY KEY (application_id);


--
-- Name: partner_documents partner_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_documents
    ADD CONSTRAINT partner_documents_pkey PRIMARY KEY (document_id);


--
-- Name: partner_ledger partner_ledger_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_ledger
    ADD CONSTRAINT partner_ledger_pkey PRIMARY KEY (ledger_id);


--
-- Name: partner_payments partner_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_payments
    ADD CONSTRAINT partner_payments_pkey PRIMARY KEY (payment_id);


--
-- Name: partners partners_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partners
    ADD CONSTRAINT partners_pkey PRIMARY KEY (partner_id);


--
-- Name: party_opening_balances party_opening_balances_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.party_opening_balances
    ADD CONSTRAINT party_opening_balances_pkey PRIMARY KEY (opening_id);


--
-- Name: password_reset_tokens password_reset_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_pkey PRIMARY KEY (id);


--
-- Name: petrol_pump_bills petrol_pump_bills_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pump_bills
    ADD CONSTRAINT petrol_pump_bills_pkey PRIMARY KEY (bill_id);


--
-- Name: petrol_pump_fuel_transactions petrol_pump_fuel_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pump_fuel_transactions
    ADD CONSTRAINT petrol_pump_fuel_transactions_pkey PRIMARY KEY (transaction_id);


--
-- Name: petrol_pump_payments petrol_pump_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pump_payments
    ADD CONSTRAINT petrol_pump_payments_pkey PRIMARY KEY (payment_id);


--
-- Name: petrol_pumps petrol_pumps_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pumps
    ADD CONSTRAINT petrol_pumps_pkey PRIMARY KEY (pump_id);


--
-- Name: quotation_charges quotation_charges_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotation_charges
    ADD CONSTRAINT quotation_charges_pkey PRIMARY KEY (charge_id);


--
-- Name: quotation_milestones quotation_milestones_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotation_milestones
    ADD CONSTRAINT quotation_milestones_pkey PRIMARY KEY (milestone_id);


--
-- Name: quotation_versions quotation_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotation_versions
    ADD CONSTRAINT quotation_versions_pkey PRIMARY KEY (version_id);


--
-- Name: quotations quotations_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotations
    ADD CONSTRAINT quotations_pkey PRIMARY KEY (quotation_id);


--
-- Name: reservations reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_pkey PRIMARY KEY (reservation_id);


--
-- Name: settlements settlements_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.settlements
    ADD CONSTRAINT settlements_pkey PRIMARY KEY (settlement_id);


--
-- Name: transport_vehicles transport_vehicles_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.transport_vehicles
    ADD CONSTRAINT transport_vehicles_pkey PRIMARY KEY (vehicle_id);


--
-- Name: trip_advances trip_advances_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_advances
    ADD CONSTRAINT trip_advances_pkey PRIMARY KEY (advance_id);


--
-- Name: trip_dispatches trip_dispatches_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_dispatches
    ADD CONSTRAINT trip_dispatches_pkey PRIMARY KEY (dispatch_id);


--
-- Name: trip_documents trip_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_documents
    ADD CONSTRAINT trip_documents_pkey PRIMARY KEY (document_id);


--
-- Name: trip_expenses trip_expenses_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_expenses
    ADD CONSTRAINT trip_expenses_pkey PRIMARY KEY (expense_id);


--
-- Name: trip_financials trip_financials_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_financials
    ADD CONSTRAINT trip_financials_pkey PRIMARY KEY (trip_financial_id);


--
-- Name: trip_incidents trip_incidents_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_incidents
    ADD CONSTRAINT trip_incidents_pkey PRIMARY KEY (incident_id);


--
-- Name: trip_insurances trip_insurances_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_insurances
    ADD CONSTRAINT trip_insurances_pkey PRIMARY KEY (insurance_id);


--
-- Name: trip_payments trip_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_payments
    ADD CONSTRAINT trip_payments_pkey PRIMARY KEY (payment_id);


--
-- Name: trip_settlements trip_settlements_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_settlements
    ADD CONSTRAINT trip_settlements_pkey PRIMARY KEY (settlement_id);


--
-- Name: trip_timeline trip_timeline_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_timeline
    ADD CONSTRAINT trip_timeline_pkey PRIMARY KEY (timeline_id);


--
-- Name: trip_vehicle_changes trip_vehicle_changes_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_vehicle_changes
    ADD CONSTRAINT trip_vehicle_changes_pkey PRIMARY KEY (change_id);


--
-- Name: trips trips_driver_time_exclude; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_driver_time_exclude EXCLUDE USING gist (driver_id WITH =, tstzrange(assignment_start_at, assignment_end_at, '[)'::text) WITH &&) WHERE (((driver_id IS NOT NULL) AND (assignment_start_at IS NOT NULL) AND (assignment_end_at IS NOT NULL) AND (status = ANY (ARRAY['PENDING'::public."TripStatus", 'ASSIGNED'::public."TripStatus", 'TO_LOADING_POINT'::public."TripStatus", 'AT_LOADING_POINT'::public."TripStatus", 'LOADED'::public."TripStatus", 'DISPATCHED'::public."TripStatus", 'IN_TRANSIT'::public."TripStatus", 'DELIVERED'::public."TripStatus"]))));


--
-- Name: trips trips_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_pkey PRIMARY KEY (trip_id);


--
-- Name: trips trips_vehicle_time_exclude; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_vehicle_time_exclude EXCLUDE USING gist (vehicle_id WITH =, tstzrange(assignment_start_at, assignment_end_at, '[)'::text) WITH &&) WHERE (((vehicle_id IS NOT NULL) AND (assignment_start_at IS NOT NULL) AND (assignment_end_at IS NOT NULL) AND (status = ANY (ARRAY['PENDING'::public."TripStatus", 'ASSIGNED'::public."TripStatus", 'TO_LOADING_POINT'::public."TripStatus", 'AT_LOADING_POINT'::public."TripStatus", 'LOADED'::public."TripStatus", 'DISPATCHED'::public."TripStatus", 'IN_TRANSIT'::public."TripStatus", 'DELIVERED'::public."TripStatus"]))));


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (user_id);


--
-- Name: vehicle_assignments vehicle_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_assignments
    ADD CONSTRAINT vehicle_assignments_pkey PRIMARY KEY (assignment_id);


--
-- Name: vehicle_hires vehicle_hires_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_hires
    ADD CONSTRAINT vehicle_hires_pkey PRIMARY KEY (hire_id);


--
-- Name: vehicle_hires vehicle_hires_trip_id_key; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_hires
    ADD CONSTRAINT vehicle_hires_trip_id_key UNIQUE (trip_id);


--
-- Name: vehicle_owners vehicle_owners_pkey; Type: CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_owners
    ADD CONSTRAINT vehicle_owners_pkey PRIMARY KEY (owner_id);


--
-- Name: accounting_accounts_account_code_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX accounting_accounts_account_code_key ON public.accounting_accounts USING btree (account_code);


--
-- Name: admins_email_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX admins_email_key ON public.admins USING btree (email);


--
-- Name: admins_username_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX admins_username_key ON public.admins USING btree (username);


--
-- Name: booking_quotation_snapshots_booking_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX booking_quotation_snapshots_booking_id_key ON public.booking_quotation_snapshots USING btree (booking_id);


--
-- Name: bookings_booking_number_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX bookings_booking_number_key ON public.bookings USING btree (booking_number);


--
-- Name: bookings_booking_reference_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX bookings_booking_reference_key ON public.bookings USING btree (booking_reference);


--
-- Name: deliveries_booking_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX deliveries_booking_id_key ON public.deliveries USING btree (booking_id);


--
-- Name: drivers_current_vehicle_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX drivers_current_vehicle_id_key ON public.drivers USING btree (current_vehicle_id);


--
-- Name: drivers_driver_code_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX drivers_driver_code_key ON public.drivers USING btree (driver_code);


--
-- Name: enquiries_booking_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX enquiries_booking_id_key ON public.enquiries USING btree (booking_id);


--
-- Name: enquiries_quotation_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX enquiries_quotation_id_key ON public.enquiries USING btree (quotation_id);


--
-- Name: eway_bills_trip_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX eway_bills_trip_id_key ON public.eway_bills USING btree (trip_id);


--
-- Name: financial_transactions_idempotency_key_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX financial_transactions_idempotency_key_key ON public.financial_transactions USING btree (idempotency_key);


--
-- Name: financial_transactions_reversal_of_transaction_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX financial_transactions_reversal_of_transaction_id_key ON public.financial_transactions USING btree (reversal_of_transaction_id);


--
-- Name: financial_transactions_voucher_number_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX financial_transactions_voucher_number_key ON public.financial_transactions USING btree (voucher_number);


--
-- Name: financial_tx_customer_payment_reference_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX financial_tx_customer_payment_reference_key ON public.financial_transactions USING btree (trip_id, reference_number) WHERE ((transaction_type = ANY (ARRAY['CUSTOMER_PAYMENT'::public."FinancialTransactionType", 'CLIENT_PAYMENT'::public."FinancialTransactionType"])) AND (reference_number IS NOT NULL) AND (status <> 'CANCELLED'::public."PaymentStatus"));


--
-- Name: idx_accounting_accounts_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_accounting_accounts_type ON public.accounting_accounts USING btree (account_type);


--
-- Name: idx_app_code; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX idx_app_code ON public.partner_applications USING btree (application_code);


--
-- Name: idx_app_email; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_app_email ON public.partner_applications USING btree (email);


--
-- Name: idx_app_phone; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_app_phone ON public.partner_applications USING btree (phone);


--
-- Name: idx_app_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_app_status ON public.partner_applications USING btree (status);


--
-- Name: idx_app_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_app_type ON public.partner_applications USING btree (partnership_type);


--
-- Name: idx_audit_action; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_audit_action ON public.audit_logs USING btree (action);


--
-- Name: idx_audit_created; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_audit_created ON public.audit_logs USING btree (created_at);


--
-- Name: idx_audit_entity; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_audit_entity ON public.audit_logs USING btree (entity_type, entity_id);


--
-- Name: idx_audit_user; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_audit_user ON public.audit_logs USING btree (user_id);


--
-- Name: idx_booking_assignments_booking_id; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_booking_assignments_booking_id ON public.booking_assignments USING btree (booking_id);


--
-- Name: idx_booking_assignments_created_at; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_booking_assignments_created_at ON public.booking_assignments USING btree (created_at);


--
-- Name: idx_booking_assignments_driver_id; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_booking_assignments_driver_id ON public.booking_assignments USING btree (assigned_driver_id);


--
-- Name: idx_booking_assignments_vehicle_id; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_booking_assignments_vehicle_id ON public.booking_assignments USING btree (assigned_vehicle_id);


--
-- Name: idx_booking_events_booking_id; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_booking_events_booking_id ON public.booking_events USING btree (booking_id);


--
-- Name: idx_booking_events_created_at; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_booking_events_created_at ON public.booking_events USING btree (created_at);


--
-- Name: idx_booking_events_event_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_booking_events_event_type ON public.booking_events USING btree (event_type);


--
-- Name: idx_booking_quotation_snapshot_quotation; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_booking_quotation_snapshot_quotation ON public.booking_quotation_snapshots USING btree (quotation_id);


--
-- Name: idx_bookings_booking_number; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_bookings_booking_number ON public.bookings USING btree (booking_number);


--
-- Name: idx_bookings_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_bookings_date ON public.bookings USING btree (pickup_date);


--
-- Name: idx_bookings_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_bookings_driver ON public.bookings USING btree (driver_id);


--
-- Name: idx_bookings_idempotency_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX idx_bookings_idempotency_key ON public.bookings USING btree (idempotency_key);


--
-- Name: idx_bookings_partner; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_bookings_partner ON public.bookings USING btree (partner_id);


--
-- Name: idx_bookings_reference; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_bookings_reference ON public.bookings USING btree (booking_reference);


--
-- Name: idx_bookings_settlement; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_bookings_settlement ON public.bookings USING btree (settlement_id);


--
-- Name: idx_bookings_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_bookings_status ON public.bookings USING btree (status);


--
-- Name: idx_bookings_user; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_bookings_user ON public.bookings USING btree (user_id);


--
-- Name: idx_bookings_vehicle; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_bookings_vehicle ON public.bookings USING btree (vehicle_id);


--
-- Name: idx_bookings_vehicle_owner; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_bookings_vehicle_owner ON public.bookings USING btree (vehicle_owner_id);


--
-- Name: idx_client_active; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_client_active ON public.clients USING btree (is_active);


--
-- Name: idx_client_code; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_client_code ON public.clients USING btree (client_code);


--
-- Name: idx_client_company; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_client_company ON public.clients USING btree (company_name);


--
-- Name: idx_client_email; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_client_email ON public.clients USING btree (email);


--
-- Name: idx_client_phone; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_client_phone ON public.clients USING btree (phone);


--
-- Name: idx_client_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_client_status ON public.clients USING btree (status);


--
-- Name: idx_commission_booking; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_commission_booking ON public.commission_records USING btree (booking_id);


--
-- Name: idx_commission_financial; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_commission_financial ON public.commission_records USING btree (trip_financial_id);


--
-- Name: idx_deliveries_booking; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_deliveries_booking ON public.deliveries USING btree (booking_id);


--
-- Name: idx_deliveries_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_deliveries_driver ON public.deliveries USING btree (driver_id);


--
-- Name: idx_deliveries_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_deliveries_status ON public.deliveries USING btree (current_status);


--
-- Name: idx_deliveries_vehicle; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_deliveries_vehicle ON public.deliveries USING btree (vehicle_id);


--
-- Name: idx_doc_expiry; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_doc_expiry ON public.partner_documents USING btree (expiry_date);


--
-- Name: idx_doc_partner; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_doc_partner ON public.partner_documents USING btree (partner_id);


--
-- Name: idx_doc_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_doc_type ON public.partner_documents USING btree (document_type);


--
-- Name: idx_driver_timeline_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_driver_timeline_date ON public.driver_timeline USING btree (created_at);


--
-- Name: idx_driver_timeline_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_driver_timeline_driver ON public.driver_timeline USING btree (driver_id);


--
-- Name: idx_driver_timeline_event; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_driver_timeline_event ON public.driver_timeline USING btree (event_type);


--
-- Name: idx_driver_tx_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_driver_tx_date ON public.driver_transactions USING btree (transaction_date);


--
-- Name: idx_driver_tx_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_driver_tx_driver ON public.driver_transactions USING btree (driver_id);


--
-- Name: idx_driver_tx_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_driver_tx_type ON public.driver_transactions USING btree (transaction_type);


--
-- Name: idx_drivers_alt_mobile; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_drivers_alt_mobile ON public.drivers USING btree (alternate_mobile);


--
-- Name: idx_drivers_city; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_drivers_city ON public.drivers USING btree (city);


--
-- Name: idx_drivers_code; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_drivers_code ON public.drivers USING btree (driver_code);


--
-- Name: idx_drivers_current_vehicle; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_drivers_current_vehicle ON public.drivers USING btree (current_vehicle_id);


--
-- Name: idx_drivers_license; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_drivers_license ON public.drivers USING btree (license_number);


--
-- Name: idx_drivers_mobile; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_drivers_mobile ON public.drivers USING btree (mobile);


--
-- Name: idx_drivers_partner; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_drivers_partner ON public.drivers USING btree (partner_id);


--
-- Name: idx_drivers_state; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_drivers_state ON public.drivers USING btree (state);


--
-- Name: idx_drivers_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_drivers_status ON public.drivers USING btree (status);


--
-- Name: idx_drivers_transport_owner; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_drivers_transport_owner ON public.drivers USING btree (transport_owner_id);


--
-- Name: idx_drivers_user; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_drivers_user ON public.drivers USING btree (user_id);


--
-- Name: idx_drv_assign_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_drv_assign_driver ON public.driver_assignments USING btree (driver_id);


--
-- Name: idx_drv_assign_partner; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_drv_assign_partner ON public.driver_assignments USING btree (partner_id);


--
-- Name: idx_drv_assign_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_drv_assign_status ON public.driver_assignments USING btree (status);


--
-- Name: idx_enquiries_booking; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiries_booking ON public.enquiries USING btree (booking_id);


--
-- Name: idx_enquiries_created; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiries_created ON public.enquiries USING btree (created_at);


--
-- Name: idx_enquiries_customer; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiries_customer ON public.enquiries USING btree (customer_id);


--
-- Name: idx_enquiries_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiries_driver ON public.enquiries USING btree (assigned_driver_id);


--
-- Name: idx_enquiries_idempotency_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX idx_enquiries_idempotency_key ON public.enquiries USING btree (idempotency_key);


--
-- Name: idx_enquiries_mobile; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiries_mobile ON public.enquiries USING btree (customer_mobile);


--
-- Name: idx_enquiries_number; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX idx_enquiries_number ON public.enquiries USING btree (enquiry_number);


--
-- Name: idx_enquiries_partner; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiries_partner ON public.enquiries USING btree (assigned_partner_id);


--
-- Name: idx_enquiries_pickup_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiries_pickup_date ON public.enquiries USING btree (pickup_date);


--
-- Name: idx_enquiries_price_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiries_price_status ON public.enquiries USING btree (price_status);


--
-- Name: idx_enquiries_session; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiries_session ON public.enquiries USING btree (session_key);


--
-- Name: idx_enquiries_source; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiries_source ON public.enquiries USING btree (source);


--
-- Name: idx_enquiries_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiries_status ON public.enquiries USING btree (status);


--
-- Name: idx_enquiries_vehicle; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiries_vehicle ON public.enquiries USING btree (assigned_vehicle_id);


--
-- Name: idx_enquiries_workflow_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiries_workflow_type ON public.enquiries USING btree (workflow_type);


--
-- Name: idx_enquiry_events_created; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiry_events_created ON public.enquiry_events USING btree (created_at);


--
-- Name: idx_enquiry_events_enquiry; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiry_events_enquiry ON public.enquiry_events USING btree (enquiry_id, created_at);


--
-- Name: idx_enquiry_events_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiry_events_type ON public.enquiry_events USING btree (event_type);


--
-- Name: idx_enquiry_followups_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiry_followups_date ON public.enquiry_followups USING btree (followup_date);


--
-- Name: idx_enquiry_followups_enquiry; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiry_followups_enquiry ON public.enquiry_followups USING btree (enquiry_id);


--
-- Name: idx_enquiry_followups_staff; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_enquiry_followups_staff ON public.enquiry_followups USING btree (assigned_staff_id);


--
-- Name: idx_eway_bill_number; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_eway_bill_number ON public.eway_bills USING btree (eway_bill_number);


--
-- Name: idx_eway_bill_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_eway_bill_trip ON public.eway_bills USING btree (trip_id);


--
-- Name: idx_financial_tx_booking; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_financial_tx_booking ON public.financial_transactions USING btree (booking_id);


--
-- Name: idx_financial_tx_created; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_financial_tx_created ON public.financial_transactions USING btree (created_at);


--
-- Name: idx_financial_tx_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_financial_tx_date ON public.financial_transactions USING btree (transaction_date);


--
-- Name: idx_financial_tx_financial; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_financial_tx_financial ON public.financial_transactions USING btree (trip_financial_id);


--
-- Name: idx_financial_tx_from; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_financial_tx_from ON public.financial_transactions USING btree (from_party);


--
-- Name: idx_financial_tx_invoice; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_financial_tx_invoice ON public.financial_transactions USING btree (invoice_id);


--
-- Name: idx_financial_tx_to; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_financial_tx_to ON public.financial_transactions USING btree (to_party);


--
-- Name: idx_financial_tx_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_financial_tx_trip ON public.financial_transactions USING btree (trip_id);


--
-- Name: idx_financial_tx_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_financial_tx_type ON public.financial_transactions USING btree (transaction_type);


--
-- Name: idx_incident_trip_reported; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_incident_trip_reported ON public.trip_incidents USING btree (trip_id, reported_at);


--
-- Name: idx_incident_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_incident_type ON public.trip_incidents USING btree (incident_type);


--
-- Name: idx_invoice_line_items_invoice; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_invoice_line_items_invoice ON public.invoice_line_items USING btree (invoice_id);


--
-- Name: idx_invoice_line_items_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_invoice_line_items_trip ON public.invoice_line_items USING btree (trip_id);


--
-- Name: idx_invoices_booking; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_invoices_booking ON public.invoices USING btree (booking_id);


--
-- Name: idx_invoices_number; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_invoices_number ON public.invoices USING btree (invoice_number);


--
-- Name: idx_invoices_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_invoices_status ON public.invoices USING btree (status);


--
-- Name: idx_invoices_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_invoices_trip ON public.invoices USING btree (trip_id);


--
-- Name: idx_invoices_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_invoices_type ON public.invoices USING btree (invoice_type);


--
-- Name: idx_journal_entries_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_journal_entries_date ON public.journal_entries USING btree (posting_date);


--
-- Name: idx_journal_entries_source; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_journal_entries_source ON public.journal_entries USING btree (source_type, source_id);


--
-- Name: idx_journal_lines_account; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_journal_lines_account ON public.journal_lines USING btree (account_id);


--
-- Name: idx_journal_lines_journal; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_journal_lines_journal ON public.journal_lines USING btree (journal_id);


--
-- Name: idx_ledger_booking; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_ledger_booking ON public.partner_ledger USING btree (booking_id);


--
-- Name: idx_ledger_created; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_ledger_created ON public.partner_ledger USING btree (created_at);


--
-- Name: idx_ledger_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_ledger_date ON public.partner_ledger USING btree (date);


--
-- Name: idx_ledger_partner; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_ledger_partner ON public.partner_ledger USING btree (partner_id);


--
-- Name: idx_ledger_txn_id; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_ledger_txn_id ON public.partner_ledger USING btree (transaction_id);


--
-- Name: idx_ledger_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_ledger_type ON public.partner_ledger USING btree (transaction_type);


--
-- Name: idx_opening_balance_party; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_opening_balance_party ON public.party_opening_balances USING btree (party_type, party_id);


--
-- Name: idx_otp_created; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_otp_created ON public.otp_verifications USING btree (created_at);


--
-- Name: idx_otp_expires; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_otp_expires ON public.otp_verifications USING btree (expires_at);


--
-- Name: idx_otp_phone; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_otp_phone ON public.otp_verifications USING btree (phone);


--
-- Name: idx_otp_user; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_otp_user ON public.otp_verifications USING btree (user_id);


--
-- Name: idx_partner_active; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_partner_active ON public.partners USING btree (is_active);


--
-- Name: idx_partner_capability; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_partner_capability ON public.partners USING btree (partner_capability);


--
-- Name: idx_partner_city; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_partner_city ON public.partners USING btree (city);


--
-- Name: idx_partner_code; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_partner_code ON public.partners USING btree (partner_code);


--
-- Name: idx_partner_mobile; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_partner_mobile ON public.partners USING btree (mobile);


--
-- Name: idx_partner_state; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_partner_state ON public.partners USING btree (state);


--
-- Name: idx_partner_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_partner_status ON public.partners USING btree (status);


--
-- Name: idx_password_reset_expires; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_password_reset_expires ON public.password_reset_tokens USING btree (expires_at);


--
-- Name: idx_password_reset_user; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_password_reset_user ON public.password_reset_tokens USING btree (user_id);


--
-- Name: idx_payment_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_payment_date ON public.partner_payments USING btree (date);


--
-- Name: idx_payment_number; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_payment_number ON public.partner_payments USING btree (payment_number);


--
-- Name: idx_payment_partner; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_payment_partner ON public.partner_payments USING btree (partner_id);


--
-- Name: idx_payment_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_payment_status ON public.partner_payments USING btree (status);


--
-- Name: idx_petrol_pump_active; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_petrol_pump_active ON public.petrol_pumps USING btree (is_active);


--
-- Name: idx_petrol_pump_code; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_petrol_pump_code ON public.petrol_pumps USING btree (pump_code);


--
-- Name: idx_petrol_pump_name; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_petrol_pump_name ON public.petrol_pumps USING btree (pump_name);


--
-- Name: idx_petrol_pump_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_petrol_pump_status ON public.petrol_pumps USING btree (status);


--
-- Name: idx_pp_bill_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_bill_date ON public.petrol_pump_bills USING btree (bill_date);


--
-- Name: idx_pp_bill_number; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_bill_number ON public.petrol_pump_bills USING btree (bill_number);


--
-- Name: idx_pp_bill_pump; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_bill_pump ON public.petrol_pump_bills USING btree (pump_id);


--
-- Name: idx_pp_bill_pump_period; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_bill_pump_period ON public.petrol_pump_bills USING btree (pump_id, period_start, period_end);


--
-- Name: idx_pp_bill_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_bill_status ON public.petrol_pump_bills USING btree (status);


--
-- Name: idx_pp_fuel_bill; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_fuel_bill ON public.petrol_pump_fuel_transactions USING btree (bill_id);


--
-- Name: idx_pp_fuel_billed; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_fuel_billed ON public.petrol_pump_fuel_transactions USING btree (is_billed);


--
-- Name: idx_pp_fuel_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_fuel_date ON public.petrol_pump_fuel_transactions USING btree (fuel_date);


--
-- Name: idx_pp_fuel_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_fuel_driver ON public.petrol_pump_fuel_transactions USING btree (driver_id);


--
-- Name: idx_pp_fuel_pump; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_fuel_pump ON public.petrol_pump_fuel_transactions USING btree (pump_id);


--
-- Name: idx_pp_fuel_pump_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_fuel_pump_date ON public.petrol_pump_fuel_transactions USING btree (pump_id, fuel_date);


--
-- Name: idx_pp_fuel_pump_unbilled; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_fuel_pump_unbilled ON public.petrol_pump_fuel_transactions USING btree (pump_id, is_billed, fuel_date);


--
-- Name: idx_pp_fuel_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_fuel_trip ON public.petrol_pump_fuel_transactions USING btree (trip_id);


--
-- Name: idx_pp_fuel_vehicle; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_fuel_vehicle ON public.petrol_pump_fuel_transactions USING btree (vehicle_id);


--
-- Name: idx_pp_payment_bill; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_payment_bill ON public.petrol_pump_payments USING btree (bill_id);


--
-- Name: idx_pp_payment_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_payment_date ON public.petrol_pump_payments USING btree (payment_date);


--
-- Name: idx_pp_payment_number; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_payment_number ON public.petrol_pump_payments USING btree (payment_number);


--
-- Name: idx_pp_payment_pump; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_payment_pump ON public.petrol_pump_payments USING btree (pump_id);


--
-- Name: idx_pp_payment_pump_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_pp_payment_pump_date ON public.petrol_pump_payments USING btree (pump_id, payment_date);


--
-- Name: idx_quotation_charges_quotation; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_quotation_charges_quotation ON public.quotation_charges USING btree (quotation_id);


--
-- Name: idx_quotation_milestones_quotation; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_quotation_milestones_quotation ON public.quotation_milestones USING btree (quotation_id);


--
-- Name: idx_quotation_versions_quotation; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_quotation_versions_quotation ON public.quotation_versions USING btree (quotation_id);


--
-- Name: idx_quotations_enquiry; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_quotations_enquiry ON public.quotations USING btree (enquiry_id);


--
-- Name: idx_quotations_number; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_quotations_number ON public.quotations USING btree (quotation_number);


--
-- Name: idx_quotations_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_quotations_status ON public.quotations USING btree (status);


--
-- Name: idx_reservations_booking; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_reservations_booking ON public.reservations USING btree (booking_id);


--
-- Name: idx_reservations_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_reservations_driver ON public.reservations USING btree (driver_id);


--
-- Name: idx_reservations_enquiry; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_reservations_enquiry ON public.reservations USING btree (enquiry_id);


--
-- Name: idx_reservations_expires; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_reservations_expires ON public.reservations USING btree (expires_at);


--
-- Name: idx_reservations_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_reservations_status ON public.reservations USING btree (status);


--
-- Name: idx_reservations_vehicle; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_reservations_vehicle ON public.reservations USING btree (vehicle_id);


--
-- Name: idx_settlement_month_year; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_settlement_month_year ON public.settlements USING btree (month, year);


--
-- Name: idx_settlement_number; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_settlement_number ON public.settlements USING btree (settlement_number);


--
-- Name: idx_settlement_partner; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_settlement_partner ON public.settlements USING btree (partner_id);


--
-- Name: idx_settlement_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_settlement_status ON public.settlements USING btree (status);


--
-- Name: idx_trip_advance_booking; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_advance_booking ON public.trip_advances USING btree (booking_id);


--
-- Name: idx_trip_advance_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_advance_driver ON public.trip_advances USING btree (driver_id);


--
-- Name: idx_trip_advance_financial; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_advance_financial ON public.trip_advances USING btree (trip_financial_id);


--
-- Name: idx_trip_advance_owner; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_advance_owner ON public.trip_advances USING btree (transport_owner_id);


--
-- Name: idx_trip_advance_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_advance_trip ON public.trip_advances USING btree (trip_id);


--
-- Name: idx_trip_dispatch_at; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_dispatch_at ON public.trip_dispatches USING btree (dispatched_at);


--
-- Name: idx_trip_dispatch_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_dispatch_trip ON public.trip_dispatches USING btree (trip_id);


--
-- Name: idx_trip_documents_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_documents_status ON public.trip_documents USING btree (document_status);


--
-- Name: idx_trip_documents_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_documents_trip ON public.trip_documents USING btree (trip_id);


--
-- Name: idx_trip_documents_trip_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX idx_trip_documents_trip_type ON public.trip_documents USING btree (trip_id, document_type);


--
-- Name: idx_trip_expenses_paid_by; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_expenses_paid_by ON public.trip_expenses USING btree (paid_by);


--
-- Name: idx_trip_expenses_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_expenses_trip ON public.trip_expenses USING btree (trip_id);


--
-- Name: idx_trip_expenses_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_expenses_type ON public.trip_expenses USING btree (expense_type);


--
-- Name: idx_trip_financial_booking; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_financial_booking ON public.trip_financials USING btree (booking_id);


--
-- Name: idx_trip_financial_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_financial_status ON public.trip_financials USING btree (status);


--
-- Name: idx_trip_financial_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_financial_trip ON public.trip_financials USING btree (trip_id);


--
-- Name: idx_trip_insurance_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_insurance_trip ON public.trip_insurances USING btree (trip_id);


--
-- Name: idx_trip_payments_category; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_payments_category ON public.trip_payments USING btree (payment_category);


--
-- Name: idx_trip_payments_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_payments_trip ON public.trip_payments USING btree (trip_id);


--
-- Name: idx_trip_payments_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_payments_type ON public.trip_payments USING btree (payment_type);


--
-- Name: idx_trip_settlement_booking; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_settlement_booking ON public.trip_settlements USING btree (booking_id);


--
-- Name: idx_trip_settlement_financial; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_settlement_financial ON public.trip_settlements USING btree (trip_financial_id);


--
-- Name: idx_trip_settlement_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_settlement_trip ON public.trip_settlements USING btree (trip_id);


--
-- Name: idx_trip_timeline_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_timeline_date ON public.trip_timeline USING btree (created_at);


--
-- Name: idx_trip_timeline_event; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_timeline_event ON public.trip_timeline USING btree (event_type);


--
-- Name: idx_trip_timeline_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trip_timeline_trip ON public.trip_timeline USING btree (trip_id);


--
-- Name: idx_trips_booking; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trips_booking ON public.trips USING btree (booking_id);


--
-- Name: idx_trips_booking_operational; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trips_booking_operational ON public.trips USING btree (booking_id) WHERE (booking_id IS NOT NULL);


--
-- Name: idx_trips_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trips_date ON public.trips USING btree (trip_date);


--
-- Name: idx_trips_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trips_driver ON public.trips USING btree (driver_id);


--
-- Name: idx_trips_enquiry; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trips_enquiry ON public.trips USING btree (enquiry_id);


--
-- Name: idx_trips_hire_queue; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trips_hire_queue ON public.trips USING btree (status, trip_date DESC, trip_id DESC);


--
-- Name: idx_trips_number; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trips_number ON public.trips USING btree (trip_number);


--
-- Name: idx_trips_owner; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trips_owner ON public.trips USING btree (transport_owner_id);


--
-- Name: idx_trips_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trips_status ON public.trips USING btree (status);


--
-- Name: idx_trips_user; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trips_user ON public.trips USING btree (user_id);


--
-- Name: idx_trips_vehicle; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_trips_vehicle ON public.trips USING btree (vehicle_id);


--
-- Name: idx_users_email; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_users_email ON public.users USING btree (email);


--
-- Name: idx_users_phone; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_users_phone ON public.users USING btree (phone);


--
-- Name: idx_users_role; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_users_role ON public.users USING btree (role);


--
-- Name: idx_veh_assign_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_veh_assign_driver ON public.vehicle_assignments USING btree (driver_id);


--
-- Name: idx_veh_assign_owner_override; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_veh_assign_owner_override ON public.vehicle_assignments USING btree (owner_override) WHERE (owner_override = true);


--
-- Name: idx_veh_assign_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_veh_assign_status ON public.vehicle_assignments USING btree (status);


--
-- Name: idx_veh_assign_vehicle; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_veh_assign_vehicle ON public.vehicle_assignments USING btree (vehicle_id);


--
-- Name: idx_vehicle_assignments_unique_active_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX idx_vehicle_assignments_unique_active_driver ON public.vehicle_assignments USING btree (driver_id) WHERE (status = 'active'::text);


--
-- Name: INDEX idx_vehicle_assignments_unique_active_driver; Type: COMMENT; Schema: public; Owner: rahulraj
--

COMMENT ON INDEX public.idx_vehicle_assignments_unique_active_driver IS 'One active vehicle assignment per driver (history rows stay unlimited)';


--
-- Name: idx_vehicle_assignments_unique_active_vehicle; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX idx_vehicle_assignments_unique_active_vehicle ON public.vehicle_assignments USING btree (vehicle_id) WHERE (status = 'active'::text);


--
-- Name: INDEX idx_vehicle_assignments_unique_active_vehicle; Type: COMMENT; Schema: public; Owner: rahulraj
--

COMMENT ON INDEX public.idx_vehicle_assignments_unique_active_vehicle IS 'One active driver assignment per vehicle (history rows stay unlimited)';


--
-- Name: idx_vehicle_change_trip_seq; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_change_trip_seq ON public.trip_vehicle_changes USING btree (trip_id, sequence);


--
-- Name: idx_vehicle_hires_billing; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_hires_billing ON public.vehicle_hires USING btree (billing_to);


--
-- Name: idx_vehicle_hires_created; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_hires_created ON public.vehicle_hires USING btree (created_at);


--
-- Name: idx_vehicle_hires_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_hires_driver ON public.vehicle_hires USING btree (driver_id);


--
-- Name: idx_vehicle_hires_model; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_hires_model ON public.vehicle_hires USING btree (business_model);


--
-- Name: idx_vehicle_hires_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_hires_trip ON public.vehicle_hires USING btree (trip_id);


--
-- Name: idx_vehicle_hires_vehicle; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_hires_vehicle ON public.vehicle_hires USING btree (vehicle_id);


--
-- Name: idx_vehicle_hires_vendor; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_hires_vendor ON public.vehicle_hires USING btree (vendor_id);


--
-- Name: idx_vehicle_owner_active; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_owner_active ON public.vehicle_owners USING btree (is_active);


--
-- Name: idx_vehicle_owner_city; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_owner_city ON public.vehicle_owners USING btree (city);


--
-- Name: idx_vehicle_owner_code; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_owner_code ON public.vehicle_owners USING btree (owner_code);


--
-- Name: idx_vehicle_owner_mobile; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_owner_mobile ON public.vehicle_owners USING btree (mobile);


--
-- Name: idx_vehicle_owner_partner_link; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_owner_partner_link ON public.vehicle_owners USING btree (partner_link);


--
-- Name: idx_vehicle_owner_state; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_owner_state ON public.vehicle_owners USING btree (state);


--
-- Name: idx_vehicle_owner_status; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_owner_status ON public.vehicle_owners USING btree (status);


--
-- Name: idx_vehicle_owner_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicle_owner_type ON public.vehicle_owners USING btree (owner_type);


--
-- Name: idx_vehicles_available; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicles_available ON public.transport_vehicles USING btree (is_available);


--
-- Name: idx_vehicles_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicles_driver ON public.transport_vehicles USING btree (driver_id);


--
-- Name: idx_vehicles_fitness_expiry; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicles_fitness_expiry ON public.transport_vehicles USING btree (fitness_expiry);


--
-- Name: idx_vehicles_insurance_expiry; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicles_insurance_expiry ON public.transport_vehicles USING btree (insurance_expiry);


--
-- Name: idx_vehicles_number; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicles_number ON public.transport_vehicles USING btree (vehicle_number);


--
-- Name: idx_vehicles_owner; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicles_owner ON public.transport_vehicles USING btree (owner_id);


--
-- Name: idx_vehicles_partner; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicles_partner ON public.transport_vehicles USING btree (partner_id);


--
-- Name: idx_vehicles_permit_expiry; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicles_permit_expiry ON public.transport_vehicles USING btree (permit_expiry);


--
-- Name: idx_vehicles_type; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE INDEX idx_vehicles_type ON public.transport_vehicles USING btree (vehicle_type);


--
-- Name: invoices_booking_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX invoices_booking_id_key ON public.invoices USING btree (booking_id);


--
-- Name: invoices_invoice_number_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX invoices_invoice_number_key ON public.invoices USING btree (invoice_number);


--
-- Name: invoices_one_dispatch_invoice_per_trip; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX invoices_one_dispatch_invoice_per_trip ON public.invoices USING btree (trip_id) WHERE ((trip_id IS NOT NULL) AND (document_kind = 'INTERNAL_CUSTOMER_INVOICE'::text));


--
-- Name: journal_entries_reference_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX journal_entries_reference_key ON public.journal_entries USING btree (reference);


--
-- Name: partner_ledger_transaction_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX partner_ledger_transaction_id_key ON public.partner_ledger USING btree (transaction_id);


--
-- Name: partner_payments_payment_number_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX partner_payments_payment_number_key ON public.partner_payments USING btree (payment_number);


--
-- Name: partners_partner_code_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX partners_partner_code_key ON public.partners USING btree (partner_code);


--
-- Name: password_reset_tokens_token_hash_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX password_reset_tokens_token_hash_key ON public.password_reset_tokens USING btree (token_hash);


--
-- Name: petrol_pump_bills_bill_number_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX petrol_pump_bills_bill_number_key ON public.petrol_pump_bills USING btree (bill_number);


--
-- Name: petrol_pump_payments_idempotency_key_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX petrol_pump_payments_idempotency_key_key ON public.petrol_pump_payments USING btree (idempotency_key);


--
-- Name: petrol_pump_payments_payment_number_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX petrol_pump_payments_payment_number_key ON public.petrol_pump_payments USING btree (payment_number);


--
-- Name: petrol_pumps_pump_code_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX petrol_pumps_pump_code_key ON public.petrol_pumps USING btree (pump_code);


--
-- Name: quotation_versions_quotation_id_version_number_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX quotation_versions_quotation_id_version_number_key ON public.quotation_versions USING btree (quotation_id, version_number);


--
-- Name: quotations_enquiry_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX quotations_enquiry_id_key ON public.quotations USING btree (enquiry_id);


--
-- Name: quotations_quotation_number_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX quotations_quotation_number_key ON public.quotations USING btree (quotation_number);


--
-- Name: settlements_settlement_number_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX settlements_settlement_number_key ON public.settlements USING btree (settlement_number);


--
-- Name: transport_vehicles_vehicle_code_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX transport_vehicles_vehicle_code_key ON public.transport_vehicles USING btree (vehicle_code);


--
-- Name: transport_vehicles_vehicle_number_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX transport_vehicles_vehicle_number_key ON public.transport_vehicles USING btree (vehicle_number);


--
-- Name: trip_dispatches_eway_bill_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX trip_dispatches_eway_bill_id_key ON public.trip_dispatches USING btree (eway_bill_id);


--
-- Name: trip_dispatches_insurance_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX trip_dispatches_insurance_id_key ON public.trip_dispatches USING btree (insurance_id);


--
-- Name: trip_dispatches_invoice_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX trip_dispatches_invoice_id_key ON public.trip_dispatches USING btree (invoice_id);


--
-- Name: trip_dispatches_trip_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX trip_dispatches_trip_id_key ON public.trip_dispatches USING btree (trip_id);


--
-- Name: trip_financials_booking_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX trip_financials_booking_id_key ON public.trip_financials USING btree (booking_id);


--
-- Name: trip_financials_booking_id_unique; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX trip_financials_booking_id_unique ON public.trip_financials USING btree (booking_id) WHERE (booking_id IS NOT NULL);


--
-- Name: trip_insurances_trip_id_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX trip_insurances_trip_id_key ON public.trip_insurances USING btree (trip_id);


--
-- Name: trips_trip_number_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX trips_trip_number_key ON public.trips USING btree (trip_number);


--
-- Name: uniq_document_sequence_type_year; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX uniq_document_sequence_type_year ON public.document_sequences USING btree (document_type, year);


--
-- Name: uniq_opening_balance_party_date; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX uniq_opening_balance_party_date ON public.party_opening_balances USING btree (party_type, party_id, as_of_date);


--
-- Name: uniq_pp_fuel_pump_receipt; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX uniq_pp_fuel_pump_receipt ON public.petrol_pump_fuel_transactions USING btree (pump_id, receipt_number);


--
-- Name: uniq_pp_payment_pump_ref; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX uniq_pp_payment_pump_ref ON public.petrol_pump_payments USING btree (pump_id, reference_number);


--
-- Name: uq_reservations_active_driver; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX uq_reservations_active_driver ON public.reservations USING btree (driver_id) WHERE ((status = 'ACTIVE'::public."ReservationStatus") AND (driver_id IS NOT NULL));


--
-- Name: uq_reservations_active_enquiry; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX uq_reservations_active_enquiry ON public.reservations USING btree (enquiry_id) WHERE ((status = 'ACTIVE'::public."ReservationStatus") AND (enquiry_id IS NOT NULL));


--
-- Name: uq_reservations_active_vehicle; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX uq_reservations_active_vehicle ON public.reservations USING btree (vehicle_id) WHERE ((status = 'ACTIVE'::public."ReservationStatus") AND (vehicle_id IS NOT NULL));


--
-- Name: uq_trips_enquiry_reservation; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX uq_trips_enquiry_reservation ON public.trips USING btree (enquiry_id) WHERE (enquiry_id IS NOT NULL);


--
-- Name: users_email_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX users_email_key ON public.users USING btree (email);


--
-- Name: users_phone_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX users_phone_key ON public.users USING btree (phone);


--
-- Name: vehicle_owners_owner_code_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX vehicle_owners_owner_code_key ON public.vehicle_owners USING btree (owner_code);


--
-- Name: vehicle_owners_partner_link_key; Type: INDEX; Schema: public; Owner: rahulraj
--

CREATE UNIQUE INDEX vehicle_owners_partner_link_key ON public.vehicle_owners USING btree (partner_link);


--
-- Name: drivers trg_driver_availability_guard; Type: TRIGGER; Schema: public; Owner: rahulraj
--

CREATE TRIGGER trg_driver_availability_guard BEFORE UPDATE OF status, is_available ON public.drivers FOR EACH ROW EXECUTE FUNCTION public.check_driver_availability_on_trip();


--
-- Name: drivers trg_driver_license_unique; Type: TRIGGER; Schema: public; Owner: rahulraj
--

CREATE TRIGGER trg_driver_license_unique BEFORE INSERT OR UPDATE OF license_number ON public.drivers FOR EACH ROW EXECUTE FUNCTION public.check_driver_license_unique();


--
-- Name: drivers trg_driver_mobile_unique; Type: TRIGGER; Schema: public; Owner: rahulraj
--

CREATE TRIGGER trg_driver_mobile_unique BEFORE INSERT OR UPDATE OF mobile ON public.drivers FOR EACH ROW EXECUTE FUNCTION public.check_driver_mobile_unique();


--
-- Name: drivers trg_driver_vehicle_assignment_guard; Type: TRIGGER; Schema: public; Owner: rahulraj
--

CREATE TRIGGER trg_driver_vehicle_assignment_guard BEFORE UPDATE OF current_vehicle_id ON public.drivers FOR EACH ROW EXECUTE FUNCTION public.check_driver_vehicle_assignment();


--
-- Name: transport_vehicles trg_transport_vehicle_number_unique; Type: TRIGGER; Schema: public; Owner: rahulraj
--

CREATE TRIGGER trg_transport_vehicle_number_unique BEFORE INSERT OR UPDATE OF vehicle_number ON public.transport_vehicles FOR EACH ROW EXECUTE FUNCTION public.check_transport_vehicle_number_unique();


--
-- Name: drivers trg_validate_driver_mobile; Type: TRIGGER; Schema: public; Owner: rahulraj
--

CREATE TRIGGER trg_validate_driver_mobile BEFORE INSERT OR UPDATE OF mobile ON public.drivers FOR EACH ROW EXECUTE FUNCTION public.validate_driver_mobile_format();


--
-- Name: transport_vehicles trg_validate_transport_vehicle_number; Type: TRIGGER; Schema: public; Owner: rahulraj
--

CREATE TRIGGER trg_validate_transport_vehicle_number BEFORE INSERT OR UPDATE OF vehicle_number ON public.transport_vehicles FOR EACH ROW EXECUTE FUNCTION public.validate_transport_vehicle_number_format();


--
-- Name: vehicle_owners trg_validate_vehicle_owner_mobile; Type: TRIGGER; Schema: public; Owner: rahulraj
--

CREATE TRIGGER trg_validate_vehicle_owner_mobile BEFORE INSERT OR UPDATE OF mobile ON public.vehicle_owners FOR EACH ROW EXECUTE FUNCTION public.validate_vehicle_owner_mobile_format();


--
-- Name: transport_vehicles trg_vehicle_driver_assignment_guard; Type: TRIGGER; Schema: public; Owner: rahulraj
--

CREATE TRIGGER trg_vehicle_driver_assignment_guard BEFORE UPDATE OF driver_id ON public.transport_vehicles FOR EACH ROW EXECUTE FUNCTION public.check_vehicle_driver_assignment();


--
-- Name: vehicle_owners trg_vehicle_owner_delete_protect; Type: TRIGGER; Schema: public; Owner: rahulraj
--

CREATE TRIGGER trg_vehicle_owner_delete_protect BEFORE DELETE ON public.vehicle_owners FOR EACH ROW EXECUTE FUNCTION public.check_vehicle_owner_delete_dependencies();


--
-- Name: vehicle_owners trg_vehicle_owner_mobile_unique; Type: TRIGGER; Schema: public; Owner: rahulraj
--

CREATE TRIGGER trg_vehicle_owner_mobile_unique BEFORE INSERT OR UPDATE OF mobile ON public.vehicle_owners FOR EACH ROW EXECUTE FUNCTION public.check_vehicle_owner_mobile_unique();


--
-- Name: invoice_line_items update_invoice_line_items_updated_at; Type: TRIGGER; Schema: public; Owner: rahulraj
--

CREATE TRIGGER update_invoice_line_items_updated_at BEFORE UPDATE ON public.invoice_line_items FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: booking_assignments booking_assignments_assigned_by_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.booking_assignments
    ADD CONSTRAINT booking_assignments_assigned_by_admin_id_fkey FOREIGN KEY (assigned_by_admin_id) REFERENCES public.admins(admin_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: booking_assignments booking_assignments_assigned_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.booking_assignments
    ADD CONSTRAINT booking_assignments_assigned_driver_id_fkey FOREIGN KEY (assigned_driver_id) REFERENCES public.drivers(driver_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: booking_assignments booking_assignments_assigned_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.booking_assignments
    ADD CONSTRAINT booking_assignments_assigned_vehicle_id_fkey FOREIGN KEY (assigned_vehicle_id) REFERENCES public.transport_vehicles(vehicle_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: booking_assignments booking_assignments_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.booking_assignments
    ADD CONSTRAINT booking_assignments_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: booking_events booking_events_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.booking_events
    ADD CONSTRAINT booking_events_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: booking_quotation_snapshots booking_quotation_snapshots_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.booking_quotation_snapshots
    ADD CONSTRAINT booking_quotation_snapshots_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: booking_quotation_snapshots booking_quotation_snapshots_quotation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.booking_quotation_snapshots
    ADD CONSTRAINT booking_quotation_snapshots_quotation_id_fkey FOREIGN KEY (quotation_id) REFERENCES public.quotations(quotation_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: bookings bookings_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(driver_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: bookings bookings_partner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES public.partners(partner_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: bookings bookings_settlement_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_settlement_id_fkey FOREIGN KEY (settlement_id) REFERENCES public.settlements(settlement_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: bookings bookings_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: bookings bookings_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.transport_vehicles(vehicle_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: bookings bookings_vehicle_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_vehicle_owner_id_fkey FOREIGN KEY (vehicle_owner_id) REFERENCES public.vehicle_owners(owner_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: commission_records commission_records_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.commission_records
    ADD CONSTRAINT commission_records_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: commission_records commission_records_trip_financial_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.commission_records
    ADD CONSTRAINT commission_records_trip_financial_id_fkey FOREIGN KEY (trip_financial_id) REFERENCES public.trip_financials(trip_financial_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: deliveries deliveries_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: deliveries deliveries_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(driver_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: deliveries deliveries_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.transport_vehicles(vehicle_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: driver_assignments driver_assignments_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.driver_assignments
    ADD CONSTRAINT driver_assignments_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(driver_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: driver_assignments driver_assignments_partner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.driver_assignments
    ADD CONSTRAINT driver_assignments_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES public.partners(partner_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: driver_timeline driver_timeline_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.driver_timeline
    ADD CONSTRAINT driver_timeline_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(driver_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: driver_transactions driver_transactions_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.driver_transactions
    ADD CONSTRAINT driver_transactions_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(driver_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: drivers drivers_current_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_current_vehicle_id_fkey FOREIGN KEY (current_vehicle_id) REFERENCES public.transport_vehicles(vehicle_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: drivers drivers_partner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES public.partners(partner_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: drivers drivers_transport_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_transport_owner_id_fkey FOREIGN KEY (transport_owner_id) REFERENCES public.vehicle_owners(owner_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: drivers drivers_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: enquiries enquiries_assigned_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiries
    ADD CONSTRAINT enquiries_assigned_driver_id_fkey FOREIGN KEY (assigned_driver_id) REFERENCES public.drivers(driver_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: enquiries enquiries_assigned_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiries
    ADD CONSTRAINT enquiries_assigned_owner_id_fkey FOREIGN KEY (assigned_owner_id) REFERENCES public.vehicle_owners(owner_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: enquiries enquiries_assigned_partner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiries
    ADD CONSTRAINT enquiries_assigned_partner_id_fkey FOREIGN KEY (assigned_partner_id) REFERENCES public.partners(partner_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: enquiries enquiries_assigned_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiries
    ADD CONSTRAINT enquiries_assigned_vehicle_id_fkey FOREIGN KEY (assigned_vehicle_id) REFERENCES public.transport_vehicles(vehicle_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: enquiries enquiries_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiries
    ADD CONSTRAINT enquiries_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: enquiries enquiries_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiries
    ADD CONSTRAINT enquiries_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.users(user_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: enquiries enquiries_quotation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiries
    ADD CONSTRAINT enquiries_quotation_id_fkey FOREIGN KEY (quotation_id) REFERENCES public.quotations(quotation_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: enquiries enquiries_quoted_by_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiries
    ADD CONSTRAINT enquiries_quoted_by_admin_id_fkey FOREIGN KEY (quoted_by_admin_id) REFERENCES public.admins(admin_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: enquiries enquiries_requested_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiries
    ADD CONSTRAINT enquiries_requested_vehicle_id_fkey FOREIGN KEY (requested_vehicle_id) REFERENCES public.transport_vehicles(vehicle_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: enquiry_events enquiry_events_enquiry_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiry_events
    ADD CONSTRAINT enquiry_events_enquiry_id_fkey FOREIGN KEY (enquiry_id) REFERENCES public.enquiries(enquiry_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: enquiry_followups enquiry_followups_assigned_staff_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiry_followups
    ADD CONSTRAINT enquiry_followups_assigned_staff_id_fkey FOREIGN KEY (assigned_staff_id) REFERENCES public.admins(admin_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: enquiry_followups enquiry_followups_created_by_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiry_followups
    ADD CONSTRAINT enquiry_followups_created_by_admin_id_fkey FOREIGN KEY (created_by_admin_id) REFERENCES public.admins(admin_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: enquiry_followups enquiry_followups_enquiry_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.enquiry_followups
    ADD CONSTRAINT enquiry_followups_enquiry_id_fkey FOREIGN KEY (enquiry_id) REFERENCES public.enquiries(enquiry_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: eway_bills eway_bills_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.eway_bills
    ADD CONSTRAINT eway_bills_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.trip_documents(document_id) ON DELETE SET NULL;


--
-- Name: eway_bills eway_bills_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.eway_bills
    ADD CONSTRAINT eway_bills_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON DELETE CASCADE;


--
-- Name: financial_transactions financial_transactions_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.financial_transactions
    ADD CONSTRAINT financial_transactions_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: financial_transactions financial_transactions_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.financial_transactions
    ADD CONSTRAINT financial_transactions_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(invoice_id) ON DELETE SET NULL;


--
-- Name: financial_transactions financial_transactions_reversal_of_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.financial_transactions
    ADD CONSTRAINT financial_transactions_reversal_of_transaction_id_fkey FOREIGN KEY (reversal_of_transaction_id) REFERENCES public.financial_transactions(transaction_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: financial_transactions financial_transactions_trip_financial_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.financial_transactions
    ADD CONSTRAINT financial_transactions_trip_financial_id_fkey FOREIGN KEY (trip_financial_id) REFERENCES public.trip_financials(trip_financial_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: financial_transactions financial_transactions_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.financial_transactions
    ADD CONSTRAINT financial_transactions_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: invoice_line_items invoice_line_items_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.invoice_line_items
    ADD CONSTRAINT invoice_line_items_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(invoice_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: invoice_line_items invoice_line_items_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.invoice_line_items
    ADD CONSTRAINT invoice_line_items_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: invoices invoices_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: invoices invoices_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON DELETE CASCADE;


--
-- Name: journal_lines journal_lines_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.journal_lines
    ADD CONSTRAINT journal_lines_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounting_accounts(account_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: journal_lines journal_lines_journal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.journal_lines
    ADD CONSTRAINT journal_lines_journal_id_fkey FOREIGN KEY (journal_id) REFERENCES public.journal_entries(journal_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: otp_verifications otp_verifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.otp_verifications
    ADD CONSTRAINT otp_verifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: partner_applications partner_applications_partner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_applications
    ADD CONSTRAINT partner_applications_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES public.partners(partner_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: partner_applications partner_applications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_applications
    ADD CONSTRAINT partner_applications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: partner_applications partner_applications_vehicle_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_applications
    ADD CONSTRAINT partner_applications_vehicle_owner_id_fkey FOREIGN KEY (vehicle_owner_id) REFERENCES public.vehicle_owners(owner_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: partner_documents partner_documents_partner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_documents
    ADD CONSTRAINT partner_documents_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES public.partners(partner_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: partner_ledger partner_ledger_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_ledger
    ADD CONSTRAINT partner_ledger_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: partner_ledger partner_ledger_partner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_ledger
    ADD CONSTRAINT partner_ledger_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES public.partners(partner_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: partner_payments partner_payments_partner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_payments
    ADD CONSTRAINT partner_payments_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES public.partners(partner_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: partner_payments partner_payments_settlement_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.partner_payments
    ADD CONSTRAINT partner_payments_settlement_id_fkey FOREIGN KEY (settlement_id) REFERENCES public.settlements(settlement_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: password_reset_tokens password_reset_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: petrol_pump_bills petrol_pump_bills_pump_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pump_bills
    ADD CONSTRAINT petrol_pump_bills_pump_id_fkey FOREIGN KEY (pump_id) REFERENCES public.petrol_pumps(pump_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: petrol_pump_fuel_transactions petrol_pump_fuel_transactions_bill_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pump_fuel_transactions
    ADD CONSTRAINT petrol_pump_fuel_transactions_bill_id_fkey FOREIGN KEY (bill_id) REFERENCES public.petrol_pump_bills(bill_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: petrol_pump_fuel_transactions petrol_pump_fuel_transactions_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pump_fuel_transactions
    ADD CONSTRAINT petrol_pump_fuel_transactions_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(driver_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: petrol_pump_fuel_transactions petrol_pump_fuel_transactions_pump_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pump_fuel_transactions
    ADD CONSTRAINT petrol_pump_fuel_transactions_pump_id_fkey FOREIGN KEY (pump_id) REFERENCES public.petrol_pumps(pump_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: petrol_pump_fuel_transactions petrol_pump_fuel_transactions_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pump_fuel_transactions
    ADD CONSTRAINT petrol_pump_fuel_transactions_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: petrol_pump_fuel_transactions petrol_pump_fuel_transactions_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pump_fuel_transactions
    ADD CONSTRAINT petrol_pump_fuel_transactions_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.transport_vehicles(vehicle_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: petrol_pump_payments petrol_pump_payments_bill_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pump_payments
    ADD CONSTRAINT petrol_pump_payments_bill_id_fkey FOREIGN KEY (bill_id) REFERENCES public.petrol_pump_bills(bill_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: petrol_pump_payments petrol_pump_payments_pump_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.petrol_pump_payments
    ADD CONSTRAINT petrol_pump_payments_pump_id_fkey FOREIGN KEY (pump_id) REFERENCES public.petrol_pumps(pump_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: quotation_charges quotation_charges_quotation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotation_charges
    ADD CONSTRAINT quotation_charges_quotation_id_fkey FOREIGN KEY (quotation_id) REFERENCES public.quotations(quotation_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: quotation_milestones quotation_milestones_quotation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotation_milestones
    ADD CONSTRAINT quotation_milestones_quotation_id_fkey FOREIGN KEY (quotation_id) REFERENCES public.quotations(quotation_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: quotation_versions quotation_versions_changed_by_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotation_versions
    ADD CONSTRAINT quotation_versions_changed_by_admin_id_fkey FOREIGN KEY (changed_by_admin_id) REFERENCES public.admins(admin_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: quotation_versions quotation_versions_quotation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotation_versions
    ADD CONSTRAINT quotation_versions_quotation_id_fkey FOREIGN KEY (quotation_id) REFERENCES public.quotations(quotation_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: quotations quotations_enquiry_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotations
    ADD CONSTRAINT quotations_enquiry_id_fkey FOREIGN KEY (enquiry_id) REFERENCES public.enquiries(enquiry_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: quotations quotations_quoted_by_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotations
    ADD CONSTRAINT quotations_quoted_by_admin_id_fkey FOREIGN KEY (quoted_by_admin_id) REFERENCES public.admins(admin_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: quotations quotations_sent_by_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotations
    ADD CONSTRAINT quotations_sent_by_admin_id_fkey FOREIGN KEY (sent_by_admin_id) REFERENCES public.admins(admin_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: quotations quotations_updated_by_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.quotations
    ADD CONSTRAINT quotations_updated_by_admin_id_fkey FOREIGN KEY (updated_by_admin_id) REFERENCES public.admins(admin_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: reservations reservations_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: reservations reservations_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(driver_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: reservations reservations_enquiry_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_enquiry_id_fkey FOREIGN KEY (enquiry_id) REFERENCES public.enquiries(enquiry_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: reservations reservations_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.transport_vehicles(vehicle_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: settlements settlements_partner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.settlements
    ADD CONSTRAINT settlements_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES public.partners(partner_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: transport_vehicles transport_vehicles_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.transport_vehicles
    ADD CONSTRAINT transport_vehicles_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.vehicle_owners(owner_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: transport_vehicles transport_vehicles_partner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.transport_vehicles
    ADD CONSTRAINT transport_vehicles_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES public.partners(partner_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: trip_advances trip_advances_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_advances
    ADD CONSTRAINT trip_advances_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: trip_advances trip_advances_trip_financial_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_advances
    ADD CONSTRAINT trip_advances_trip_financial_id_fkey FOREIGN KEY (trip_financial_id) REFERENCES public.trip_financials(trip_financial_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: trip_advances trip_advances_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_advances
    ADD CONSTRAINT trip_advances_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: trip_dispatches trip_dispatches_eway_bill_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_dispatches
    ADD CONSTRAINT trip_dispatches_eway_bill_id_fkey FOREIGN KEY (eway_bill_id) REFERENCES public.eway_bills(eway_bill_id) ON DELETE SET NULL;


--
-- Name: trip_dispatches trip_dispatches_insurance_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_dispatches
    ADD CONSTRAINT trip_dispatches_insurance_id_fkey FOREIGN KEY (insurance_id) REFERENCES public.trip_insurances(insurance_id) ON DELETE SET NULL;


--
-- Name: trip_dispatches trip_dispatches_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_dispatches
    ADD CONSTRAINT trip_dispatches_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(invoice_id) ON DELETE SET NULL;


--
-- Name: trip_dispatches trip_dispatches_lr_gr_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_dispatches
    ADD CONSTRAINT trip_dispatches_lr_gr_document_id_fkey FOREIGN KEY (lr_gr_document_id) REFERENCES public.trip_documents(document_id) ON DELETE SET NULL;


--
-- Name: trip_dispatches trip_dispatches_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_dispatches
    ADD CONSTRAINT trip_dispatches_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON DELETE CASCADE;


--
-- Name: trip_documents trip_documents_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_documents
    ADD CONSTRAINT trip_documents_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON DELETE CASCADE;


--
-- Name: trip_expenses trip_expenses_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_expenses
    ADD CONSTRAINT trip_expenses_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: trip_financials trip_financials_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_financials
    ADD CONSTRAINT trip_financials_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: trip_financials trip_financials_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_financials
    ADD CONSTRAINT trip_financials_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: trip_incidents trip_incidents_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_incidents
    ADD CONSTRAINT trip_incidents_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON DELETE CASCADE;


--
-- Name: trip_insurances trip_insurances_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_insurances
    ADD CONSTRAINT trip_insurances_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.trip_documents(document_id) ON DELETE SET NULL;


--
-- Name: trip_insurances trip_insurances_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_insurances
    ADD CONSTRAINT trip_insurances_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON DELETE CASCADE;


--
-- Name: trip_payments trip_payments_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_payments
    ADD CONSTRAINT trip_payments_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: trip_settlements trip_settlements_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_settlements
    ADD CONSTRAINT trip_settlements_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: trip_settlements trip_settlements_trip_financial_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_settlements
    ADD CONSTRAINT trip_settlements_trip_financial_id_fkey FOREIGN KEY (trip_financial_id) REFERENCES public.trip_financials(trip_financial_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: trip_settlements trip_settlements_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_settlements
    ADD CONSTRAINT trip_settlements_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: trip_timeline trip_timeline_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_timeline
    ADD CONSTRAINT trip_timeline_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: trip_vehicle_changes trip_vehicle_changes_incident_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_vehicle_changes
    ADD CONSTRAINT trip_vehicle_changes_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES public.trip_incidents(incident_id) ON DELETE SET NULL;


--
-- Name: trip_vehicle_changes trip_vehicle_changes_proof_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_vehicle_changes
    ADD CONSTRAINT trip_vehicle_changes_proof_document_id_fkey FOREIGN KEY (proof_document_id) REFERENCES public.trip_documents(document_id) ON DELETE SET NULL;


--
-- Name: trip_vehicle_changes trip_vehicle_changes_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trip_vehicle_changes
    ADD CONSTRAINT trip_vehicle_changes_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON DELETE CASCADE;


--
-- Name: trips trips_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: trips trips_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(client_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: trips trips_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(driver_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trips trips_transport_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_transport_owner_id_fkey FOREIGN KEY (transport_owner_id) REFERENCES public.vehicle_owners(owner_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trips trips_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: trips trips_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.transport_vehicles(vehicle_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: vehicle_assignments vehicle_assignments_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_assignments
    ADD CONSTRAINT vehicle_assignments_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(driver_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: vehicle_assignments vehicle_assignments_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_assignments
    ADD CONSTRAINT vehicle_assignments_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.transport_vehicles(vehicle_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: vehicle_hires vehicle_hires_booking_fk; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_hires
    ADD CONSTRAINT vehicle_hires_booking_fk FOREIGN KEY (booking_id) REFERENCES public.bookings(booking_id) ON DELETE SET NULL;


--
-- Name: vehicle_hires vehicle_hires_driver_fk; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_hires
    ADD CONSTRAINT vehicle_hires_driver_fk FOREIGN KEY (driver_id) REFERENCES public.drivers(driver_id) ON DELETE RESTRICT;


--
-- Name: vehicle_hires vehicle_hires_trip_fk; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_hires
    ADD CONSTRAINT vehicle_hires_trip_fk FOREIGN KEY (trip_id) REFERENCES public.trips(trip_id) ON DELETE CASCADE;


--
-- Name: vehicle_hires vehicle_hires_vehicle_fk; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_hires
    ADD CONSTRAINT vehicle_hires_vehicle_fk FOREIGN KEY (vehicle_id) REFERENCES public.transport_vehicles(vehicle_id) ON DELETE RESTRICT;


--
-- Name: vehicle_hires vehicle_hires_vendor_fk; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_hires
    ADD CONSTRAINT vehicle_hires_vendor_fk FOREIGN KEY (vendor_id) REFERENCES public.vehicle_owners(owner_id) ON DELETE RESTRICT;


--
-- Name: vehicle_owners vehicle_owners_partner_link_fkey; Type: FK CONSTRAINT; Schema: public; Owner: rahulraj
--

ALTER TABLE ONLY public.vehicle_owners
    ADD CONSTRAINT vehicle_owners_partner_link_fkey FOREIGN KEY (partner_link) REFERENCES public.partners(partner_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- PostgreSQL database dump complete
--

\unrestrict srAL92nfhhc2kOnr5bO8GmBj67ecejcCqzJtAhkCWuWqbRhIvmC3EcMDak8J6gQ

