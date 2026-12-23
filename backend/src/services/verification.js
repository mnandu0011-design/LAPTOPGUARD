import { AppError, notFound } from '../lib/errors.js';
import { inspectDocument } from '../lib/documents.js';
import { createManufacturerVerifier } from './manufacturer.js';

const MAX_DOCS = 6;

/**
 * Verification state machine (stored in devices.verification_status):
 *  VERIFIED       manufacturer API matched serial + model, or an administrator approved with evidence
 *  PENDING        waiting for the owner (administrator asked for more information, or legacy record)
 *  FAILED         the manufacturer answered and the data does not match / does not exist
 *  UNAVAILABLE    an official check exists but could not run (timeout, error, credentials missing). NEVER verified.
 *  MANUAL_REVIEW  no official API for this brand (or owner asked): waiting for an administrator
 *  REJECTED       an administrator rejected the registration
 */
export function createVerificationService({ repos, config, notify, devices }) {
  const verifier = createManufacturerVerifier(config);
  const repo = repos.verification;
  const record = (d, to, method, reason, actorId) => repo.addHistory({ device: d, to, method, reason, actorId });
  const flagsOf = (d) => { try { return JSON.parse(d.flags || '[]'); } catch { return []; } };

  async function run(deviceId, actorId) {
    const d = repos.devices.get(deviceId);
    const r = await verifier.verify(d);
    const flags = new Set();
    if (repo.wasRejected(d)) flags.add('SERIAL_PREVIOUSLY_REJECTED');
    for (const doc of repo.documents(d.id)) if (doc.sha256 && repo.reusedDocument(d.id, doc.sha256, d.serial_number)) flags.add('DOCUMENT_REUSED_ON_OTHER_SERIAL');

    let status, method = null, reason = r.reason;
    switch (r.outcome) {
      case 'MATCH': {
        status = 'VERIFIED'; method = 'MANUFACTURER_API';
        const shipped = Date.parse(r.data?.ship_date);
        if (shipped && Date.parse(d.purchase_date) < shipped - 30 * 86400000) { status = 'MANUAL_REVIEW'; method = null; reason = 'Purchase date is earlier than the manufacturer ship date. An administrator must review this.'; flags.add('PURCHASE_BEFORE_SHIP_DATE'); }
        break;
      }
      case 'MISMATCH': case 'NOT_FOUND': status = 'FAILED'; method = 'MANUFACTURER_API'; break;
      case 'MANUAL_ONLY': status = 'MANUAL_REVIEW'; method = null; reason = `${r.reason} Upload the invoice and the laptop label photo; an administrator will review them.`; break;
      default: status = 'UNAVAILABLE'; method = null; reason = `${r.reason} You can request manual review instead.`;
    }
    // Risk flags can never coexist with an automatic VERIFIED.
    if (status === 'VERIFIED' && flags.size) {
      status = 'MANUAL_REVIEW'; method = null;
      reason = flags.has('SERIAL_PREVIOUSLY_REJECTED') ? 'This serial number was rejected before. An administrator must review it.' : 'A document was already used for a different serial number. An administrator must review it.';
    }
    if (flags.has('SERIAL_PREVIOUSLY_REJECTED') && !/rejected before/.test(reason)) reason += ' Warning: this serial number was rejected before.';
    if (flags.has('DOCUMENT_REUSED_ON_OTHER_SERIAL') && !/already used/.test(reason)) reason += ' Warning: a document was already used for a different serial number.';
    // The record may have been edited or deleted while the manufacturer call was running.
    const now = repos.devices.get(deviceId);
    if (!now || now.updated_at !== d.updated_at) return;
    if (r.outcome !== 'MANUAL_ONLY') {
      const summary = `${d.brand} serial ${d.serial_number}, model "${d.model}"`;
      repo.addCheck(deviceId, { provider: d.brand, outcome: r.outcome, reason: r.reason, request_summary: summary, response_json: r.raw !== undefined ? JSON.stringify(r.raw) : null });
    }
    devices.dupGuard(() => repo.setStatus(deviceId, {
      verification_status: status, verification_method: method, verification_date: new Date().toISOString(), verification_reason: reason,
      manufacturer_response: r.data ? JSON.stringify({ ...r.data, outcome: r.outcome, checked_at: new Date().toISOString() }) : null,
      flags: flags.size ? JSON.stringify([...flags]) : null, admin_reviewed_by: null, admin_review_date: null,
    }));
    record(d, status, method, reason, actorId);
  }

  const detail = (d) => ({
    device: { ...devices.summarize(d), flags: flagsOf(d) }, history: repo.history(d.id), documents: repo.documents(d.id).map(({ sha256, ...x }) => x),
  });
  const evidence = (id) => { const k = new Set(repo.documents(id).map((x) => x.kind)); return { invoice: k.has('invoice'), label: k.has('label') }; };

  return {
    run,
    manufacturers: verifier.list,
    stats: () => repo.stats(),
    detail: (user, id) => detail(devices.owned(user, id)),
    requestReview(user, id) {
      const d = devices.owned(user, id);
      if (!['FAILED', 'UNAVAILABLE', 'PENDING'].includes(d.verification_status)) throw new AppError(409, 'CANNOT_REQUEST_REVIEW', 'Manual review can only be requested after a failed, unavailable or pending verification.');
      const e = evidence(id);
      if (!e.invoice || !e.label) throw new AppError(409, 'EVIDENCE_REQUIRED', 'Upload both the purchase invoice and a photo of the laptop label before requesting manual review.');
      const reason = 'Owner requested manual review and supplied evidence.';
      devices.dupGuard(() => repo.setStatus(id, { verification_status: 'MANUAL_REVIEW', verification_method: null, verification_reason: reason }));
      record(d, 'MANUAL_REVIEW', null, reason, user.id);
      return devices.get(user, id);
    },
    addDocument(user, id, kind, body) {
      const d = devices.owned(user, id);
      let info;
      try { info = inspectDocument(body); } catch (e) { throw new AppError(400, 'BAD_FILE', e.message); }
      if (repo.documents(d.id).length >= MAX_DOCS) throw new AppError(409, 'TOO_MANY_FILES', `A laptop can have at most ${MAX_DOCS} documents.`);
      const reused = repo.reusedDocument(d.id, info.sha256, d.serial_number);
      const flags = new Set(flagsOf(d));
      if (reused) { flags.add('DOCUMENT_REUSED_ON_OTHER_SERIAL'); repo.setStatus(d.id, { flags: JSON.stringify([...flags]) }); }
      return { id: repo.addDocument(d.id, kind, info, body), flagged: !!reused };
    },
    document(user, docId) {
      const doc = repo.document(docId);
      if (!doc || (!user.is_admin && !repos.devices.getOwned(doc.device_id, user.id))) throw notFound('Document not found');
      return doc;
    },
    queue: (status) => repo.byStatus(status).map((d) => ({ ...devices.summarize(d), flags: flagsOf(d), owner_email: d.owner_email, evidence: evidence(d.id) })),
    adminDetail(id) {
      const d = repos.devices.get(id);
      if (!d || d.is_demo) throw notFound('Laptop not found');
      const owner = repos.users.byId(d.owner_id);
      return { ...detail(d), owner: { email: owner.email, display_name: owner.display_name, phone: owner.phone, organization: owner.organization, registered_at: owner.created_at }, checks: repo.checks(id).map((c) => ({ ...c, response: c.response_json ? JSON.parse(c.response_json) : null, response_json: undefined })), evidence: evidence(id), owner_email: owner.email };
    },
    review(admin, id, { action, reason }, ctx = {}) {
      const d = repos.devices.get(id);
      if (!d || d.is_demo) throw notFound('Laptop not found');
      if (d.owner_id === admin.id) throw new AppError(403, 'SELF_REVIEW', 'Another administrator must review your own laptop.');
      if (action === 'APPROVE') {
        if (!d.purchase_date) throw new AppError(409, 'INCOMPLETE', 'The owner must complete the registration details first.');
        const e = evidence(id);
        if (!e.invoice || !e.label) throw new AppError(409, 'EVIDENCE_REQUIRED', 'Manual approval needs both the invoice and the laptop label photo on file.');
        if (d.verification_status === 'VERIFIED' && d.verification_method === 'MANUFACTURER') throw new AppError(409, 'ALREADY_VERIFIED', 'The manufacturer already verified this laptop.');
      }
      const status = { APPROVE: 'VERIFIED', REJECT: 'REJECTED', REQUEST_INFO: 'PENDING' }[action];
      const now = new Date().toISOString();
      devices.dupGuard(() => repo.setStatus(id, {
        verification_status: status, verification_method: action === 'REQUEST_INFO' ? null : 'MANUAL_ADMIN_REVIEW', verification_date: now,
        verification_reason: reason, admin_reviewed_by: admin.id, admin_review_date: now,
      }));
      record(d, status, 'MANUAL_ADMIN_REVIEW', reason, admin.id);
      repos.audit.add(admin.id, `verification.${action.toLowerCase()}`, `${d.brand} ${d.serial_number}: ${reason}`.slice(0, 300), ctx.ip);
      notify(d.owner_id, 'verification', `${d.nickname}: ${status === 'PENDING' ? 'more information needed' : status.toLowerCase()}`, reason);
      return this.adminDetail(id);
    },
  };
}
