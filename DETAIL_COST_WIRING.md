# Detail-page cost button — wiring

Apply this to `app/directory/[id]/page.tsx` **after the map build finishes**
(do not edit that file while the map work is in progress). The component
itself is ready at `app/components/DetailCostButton.tsx` — it wraps the
existing `CostCalculator` modal, so no new math and no changes to
`DetailClient.tsx` are needed.

## 1. Import

Add next to the `DetailClient` import (currently line 9 of `page.tsx`):

```tsx
import DetailCostButton from '../../components/DetailCostButton';
```

## 2. Parse the starting price

Place just above the `{/* Calculators */}` section (currently ~line 520 of `page.tsx`):

```tsx
const detailPrice = (() => {
  const m = String(project.price_text || '').replace(/,/g, '').match(/\$?\s*(\d{5,7})/);
  return m ? parseInt(m[1], 10) : undefined;
})();
```

## 3. Render the button

Inside the "Calculators" section, directly after the mortgage calculator
(currently line 526 of `page.tsx`):

```tsx
<MortgageCalculator priceText={project.price_text} />
<DetailCostButton defaultPrice={detailPrice} />
```

## Notes

- `DetailCostButton` renders nothing when `defaultPrice` is missing or
  `<= 0` (e.g. "Price on request" listings), so the snippet is safe to
  place unconditionally.
- The button opens the same `CostCalculator` modal used on the Ask page,
  prefilled with the listing's starting price, and it calls the
  deterministic `/api/cost-estimate` endpoint — the model never does
  arithmetic.
- The existing client-side `MortgageCalculator` stays as-is; this is an
  additional tool, not a replacement.
