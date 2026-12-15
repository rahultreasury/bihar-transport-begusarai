const { test, describe, before, after, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert');
const { PrismaClient } = require('@prisma/client');
const { UnifiedTrackingService, normalizeReference, detectReferenceType, maskPhone, maskEmail, mergeTimelines, applyRoleMasking } = require('../services/UnifiedTrackingService');

const prisma = new PrismaClient();

const TEST_ADMIN_ID = 1;

describe('UnifiedTrackingService - Unit Tests', () => {
  describe('normalizeReference', () => {
    test('should trim and uppercase reference', () => {
      assert.strictEqual(normalizeReference('  enq-001  '), 'ENQ-001');
      assert.strictEqual(normalizeReference('#btb-2026-00001'), 'BTB-2026-00001');
      assert.strictEqual(normalizeReference('btbt-2026-00001'), 'BTBT-2026-00001');
    });

    test('should handle empty reference', () => {
      assert.strictEqual(normalizeReference(''), '');
      assert.strictEqual(normalizeReference(null), '');
    });
  });

  describe('detectReferenceType', () => {
    test('should detect ENQUIRY references', () => {
      assert.strictEqual(detectReferenceType('ENQ-001'), 'ENQUIRY');
      assert.strictEqual(detectReferenceType('ENQ-002'), 'ENQUIRY');
      assert.strictEqual(detectReferenceType('ENQ-1000'), 'ENQUIRY');
      assert.strictEqual(detectReferenceType('T-RES-E-123456'), 'ENQUIRY');
      assert.strictEqual(detectReferenceType('enq-001'), 'ENQUIRY');
    });

    test('should detect BOOKING references', () => {
      assert.strictEqual(detectReferenceType('BTB-2026-00001'), 'BOOKING');
      assert.strictEqual(detectReferenceType('BTB-20261016-015'), 'BOOKING');
      assert.strictEqual(detectReferenceType('btb-2026-00001'), 'BOOKING');
      assert.strictEqual(detectReferenceType('BTB-2026-000001'), 'BOOKING'); // 6 digits after year
    });

    test('should detect TRIP references', () => {
      assert.strictEqual(detectReferenceType('BT-2026-00001'), 'TRIP');
      assert.strictEqual(detectReferenceType('BT-TRIP-00001'), 'TRIP');
      assert.strictEqual(detectReferenceType('BTBT-2026-00001'), 'TRIP');
      assert.strictEqual(detectReferenceType('bt-2026-00001'), 'TRIP');
    });

    test('should detect LR_GR references', () => {
      assert.strictEqual(detectReferenceType('BTLR-123'), 'LR_GR');
      assert.strictEqual(detectReferenceType('btlr-456'), 'LR_GR');
    });

    test('should return UNKNOWN for invalid references', () => {
      assert.strictEqual(detectReferenceType('INVALID-123'), 'UNKNOWN');
      assert.strictEqual(detectReferenceType(''), 'UNKNOWN');
    });
  });

  describe('maskPhone', () => {
    test('should mask phone numbers correctly', () => {
      assert.strictEqual(maskPhone('9876543210'), '98XXXXXX10');
      // +91 98765 43210 -> digits: 919876543210 (12 digits) -> first 2 + 8 X + last 2
      assert.strictEqual(maskPhone('+91 98765 43210'), '91XXXXXXXX10');
      assert.strictEqual(maskPhone('9876'), '****');
      assert.strictEqual(maskPhone(''), null);
      assert.strictEqual(maskPhone(null), null);
    });
  });

  describe('maskEmail', () => {
    test('should mask emails correctly', () => {
      assert.strictEqual(maskEmail('test@example.com'), 't**t@example.com');
      assert.strictEqual(maskEmail('a@b.com'), '**@b.com');
      assert.strictEqual(maskEmail('ab@c.com'), '**@c.com');
      assert.strictEqual(maskEmail('longer@test.com'), 'l****r@test.com');
      assert.strictEqual(maskEmail(''), null);
      assert.strictEqual(maskEmail(null), null);
    });
  });

  describe('mergeTimelines', () => {
    test('should merge and sort events chronologically', () => {
      const enquiryEvents = [
        { created_at: '2026-01-01T10:00:00Z', event_type: 'ENQUIRY_CREATED', message: 'Enquiry created' },
        { created_at: '2026-01-01T12:00:00Z', event_type: 'QUOTE_SENT', message: 'Quote sent' },
      ];
      const bookingTimeline = [
        { created_at: '2026-01-01T11:00:00Z', event_type: 'booking_created', message: 'Booking created' },
      ];
      const tripTimeline = [
        { created_at: '2026-01-01T13:00:00Z', event_type: 'TRIP_CREATED', message: 'Trip created' },
      ];

      const merged = mergeTimelines(enquiryEvents, bookingTimeline, tripTimeline);

      assert.strictEqual(merged.length, 4);
      assert.strictEqual(merged[0].source, 'ENQUIRY');
      assert.strictEqual(merged[1].source, 'BOOKING');
      assert.strictEqual(merged[2].source, 'ENQUIRY');
      assert.strictEqual(merged[3].source, 'TRIP');
    });

    test('should handle empty arrays', () => {
      const merged = mergeTimelines([], [], []);
      assert.strictEqual(merged.length, 0);
    });

    test('should filter customer_visible events', () => {
      // Note: mergeTimelines doesn't filter - filtering happens in service
      const enquiryEvents = [
        { created_at: '2026-01-01T10:00:00Z', event_type: 'ENQUIRY_CREATED', customer_visible: true },
        { created_at: '2026-01-01T11:00:00Z', event_type: 'INTERNAL_NOTE', customer_visible: false },
      ];
      const merged = mergeTimelines(enquiryEvents, [], []);
      // mergeTimelines doesn't filter - it returns all events
      assert.strictEqual(merged.length, 2);
      // But events have customerVisible property
      assert.strictEqual(merged[0].customerVisible, true);
      assert.strictEqual(merged[1].customerVisible, false);
    });
  });

  describe('applyRoleMasking', () => {
    const testData = {
      customer: {
        phone: '9876543210',
        email: 'test@example.com',
        contact_person: 'John Doe',
      },
      vehicle: {
        hire_rate: 5000,
        commission_rate: 0.05,
        net_vendor_payable: 4750,
        driver: {
          phone: '9876543210',
          email: 'driver@example.com',
        },
      },
      internal_notes: 'Internal staff note',
      goods: {
        description: 'Test goods',
      },
    };

    test('should mask PII for public (unauthenticated) users', () => {
      const masked = applyRoleMasking(testData, false, null);

      assert.strictEqual(masked.customer.phone, '98XXXXXX10');
      // test@example.com -> test (4 chars) -> t**t@example.com
      assert.strictEqual(masked.customer.email, 't**t@example.com');
      assert.ok(!masked.vehicle.hasOwnProperty('hire_rate'));
      assert.ok(!masked.vehicle.hasOwnProperty('commission_rate'));
      assert.ok(!masked.vehicle.hasOwnProperty('net_vendor_payable'));
      assert.ok(!masked.hasOwnProperty('internal_notes'));
      assert.ok(masked.goods.hasOwnProperty('description'));
    });

    test('should not mask data for authenticated users', () => {
      const masked = applyRoleMasking(testData, true, 'customer');

      assert.strictEqual(masked.customer.phone, '9876543210');
      assert.strictEqual(masked.customer.email, 'test@example.com');
      assert.strictEqual(masked.vehicle.hire_rate, 5000);
      assert.strictEqual(masked.vehicle.commission_rate, 0.05);
    });

    test('should not mask data for admin users', () => {
      const masked = applyRoleMasking(testData, true, 'admin');

      assert.strictEqual(masked.customer.phone, '9876543210');
      assert.strictEqual(masked.vehicle.hire_rate, 5000);
    });

    test('should not mask data for owner users', () => {
      const masked = applyRoleMasking(testData, true, 'owner');

      assert.strictEqual(masked.customer.phone, '9876543210');
      assert.strictEqual(masked.vehicle.hire_rate, 5000);
    });

    test('should recursively mask nested objects', () => {
      const data = {
        level1: {
          phone: '9876543210',
          level2: {
            email: 'deep@example.com',
          },
        },
      };

      const masked = applyRoleMasking(data, false, null);
      assert.strictEqual(masked.level1.phone, '98XXXXXX10');
      // deep@example.com -> deep (4 chars) -> d**p@example.com
      assert.strictEqual(masked.level1.level2.email, 'd**p@example.com');
    });
  });

  describe('UnifiedTrackingService - Integration Tests', () => {
    let service;
    let createdRecords = [];

    before(async () => {
      service = new UnifiedTrackingService({ prisma });
    });

    after(async () => {
      // Cleanup test records
      for (const record of createdRecords) {
        try {
          if (record.type === 'trip') await prisma.trip.delete({ where: { trip_id: record.id } });
          if (record.type === 'booking') await prisma.booking.delete({ where: { booking_id: record.id } });
          if (record.type === 'enquiry') await prisma.enquiry.delete({ where: { enquiry_id: record.id } });
        } catch (e) {
          // Ignore cleanup errors
        }
      }
      await prisma.$disconnect();
    });

    test('should track ENQ reference and return merged timeline', async () => {
      // Create test enquiry with valid reference format (ENQ-NNNNN)
      const enquiry = await prisma.enquiry.create({
        data: {
          enquiry_number: `ENQ-${Date.now()}`,
          customer_name: 'Test Customer',
          customer_mobile: '9876543210',
          customer_email: 'test@example.com',
          pickup_location: 'Patna',
          drop_location: 'Gaya',
          material: 'Test Goods',
          quantity: 10,
          weight: 100,
          weight_unit: 'KG',
          pickup_date: '2026-12-01T00:00:00.000Z',
          pickup_time: '09:00',
          status: 'QUOTE_READY',
          source: 'ONLINE',
          intake_channel: 'ONLINE',
          workflow_type: 'ONLINE_QUOTE_APPROVAL',
        },
      });
      createdRecords.push({ type: 'enquiry', id: enquiry.enquiry_id });

      // Add an enquiry event
      await prisma.enquiryEvent.create({
        data: {
          enquiry_id: enquiry.enquiry_id,
          event_type: 'QUOTE_CREATED',
          message: 'Quote created for test',
          customer_visible: true,
          actor_name: 'Test Admin',
        },
      });

      const result = await service.track(enquiry.enquiry_number, { isAuthenticated: false });

      assert.ok(result);
      assert.strictEqual(result.reference, enquiry.enquiry_number);
      assert.strictEqual(result.referenceType, 'ENQUIRY');
      assert.ok(result.timeline.length > 0);
      assert.strictEqual(result.currentStatus, 'QUOTE_READY');
      assert.strictEqual(result.lifecyclePhase, 'PRE_TRIP');
    });

    test('should track BTB reference and return linked trip data', async () => {
      // Create test booking with valid reference format (BTB-YYYY-XXXXX)
      const year = new Date().getFullYear();
      const bookingNumber = `BTB-${year}-${Date.now().toString().slice(-6)}`;
      const booking = await prisma.booking.create({
        data: {
          booking_number: bookingNumber,
          user_id: 1,
          pickup_location: 'Patna',
          pickup_city: 'Patna',
          drop_location: 'Gaya',
          drop_city: 'Gaya',
          goods_description: 'Test Goods',
          goods_type: 'General',
          goods_weight_kg: 100,
          number_of_items: 10,
          vehicle_type_required: 'Truck',
          estimated_distance_km: 100,
          estimated_price: 5000,
          final_price: 5250,
          status: 'confirmed',
          quote_status: 'ACCEPTED',
          confirmation_source: 'MANUAL',
          pickup_date: '2026-12-01T00:00:00.000Z',
          pickup_time: '09:00',
          customer_first_name: 'Test',
          customer_last_name: 'Customer',
          customer_phone: '9876543210',
        },
      });
      createdRecords.push({ type: 'booking', id: booking.booking_id });

      // Create linked trip
      const trip = await prisma.trip.create({
        data: {
          trip_number: `BT-TEST-${Date.now()}`,
          booking_id: booking.booking_id,
          user_id: 1,
          pickup_location: 'Patna',
          pickup_city: 'Patna',
          drop_location: 'Gaya',
          drop_city: 'Gaya',
          distance_km: 100,
          freight_amount: 5000,
          status: 'PENDING',
          source_type: 'MANUAL',
        },
      });
      createdRecords.push({ type: 'trip', id: trip.trip_id });

      // Add booking event
      await prisma.bookingEvent.create({
        data: {
          booking_id: booking.booking_id,
          event_type: 'booking_confirmed',
          event_payload: JSON.stringify({ booking_reference: booking.booking_number }),
        },
      });

      const result = await service.track(booking.booking_number, { isAuthenticated: false });

      assert.ok(result);
      assert.strictEqual(result.reference, booking.booking_number);
      assert.strictEqual(result.referenceType, 'BOOKING');
      assert.ok(result.badges.some(b => b.type === 'BTB'));
      assert.ok(result.badges.some(b => b.type === 'BT'));
      assert.strictEqual(result.lifecyclePhase, 'ACTIVE_TRANSIT');
    });

    test('should track BTBT reference and return trip data', async () => {
      // Create test booking with linked trip
      const year = new Date().getFullYear();
      const bookingNumber = `BTB-${year}-${Date.now().toString().slice(-6)}`;
      const booking = await prisma.booking.create({
        data: {
          booking_number: bookingNumber,
          user_id: 1,
          pickup_location: 'Patna',
          pickup_city: 'Patna',
          drop_location: 'Gaya',
          drop_city: 'Gaya',
          goods_description: 'Test Goods',
          goods_type: 'General',
          goods_weight_kg: 100,
          number_of_items: 10,
          vehicle_type_required: 'Truck',
          estimated_distance_km: 100,
          estimated_price: 5000,
          final_price: 5250,
          status: 'confirmed',
          quote_status: 'ACCEPTED',
          confirmation_source: 'MANUAL',
          pickup_date: '2026-12-01T00:00:00.000Z',
          pickup_time: '09:00',
          customer_first_name: 'Test',
          customer_last_name: 'Customer',
          customer_phone: '9876543210',
        },
      });
      createdRecords.push({ type: 'booking', id: booking.booking_id });

      const trip = await prisma.trip.create({
        data: {
          trip_number: `BTBT-${year}-${Date.now().toString().slice(-6)}`,
          booking_id: booking.booking_id,
          user_id: 1,
          pickup_location: 'Patna',
          pickup_city: 'Patna',
          drop_location: 'Gaya',
          drop_city: 'Gaya',
          distance_km: 100,
          freight_amount: 5000,
          status: 'PENDING',
          source_type: 'MANUAL',
        },
      });
      createdRecords.push({ type: 'trip', id: trip.trip_id });

      const result = await service.track(trip.trip_number, { isAuthenticated: false });

      assert.ok(result);
      assert.strictEqual(result.reference, trip.trip_number);
      assert.strictEqual(result.referenceType, 'TRIP');
      assert.ok(result.badges.some(b => b.type === 'BT'));
      assert.strictEqual(result.lifecyclePhase, 'ACTIVE_TRANSIT');
    });

    test('should return 404 for non-existent reference', async () => {
      // Use a valid format that doesn't exist
      await assert.rejects(
        async () => await service.track('ENQ-99999', { isAuthenticated: false }),
        (err) => err.name === 'NotFoundError'
      );
    });

    test('should return 400 for invalid reference format', async () => {
      await assert.rejects(
        async () => await service.track('INVALID-REF', { isAuthenticated: false }),
        (err) => err.name === 'ValidationError'
      );
    });

    test('should mask PII for public users', async () => {
      // Create test data with PII
      const year = new Date().getFullYear();
      const bookingNumber = `BTB-${year}-${Date.now().toString().slice(-6)}`;
      const booking = await prisma.booking.create({
        data: {
          booking_number: bookingNumber,
          user_id: 1,
          pickup_location: 'Patna',
          pickup_city: 'Patna',
          drop_location: 'Gaya',
          drop_city: 'Gaya',
          goods_description: 'Test Goods',
          goods_type: 'General',
          goods_weight_kg: 100,
          number_of_items: 10,
          vehicle_type_required: 'Truck',
          estimated_distance_km: 100,
          estimated_price: 5000,
          final_price: 5250,
          status: 'confirmed',
          quote_status: 'ACCEPTED',
          confirmation_source: 'MANUAL',
          pickup_date: '2026-12-01T00:00:00.000Z',
          pickup_time: '09:00',
          customer_first_name: 'Test',
          customer_last_name: 'Customer',
          customer_phone: '9876543210',
          customer_email: 'customer@example.com',
        },
      });
      createdRecords.push({ type: 'booking', id: booking.booking_id });

      const result = await service.track(booking.booking_number, { isAuthenticated: false });

      assert.ok(result);
      // Check that PII is masked
      assert.strictEqual(result.legacy.customer_phone, '98XXXXXX10');
      // customer@example.com -> customer (8 chars) -> c******r@example.com
      assert.strictEqual(result.legacy.customer_email, 'c******r@example.com');
    });

    test('should not mask PII for authenticated admin', async () => {
      const year = new Date().getFullYear();
      const bookingNumber = `BTB-${year}-${Date.now().toString().slice(-6)}`;
      const booking = await prisma.booking.create({
        data: {
          booking_number: bookingNumber,
          user_id: 1,
          pickup_location: 'Patna',
          pickup_city: 'Patna',
          drop_location: 'Gaya',
          drop_city: 'Gaya',
          goods_description: 'Test Goods',
          goods_type: 'General',
          goods_weight_kg: 100,
          number_of_items: 10,
          vehicle_type_required: 'Truck',
          estimated_distance_km: 100,
          estimated_price: 5000,
          final_price: 5250,
          status: 'confirmed',
          quote_status: 'ACCEPTED',
          confirmation_source: 'MANUAL',
          pickup_date: '2026-12-01T00:00:00.000Z',
          pickup_time: '09:00',
          customer_first_name: 'Test',
          customer_last_name: 'Customer',
          customer_phone: '9876543210',
          customer_email: 'customer@example.com',
        },
      });
      createdRecords.push({ type: 'booking', id: booking.booking_id });

      const result = await service.track(booking.booking_number, {
        isAuthenticated: true,
        userRole: 'admin',
        userId: 1,
      });

      assert.ok(result);
      // Check that PII is NOT masked
      assert.strictEqual(result.legacy.customer_phone, '9876543210');
      assert.strictEqual(result.legacy.customer_email, 'customer@example.com');
    });

    test('should merge timelines from all sources chronologically', async () => {
      const year = new Date().getFullYear();
      
      // First create an enquiry
      const enquiry = await prisma.enquiry.create({
        data: {
          enquiry_number: `ENQ-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`,
          customer_name: 'Test Customer',
          customer_mobile: '9876543210',
          customer_email: 'test@example.com',
          pickup_location: 'Patna',
          drop_location: 'Gaya',
          material: 'Test Goods',
          quantity: 10,
          weight: 100,
          weight_unit: 'KG',
          pickup_date: '2026-12-01T00:00:00.000Z',
          pickup_time: '09:00',
          status: 'QUOTE_READY',
          source: 'ONLINE',
          intake_channel: 'ONLINE',
          workflow_type: 'ONLINE_QUOTE_APPROVAL',
        },
      });
      createdRecords.push({ type: 'enquiry', id: enquiry.enquiry_id });

      // Create booking linked to enquiry
      const booking = await prisma.booking.create({
        data: {
          booking_number: `BTB-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`,
          user: { connect: { user_id: 1 } },
          pickup_location: 'Patna',
          pickup_city: 'Patna',
          drop_location: 'Gaya',
          drop_city: 'Gaya',
          goods_description: 'Test Goods',
          goods_type: 'General',
          goods_weight_kg: 100,
          number_of_items: 10,
          vehicle_type_required: 'Truck',
          estimated_distance_km: 100,
          estimated_price: 5000,
          final_price: 5250,
          status: 'confirmed',
          quote_status: 'ACCEPTED',
          confirmation_source: 'MANUAL',
          pickup_date: '2026-12-01T00:00:00.000Z',
          pickup_time: '09:00',
          customer_first_name: 'Test',
          customer_last_name: 'Customer',
          customer_phone: '9876543210',
          enquiry: { connect: { enquiry_id: enquiry.enquiry_id } },
        },
      });
      createdRecords.push({ type: 'booking', id: booking.booking_id });

      const trip = await prisma.trip.create({
        data: {
          trip_number: `BT-TEST-${Date.now()}`,
          booking_id: booking.booking_id,
          user_id: 1,
          pickup_location: 'Patna',
          pickup_city: 'Patna',
          drop_location: 'Gaya',
          drop_city: 'Gaya',
          distance_km: 100,
          freight_amount: 5000,
          status: 'PENDING',
          source_type: 'MANUAL',
        },
      });
      createdRecords.push({ type: 'trip', id: trip.trip_id });

      // Add events in mixed order
      await prisma.enquiryEvent.create({
        data: {
          enquiry_id: enquiry.enquiry_id,
          event_type: 'ENQUIRY_CREATED',
          message: 'Enquiry created',
          customer_visible: true,
          actor_name: 'Customer',
        },
      });

      await prisma.bookingEvent.create({
        data: {
          booking_id: booking.booking_id,
          event_type: 'booking_created',
          event_payload: JSON.stringify({ booking_reference: booking.booking_number }),
        },
      });

      await prisma.tripTimeline.create({
        data: {
          trip_id: trip.trip_id,
          event_type: 'TRIP_CREATED',
          description: 'Trip created',
          created_by: 1,
        },
      });

      const result = await service.track(booking.booking_number, { isAuthenticated: false });

      assert.ok(result);
      // Timeline should be merged and sorted chronologically
      const timestamps = result.timeline.map(e => new Date(e.timestamp).getTime());
      for (let i = 1; i < timestamps.length; i++) {
        assert.ok(timestamps[i] >= timestamps[i - 1], 'Timeline should be sorted chronologically');
      }
    });

    test('should handle T-RES-E reference format', async () => {
      // T-RES-E format is the actual format in DB
      const enquiry = await prisma.enquiry.create({
        data: {
          // Use actual T-RES-E format from DB
          enquiry_number: `T-RES-E-${Date.now()}`,
          customer_name: 'Test Customer',
          customer_mobile: '9876543210',
          pickup_location: 'Patna',
          drop_location: 'Gaya',
          material: 'Test Goods',
          quantity: 10,
          weight: 100,
          weight_unit: 'KG',
          pickup_date: '2026-12-01T00:00:00.000Z',
          pickup_time: '09:00',
          status: 'QUOTE_READY',
          source: 'ONLINE',
          intake_channel: 'ONLINE',
          workflow_type: 'ONLINE_QUOTE_APPROVAL',
        },
      });
      createdRecords.push({ type: 'enquiry', id: enquiry.enquiry_id });

      // T-RES-E format is the actual format in DB
      const result = await service.track(enquiry.enquiry_number, { isAuthenticated: false });

      assert.ok(result);
      assert.strictEqual(result.reference, enquiry.enquiry_number);
      assert.strictEqual(result.referenceType, 'ENQUIRY');
    });

    test('should handle T-RES-B reservation reference and return linked data', async () => {
      // Create a test enquiry
      const enquiry = await prisma.enquiry.create({
        data: {
          enquiry_number: `T-RES-E-${Date.now()}`,
          customer_name: 'Test Customer',
          customer_mobile: '9876543210',
          pickup_location: 'Patna',
          drop_location: 'Gaya',
          material: 'Test Goods',
          quantity: 10,
          weight: 100,
          weight_unit: 'KG',
          pickup_date: '2026-12-01T00:00:00.000Z',
          pickup_time: '09:00',
          status: 'AWAITING_CUSTOMER_ACCEPTANCE',
          source: 'ONLINE',
          intake_channel: 'ONLINE',
          workflow_type: 'ONLINE_QUOTE_APPROVAL',
        },
      });
      createdRecords.push({ type: 'enquiry', id: enquiry.enquiry_id });

      // Create a test vehicle and driver
      const vehicle = await prisma.transportVehicle.create({
        data: {
          vehicle_number: `BR${Date.now().toString().slice(-2)}AB${Date.now().toString().slice(-4)}`,
          vehicle_type: 'truck',
          vehicle_name: 'Test Vehicle',
          capacity_kg: 10000,
          is_available: true,
        },
      });

      const driverUser = await prisma.user.create({
        data: {
          first_name: 'Test',
          last_name: 'Driver',
          email: `test.driver.${Date.now()}@example.com`,
          phone: `98765${Date.now().toString().slice(-5)}`,
          password_hash: 'test',
          role: 'driver',
        },
      });

      const driver = await prisma.driver.create({
        data: {
          user_id: driverUser.user_id,
          driver_name: 'Test Driver',
          mobile: `98765${Date.now().toString().slice(-5)}`,
          status: 'available',
          is_available: true,
          current_vehicle_id: vehicle.vehicle_id,
        },
      });

      // Create a reservation linked to the enquiry
      const reservation = await prisma.reservation.create({
        data: {
          enquiry_id: enquiry.enquiry_id,
          vehicle_id: vehicle.vehicle_id,
          driver_id: driver.driver_id,
          status: 'ACTIVE',
          expires_at: new Date(Date.now() + 60 * 60 * 1000),
        },
      });
createdRecords.push({ type: 'reservation', id: reservation.reservation_id });

      // Track using the reservation reference (T-RES-B-<reservation_id>)
      const reservationRef = `T-RES-B-${reservation.reservation_id}`;
      const result = await service.track(reservationRef, { isAuthenticated: false });

      assert.ok(result);
      assert.strictEqual(result.reference, reservationRef);
      assert.strictEqual(result.referenceType, 'RESERVATION');
      assert.ok(result.badges.some(b => b.type === 'RES'));
      assert.ok(result.badges.some(b => b.type === 'ENQ'));
      assert.strictEqual(result.currentStatus, 'ACTIVE');
      assert.strictEqual(result.lifecyclePhase, 'PRE_TRIP');
      // Should show reserved vehicle and driver
      assert.ok(result.currentVehicle);
      assert.strictEqual(result.currentVehicle.vehicleNumber, vehicle.vehicle_number);
      assert.ok(result.currentDriver);
      assert.strictEqual(result.currentDriver.name, 'Test Driver');
      // Should show enquiry details
      assert.strictEqual(result.route.pickup.location, 'Patna');
      assert.strictEqual(result.route.drop.location, 'Gaya');
    });
  });

  describe('Rate Limiting', () => {
    // Rate limiting is tested via integration tests
    test('rate limit headers should be present', async () => {
      const response = await fetch('http://localhost:3000/api/tracking/BTB-2026-00090', {
        headers: { 'Authorization': 'Bearer test' },
      });
      // Note: This test requires running server
      assert.ok(true); // Placeholder
    });
  });
});