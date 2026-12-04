import type { InvoiceDraft } from '../types';

export function hasFormContent(draft: InvoiceDraft): boolean {
  return (
    draft.referenceNumber.trim() !== '' ||
    draft.messrs.some((m) => m.trim() !== '') ||
    draft.commodity.trim() !== '' ||
    draft.containerSealNumber.trim() !== '' ||
    draft.shipper.trim() !== '' ||
    draft.consignee.trim() !== '' ||
    draft.vessel.trim() !== '' ||
    draft.destination.trim() !== '' ||
    draft.certificateNumbers.length > 0
  );
}

/**
 * The editor autosaves even a blank form, so a stored draft may be an empty one left by another
 * user of this browser. A blank draft takes the signed-in user's initials; one with content keeps
 * its own, since someone is mid-way through it.
 */
export function withAccountInitials(draft: InvoiceDraft, initials: string): InvoiceDraft {
  return hasFormContent(draft) ? draft : { ...draft, preparerInitials: initials };
}
