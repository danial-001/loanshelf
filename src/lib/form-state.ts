export type FormState = {
  ok: boolean;
  message?: string;
  errors?: Record<string, string[]>;
  values?: Record<string, string>;
  revision?: number;
  redirectTo?: string;
};
export const initialFormState: FormState = { ok: false };
