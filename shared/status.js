// Verification status vocabulary shared by the browser and the server.
export const VERIFICATION_STATUSES = ['VERIFIED', 'PENDING', 'FAILED', 'UNAVAILABLE', 'MANUAL_REVIEW', 'REJECTED'];
export const STATUS_LABEL = { VERIFIED: 'Verified', PENDING: 'Pending', FAILED: 'Failed', UNAVAILABLE: 'Unavailable', MANUAL_REVIEW: 'Manual review', REJECTED: 'Rejected' };
export const STATUS_TONE = { VERIFIED: 'ok', PENDING: 'warn', FAILED: 'danger', UNAVAILABLE: 'warn', MANUAL_REVIEW: 'info', REJECTED: 'danger' };
export const METHOD_LABEL = { MANUFACTURER_API: 'Manufacturer API', MANUAL_ADMIN_REVIEW: 'Administrator manual review', NONE: 'Not verified yet' };

// [tone, label] for badges. The stored status is authoritative; the reason is shown separately.
export function displayStatus({ verification_status: s }) {
  return [STATUS_TONE[s] || 'warn', STATUS_LABEL[s] || 'Pending'];
}
// Exact method shown in the UI. Legacy rows used MANUFACTURER / MANUAL.
export function methodLabel(m, status) {
  if (m === 'MANUFACTURER' || m === 'MANUFACTURER_API') return METHOD_LABEL.MANUFACTURER_API;
  if (m === 'MANUAL' || m === 'MANUAL_ADMIN_REVIEW') return METHOD_LABEL.MANUAL_ADMIN_REVIEW;
  return status === 'MANUAL_REVIEW' ? 'Waiting for administrator manual review' : METHOD_LABEL.NONE;
}
