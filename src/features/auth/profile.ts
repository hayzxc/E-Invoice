import { z } from 'zod';

export const MAX_PREPARER_INITIALS_LENGTH = 10;

/** Fallback initials for a user who has not set their own: the username's first two letters. */
export function autoInitials(username: string): string {
  return username.trim().slice(0, 2).toLowerCase();
}

/** The initials a new invoice draft starts with for this user. */
export function effectivePreparerInitials(saved: string | null, username: string): string {
  return saved ?? autoInitials(username);
}

/** "Inisial saya" input: trimmed; blank becomes null, meaning "use the automatic initials". */
export const preparerInitialsInputSchema = z.object({
  preparerInitials: z
    .string()
    .transform((value) => value.trim())
    .refine((value) => value.length <= MAX_PREPARER_INITIALS_LENGTH, {
      message: 'Inisial maksimal 10 karakter',
    })
    .transform((value) => (value === '' ? null : value)),
});
