/**
 * Shared structured-error payload builder for the admin APIs.
 *
 * Every hire/assignment/trip refusal must be machine-readable:
 *   { success:false, code, message, blockers?: [...], data?: {...} }
 * `blockers` carries the canonical gate items so the frontend can show the
 * exact reason(s) and disable/highlight the conflicting resource.
 */

function extractBlockers(error) {
  if (Array.isArray(error?.blockers)) return error.blockers;
  if (Array.isArray(error?.details)) return error.details;
  if (Array.isArray(error?.data?.blockers)) return error.data.blockers;
  return [];
}

function buildErrorPayload(error, { fallbackCode = null, fallbackMessage = 'Server error' } = {}) {
  const code = error?.code || error?.errorCode || fallbackCode || null;
  const blockers = extractBlockers(error);
  const rawData = error?.data;
  const baseData = rawData && typeof rawData === 'object' && !Array.isArray(rawData)
    ? rawData
    : rawData !== undefined && rawData !== null
      ? { detail: rawData }
      : null;

  let data;
  if (baseData) {
    data = {
      ...baseData,
      ...(code ? { code: baseData.code || code } : {}),
      ...(blockers.length ? { blockers } : {}),
    };
  } else if (code || blockers.length) {
    data = {
      ...(code ? { code } : {}),
      ...(blockers.length ? { blockers } : {}),
    };
  }

  return {
    success: false,
    message: error?.message || fallbackMessage,
    ...(code ? { code, errorCode: code } : {}),
    ...(blockers.length ? { blockers } : {}),
    ...(data ? { data } : {}),
  };
}

module.exports = { extractBlockers, buildErrorPayload };
