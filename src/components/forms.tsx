'use client';
import { createContext, useActionState, useContext, useId } from 'react';
import { useRouter } from 'next/navigation';
import * as RadioGroup from '@radix-ui/react-radio-group';
import { type FormState, initialFormState } from '@/lib/form-state';
import { useNotify } from './notifications';
const FormContext = createContext({ state: initialFormState, pending: false, id: 'field' });
export type FormAction = (previous: FormState, formData: FormData) => Promise<FormState>;
export function ActionForm({
  action,
  children,
  className = '',
}: {
  action: FormAction;
  children: React.ReactNode;
  className?: string;
}) {
  const id = useId();
  const notify = useNotify();
  const router = useRouter();
  const [state, submit, pending] = useActionState(async (previous: FormState, data: FormData) => {
    const result = await action(previous, data);
    // Announce before a revalidated desk form can unmount after checkout/return.
    if (result.message) notify(result.message);
    // Skip a redundant navigation when the action points back at the page already shown
    // (the server action has already revalidated it).
    if (result.redirectTo && result.redirectTo !== location.pathname + location.search)
      router.push(result.redirectTo);
    return result;
  }, initialFormState);
  return (
    <FormContext.Provider value={{ state, pending, id }}>
      <form
        action={submit}
        className={`action-form ${className}`}
        aria-busy={pending}
        key={state.revision ?? 0}
      >
        {state.message && (
          <div
            className={state.ok ? 'feedback success' : 'feedback error'}
            role={state.ok ? 'status' : 'alert'}
          >
            <p>{state.message}</p>
            {state.errors && (
              <ul>
                {Object.entries(state.errors).map(([name, messages]) => (
                  <li key={name}>
                    <a href={`#${id}-${name}`}>{messages.join(' ')}</a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {children}
      </form>
    </FormContext.Provider>
  );
}
type FieldProps = {
  name: string;
  label: string;
  type?: string;
  defaultValue?: string;
  required?: boolean;
  min?: string;
  max?: string;
  maxLength?: number;
  autoComplete?: string;
  placeholder?: string;
  multiline?: boolean;
  options?: { value: string; label: string }[];
  hint?: string;
  readOnly?: boolean;
};
export function Field({
  name,
  label,
  defaultValue = '',
  multiline,
  options,
  hint,
  ...props
}: FieldProps) {
  const { state, id } = useContext(FormContext);
  const fieldId = `${id}-${name}`;
  const errors = state.errors?.[name];
  const common = {
    ...props,
    name,
    id: fieldId,
    defaultValue: state.values?.[name] ?? defaultValue,
    'aria-invalid': !!errors,
    'aria-describedby': errors || hint ? `${fieldId}-help` : undefined,
  };
  return (
    <div className="field">
      <label htmlFor={fieldId}>{label}</label>
      {options ? (
        <select {...common}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : multiline ? (
        <textarea {...common} rows={4} />
      ) : (
        <input type="text" {...common} />
      )}
      {(errors || hint) && (
        <p className={errors ? 'field-error' : 'field-hint'} id={`${fieldId}-help`}>
          {errors?.join(' ') ?? hint}
        </p>
      )}
    </div>
  );
}
export function SubmitButton({
  children,
  pendingText = 'Saving…',
  variant = 'primary',
}: {
  children: React.ReactNode;
  pendingText?: string;
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
}) {
  const { pending } = useContext(FormContext);
  return (
    <button className={`button ${variant}`} type="submit" disabled={pending}>
      {pending ? pendingText : children}
    </button>
  );
}
const gradeHints: Record<string, string> = {
  EXCELLENT: 'like new',
  GOOD: 'light wear',
  FAIR: 'works, marked',
  DAMAGED: 'needs repair',
};
export function ConditionFields({
  legend = 'Condition grade',
  notes = true,
}: {
  legend?: string;
  notes?: boolean;
}) {
  const { state, id } = useContext(FormContext);
  return (
    <>
      <fieldset className="condition-fields">
        <legend>{legend}</legend>
        <RadioGroup.Root
          className="grade-grid"
          name="grade"
          defaultValue={state.values?.grade ?? 'GOOD'}
          aria-label="Condition grade"
        >
          {['EXCELLENT', 'GOOD', 'FAIR', 'DAMAGED'].map((grade) => (
            <RadioGroup.Item
              key={grade}
              className={`grade-card grade-${grade.toLowerCase()}`}
              value={grade}
              id={`${id}-${grade}`}
            >
              <span className="radio-dot">
                <RadioGroup.Indicator />
              </span>
              <span>{grade[0] + grade.slice(1).toLowerCase()}</span>
              <small>{gradeHints[grade]}</small>
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      </fieldset>
      {notes && (
        <Field
          name="notes"
          label="Notes (optional)"
          maxLength={2000}
          placeholder="Marks, missing parts, anything the next person should know"
        />
      )}
    </>
  );
}
