/**
 * PodCompletionWorkspace.jsx — dedicated POD & Completion view for the Trip
 * Detail workspace.
 *
 * Rendered beneath the untouched console header, trip identity card, stage
 * timeline and tab strip when `activeTab === 'pod'` (`?tab=pod`,
 * `?tab=pod&stage=POD`, `?stage=COMPLETED`, legacy `?tab=summary`).
 *
 * All state is bound to real endpoints:
 *   POD requirement        → POST /trips/:id/dispatch/delivery-info { pod_required }
 *   Upload file            → POST /trips/:id/documents/upload (base64 → disk)
 *   Record/update metadata → POST /trips/:id/documents
 *   Mark POD received      → POST /trips/:id/pod/:documentId/verify
 *   Remove POD document    → DELETE /trips/:id/documents/:documentId
 *   Preview document       → GET /trips/:id/documents/:documentId/file (blob)
 *   Save draft             → persists PRESENT without verifying; honest
 *                            local-only notice when no document exists yet
 *   Complete trip          → POST /trips/:id/complete (server-gated)
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { AuthContext } from '../../../../../contexts/AuthContext';
import { adminAPI } from '../../../../../services/api';
import PodBanner from './PodBanner';
import TripCompletionFlowCard from './TripCompletionFlowCard';
import PodRequirementCard from './PodRequirementCard';
import PodUploadCard from './PodUploadCard';
import PodStatusRail, { PodRulesRail, PodTripDetailsRail } from './PodStatusRail';
import PodPreviewModal from './PodPreviewModal';
import PodCompleteModal from './PodCompleteModal';
import PodActionBar from './PodActionBar';
import {
  buildStaffOptions,
  canManagePod,
  dateInputToIso,
  deriveFinancialView,
  inrOrZero,
  normalizeNumber,
  operatorOptionValue,
  readFileAsDataUrl,
  resolveCompletionGate,
  resolveOperator,
  resolvePodDisplay,
  resolvePodRecord,
  resolvePodState,
  toDateInputValue,
  todayDateValue,
  validatePodFile,
} from './podModel';

function responseData(res) {
  return res?.data?.data ?? res?.data ?? null;
}

function responseDocument(res) {
  const payload = responseData(res);
  if (!payload || typeof payload !== 'object') return null;
  if (payload.document_id != null) return payload;
  if (payload.document && typeof payload.document === 'object') return payload.document;
  return null;
}

/**
 * True when a metadata-only update on an existing POD row would be treated as
 * a no-op by the server's `recordDocument` (`sameFacts` compares status,
 * reference_number, file_url and remarks, but not issued_at). A row with a
 * stored file_url or reference number always differs from a metadata-only
 * request (file_url is omitted), so the change persists; a bare row does not.
 */
function isDateOnlyNoop({ documentId, stagedFile, podDoc, dateValue, remarks }) {
  if (!documentId || stagedFile || !podDoc) return false;
  if (podDoc.file_url || podDoc.reference_number) return false;
  const status = String(podDoc.document_status || '').trim().toUpperCase();
  if (!['PRESENT', 'VERIFIED', 'REJECTED'].includes(status)) return false;
  const next = String(dateValue || '').trim();
  if (!next || next === toDateInputValue(podDoc.issued_at)) return false;
  return String(remarks || '').trim() === String(podDoc.remarks || '').trim();
}

export default function PodCompletionWorkspace({
  tripId,
  trip,
  ops,
  dispatchWorkspace = null,
  dispatchWorkspaceError = null,
  documents = [],
  delivery = null,
  timeline = [],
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
  const operations = ops || adminAPI.tripOperations;
  const { user } = useContext(AuthContext) || {};

  /* ── Derived live state from the real payloads ─────────────────────── */
  const operator = useMemo(() => resolveOperator(user), [user]);
  const roleAllowed = canManagePod(user);

  const status = String(trip?.status || delivery?.status || '').trim().toUpperCase();
  const completed = status === 'COMPLETED';
  const cancelled = status === 'CANCELLED';
  const delivered = ['DELIVERED', 'COMPLETED'].includes(status)
    || Boolean(trip?.trip_delivered_date || delivery?.delivered_at);
  const deliveredAt = trip?.trip_delivered_date || delivery?.delivered_at || null;
  const completedAt = trip?.completed_at || delivery?.completed_at || null;

  const podDoc = useMemo(
    () => resolvePodRecord({ documents, dispatchWorkspace, delivery }),
    [documents, dispatchWorkspace, delivery],
  );
  const podState = useMemo(
    () => resolvePodState({ trip, podDoc, delivery, delivered }),
    [trip, podDoc, delivery, delivered],
  );
  const podDisplay = useMemo(
    () => resolvePodDisplay({ trip, podState, delivered }),
    [trip, podState, delivered],
  );
  const gate = useMemo(
    () => resolveCompletionGate({ trip, podState, canManage: roleAllowed }),
    [trip, podState, roleAllowed],
  );

  const canManageOperations = roleAllowed && !completed && !cancelled;
  const podStageAllowed = status === 'IN_TRANSIT' || status === 'DELIVERED';
  const lockedReason = completed
    ? 'Locked — this trip is completed. POD details and requirement cannot be changed.'
    : cancelled
      ? 'Locked — this trip is cancelled. POD details and requirement cannot be changed.'
      : !roleAllowed
        ? 'Your role can view POD details but cannot change them.'
        : null;

  const financialView = useMemo(
    () => deriveFinancialView({
      financials,
      billing: dispatchWorkspace?.billing || null,
      charges: dispatchWorkspace?.charges || null,
      trip,
    }),
    [financials, dispatchWorkspace, trip],
  );
  const balance = normalizeNumber(financialView?.balanceDue);
  const hasBalanceSource = Boolean(
    financialView
    && (
      financialView.hasFinancials
      || financialView.hasBilling
      || financialView.invoiceTotal !== null
      || financialView.freight !== null
      || financialView.received !== null
    ),
  );
  const due = balance ?? 0;
  const balanceDisplay = hasBalanceSource ? inrOrZero(balance) : '₹0';
  const balanceTone = !hasBalanceSource ? 'slate' : due > 0 ? 'amber' : 'emerald';
  const balanceNote = !hasBalanceSource
    ? 'No billing record linked yet — nothing to settle.'
    : due > 0
      ? `Open billing balance of ${inrOrZero(balance)} remains receivable after completion — completing a trip does not post payments.`
      : 'Billing balance is settled — no amount is due.';

  /* ── Local state ───────────────────────────────────────────────────── */
  const [staff, setStaff] = useState([]);
  const [stagedFile, setStagedFile] = useState(null);
  const [fileError, setFileError] = useState(null);
  const [hydrateKey, setHydrateKey] = useState(0);
  const touchedRef = useRef({ date: false, receiver: false, remarks: false });
  const [dateValue, setDateValue] = useState(() => {
    if (podDoc) return toDateInputValue(podDoc.issued_at);
    return todayDateValue();
  });
  const [receiverId, setReceiverId] = useState(() => (
    podDoc?.verified_by !== null && podDoc?.verified_by !== undefined
      ? String(podDoc.verified_by)
      : operatorOptionValue(operator)
  ));
  const [remarks, setRemarks] = useState(() => (podDoc?.remarks ? String(podDoc.remarks) : ''));

  const [podNotice, setPodNotice] = useState(null);
  const [barNotice, setBarNotice] = useState(null);
  const [localActionError, setLocalActionError] = useState(null);
  const [previewTarget, setPreviewTarget] = useState(null);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [completionReadiness, setCompletionReadiness] = useState(null);
  const [completionReadinessError, setCompletionReadinessError] = useState(null);
  const [completionReadinessLoading, setCompletionReadinessLoading] = useState(false);

  /* ── Staff directory for the Received by select ────────────────────── */
  useEffect(() => {
    let active = true;
    const loader = adminAPI.getStaff;
    if (typeof loader !== 'function') return undefined;
    loader()
      .then((res) => {
        if (!active) return;
        const data = responseData(res);
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.staff)
            ? data.staff
            : [];
        setStaff(list);
      })
      .catch(() => {
        // Fall back to the signed-in operator option — nothing is faked.
      });
    return () => {
      active = false;
    };
  }, []);

  const currentOperatorValue = operatorOptionValue(operator);
  const staffOptions = useMemo(() => {
    const list = buildStaffOptions(staff, user);
    const ensure = (id) => {
      if (id === null || id === undefined || id === '') return;
      if (list.some((option) => String(option.value) === String(id))) return;
      list.push({
        value: String(id),
        label: `Staff #${id}`,
        role: null,
        email: null,
      });
    };
    ensure(podDoc?.verified_by);
    ensure(podDoc?.created_by);
    ensure(receiverId);
    return list;
  }, [staff, user, podDoc?.verified_by, podDoc?.created_by, receiverId]);

  /* ── Hydrate from the saved record only when the operator hasn't typed ── */
  useEffect(() => {
    if (!podDoc) return;
    if (!touchedRef.current.date) {
      setDateValue(toDateInputValue(podDoc.issued_at));
    }
    if (!touchedRef.current.receiver) {
      setReceiverId(
        podDoc.verified_by !== null && podDoc.verified_by !== undefined
          ? String(podDoc.verified_by)
          : currentOperatorValue,
      );
    }
    if (!touchedRef.current.remarks) {
      setRemarks(podDoc.remarks ? String(podDoc.remarks) : '');
    }
  }, [podDoc, currentOperatorValue, hydrateKey]);

  /* ── Action runner (parent onRun reloads every shared payload) ─────── */
  const run = useCallback(
    (name, fn) => {
      setLocalActionError(null);
      if (typeof onRun === 'function') return onRun(name, fn);
      return (async () => {
        try {
          await fn();
          if (typeof onRefresh === 'function') await onRefresh();
          return true;
        } catch (err) {
          setLocalActionError(
            err?.response?.data?.message || err?.message || 'That action could not be completed.',
          );
          return false;
        }
      })();
    },
    [onRun, onRefresh],
  );

  /* ── Completion readiness (shown in the confirmation dialog) ───────── */
  const loadCompletionReadiness = useCallback(async () => {
    if (!effectiveTripId || typeof operations?.getCompletionReadiness !== 'function') {
      setCompletionReadiness(null);
      setCompletionReadinessError(null);
      return;
    }
    setCompletionReadinessLoading(true);
    try {
      const res = await operations.getCompletionReadiness(effectiveTripId);
      setCompletionReadiness(responseData(res));
      setCompletionReadinessError(null);
    } catch (err) {
      setCompletionReadiness(null);
      setCompletionReadinessError(
        err?.response?.data?.message || err?.message || 'Completion readiness could not be loaded.',
      );
    } finally {
      setCompletionReadinessLoading(false);
    }
  }, [effectiveTripId, operations]);

  const docStatusForEffect = podDoc?.document_status || null;
  const docIdForEffect = podDoc?.document_id ?? null;
  useEffect(() => {
    loadCompletionReadiness();
  }, [
    loadCompletionReadiness,
    status,
    trip?.pod_required,
    trip?.documents_required,
    docIdForEffect,
    docStatusForEffect,
  ]);

  /* ── Field change handlers ─────────────────────────────────────────── */
  const handleDateChange = useCallback((value) => {
    touchedRef.current.date = true;
    setDateValue(value);
    setPodNotice(null);
    setBarNotice(null);
  }, []);

  const handleReceiverChange = useCallback((value) => {
    touchedRef.current.receiver = true;
    setReceiverId(value);
    setPodNotice(null);
    setBarNotice(null);
  }, []);

  const handleRemarksChange = useCallback((value) => {
    touchedRef.current.remarks = true;
    setRemarks(value);
    setPodNotice(null);
    setBarNotice(null);
  }, []);

  const handlePickFile = useCallback((file) => {
    const error = validatePodFile(file);
    if (error) {
      setFileError(error);
      return;
    }
    setFileError(null);
    setPodNotice(null);
    setBarNotice(null);
    setStagedFile(file);
  }, []);

  const handleClearStaged = useCallback(() => {
    setStagedFile(null);
    setFileError(null);
    setPodNotice(null);
  }, []);

  /* ── Requirement toggle ────────────────────────────────────────────── */
  const handleRequirementChange = useCallback(
    async (nextRequired) => {
      if (!canManageOperations) return;
      setPodNotice(null);
      setBarNotice(null);
      const ok = await run('pod/requirement', () =>
        operations.saveDeliveryInfo(effectiveTripId, { pod_required: Boolean(nextRequired) }),
      );
      if (ok) {
        setBarNotice({
          tone: 'emerald',
          text: nextRequired
            ? 'POD is now required for this order.'
            : 'POD is no longer required for this order.',
        });
      }
    },
    [canManageOperations, effectiveTripId, operations, run],
  );

  /* ── Existing doc identifiers + preview helpers ────────────────────── */
  const existingDocumentId = podDoc?.document_id ?? podState?.documentId ?? null;
  const existingFileName = podDoc?.file_name || podDoc?.file_url
    ? (podDoc.file_name || (String(podDoc.file_url || '').split('/').pop() || null))
    : null;
  const existingHasFile = Boolean(podDoc?.has_file || podDoc?.file_url);

  const handlePreviewExisting = useCallback(() => {
    if (!existingDocumentId || !existingHasFile) return;
    setPreviewTarget({
      kind: 'existing',
      documentId: existingDocumentId,
      fileName: existingFileName || 'POD document',
    });
  }, [existingDocumentId, existingHasFile, existingFileName]);

  const handlePreviewStaged = useCallback(() => {
    if (!stagedFile) return;
    setPreviewTarget({
      kind: 'staged',
      file: stagedFile,
      fileName: stagedFile.name || 'POD document',
    });
  }, [stagedFile]);

  const closePreview = useCallback(() => setPreviewTarget(null), []);

  /* ── Save POD received / Save draft ────────────────────────────────── */
  const handleSavePod = useCallback(
    async (mode) => {
      const isReceived = mode === 'received';
      setFileError(null);
      setPodNotice(null);
      setBarNotice(null);

      if (!canManageOperations) {
        setPodNotice({ tone: 'red', text: lockedReason || 'You cannot change POD for this trip.' });
        return;
      }
      if (!podStageAllowed) {
        setPodNotice({
          tone: 'amber',
          text: 'POD can be saved once the trip is In Transit or Delivered.',
        });
        return;
      }

      const currentDocId = podDoc?.document_id ?? podState?.documentId ?? null;
      const hasExisting = Boolean(currentDocId || podDoc);
      const existingDocHasFile = Boolean(
        hasExisting && (podDoc?.has_file || podDoc?.file_url),
      );

      if (!stagedFile && !existingDocHasFile) {
        if (!isReceived) {
          if (!hasExisting) {
            const text = 'Draft is local only — attach a POD file first. Received date, received by and remarks are stored with the saved POD document.';
            setPodNotice({ tone: 'amber', text });
            setBarNotice({ tone: 'amber', text: 'Draft is local only — attach a POD file to persist POD details.' });
            return;
          }
          // Existing document row with no stored file: a draft can still
          // persist its metadata (status PRESENT) through the document route.
        } else {
          setPodNotice({ tone: 'red', text: 'Attach a POD file before saving POD received.' });
          return;
        }
      }

      if (isReceived) {
        if (!String(dateValue || '').trim()) {
          setPodNotice({ tone: 'red', text: 'Enter the received date.' });
          return;
        }
        if (!String(receiverId || '').trim()) {
          setPodNotice({ tone: 'red', text: 'Select who received the POD.' });
          return;
        }
        if (!dateInputToIso(dateValue)) {
          setPodNotice({ tone: 'red', text: 'Enter a valid received date.' });
          return;
        }
      }

      const isoDate = dateInputToIso(dateValue);
      const trimmedRemarks = String(remarks || '').trim();
      const dateOnlyChange = isDateOnlyNoop({
        documentId: currentDocId,
        stagedFile,
        podDoc,
        dateValue,
        remarks,
      });
      const wasVerified = Boolean(podState?.verified);
      const actionName = isReceived ? 'pod/save' : 'pod/draft';

      const ok = await run(actionName, async () => {
        let documentId = currentDocId;

        if (stagedFile) {
          const fileContent = await readFileAsDataUrl(stagedFile);
          const res = await operations.uploadDocument(effectiveTripId, {
            document_type: 'POD',
            document_status: 'PRESENT',
            file_content: fileContent,
            file_name: stagedFile.name,
            issued_at: isoDate || undefined,
            remarks: trimmedRemarks || undefined,
          });
          const uploaded = responseDocument(res);
          documentId = uploaded?.document_id ?? null;
          if (!documentId) {
            throw new Error('The server did not return the saved POD document id.');
          }
          if (isReceived && !(uploaded?.is_verified || String(uploaded?.document_status || '').toUpperCase() === 'VERIFIED')) {
            await operations.verifyPod(effectiveTripId, documentId);
          }
        } else if (documentId) {
          const res = await operations.addDocument(effectiveTripId, {
            document_type: 'POD',
            document_status: 'PRESENT',
            // Never send an empty date on an existing row: recordDocument
            // writes issued_at directly on change and would clear it.
            issued_at: isoDate || podDoc?.issued_at || undefined,
            remarks: trimmedRemarks || undefined,
          });
          const saved = responseDocument(res);
          documentId = saved?.document_id ?? documentId;
          if (isReceived) {
            // Idempotent on the server when the document is already verified.
            await operations.verifyPod(effectiveTripId, documentId);
          }
        } else {
          throw new Error('Attach a POD document first.');
        }
      });

      if (!ok) return;

      const hadStaged = Boolean(stagedFile);
      setStagedFile(null);
      setFileError(null);
      touchedRef.current = { date: false, receiver: false, remarks: false };
      setHydrateKey((k) => k + 1);

      if (isReceived) {
        const text = hadStaged
          ? 'Proof of delivery uploaded, saved and marked received.'
          : 'Proof of delivery details saved and marked received.';
        setPodNotice({ tone: 'emerald', text });
        setBarNotice({
          tone: 'emerald',
          text: 'POD received saved. Complete trip is unlocked once the trip is delivered.',
        });
      } else if (dateOnlyChange) {
        const text = 'Draft saved. This POD has no stored file or reference, so the server ignored the date-only change — replace the file or update remarks to persist a new received date.';
        setPodNotice({ tone: 'amber', text });
        setBarNotice({ tone: 'amber', text });
      } else if (wasVerified) {
        const text = hadStaged
          ? 'Replacement POD document saved. Existing verification is preserved.'
          : 'Saved details against the existing verified POD. Verification is preserved.';
        setPodNotice({ tone: 'emerald', text });
        setBarNotice({ tone: 'emerald', text });
      } else {
        const text = 'Draft saved. POD is not marked received yet — use Save POD received to verify it.';
        setPodNotice({ tone: 'amber', text });
        setBarNotice({ tone: 'amber', text });
      }
    },
    [
      canManageOperations,
      lockedReason,
      podStageAllowed,
      podDoc,
      podState,
      stagedFile,
      dateValue,
      receiverId,
      remarks,
      run,
      operations,
      effectiveTripId,
    ],
  );

  const handleSaveReceived = useCallback(() => {
    handleSavePod('received');
  }, [handleSavePod]);

  const handleSaveDraft = useCallback(() => {
    handleSavePod('draft');
  }, [handleSavePod]);

  /* ── Remove stored POD document ────────────────────────────────────── */
  const handleDeleteExisting = useCallback(async () => {
    const docId = podDoc?.document_id ?? podState?.documentId ?? null;
    if (!docId) return false;
    if (!canManageOperations) {
      setPodNotice({ tone: 'red', text: lockedReason || 'You cannot remove POD for this trip.' });
      return false;
    }
    if (typeof operations?.deleteDocument !== 'function') {
      setPodNotice({
        tone: 'red',
        text: 'Removing a stored document is not available in this client.',
      });
      return false;
    }
    const ok = await run('pod/delete', () => operations.deleteDocument(effectiveTripId, docId));
    if (ok) {
      setStagedFile(null);
      setFileError(null);
      touchedRef.current = { date: true, receiver: true, remarks: true };
      setDateValue(todayDateValue());
      setReceiverId(currentOperatorValue);
      setRemarks('');
      setHydrateKey((k) => k + 1);
      setPodNotice({ tone: 'amber', text: 'POD document removed. Timeline history is preserved.' });
      setBarNotice({
        tone: 'amber',
        text: 'POD document removed. Upload and save a new POD before completing the trip.',
      });
    }
    return ok;
  }, [
    podDoc,
    podState,
    canManageOperations,
    lockedReason,
    operations,
    run,
    effectiveTripId,
    currentOperatorValue,
  ]);

  /* ── Complete trip dialog ──────────────────────────────────────────── */
  const openComplete = useCallback(() => {
    if (!gate.canComplete || busy) return;
    setBarNotice(null);
    setCompleteOpen(true);
    loadCompletionReadiness();
  }, [gate.canComplete, busy, loadCompletionReadiness]);

  const closeComplete = useCallback(() => {
    if (busy === 'complete') return;
    setCompleteOpen(false);
  }, [busy]);

  const handleConfirmComplete = useCallback(async () => {
    if (!gate.canComplete || busy) return;
    const ok = await run('complete', () => operations.completeTrip(effectiveTripId, {}));
    if (ok) {
      setCompleteOpen(false);
      setPodNotice(null);
      setBarNotice({ tone: 'emerald', text: 'Trip completed. The POD workflow is now closed.' });
    }
  }, [gate.canComplete, busy, run, operations, effectiveTripId]);

  /* ── Display helpers ───────────────────────────────────────────────── */
  const recordedReceiverId = podDoc?.verified_by !== null && podDoc?.verified_by !== undefined
    ? String(podDoc.verified_by)
    : currentOperatorValue;
  const receiverDiffers = String(receiverId || '') !== recordedReceiverId;

  const dateOnlyChange = isDateOnlyNoop({
    documentId: existingDocumentId,
    stagedFile,
    podDoc,
    dateValue,
    remarks,
  });

  const shownActionError = localActionError || actionError;

  /* ── Banner facts ──────────────────────────────────────────────────── */
  const orderRef =
    trip?.trip_number
    || dispatchWorkspace?.header?.trip_number
    || trip?.booking?.booking_number
    || dispatchWorkspace?.trip_number
    || null;
  const party =
    customerName
    || dispatchWorkspace?.header?.customer?.name
    || trip?.client?.company_name
    || trip?.booking?.customer_name
    || dispatchWorkspace?.shipment?.consignor
    || null;
  const deliveryDate =
    deliveredAt
    || trip?.expected_delivery_date
    || dispatchWorkspace?.delivery?.expected_delivery_date
    || dispatchWorkspace?.shipment?.expected_delivery_date
    || dispatchWorkspace?.header?.expected_delivery_date
    || null;
  const vehicleNumber =
    dispatchWorkspace?.vehicle?.vehicle_number
    || dispatchWorkspace?.header?.vehicle?.vehicle_number
    || trip?.vehicle?.vehicle_number
    || trip?.vehicle_number
    || null;
  const pickup =
    dispatchWorkspace?.header?.route?.from
    || dispatchWorkspace?.shipment?.pickup
    || trip?.pickup_location
    || null;
  const drop =
    dispatchWorkspace?.header?.route?.to
    || dispatchWorkspace?.shipment?.drop
    || trip?.drop_location
    || trip?.delivery_location
    || null;
  const distanceKm =
    dispatchWorkspace?.header?.route?.distance_km
    ?? dispatchWorkspace?.shipment?.distance_km
    ?? trip?.distance_km
    ?? null;

  const previewLocalFile = previewTarget?.kind === 'staged' ? previewTarget.file : null;
  const previewDocumentId = previewTarget?.kind === 'existing' ? previewTarget.documentId : null;

  return (
    <div
      data-testid="pod-completion-workspace"
      className="-mx-4 -mb-6 bg-[#EEF2F7] px-4 pb-[13.5rem] pt-2 sm:-mx-6 sm:px-6 sm:pb-32 lg:-mx-8 lg:px-8"
    >
      <div className="space-y-4">
        <PodBanner
          tripId={effectiveTripId}
          orderRef={orderRef}
          party={party}
          deliveryDate={deliveryDate}
          vehicleNumber={vehicleNumber}
          pickup={pickup}
          drop={drop}
          distanceKm={distanceKm}
          podDisplay={podDisplay}
          onBack={onBack}
        />

        {shownActionError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-[11.5px] font-semibold leading-snug text-[#B91C1C]"
          >
            <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{shownActionError}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="min-w-0 space-y-5 lg:col-span-8">
            <TripCompletionFlowCard
              trip={trip}
              podState={podState}
              delivered={delivered}
              deliveredAt={deliveredAt}
              completedAt={completedAt}
              canManage={roleAllowed}
            />

            <PodRequirementCard
              trip={trip}
              podState={podState}
              canManage={roleAllowed}
              busy={busy}
              onSelect={handleRequirementChange}
            />

            <PodUploadCard
              trip={trip}
              podDoc={podDoc}
              podState={podState}
              busy={busy}
              lockedReason={lockedReason}
              podStageAllowed={podStageAllowed}
              staffOptions={staffOptions}
              operatorName={operator.name}
              stagedFile={stagedFile}
              fileError={fileError}
              dateValue={dateValue}
              onDateChange={handleDateChange}
              receiverId={receiverId}
              onReceiverChange={handleReceiverChange}
              remarks={remarks}
              onRemarksChange={handleRemarksChange}
              onPickFile={handlePickFile}
              onClearStaged={handleClearStaged}
              onDeleteExisting={handleDeleteExisting}
              onPreviewExisting={handlePreviewExisting}
              onPreviewStaged={handlePreviewStaged}
              onSaveReceived={handleSaveReceived}
              notice={podNotice}
              receiverDiffers={receiverDiffers}
              dateOnlyChange={dateOnlyChange}
              actionError={shownActionError}
            />
          </div>

          <aside className="min-w-0 space-y-5 lg:col-span-4 lg:sticky lg:top-6 lg:self-start">
            <PodStatusRail
              trip={trip}
              podState={podState}
              podDisplay={podDisplay}
              gate={gate}
              busy={busy}
              onComplete={openComplete}
            />
            <PodTripDetailsRail
              trip={trip}
              delivery={delivery}
              dispatchWorkspace={dispatchWorkspace}
              podDoc={podDoc}
              podState={podState}
              financialView={financialView}
              staffOptions={staffOptions}
              delivered={delivered}
              deliveredAt={deliveredAt}
            />
            <PodRulesRail podState={podState} />
          </aside>
        </div>
      </div>

      <PodActionBar
        trip={trip}
        tripId={effectiveTripId}
        operator={operator}
        gate={gate}
        busy={busy}
        canManage={canManageOperations}
        podStageAllowed={podStageAllowed}
        onSaveDraft={handleSaveDraft}
        onComplete={openComplete}
        notice={barNotice}
      />

      <PodPreviewModal
        open={Boolean(previewTarget)}
        onClose={closePreview}
        tripId={effectiveTripId}
        documentId={previewDocumentId}
        localFile={previewLocalFile}
        fileName={previewTarget?.fileName || null}
        fetchDocumentFile={operations?.fetchDocumentFile}
      />

      <PodCompleteModal
        open={completeOpen}
        onClose={closeComplete}
        onConfirm={handleConfirmComplete}
        busy={busy}
        actionError={shownActionError}
        trip={trip}
        tripId={effectiveTripId}
        status={status}
        delivered={delivered}
        podState={podState}
        podDisplay={podDisplay}
        balanceDisplay={balanceDisplay}
        balanceNote={balanceNote}
        balanceTone={balanceTone}
        readiness={completionReadiness}
        readinessError={completionReadinessError}
        readinessLoading={completionReadinessLoading}
      />
    </div>
  );
}
