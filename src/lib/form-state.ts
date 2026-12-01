export type FormState = {
  ok: boolean;
  message?: string;
  errors?: Record<string, string[]>;
  values?: Record<string, string>;
  revision?: number;
  redirectTo?: string;
};
export const initialFormState: FormState = { ok: false };
/** Returned when a kit could not be booked: what was taken and the ways forward. */
export type ConflictState = {
  modelName: string;
  alternatives: { slug: string; name: string; freeUnits: number }[];
  nextWindow: { from: string; to: string; label: string } | null;
};
export type KitFormState = FormState & { conflict?: ConflictState };
