# Findle.global — Live audit and client workflow

Prepared for Sam Sharma. Public website audit and proposed operating playbook. November 10, 2026, 01:29 PM ET.

Source: pasted by Sam into chat Nov 10, 2026 ~13:39 EST (same content as the ChatGPT shared file he linked earlier that day; the CSV with 4,708 destination records and the 10-slide client deck + PDF were NOT in the paste — they remain in the ChatGPT file).

## Decision

Findle can support a useful, supervised buyer consultation today. The strongest route is directory search, a small shortlist, exact-unit verification, a finance plan with stated assumptions, and a human follow-up. Resolve the financial-completeness and comparison-link issues before presenting the site as a fully self-service purchase adviser.

## Coverage result

- Internal URLs retrieved: 2503
- Project URLs retrieved: 758
- Internal HTTP 404s: 1
- Public external destinations checked: 31
- Google Drive document destinations: 652 inventoried, not opened
- WhatsApp destinations: 1517 checked for URL structure only

The client presentation is supplied separately as an editable 10-slide deck and PDF. This internal report contains findings, the live-demo route, a manual follow-up workflow and developer acceptance criteria. The CSV preserves URL-level results.

Important distinction: an HTTP 200 proves that a URL responded. It does not prove that a comparison is populated, an AI match satisfies every requirement, a document is accessible to a client, or an enquiry reaches the team.

## 01 / What was tested

- Public link crawl: Homepage, robots.txt, all four sitemap files and recursively discovered internal hyperlinks. Query variants were separate destinations. URL fragments were collapsed for HTTP checking.
- Browser walkthrough: Homepage search, directory city/price/bed filters, compare tray, project links, VIP modal, two AI prompts, guest saving and My Move, finance wizard and scenarios, detailed comparison, deposit calculator and cash-needed example.
- External links: Public non-Drive destinations received a bounded HTTP check. Access errors remain inconclusive. WhatsApp, telephone and email were checked without contacting anyone.
- Not completed: Google Drive documents, form delivery and CRM creation, signed-in account persistence, live appointment confirmation, every downloadable export, every image/video asset, and physical iPhone/Android testing.

How to interpret coverage: All URLs discovered by this finite public crawl were processed, with no pending internal queue at completion. This is not proof that no orphaned, unlinked, authenticated or dynamically generated URL exists. Browser testing sampled representative journeys rather than every button on every project. No production lead, mortgage introduction, message, booking or offer was submitted. Form fields and consent language were inspected. The audit cannot certify the server-side delivery or the team response without a controlled end-to-end test.

Browser observations took precedence over search-index snapshots. The live site displayed 758+ projects and its project sitemap contained 758 entries. Earlier search extracts showed a different count and different homepage content, so those extracts were not treated as the live inventory.

Request duration in the CSV is not a Core Web Vitals or page-load benchmark. No Google ranking, conversion-rate or revenue claim follows from this audit.

## 02 / The live product map

- Homepage /: Introduces Findle and hands a plain-language query to Ask Findle. The tested query reached /ask?q=... and ran.
- Directory /directory: Browse projects, select city, maximum price and bedrooms, use status buttons, open details and select up to three projects for quick comparison.
- Ask Findle /ask: A conversational discovery aid. It parsed city, budget, bedrooms, property type and pre-construction intent. Matches still need field-level verification.
- Project /projects/{slug}: Review source wording, price, missing answers, deposits, documents, neighbourhood availability and enquiry options.
- Quick comparison /compare: Works through directory checkboxes with c21-prefixed IDs. Project-page links tested separately did not populate it.
- Finance /finance: Entry point for purchase planning, deposit dates, detailed comparison and an optional mortgage introduction.
- Test My Purchase: Three visible steps, though introductory copy says four. Select exact collection and price basis, enter buyer assumptions, then inspect results and missing information.
- My Move /my-move: Guest saved homes appeared on the same device. Account saving is offered. Shared shortlists, alerts, documents, live scheduling, voice and languages are explicitly future previews.
- Talk /talk-to-sam: Creates a request for a human response. A showing request is not an appointment.
- Market Insights: Currently a property-valuation request form reviewed by Sam, rather than a market-data dashboard. Label or navigation should make this clear.

Use the site's current emerald, gold and cream styling in demonstrations. The supplied client deck follows that observed live appearance.

## 03 / Financial completeness needs priority

F01 — Full cash needed can omit remaining down payment. At /tools/pre-construction-cash-needed, "Load the worked example" produces $125,079.80 from a $100,000 deposit, $20,079.80 of assumed closing costs and a $5,000 reserve. There is no total-down-payment input. That can represent a plan where the deposit is the entire down payment, but it cannot represent a buyer who plans a larger down payment while still claiming to show the full cash needed. For the same $799,990 example at 20% down, total down payment is $159,998. The missing balance is $59,998. With the page's costs and reserve unchanged, cash to plan for becomes $185,077.80. Add a down-payment field and credit the builder deposits against it. Until then, reconcile this page manually and use Test My Purchase for the fuller plan.

F02 — Published deposit wording does not reliably become a plan. Rolling Woods shows an $80,000 deposit over 180 days, while its Finance preview says the deposit total is not published or not computable. In the detailed comparison, Five Oaks shows $80,000-$110,000 for towns and $145,000-$170,000 for singles in narrative text, but its parsed deposit totals leave those collections unknown and show a $25,000 lot supplement separately. Unknown is preferable to an invented total, but it contradicts the apparent completeness of the product.

F03 — Missing figures need visible limits on totals. The detailed comparison displays an exact additional-closing-cash figure even where price basis, collection, development charges or other material terms are missing. In the wizard, some blank closing adjustments are counted as $0 with warnings. An exact-looking amount should carry "incomplete estimate" beside the figure, and the missing cost should remain visible rather than only appearing lower on the page.

F04 — Scenario labels and time buckets need clearer definitions. The tested wizard labelled rate-rise scenarios "Within budget" without a comfortable monthly budget being entered. Show the criterion and use "monthly budget not entered" where relevant. The headline "additional cash needed at final closing" currently subtracts deposits already paid, not all deposits planned before closing. Split cash still to pay from today from cash due on the actual closing day.

## 03b / Finance plans and verification

F05 — Reopening a guest draft resets material assumptions. My Move first displayed the illustrative North Gate Trails draft at $799,990. Clicking Open this plan returned to Step 1 with $559,990, the listed starting price, and reset the HST basis to unknown and the collection selection to none, while retaining the entered model text. A saved draft must preserve the buyer-entered price, tax basis, collection and all financial inputs. Recheck every restored plan until this is repaired.

F06 — Professional confirmation needs independent evidence. The guest finance checklist offers a tap cycle from To do through self-reported to professionally confirmed. A buyer-controlled label must not stand in for an independent professional review. Either label every user-entered status as self-reported or record the confirming professional, supporting evidence and date through the appropriate controlled workflow. No professional confirmation was toggled in this audit.

Required plan-integrity checks: Round-trip restoration (the saved and reopened price, HST basis, collection and every buyer assumption are identical); Snapshot changes (if current builder data differs, offer an explicit update with a before/after view; never silently replace a buyer selection); Version and date (keep the calculation version, source dates and snapshot timestamp with each saved plan); Professional confirmation (record who confirmed an item, when and on what evidence; a user tap alone remains self-reported); Client review (Sam checks the summary against the saved inputs before presenting or exporting it).

Also label Toronto municipal land transfer tax, insurance-related cash items and other jurisdiction-specific costs explicitly where they are outside a tool's calculation. This report did not certify every tax, qualification or insurance branch.

## 04 / Search, matching and data quality

S01 — Featured cards ignore the active buyer brief. A browser search for Brampton, maximum $700,000 and 3+ beds returned three filtered project cards. Above those results, featured cards still showed Navera in Brampton from $999,999 and The Ossington in Toronto from $1,450,000. These are not broken URLs, but they interrupt the buyer's understanding of what matches. Filter the featured section or clearly label it as outside the selected filters.

S02 — "Matches your search" overstates unknown attributes. The homepage query "Only pre-construction townhomes in Brampton under $700,000 with at least 3 bedrooms. Exclude demo listings." returned four builder-data cards. REVA was marked as matching, but its detail page had no home-type or size value and only one of six core questions answered. A candidate may be useful without being a verified match. Show matched, unknown and failed criteria separately. Do not mark an unverified bedroom or type requirement as satisfied.

S03 — Starting prices are project prices, not exact-unit quotes. Maya Towns and Maya Urban Towns both appeared in the filtered result with similar bedroom and size ranges but different starting prices. They may represent distinct records, phases or overlapping imports. Verify identity rather than merging blindly. A price for a two-bedroom layout does not establish the price of a three-bedroom home in the same project.

S04 — AI discovery and the directory need one matching policy. The broad AI starter returned four builder-data listings plus an explicitly labelled demo resale property. The precise pre-construction query excluded the demo as requested. Keep that working filter, make live-versus-demo selection obvious before a search, and align the directory and AI on project identity, price basis and treatment of unknown attributes.

S05 — Neighbourhood exploration is unavailable for many records. 740 of the 758 project responses contained "Location not yet verified." This measures server-rendered copy, not an independent coordinate audit. For those records, maps, nearby places and routes cannot be the centrepiece of a live pitch. Use a vetted project with verified coordinates if demonstrating the map.

Add a visible project-data checklist: exact unit and current price, HST basis, deposit milestones, ownership type, closing timeline, assignment terms, levies and ongoing fees. Show the source and the last verification date for each material field.

## 05 / Links and navigation findings

L01 — Broken builder profile. The live crawl returned HTTP 404 for https://www.findle.global/developers/tridel-homes. Internal pages link to it. Confirm the intended profile slug, repair incoming links and provide a relevant redirect if this is an old address. A redirect to an unrelated builder is not an acceptable repair.

L02 — Project comparison links respond but produce an empty state. Rolling Woods's neighbourhood "Compare Projects" link reached /compare?ids=compare. REVA's link reached /compare?ids=baba9e37-a6a2-4509-a201-4e463898bacf. Both rendered "Nothing to compare yet." By contrast, directory selection produced working c21-prefixed IDs. This is a functional link defect despite HTTP 200. Normalize identifiers and carry the current project into the comparison tray.

L03 — Two finance experiences coexist. The main header uses /finance, but My Move's closing-cost checklist links to /FindleFinance. The older route links to a separate findle-finance.vercel.app site and uses broader lender-shopping copy. Both URLs responded, so the issue is an inconsistent journey and scope. Make /finance the main hub and retire or clearly explain the legacy route after reviewing its claims and disclosures.

L04 — Labels and actions do not always match. "Market Insights" opens a valuation-request form. Header "Get VIP Access" opens the generic Talk page, whereas project-level VIP buttons open a project-specific form. Standardize the labels and keep the project context wherever the buyer starts. The purchase wizard also says "four steps" while displaying three.

L05 — Directory favourites lose their readable identity. Saving the first directory project worked, but My Move displayed c21-14d2e8b9-fd9c-4c3f-8524-b07aa8635481 with source directory rather than its name, image and a project-detail link. AI-saved homes retained a readable name in the earlier test. Unify the saved-home representation and ensure each saved item can be opened from My Move.

What did work: City footer links carry city parameters. Coming Soon carries the status parameter. Directory project links, the directory comparison tray, VIP-modal opening, both tested AI prompts, guest AI saving into My Move, the detailed comparison starter pair and the deposit calculator produced visible results. Public external access failures are listed as unverified, not automatically broken. Google Drive documents were inventoried but not opened. Telephone, email and WhatsApp delivery remain untested.

## 06 / Sam's operating workflow

1. Qualify the brief: Ask purpose, city/commute, home type, bedrooms, price limit, available purchase cash, comfortable monthly cost and move timing. Output: a one-paragraph buyer brief.
2. Discover projects: Start in /directory. Apply one filter, wait for the URL and count to update, then apply the next. Use Ask Findle as an optional discovery aid. Output: a longlist of candidates.
3. Reduce to 2-3: Open each project. Record why it fits and what is unknown. Exclude demo resale data from real inventory discussions. Output: a shortlist with exact project URLs.
4. Verify the unit: Confirm builder, phase, exact model, price-list date, tax basis, collection, availability and current incentive terms. Output: a dated source record for each candidate.
5. Compare terms: Use directory Compare for the overview and the detailed comparison tool for published terms. Do not interpret an unknown cost as zero. Output: a shared comparison with questions.
6. Plan the cash: In Test My Purchase choose the collection, price and HST basis. Enter intended down payment, paid deposits, dates and monthly assumptions. Reconcile deposits against down payment. Output: a planning summary and missing-data list.
7. Test changes: Review higher rates, lower appraisal and delayed closing. Check each label and explain the assumptions. Output: the risk questions for the mortgage professional and lawyer.
8. Agree the next action: Ask which projects to verify first. Submit an enquiry only when the client wants the request sent. Record the owner and proposed callback date. Output: a concrete follow-up request.

This is a proposed manual operating process. The public site does not establish that these tasks are automatically assigned, verified or completed. Avoid promising automatic alerts, document rooms, live scheduling or offer submission.

## 07 / A 15-minute client presentation

- 0:00-1:00 Homepage or slide 1: "Findle brings the projects and the questions behind your purchase into one place. Let's start with what the home needs to do for you."
- 1:00-3:00 Search brief: "What city and home type fit? What price range, purchase cash and monthly cost feel comfortable? When do you need to move?"
- 3:00-5:00 Directory: "These are project starting prices. We will confirm the specific model before treating a price as your budget." Apply filters sequentially and use the filtered cards.
- 5:00-7:00 Two project detail pages: "Here is what we know, where it came from, and what we still need the builder to answer." Avoid unverified neighbourhood maps.
- 7:00-9:00 Comparison: "The deposit timing, fees and closing terms can change which option works for you." Use the directory compare tray, not the project-page comparison link.
- 9:00-12:00 Finance: "The deposit is part of your down payment. We also need the remaining down payment, closing costs and your chosen reserve." Use explicitly illustrative inputs or the buyer's own verified assumptions.
- 12:00-13:30 Scenarios: "How would a higher payment, a lower appraisal or a later closing change your plan?" Explain missing information.
- 13:30-15:00 My Move or Talk page: "Which two projects should I verify first, and what would you like confirmed before our next conversation?" Explain that requests need team confirmation.

Before the meeting: Open the relevant city search and two vetted project detail pages in advance. Verify the exact unit prices and documents the day of the meeting. Use a clean demo session with no unrelated client data. Keep the supplied PDF open as a fallback if a live route changes. Prepare a one-page follow-up summary with project links, assumptions and unresolved questions.

The separate 10-slide presentation contains client wording. Its speaker notes hold the live-demo instructions and limitations. It does not promise access, financing, returns, availability or a confirmed appointment.

## 08 / Worked cash reconciliation

Illustration only. This is an arithmetic check of a planning workflow, not a property quote or a buyer's mortgage qualification. Assume a $799,990 price already net of any applicable HST rebate, 20% down, a $100,000 builder deposit credited toward that down payment, $20,079.80 in assumed closing costs, and a separately chosen $5,000 reserve.

- Planned down payment ($799,990 x 20%): $159,998.00
- Builder deposit, included within down payment: $100,000.00
- Remaining down payment after that deposit: $59,998.00
- Assumed closing costs: $20,079.80
- Closing-day cash after the planned deposit: $80,077.80
- Total purchase cash, deposits included once: $180,077.80
- Separate reserve: $5,000.00
- Total cash to plan for, reserve included: $185,077.80

The $20,079.80 uses the site example's assumed $8,474.80 net Ontario land transfer tax, $2,000 legal/disbursements and $9,605 development charges. Eligibility, fee caps, included adjustments and tax treatment require confirmation. A different municipality or agreement can change the total.

Monthly illustration: With a $639,992 base mortgage, a 5% illustrative rate and 25-year amortization using Canadian semi-annual compounding, the wizard returned a $3,722.23 mortgage payment. Adding assumed property tax $500/month, utilities $250 and insurance $100 gives $4,572.23. Condo/POTL and other fees were entered as $0 for this illustration only. At 6% the same mortgage produced $4,094.71 before those ownership costs. At 7% it produced $4,482.60. The appraisal scenarios showed additional funding gaps of $31,999.60 at -5% and $63,999.20 at -10%, under the tool's explicitly illustrative 80% funding cap. These are scenario calculations, not lender commitments.

Never add a builder deposit on top of the full down payment. Never assume a rebate can be deducted again from a net price. Never interpret a project starting price as the final price for the client's selected layout.

## 09 / Enquiry and follow-up workflow

What the public forms establish: Project VIP forms identify the project and separate required permission to respond from optional marketing permission. The Talk page asks what Sam should do next and states that the team must confirm bookings. The Finance introduction names the mortgage professional and describes the intended information sharing. These are useful front-end controls; server-side delivery was not verified.

- Project VIP enquiry: Sam's team checks the project, exact unit interest, contact permission and current package. Respond with dated builder information and missing answers.
- Showing or consultation request: The coordinator proposes a time after checking availability. Mark it confirmed only after the client and team agree.
- Finance introduction: Obtain the required introduction consent. The named mortgage professional handles qualification and any sensitive financial documents directly.
- Unknown fees or contract term: Sam asks the builder or relevant professional for a written answer. Keep the item unresolved until the answer is recorded.
- Client chooses a shortlist: Record project URLs, exact collections, why each fits, data dates, the next task owner and a follow-up date.

Proposed service target: Acknowledge within one business day, then give a specific date for the answers that need builder or professional confirmation. This is a suggested operating standard, not a finding that the current team or system performs it automatically.

Follow-up summary structure: Buyer brief and the two or three projects selected; exact model/collection and dated price basis for each; deposit milestones, remaining down payment and closing-cost assumptions; monthly costs and the scenarios discussed; unanswered questions, owner, due date and next conversation.

No email, WhatsApp message or client request was sent as part of this audit. The client presentation invites the next conversation without promising an appointment or a transaction.

## 10 / Prioritized implementation backlog

P1 — Financial completeness: Add total down payment to the cash-needed tool. With the stated $799,990/20%/$100,000 deposit example, the total including $5,000 reserve is $185,077.80 under the same cost assumptions.

P1 — Data normalization: Use typed collections and deposit milestones. A lot-specific $25,000 supplement must not replace or stand in for the base town/single deposit schedule. Retain a clear warning when the exact schedule remains unknown.

P1 — Comparison links: Normalize bare and c21-prefixed project IDs. Every project-page comparison link must carry the current project and populate a comparison rather than an empty state.

P1 — Financial labels: Show incomplete totals beside the figure, separate future deposits from closing-day cash, and do not say "Within budget" without the relevant buyer budget and complete criteria.

P1 — Draft and checklist integrity: Restore every buyer input exactly when reopening a plan. Do not allow a guest-controlled status to imply independent professional confirmation.

P1 — Legal copy: Correct the generic Buyer Guide cooling-off explanation. Separate new-condominium rules from new-freehold rules and cite current official guidance.

P2 — Matching: Unknown bedroom/type data must appear as unknown, not a verified match. Apply a shared filtering policy across directory and AI.

P2 — Navigation: Repair /developers/tridel-homes, unify the finance journey, label the valuation request accurately and preserve project context on VIP handoffs.

P2 — Presentation quality: Make featured projects respect filters or explicitly mark exceptions. Replace duplicate status and placeholder fields with consistent display labels.

P2 — Data verification: Prioritize high-traffic projects for coordinates, source dates, HST basis, exact-unit pricing and complete deposits.

P2 — End-to-end delivery: Run controlled enquiry, VIP and mortgage-introduction tests in staging, then a clearly labelled production test if required. Confirm receipt, assignment, permission fields and duplicate handling.

P1 means fix before relying on the affected output in a client decision. P2 means improve before scaling a self-service journey. These priorities are based on observed user impact, not on a verified production incident or code-level root cause.

## 11 / Regression and release checks

- Sequential directory filters: Brampton, 3+ beds and $700,000 remain in the URL together. Results meet known criteria. Featured exceptions are explicit.
- Rapid filter changes: Changing several filters quickly does not discard earlier choices. Reproduce before diagnosing the client-router implementation.
- Directory comparison: Select two valid projects. Both appear with the correct source IDs and link back to their details.
- Project comparison link: Each representative project lands with itself selected. No placeholder IDs and no empty state caused by ID-format mismatch.
- Incomplete finance data: A missing material cost stays unknown and visibly limits the total. A precise total cannot imply completeness.
- Deposit alternatives: One collection per purchase. Supplemental lot charges apply only to the relevant lot. No combined total across alternative collections.
- Down-payment reconciliation: Deposits credited once. Remaining equity appears at closing. Reserve is separate and its relation to liquid funds is explicit.
- AI constrained search: Unknown type or bedrooms cannot receive an unconditional match badge. Demo listings are excluded when requested.
- Save and account continuity: Directory favourites show readable names and openable detail links. AI saves and My Move use the intended shared shortlist. Guest/registered persistence and cross-device restore need separate checks.
- Form delivery: A valid request creates the intended record and recipient notification, with project context, separate permissions and a confirmation message.
- Device testing: Test navigation, filters, comparison scrolling, forms and keyboard focus on current iPhone Safari and Android Chrome. The desktop walkthrough does not certify mobile.

The tests above are release acceptance criteria. They are not all reported as passed. This audit verified the browser scenarios described in the coverage section and did not access the application repository, database, email inbox or production lead records.

For a final release review, attach evidence for every P1 fix: triggering URL/input, before/after result, the source record used, and a browser result on desktop plus mobile.

## 12 / SEO, trust and content observations

Indexability foundation: robots.txt and the sitemap index responded successfully. The index listed pages, projects, cities and blog sitemaps. The project sitemap contained 758 URLs, and the crawl retrieved 758 unique /projects/ destinations. 0 successful project responses lacked a canonical tag. Presence of these signals does not prove that Google has indexed or ranks every URL.

Search-query variants and the purchase-planning wizard use noindex directives in the sampled responses. Query pages can be intentionally excluded. Do not remove noindex indiscriminately just to raise the indexed-page count. Canonical city pages and content pages should have distinct purposes, sources and internal links.

Legal guidance needs a specific correction: The Buyer Guide answers the cooling-off question with a general statutory 10-day window without restricting it to the relevant property type or document-trigger rules. As of this audit, HCRA states that the new freehold statutory period starts January 1, 2028. The FAQ and comparison page are more specific about new-condominium rights. Align the guide and review the wording with counsel.

Scope and privacy copy: The homepage markets Ontario as live and UAE/UK as coming soon. Keep the guide and partner copy consistent with what the team actually supports. Review the privacy policy against the observed AI conversations, local drafts, signed-in saving and named mortgage-introduction flow. This is a request to align the policy, not a finding that private data was leaked.

Data confidence is a stronger sales asset than inventory size: A large catalogue helps discovery, but a client needs a clear answer about an exact home. Make source dates, unknowns and verification status part of the presentation. Do not use "verified listings" to imply every model price, coordinate, deposit and fee is freshly confirmed when the page itself reports missing information.

The earlier user-supplied Search Console screenshots showed 1,558 indexed pages and 105 search clicks, with no visible exact reporting range or ranking positions. They support prior Google visibility, not a current keyword rank or a comparison against today's 758 project records.

## 13 / Instructions for Muse

Objective: preserve the working discovery flow while repairing the P1 findings in this report. Inspect the existing implementation and data schema first. Work within the current Next.js application and preserve real builder source records. Do not invent data to make a screen look complete.

- Create a canonical project identifier resolver shared by directory, AI, project detail, saved homes and both comparison routes. Accept legacy IDs and add explicit errors for genuinely unknown IDs.
- Create typed price, tax-basis, home-type, bedroom-range, collection, deposit-milestone, payee and fee fields. Store the source and verification date with material values. Keep raw source wording for review.
- Use one calculation engine across detail cards, quick comparison, detailed comparison, cash-needed tools and saved plans. Clearly distinguish raw project facts, buyer assumptions and derived results.
- Represent missing amounts as unknown. A missing material closing cost must visibly limit the total. Separate total purchase cash, future deposits, remaining down payment, actual closing-day cash, already-paid amounts and reserve.
- Persist and restore the whole finance-plan snapshot. Retain the selected unit price, HST basis, collection and assumptions. Keep self-reported checklist status distinct from actual professional confirmation.
- Do not display an affordability verdict. Make any budget comparison explain exactly which user budget and inputs it uses.
- Make featured cards respect the filter state or visibly disclose exceptions. Ensure rapid filter changes merge into the latest URL state.
- Correct the cooling-off guide, legacy finance links, valuation label and broken builder slug. Confirm intended contact numbers and service ownership against Sam's actual operating setup.
- Run the acceptance scenarios in section 11. Produce a change list with evidence before publishing. Use a staging test for lead delivery and avoid unsolicited messages to real clients.

Required handoff: list each affected route, the corrected behaviour, any data that remains unknown, and the result of the relevant regression checks. If a claim requires builder, legal or mortgage verification, show it as pending rather than declaring it complete.

## 14 / Evidence and limitations

Audit evidence: The accompanying CSV contains 4708 destination records. Internal URLs use actual HTTP responses. External document destinations, messaging links and blocked access are distinctly labelled. The public crawl retains titles, canonical tags, robots metadata, first referring URL and check timestamps where available. A CSV HTTP_OK result is not a functional guarantee.

Official references checked:
- HCRA, Directives & Advisories: https://www.hcraontario.ca/conduct-requirements/hcra-directives-advisories/
- Ontario Regulation 290/26, consolidated after November 3, 2026: https://www.ontario.ca/laws/regulation/260290
- Ontario Regulation 343/26: https://www.ontario.ca/laws/regulation/r26343
- CRA, Ontario Enhanced New Housing Rebate: https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/notice346/ontario-enhanced-new-housing-rebate.html
- Ontario New Home Affordability Payment: https://www.ontario.ca/page/ontario-new-home-affordability-payment

Boundaries: This is a public website and representative user-journey audit. It is not a code-security audit, an accessibility certification, a mortgage qualification, an independent valuation, or a verification of all 758 projects against current builder contracts. The audit did not enter an authenticated admin area or test private access.

Automatic approval review blocked a bulk check of Google Drive links because some may contain private content. Those destinations remain unverified. Public external HTTP 403 responses are access limitations, not proof of broken links. No claims are made about document-sharing permissions, email delivery, backend lead assignment or signed-in persistence.

The client deck is suitable for a guided discussion with current builder facts prepared separately. Any illustration is marked as an assumption. Recheck affected live routes after fixes and verify exact unit terms on the day of a client meeting.

---

## Uzi's triage (Nov 10, 2026, ~13:45 EST — checked against the live codebase + production)

CONFIRMED against code/production (root cause found):
- L01 Tridel 404: live /developers/tridel-homes = 404; real page is /developers/tridel = 200. Cause: hardcoded wrong link in app/projects/[slug]/page.tsx:183. Fix: correct the link + redirect the old slug.
- L02 compare empty state: app/compare/page.tsx sends any non-c21- ID to the legacy `projects` table (0 rows), so bare-UUID links always render empty. Project pages build the link with a bare ID (DetailClient.tsx:365). Fix: canonical ID resolver (accept bare UUIDs as c21 rows).
- F01 cash-needed: CashNeededCalculator inputs are price, basis, deposit, legal, dev charges, occupancy, reserve — NO total-down-payment field. The $125,079.80 vs $185,077.80 gap in the report is real arithmetic.
- Wizard copy: test-my-purchase page says "Four steps" (page.tsx:71) while only three steps display.
- L03 two finance journeys: My Move closing-costs checklist links to /FindleFinance (my-move/page.tsx:30); header uses /finance.

VERIFIED from primary sources:
- HCRA cooling-off: HCRA's own Directives page says the freehold cooling-off period now starts January 1, 2028; O. Reg. 290/26 is not yet in force and comes into force January 1, 2028. The Buyer Guide correction is real; final wording still needs counsel review.

CROSS-CHECKS with Uzi's own Nov 10 records:
- 758 projects, 1,558 indexed / 105 clicks match the Search Console baseline pulled Nov 10.
- The audit's single remaining 404 is consistent with the blog-link fix deployed 11:07 AM today (11 dead blog links removed); the Tridel slug is the one left.
- 740/758 "Location not yet verified" matches the DB (only 18 rows have lat/long).

NOT yet verified (check during the fix plan, don't assume):
- F05 draft restore resetting price/basis/collection; F06 checklist confirmation; S01 featured cards vs filters; S02 match badges on unknown attributes; L05 saved-home c21- IDs in My Move; F02 deposit parsing (Five Oaks $25K supplement, Rolling Woods); F03/F04 incomplete-total labels.

CONFLICTS with standing decisions (do NOT act without Sam's explicit call):
- "Retire /FindleFinance": it is Nidhi's mortgage vertical, deliberately kept as-is per Sam (Nov 5–6). Unify the journey or explain it — do not retire it on the audit's say-so.
- Typed project fields + one calculation engine + snapshot persistence (section 13) is a multi-day schema/engine program, not a single deploy. Needs scoping + a plan first.
- The audit did not test form delivery/CRM — but Uzi verified VIP + finance-intro delivery live today (Sam's + Naman's test submissions delivered).

MISSING pieces (still in the ChatGPT file, not in the paste): the CSV (4,708 destination records) and the 10-slide client deck + PDF. The ChatGPT browser task was closed once the report text arrived; pulling those files still needs the Google verification code or Sam sending the files.
