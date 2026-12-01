import Image from 'next/image';
import { ActionForm, Field, SubmitButton } from './forms';
import { PhotoField } from './photo-field';
import { itemAction, retireAction } from '@/app/actions';
type EditableItem = {
  id: string;
  assetTag: string;
  name: string;
  brand: string;
  model: string;
  serialNumber: string | null;
  description: string;
  categoryId: string;
  locationId: string;
  photoUrl: string;
  photoCredit: string | null;
  state: string;
};
export function ItemEditor({
  item,
  categories,
  locations,
}: {
  item?: EditableItem;
  categories: { id: string; name: string }[];
  locations: { id: string; name: string }[];
}) {
  return (
    <>
      <ActionForm action={itemAction}>
        <input type="hidden" name="id" value={item?.id ?? ''} />
        <input type="hidden" name="photoUrl" value={item?.photoUrl ?? ''} />
        <input type="hidden" name="photoCredit" value={item?.photoCredit ?? ''} />
        <section className="editor-section">
          <h2>The essentials</h2>
          <div className="field-row">
            <Field
              name="assetTag"
              label="Asset tag"
              defaultValue={item?.assetTag}
              required
              readOnly={!!item}
              placeholder="LS-0025"
              maxLength={7}
              hint={
                item
                  ? 'The asset tag stays fixed so printed QR labels keep working.'
                  : 'Use LS- followed by four digits.'
              }
            />
            <Field
              name="name"
              label="Item name"
              defaultValue={item?.name}
              required
              maxLength={120}
            />
          </div>
          <div className="field-row" style={{ marginTop: 18 }}>
            <Field name="brand" label="Brand" defaultValue={item?.brand} required maxLength={80} />
            <Field name="model" label="Model" defaultValue={item?.model} required maxLength={80} />
          </div>
          <div style={{ marginTop: 18 }}>
            <Field
              name="description"
              label="Description & care instructions"
              defaultValue={item?.description}
              multiline
              required
              maxLength={3000}
            />
          </div>
        </section>
        <section className="editor-section">
          <h2>A place on the shelf</h2>
          <div className="field-row">
            <Field
              name="categoryId"
              label="Category"
              defaultValue={item?.categoryId}
              required
              options={categories.map((c) => ({ value: c.id, label: c.name }))}
            />
            <Field
              name="locationId"
              label="Location"
              defaultValue={item?.locationId}
              required
              options={locations.map((l) => ({ value: l.id, label: l.name }))}
            />
          </div>
          <div style={{ marginTop: 18 }}>
            <Field
              name="serialNumber"
              label="Serial number (optional)"
              defaultValue={item?.serialNumber ?? ''}
              maxLength={100}
            />
          </div>
        </section>
        <section className="editor-section">
          <h2>A clear first impression</h2>
          {item && (
            <div className="loan-thumbnail" style={{ marginBottom: 20, width: 160, height: 120 }}>
              <Image src={item.photoUrl} alt={item.name} fill sizes="160px" />
            </div>
          )}
          <PhotoField
            required={!item}
            label={item ? 'Replace catalogue photo (optional)' : 'Catalogue photo'}
          />
        </section>
        <SubmitButton pendingText="Saving item…">
          {item ? 'Save changes' : 'Add to the shelf'} →
        </SubmitButton>
      </ActionForm>
      {item && item.state !== 'RETIRED' && (
        <section className="editor-section">
          <h2>Retire this item</h2>
          <p className="muted" style={{ fontSize: 13, marginBottom: 20 }}>
            Retired items leave the catalogue. Their custody history stays intact. Return open loans
            and cancel future bookings first.
          </p>
          <ActionForm action={retireAction}>
            <input type="hidden" name="itemId" value={item.id} />
            <input type="hidden" name="tag" value={item.assetTag} />
            <SubmitButton variant="secondary">Retire item</SubmitButton>
          </ActionForm>
        </section>
      )}
    </>
  );
}
