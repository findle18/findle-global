// lib/field-status.ts — ONE field-status source for Findle Score +
// Precon Truth Sheet (PR2). The score must never contradict the sheet
// on the same page: every Truth Sheet unknown and every conflicting /
// unverified decision field is fed to the score from here.
import type { TruthSheet } from './truth-sheet';

export interface ProjectFieldStatus {
  /** Truth Sheet fields labelled Unknown (same labels the sheet shows). */
  truthUnknownLabels: string[];
  floorPlansVerified: boolean;
  availabilityRecorded: boolean;
  locationConflict: boolean;
  priceConflict: boolean;
}

export function fieldStatusFromTruth(
  sheet: TruthSheet,
  extras: {
    floorPlansVerified: boolean;
    availabilityRecorded: boolean;
    locationConflict: boolean;
    priceConflict: boolean;
  },
): ProjectFieldStatus {
  return { truthUnknownLabels: [...sheet.unknownLabels], ...extras };
}

/** Plain-English gaps that must deduct from / cap the Findle Score. */
export function fieldStatusGaps(status: ProjectFieldStatus): string[] {
  const gaps: string[] = [];
  // Levy / assignment / occupancy unknowns are not scored by any
  // existing factor; builder/deposit/HST/source unknowns already
  // deduct inside their factors, so only name the unscored three here
  // to avoid double-counting — the cap below still applies to all.
  for (const label of status.truthUnknownLabels) {
    if (/levy|assignment|occupancy/i.test(label)) gaps.push(`${label} unknown`);
  }
  if (!status.floorPlansVerified) gaps.push('No verified floor plans on file');
  if (!status.availabilityRecorded) gaps.push('Availability not recorded');
  if (status.locationConflict) gaps.push('Conflicting location claims on file');
  if (status.priceConflict) gaps.push('Conflicting price claims on file');
  return gaps;
}

export function hasFieldStatusGap(status: ProjectFieldStatus): boolean {
  return (
    status.truthUnknownLabels.length > 0 ||
    !status.floorPlansVerified ||
    !status.availabilityRecorded ||
    status.locationConflict ||
    status.priceConflict
  );
}
