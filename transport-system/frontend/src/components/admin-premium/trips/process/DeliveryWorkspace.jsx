/**
 * DeliveryWorkspace.jsx — Delivery stage view for the Trip Detail workspace.
 * ---------------------------------------------------------------------------
 * A dedicated Delivery surface rendered beneath the existing four chrome
 * sections of TripDetailWorkspace (console header, trip identity, 10-stage
 * timeline, tab strip). It owns the local draft (consignee details, receiver,
 * remarks, received figures, condition, arrival note) and wires every
 * persisted field to the EXISTING endpoints:
 *
 *   Consignee name / contact / alternate address
 *     → POST /trips/:id/dispatch/delivery-info   (Save draft)
 *   Additional charge ledgers (customer / vendor)
 *     → PATCH /trips/:id/dispatch                (inline add/edit/delete + Save draft)
 *   Record arrival
 *     → POST /trips/:id/arrival  { remarks }
 *   POD upload / details / Received POD toggle
 *     → POST /trips/:id/pod, POST /trips/:id/pod/:documentId/verify
 *   Mark delivered
 *     → POST /trips/:id/delivered (server readiness enforced)
 *
 * Fields with no backend column yet (condition dropdowns, fine, reason,
 * received quantity/weight draft, receiver/remarks draft) are shown honestly
 * as local-only; there is no fake persistence.
 */
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AuthContext } from '../../../../contexts/AuthContext';
import DeliveryBanner from './delivery/DeliveryBanner';
import DeliveryPartiesCard from './delivery/DeliveryPartiesCard';
import DeliveryBillingCard from './delivery/DeliveryBillingCard';
import DeliveryMilestonesCard from './delivery/DeliveryMilestonesCard';
import GoodsConditionCard from './delivery/GoodsConditionCard';
import ProofOfDeliveryCard from './delivery/ProofOfDeliveryCard';
import AdditionalChargesCard from './delivery/AdditionalChargesCard';
import RemarksCard from './delivery/RemarksCard';
import DeliveryChecklistRail from './delivery/DeliveryChecklistRail';
import DeliveryFinancialRail from './delivery/DeliveryFinancialRail';
import DeliveryNextStepsRail from './delivery/DeliveryNextStepsRail';
import DeliveryConfirmModal from './delivery/DeliveryConfirmModal';
import DeliveryActionBar from './delivery/DeliveryActionBar';
import {
  computeConditionState,
  deriveFinancialView,
  firstNumber,
  fmtDate,
  fmtDateTime,
  fmtQuantity,
  fmtWeight,
  humanStatus,
  inr,
  normalizeLedgerRows,
  normalizeNumber,
  resolvePodDocument,
  resolvePodState,
  toLedgerPayload,
} from './delivery/deliveryModel';

const EMPTY_CONDITION = Object.freeze({
  breakage: '',
  excess: '',
  shortage: '',
  damage: '',
  fineAmount: '',
  reason: '',
});

const toInputText = (value) => (value === null || value === undefined ? '' : String(value));

export default function DeliveryWorkspace({
  tripId,
  trip,
  ops,
  delivery = null,
  readiness = null,
  readinessError = null,
  dispatchWorkspace = null,
  dispatchWorkspaceError = null,
  documents = [],
  financials = null,
  busy = null,
  actionError = null,
  onRun,
  onRefresh,
  onBack = null,
  onOpenTab = null,
  customerName = null,
}) {
  const effectiveTripId = tripId ?? trip?.trip_id ?? trip?.id ?? null;
  const { user } = useContext(AuthContext) || {};

  const dispatch = dispatchWorkspace && typeof dispatchWorkspace === 'object' ? dispatchWorkspace : null;
  const header = dispatch?.header || null;
  const shipment = dispatch?.shipment || null;
  const vehicle = dispatch?.vehicle || null;
  const driver = dispatch?.driver || null;
  const deliveryInfo = dispatch?.delivery || null;
  const charges = dispatch?.charges || null;

  /* ── Draft state (initialised once; component remounts via key on trip change) ── */
  const [consigneeName, setConsigneeName] = useState(() => {
    const v = deliveryInfo?.consignee_name ?? shipment?.consignee_name ?? null;
    return v === null || v === undefined || String(v).trim() === '' ? null : String(v);
  });
  const [consigneeContact, setConsigneeContact] = useState(() => {
    const v = deliveryInfo?.consignee_contact ?? shipment?.consignee_contact ?? null;
    return v === null || v === undefined || String(v).trim() === '' ? null : String(v);
  });
  const [alternateAddress, setAlternateAddress] = useState(() => {
    const v = deliveryInfo?.alternate_unload_address ?? null;
    return v === null || v === undefined || String(v).trim() === '' ? null : String(v);
  });
  const touchedRef = useRef({ consigneeName: false, consigneeContact: false, alternateAddress: false });

  const [receiverName, setReceiverName] = useState(() =>
    toInputText(trip?.delivered_receiver_name ?? delivery?.receiver ?? readiness?.receiver ?? ''),
  );
  const [deliveryRemarks, setDeliveryRemarks] = useState(() =>
    toInputText(trip?.delivery_remarks ?? delivery?.remarks ?? ''),
  );
  const [receivedQuantity, setReceivedQuantity] = useState(() =>
    toInputText(trip?.delivered_quantity ?? delivery?.received?.quantity ?? ''),
  );
  const [receivedWeight, setReceivedWeight] = useState(() =>
    toInputText(trip?.delivered_weight_kg ?? delivery?.received?.weight_kg ?? ''),
  );
  const [condition, setCondition] = useState({ ...EMPTY_CONDITION });
  const [arrivalRemarks, setArrivalRemarks] = useState('');
  const [notice, setNotice] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Hydrate consignee fields if the dispatch workspace arrives after mount and
  // the operator has not typed in the field yet.
  useEffect(() => {
    if (!dispatch) return;
    const nextName = deliveryInfo?.consignee_name ?? shipment?.consignee_name ?? null;
    if (
      !touchedRef.current.consigneeName
      && consigneeName === null
      && nextName !== null
      && nextName !== undefined
      && String(nextName).trim() !== ''
    ) {
      setConsigneeName(String(nextName));
    }
    const nextContact = deliveryInfo?.consignee_contact ?? shipment?.consignee_contact ?? null;
    if (
      !touchedRef.current.consigneeContact
      && consigneeContact === null
      && nextContact !== null
      && nextContact !== undefined
      && String(nextContact).trim() !== ''
    ) {
      setConsigneeContact(String(nextContact));
    }
    const nextAddress = deliveryInfo?.alternate_unload_address ?? null;
    if (
      !touchedRef.current.alternateAddress
      && alternateAddress === null
      && nextAddress !== null
      && nextAddress !== undefined
      && String(nextAddress).trim() !== ''
    ) {
      setAlternateAddress(String(nextAddress));
    }
  }, [
    dispatch,
    deliveryInfo,
    shipment,
    consigneeName,
    consigneeContact,
    alternateAddress,
  ]);

  const status = String(trip?.status || delivery?.status || dispatch?.status || '').toUpperCase();
  const delivered = ['DELIVERED', 'COMPLETED'].includes(status)
    || Boolean(trip?.trip_delivered_date || delivery?.delivered_at);
  const arrivalAt = trip?.arrived_at_destination_at || delivery?.arrival?.arrived_at || null;
  const arrived = Boolean(arrivalAt) || delivered;
  const canRecordArrival = !arrived && status === 'IN_TRANSIT';

  const podDoc = resolvePodDocument({ documents, dispatchWorkspace: dispatch, delivery });
  const podState = resolvePodState({ trip, podDoc, delivery, delivered });

  const loadedQuantity = firstNumber(shipment?.actual_quantity, trip?.actual_quantity);
  const loadedWeight = firstNumber(shipment?.actual_weight_kg, trip?.actual_weight_kg);
  const plannedQuantity = firstNumber(shipment?.planned_quantity, trip?.booking?.number_of_items);
  const plannedWeight = firstNumber(shipment?.planned_weight_kg, trip?.booking?.goods_weight_kg);
  const baselineQuantity = loadedQuantity !== null ? loadedQuantity : plannedQuantity;
  const baselineWeight = loadedWeight !== null ? loadedWeight : plannedWeight;
  const baselineLabel = (loadedQuantity !== null || loadedWeight !== null)
    ? ((plannedQuantity !== null || plannedWeight !== null)
      ? 'Loaded actuals, else planned'
      : 'Loaded actuals')
    : ((plannedQuantity !== null || plannedWeight !== null) ? 'Planned booking' : 'Not recorded');

  const quantityUnit = shipment?.actual_quantity_unit
    || trip?.actual_quantity_unit
    || trip?.delivered_quantity_unit
    || delivery?.received?.quantity_unit
    || shipment?.planned_quantity_unit
    || trip?.booking?.quantity_unit
    || '';
  const plannedUnit = shipment?.planned_quantity_unit || trip?.booking?.quantity_unit || quantityUnit;

  const conditionState = computeConditionState({
    receivedQuantity,
    receivedWeight,
    baselineQuantity,
    baselineWeight,
    ...condition,
  });

  const financialView = deriveFinancialView({
    financials,
    billing: dispatch?.billing || null,
    charges,
    trip,
  });

  const quotationLines = Array.isArray(charges?.lines) ? charges.lines : [];
  const canPersistCharges = Boolean(charges && typeof ops?.saveDispatchDetails === 'function');

  const deliveredAtRaw = trip?.trip_delivered_date || delivery?.delivered_at || null;
  const deliveredAtLabel = deliveredAtRaw ? fmtDateTime(deliveredAtRaw) : '';

  const operatorName = user?.full_name
    || [user?.first_name, user?.last_name].filter(Boolean).join(' ')
    || user?.first_name
    || user?.name
    || null;
  const operatorRole = user?.role ? humanStatus(user.role) : null;

  const updateCondition = useCallback((key, value) => {
    setCondition((prev) => ({ ...prev, [key]: value }));
  }, []);

  const run = useCallback(
    (name, fn) => {
      if (typeof onRun === 'function') return onRun(name, fn);
      return (async () => {
        try {
          await fn();
          if (typeof onRefresh === 'function') await onRefresh();
          return true;
        } catch (err) {
          setNotice({
            text: err?.response?.data?.message || err?.message || 'That action could not be completed.',
            tone: 'red',
          });
          return false;
        }
      })();
    },
    [onRun, onRefresh],
  );

  /* ── Checklist rows + next steps (live from real facts + local draft) ── */
  const qtyRecorded = normalizeNumber(receivedQuantity) !== null;
  const weightRecorded = normalizeNumber(receivedWeight) !== null;
  const figuresRecorded = qtyRecorded && weightRecorded;

  const checklistRows = [
    {
      key: 'unloaded',
      label: 'Unloaded at consignee',
      detail: arrived
        ? `Arrival ${fmtDateTime(arrivalAt)}`
        : status === 'IN_TRANSIT'
          ? 'Record arrival when the vehicle reaches the consignee'
          : `Arrival opens once In Transit (trip is ${humanStatus(status)})`,
      done: arrived,
      warn: !arrived,
    },
    {
      key: 'figures',
      label: 'Quantity and weight recorded',
      detail: figuresRecorded
        ? `Received ${fmtQuantity(receivedQuantity, quantityUnit)} · ${fmtWeight(receivedWeight)}`
        : (qtyRecorded || weightRecorded)
          ? 'Enter both received quantity and received weight'
          : 'Enter received quantity and weight in Goods condition',
      done: figuresRecorded,
      warn: !figuresRecorded,
    },
    {
      key: 'condition',
      label: 'Condition recorded',
      detail: conditionState.recorded
        ? `${conditionState.label}${conditionState.fine !== null && conditionState.fine > 0 ? ` · Fine ${inr(conditionState.fine)}` : ''}`
        : 'Record breakage, shortage, damage and fine',
      done: conditionState.recorded,
      warn: conditionState.major || conditionState.minor,
    },
    {
      key: 'pod',
      label: 'POD received',
      detail: !podState.required
        ? 'POD is not required for this trip'
        : podState.verified
          ? `Verified${podState.receivedDate ? ` · ${fmtDate(podState.receivedDate)}` : ''}`
          : podState.supplied
            ? 'Uploaded — confirm Received POD'
            : 'Upload or record the POD document',
      done: !podState.required || podState.verified,
      warn: podState.required && !podState.verified,
    },
    {
      key: 'status',
      label: 'Trip status',
      detail: delivered
        ? `Delivered${deliveredAtRaw ? ` · ${fmtDateTime(deliveredAtRaw)}` : ''}`
        : `Currently ${humanStatus(status || '—')}`,
      done: delivered,
      warn: false,
    },
  ];
  const incompleteCount = checklistRows.filter((row) => !row.done).length;

  const steps = [];
  if (delivered) {
    steps.push({
      key: 'delivered',
      title: 'Trip delivered',
      detail: deliveredAtRaw
        ? `Delivered ${fmtDateTime(deliveredAtRaw)}.`
        : 'Delivery has been recorded on this trip.',
      tone: 'emerald',
    });
    const needsPod = podState.required && !podState.verified;
    steps.push({
      key: 'completion',
      title: needsPod ? 'POD pending before completion' : 'Review POD & completion',
      detail: needsPod
        ? 'Verify the POD, then open POD & completion to close the trip.'
        : 'Open POD & completion when the trip is ready to close.',
      tone: needsPod ? 'amber' : 'emerald',
    });
  } else {
    if (!arrived) {
      steps.push({
        key: 'arrival',
        title: 'Record arrival at destination',
        detail: status === 'IN_TRANSIT'
          ? 'Use Record arrival in Delivery details once the vehicle reaches the consignee.'
          : `Trip is ${humanStatus(status || '—')}; arrival opens once In Transit.`,
        tone: 'amber',
      });
    }
    steps.push({
      key: 'pod',
      title: !podState.required
        ? 'POD not required'
        : podState.verified
          ? 'POD verified'
          : podState.supplied
            ? 'Confirm received POD'
            : 'Collect proof of delivery',
      detail: !podState.required
        ? 'This trip does not require a POD before delivery.'
        : podState.verified
          ? 'Proof of delivery is verified — Mark delivered is ready once all checks pass.'
          : podState.supplied
            ? 'Toggle Received POD in the Proof of delivery card to verify it.'
            : 'Upload or record the POD in the Proof of delivery card.',
      tone: !podState.required || podState.verified ? 'emerald' : 'amber',
    });
    steps.push({
      key: 'condition',
      title: conditionState.major
        ? 'Resolve goods variance'
        : conditionState.minor
          ? 'Review goods variance'
          : conditionState.recorded
            ? 'Goods condition recorded'
            : 'Record goods condition',
      detail: conditionState.recorded
        ? `${conditionState.label}${conditionState.major || conditionState.minor ? ' — note any fine or reason in the draft.' : '.'}`
        : 'Capture received quantity, weight and any breakage or shortage.',
      tone: conditionState.major
        ? 'red'
        : (conditionState.minor || !conditionState.recorded)
          ? 'amber'
          : 'emerald',
    });
  }
  if (financialView.balanceDue !== null && financialView.balanceDue > 0) {
    steps.push({
      key: 'balance',
      title: 'Collect balance due',
      detail: `${inr(financialView.balanceDue)} is still outstanding on this trip.`,
      tone: 'amber',
    });
  }

  /* ── Handlers ──────────────────────────────────────────────────────── */
  const handleConsigneeNameChange = (value) => {
    touchedRef.current.consigneeName = true;
    setConsigneeName(value);
  };
  const handleConsigneeContactChange = (value) => {
    touchedRef.current.consigneeContact = true;
    setConsigneeContact(value);
  };
  const handleAlternateAddressChange = (value) => {
    touchedRef.current.alternateAddress = true;
    setAlternateAddress(value);
  };

  const buildDeliveryInfoPayload = () => {
    const payload = {};
    const add = (key, value, touched) => {
      if (touched) {
        payload[key] = String(value ?? '').trim() || null;
      } else if (value !== null && value !== undefined) {
        payload[key] = String(value).trim() || null;
      }
    };
    add('consignee_name', consigneeName, touchedRef.current.consigneeName);
    add('consignee_contact', consigneeContact, touchedRef.current.consigneeContact);
    add('consignee_address', alternateAddress, touchedRef.current.alternateAddress);
    return payload;
  };

  const handleSaveDraft = async () => {
    setNotice(null);
    if (busy === 'delivered' || busy === 'save-draft') return;
    const payload = buildDeliveryInfoPayload();
    const canSaveInfo = Object.keys(payload).length > 0 && typeof ops?.saveDeliveryInfo === 'function';
    const canSaveLedgers = canPersistCharges && typeof ops?.saveDispatchDetails === 'function';
    if (!canSaveInfo && !canSaveLedgers) {
      setNotice({
        text: 'Nothing here can be persisted by the current backend — receiver, remarks, received quantity/weight, condition/fine and POD reference stay as a local draft only.',
        tone: 'amber',
      });
      return;
    }
    const ok = await run('save-draft', async () => {
      if (canSaveInfo) await ops.saveDeliveryInfo(effectiveTripId, payload);
      if (canSaveLedgers) {
        await ops.saveDispatchDetails(effectiveTripId, {
          company_charges: toLedgerPayload(
            normalizeLedgerRows(charges?.company_charges, 'Customer', 'company'),
          ),
          vendor_charges: toLedgerPayload(
            normalizeLedgerRows(charges?.vendor_charges, 'Vendor', 'vendor'),
          ),
        });
      }
    });
    if (ok) {
      touchedRef.current = { consigneeName: false, consigneeContact: false, alternateAddress: false };
      const saved = [];
      if (canSaveInfo) saved.push('consignee details');
      if (canSaveLedgers) saved.push('charge ledgers');
      setNotice({
        text: `Draft saved (${saved.join(' and ')}). Local-only until POD or Mark delivered: receiver, remarks, received quantity/weight, condition/fine and POD reference/remarks.`,
        tone: 'amber',
      });
    }
  };

  const handleSaveLedgers = async (nextCompany, nextVendor) => {
    if (!ops?.saveDispatchDetails) return false;
    const ok = await run('charges', () =>
      ops.saveDispatchDetails(effectiveTripId, {
        company_charges: toLedgerPayload(nextCompany),
        vendor_charges: toLedgerPayload(nextVendor),
      }),
    );
    if (ok) setNotice({ text: 'Additional charges saved.', tone: 'emerald' });
    return ok;
  };

  const handleRecordArrival = async () => {
    if (!ops?.arriveAtDestination) return;
    const remarks = String(arrivalRemarks || '').trim();
    const ok = await run('arrival', () =>
      ops.arriveAtDestination(effectiveTripId, { remarks: remarks || undefined }),
    );
    if (ok) {
      setArrivalRemarks('');
      setNotice({ text: 'Arrival at destination recorded.', tone: 'emerald' });
    }
  };

  const openConfirm = () => {
    if (delivered) return;
    setNotice(null);
    setConfirmOpen(true);
  };

  const closeConfirm = () => {
    if (busy === 'delivered') return;
    setConfirmOpen(false);
  };

  const handleConfirmDelivered = async () => {
    if (!ops?.markDelivered) return;
    const receiver = String(receiverName || '').trim();
    const remarks = String(deliveryRemarks || '').trim();
    const payload = {};
    if (receiver) payload.delivered_receiver_name = receiver;
    if (remarks) payload.delivery_remarks = remarks;
    const ok = await run('delivered', () => ops.markDelivered(effectiveTripId, payload));
    if (ok) {
      setConfirmOpen(false);
      setNotice({ text: 'Trip marked delivered.', tone: 'emerald' });
    }
  };

  const tripDate = trip?.trip_date || null;
  const distanceKm = header?.route?.distance_km ?? shipment?.distance_km ?? trip?.distance_km ?? null;

  const details = {
    from: header?.route?.from || trip?.pickup_location || null,
    to: header?.route?.to || trip?.drop_location || trip?.delivery_location || null,
    distanceKm,
    goodsDescription: shipment?.goods_description || trip?.booking?.goods_description || null,
    deliveryNumber: deliveryInfo?.delivery_number || null,
    expectedDeliveryDate: deliveryInfo?.expected_delivery_date
      || trip?.expected_delivery_date
      || shipment?.expected_delivery_date
      || null,
    arrivalAt,
    arrivalRemarks: trip?.arrival_remarks || delivery?.arrival?.remarks || null,
    deliveredAt: deliveredAtRaw,
    destination: delivery?.destination?.location
      || trip?.drop_location
      || delivery?.destination?.city
      || trip?.drop_city
      || null,
    bookingRef: trip?.booking?.booking_number
      || trip?.booking_number
      || trip?.booking_reference
      || trip?.booking?.booking_reference
      || null,
    declaredValue: shipment?.value_of_goods ?? trip?.value_of_goods ?? null,
    status: status || null,
    arrived,
    canRecordArrival,
    loadedQuantity,
    loadedWeight,
    quantityUnit,
  };

  const driverName = driver?.driver_name || trip?.driver?.driver_name || trip?.driver_name || null;
  const driverPhone = driver?.mobile
    || trip?.driver?.mobile
    || trip?.driver?.phone
    || trip?.driver_phone
    || null;
  const vehicleNumber = vehicle?.vehicle_number
    || trip?.vehicle?.vehicle_number
    || trip?.vehicle_number
    || null;
  const vehicleType = vehicle?.vehicle_type
    || trip?.vehicle?.vehicle_type
    || trip?.vehicle_type
    || null;
  const vendorName = vehicle?.owner
    || header?.vendor?.owner_name
    || trip?.transportOwner?.owner_name
    || trip?.transport_owner?.owner_name
    || null;
  const resolvedCustomer = customerName
    || header?.customer?.name
    || trip?.client?.company_name
    || trip?.booking?.customer_name
    || trip?.customer_name
    || null;

  return (
    <div
      data-testid="delivery-workspace"
      className="-mx-4 -mb-6 bg-[#EEF2F7] px-4 pt-2 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
    >
      <div className="space-y-4">
        <DeliveryBanner
          tripId={effectiveTripId}
          trip={trip}
          status={status}
          delivered={delivered}
          tripDate={tripDate}
          distanceKm={distanceKm}
          podState={podState}
          busy={busy}
          onBack={onBack}
          onMarkDelivered={openConfirm}
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="min-w-0 space-y-4 lg:col-span-8">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <DeliveryPartiesCard
                consignor={shipment?.consignor || trip?.client?.company_name || null}
                customerName={resolvedCustomer}
                dropAddress={deliveryInfo?.drop_address || trip?.booking?.drop_address || null}
                dropLocation={trip?.drop_location || trip?.delivery_location || null}
                bookingRef={details.bookingRef}
                consigneeName={consigneeName}
                consigneeContact={consigneeContact}
                alternateAddress={alternateAddress}
                onConsigneeNameChange={handleConsigneeNameChange}
                onConsigneeContactChange={handleConsigneeContactChange}
                onAlternateAddressChange={handleAlternateAddressChange}
                driverName={driverName}
                driverPhone={driverPhone}
                vehicleNumber={vehicleNumber}
                vehicleType={vehicleType}
                vendorName={vendorName}
              />
              <DeliveryBillingCard view={financialView} />
            </div>

            <DeliveryMilestonesCard
              details={details}
              receiverName={receiverName}
              onReceiverNameChange={setReceiverName}
              arrivalRemarks={arrivalRemarks}
              onArrivalRemarksChange={setArrivalRemarks}
              onRecordArrival={handleRecordArrival}
              busy={busy}
            />

            <GoodsConditionCard
              receivedQuantity={receivedQuantity}
              onReceivedQuantityChange={setReceivedQuantity}
              receivedWeight={receivedWeight}
              onReceivedWeightChange={setReceivedWeight}
              quantityUnit={quantityUnit}
              plannedQuantity={plannedQuantity}
              plannedUnit={plannedUnit}
              loadedQuantity={loadedQuantity}
              loadedWeight={loadedWeight}
              baselineQuantity={baselineQuantity}
              baselineWeight={baselineWeight}
              baselineLabel={baselineLabel}
              condition={condition}
              onConditionChange={updateCondition}
              conditionState={conditionState}
            />

            <ProofOfDeliveryCard
              tripId={effectiveTripId}
              trip={trip}
              ops={ops}
              podDoc={podDoc}
              podState={podState}
              busy={busy}
              onRun={run}
              receivedQuantity={receivedQuantity}
              receivedWeight={receivedWeight}
              quantityUnit={quantityUnit}
              receiverName={receiverName}
              deliveryRemarks={deliveryRemarks}
            />

            <AdditionalChargesCard
              companyCharges={charges?.company_charges || []}
              vendorCharges={charges?.vendor_charges || []}
              quotationLines={quotationLines}
              canPersist={canPersistCharges}
              busy={busy}
              loadError={dispatchWorkspaceError}
              onSaveLedgers={handleSaveLedgers}
            />

            <RemarksCard
              remarks={deliveryRemarks}
              onRemarksChange={setDeliveryRemarks}
              operatorName={operatorName}
              operatorRole={operatorRole}
              trip={trip}
              tripId={effectiveTripId}
            />
          </div>

          <aside className="min-w-0 space-y-4 lg:col-span-4 lg:sticky lg:top-6 lg:self-start">
            <DeliveryChecklistRail
              rows={checklistRows}
              readiness={readiness}
              readinessError={readinessError}
              majorVariance={conditionState.major}
            />
            <DeliveryFinancialRail view={financialView} />
            <DeliveryNextStepsRail
              steps={steps}
              readiness={readiness}
              readinessError={readinessError}
              delivered={delivered}
              onOpenTab={onOpenTab}
            />
          </aside>
        </div>
      </div>

      <DeliveryActionBar
        trip={trip}
        tripId={effectiveTripId}
        delivered={delivered}
        deliveredAtLabel={deliveredAtLabel}
        readiness={readiness}
        readinessError={readinessError}
        incompleteCount={incompleteCount}
        busy={busy}
        onSaveDraft={handleSaveDraft}
        onMarkDelivered={openConfirm}
        notice={notice}
      />

      <DeliveryConfirmModal
        open={confirmOpen}
        onClose={closeConfirm}
        onConfirm={handleConfirmDelivered}
        busy={busy}
        actionError={actionError}
        trip={trip}
        tripId={effectiveTripId}
        status={status}
        delivered={delivered}
        receiverName={receiverName}
        deliveryRemarks={deliveryRemarks}
        receivedQuantity={receivedQuantity}
        receivedWeight={receivedWeight}
        quantityUnit={quantityUnit}
        podState={podState}
        conditionState={conditionState}
        readiness={readiness}
        readinessError={readinessError}
        arrivalAt={arrivalAt}
      />
    </div>
  );
}
