import FuturisticListRental from '../futuristic-list-rental/FuturisticListRental';

// Futuristic White — List a rental page (/list-rental). Thin server
// wrapper; all rendering lives in
// app/futuristic-list-rental/FuturisticListRental.tsx, which owns the
// FW nav and footer inline (same pattern as /compare).
//
// Honest page: rental listings are NOT live on Findle yet. No inventory,
// no listing form, no waitlist backend — visitors are directed to Sam
// directly (Talk to Sales, phone, email). Nothing here invents prices,
// timelines or availability.
export default function ListRentalPage() {
  return <FuturisticListRental />;
}
