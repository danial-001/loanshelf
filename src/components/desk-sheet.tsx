'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import { ActionForm, ConditionFields, Field, SubmitButton } from './forms';
import { PhotoField } from './photo-field';
import { checkoutAction, maintenanceAction, returnAction } from '@/app/actions';
import { Icon } from './icons';
type DeskItem = {
  id: string;
  assetTag: string;
  name: string;
  state: string;
  currentCondition: string;
  location: { name: string };
  loans: { id: string; borrower: { name: string }; dueAt: Date }[];
  reservations: { id: string; startsAt: Date; endsAt: Date; user: { name: string } }[];
};
export function DeskSheet({
  item,
  borrowers,
  due,
  timeZone,
  reservation,
  openLoanDue,
}: {
  item: DeskItem;
  borrowers: { id: string; name: string }[];
  due: string;
  timeZone: string;
  reservation: { id: string; name: string; due: string } | null;
  openLoanDue?: string;
}) {
  const router = useRouter();
  const loan = item.loans[0];
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) router.replace('/desk');
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="desk-sheet"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            setTimeout(() => document.getElementById('desk-tag')?.focus(), 0);
          }}
        >
          <div className="sheet-header">
            <div>
              <span className="asset-tag">{item.assetTag}</span>
              <Dialog.Title>{item.name}</Dialog.Title>
            </div>
            <Dialog.Close className="icon-button" aria-label="Close item panel">
              <Icon name="close" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sheet-description">
            {item.location.name} ·{' '}
            {item.currentCondition[0] + item.currentCondition.slice(1).toLowerCase()} condition ·
            All times in {timeZone}
          </Dialog.Description>
          {loan ? (
            <section className="sheet-section">
              <h3>Return to the shelf.</h3>
              <p>
                With {loan.borrower.name} · Due {openLoanDue}. Receive this loan before checking the
                item out again.
              </p>
              <ActionForm action={returnAction}>
                <input type="hidden" name="loanId" value={loan.id} />
                <input type="hidden" name="tag" value={item.assetTag} />
                <ConditionFields />
                <PhotoField label="Return condition photo (optional)" />
                <SubmitButton pendingText="Recording return…">Record return</SubmitButton>
              </ActionForm>
            </section>
          ) : item.state === 'ACTIVE' ? (
            <>
              {reservation && (
                <section className="sheet-section">
                  <h3>Reserved pickup</h3>
                  <p>
                    Reserved for {reservation.name}. Confirm the condition together before handing
                    it over.
                  </p>
                  <ActionForm action={checkoutAction}>
                    <input type="hidden" name="reservationId" value={reservation.id} />
                    <input type="hidden" name="tag" value={item.assetTag} />
                    <Field
                      name="dueAt"
                      label="Due time"
                      type="datetime-local"
                      required
                      defaultValue={reservation.due}
                    />
                    <ConditionFields />
                    <SubmitButton pendingText="Checking out…">Check out reservation</SubmitButton>
                  </ActionForm>
                </section>
              )}
              <section className="sheet-section">
                <h3>Walk-up checkout</h3>
                <p>
                  A walk-up creates a reservation for this window. Existing bookings are protected.
                </p>
                <ActionForm action={checkoutAction}>
                  <input type="hidden" name="itemId" value={item.id} />
                  <input type="hidden" name="tag" value={item.assetTag} />
                  <Field
                    name="borrowerId"
                    label="Borrower"
                    required
                    options={[
                      { value: '', label: 'Select a borrower' },
                      ...borrowers.map((b) => ({ value: b.id, label: b.name })),
                    ]}
                  />
                  <Field
                    name="dueAt"
                    label="Due time"
                    type="datetime-local"
                    required
                    defaultValue={due}
                  />
                  <ConditionFields />
                  <SubmitButton pendingText="Checking out…">Check out item</SubmitButton>
                </ActionForm>
              </section>
            </>
          ) : (
            <section className="sheet-section">
              <h3>
                {item.state === 'MAINTENANCE' ? 'In maintenance.' : 'Retired from the shelf.'}
              </h3>
              <p>This item can’t be reserved or checked out.</p>
            </section>
          )}
          {!loan && item.state !== 'RETIRED' && (
            <section className="sheet-section">
              <h3>Care for the next borrower.</h3>
              <ActionForm action={maintenanceAction}>
                <input type="hidden" name="itemId" value={item.id} />
                <input type="hidden" name="tag" value={item.assetTag} />
                <input
                  type="hidden"
                  name="maintenance"
                  value={item.state === 'MAINTENANCE' ? 'false' : 'true'}
                />
                <SubmitButton variant="secondary">
                  {item.state === 'MAINTENANCE'
                    ? 'Bring back from maintenance'
                    : 'Put into maintenance'}
                </SubmitButton>
              </ActionForm>
            </section>
          )}
          <div className="sheet-links">
            <Link href={`/items/${item.assetTag}`} className="text-link">
              View custody history
            </Link>
            <Link href={`/desk/items/${item.assetTag}/edit`} className="text-link">
              Edit item
            </Link>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
