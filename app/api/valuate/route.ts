import { NextResponse } from "next/server";

// Valuation endpoint — RETIRED as an instant-value engine (Release 1).
//
// The previous version asked an AI model to invent a value range,
// price/sq ft, rental estimate, appreciation forecasts and scores from
// five generic inputs. That is not a valuation: no comparables, no
// inspection, no market data — the numbers were generated, not measured.
// Per the Release 1 seller basics, a valuation on Findle is a REQUEST
// for Sam, never a number on screen.
//
// POST now answers 410 Gone with the request-only route, so any old
// caller gets a clear message instead of a fabricated report. Send
// valuation requests to POST /api/service-request with
// requestType 'valuation' (or /talk-to-sam?type=valuation).

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Instant valuations are retired. A valuation is a request for Sam — no value or range is shown on this site.",
      requestOnly: true,
      requestUrl: "/talk-to-sam?type=valuation",
    },
    { status: 410 }
  );
}
