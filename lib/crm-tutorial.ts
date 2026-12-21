// CRM tutorial video chapters (Dec 15, 2026, FULL cut 17:34).
// Start times are the REAL chapter boundaries from the video build
// manifest (video-full/chapters.txt + manifest.json cumulative
// durations). Steps are the chapter narration, so the tutorial is
// readable/searchable without playing it.
export type TutorialChapter = { title: string; start: number; steps: string[] };
export const TUTORIAL_DURATION_SEC = 1055;
export const TUTORIAL_CHAPTERS: TutorialChapter[] = [
  { title: "Welcome \u2014 full Findle CRM tutorial", start: 0, steps: [
    "Welcome to the full Findle CRM tutorial. This is the complete version, feature by feature.",
    "We will cover Today, the Unified inbox, assigning and next actions, Customer 360, pipeline, tasks, the WhatsApp team inbox, the intake bot, marketing, finance, A I Visibility, Help, the tracker, pricing, and roles.",
    "Everything on screen uses sample data only. No real lead names or numbers appear in this tutorial.",
    "Gated means intentionally off until Sam says go. Gated does not mean broken, and gated features are always labelled.",
    "At the end, we list what was removed as unfixable or not live, so nobody wastes time looking for it."] },
  { title: "1 \u00b7 Today queue \u2014 start here", start: 45, steps: [
    "Chapter one. The Today queue. Start every working day here, before email, before anything else.",
    "Today sorts your work into overdue, hot, and due today. Overdue means a promised follow-up date has passed. Work the oldest overdue item first.",
    "Hot means a new or qualified lead is still waiting for a first real reply. Speed matters most with hot leads.",
    "Due today lists calls, showings and next steps scheduled for today, in time order.",
    "Unassigned leads are counted on Today as well. If that number is not zero, leads exist that nobody owns, and Sam assigns them.",
    "Finish each item, or reschedule it with a note explaining why. Never leave an overdue lead silent, and never just clear the list to make it look clean."] },
  { title: "2 \u00b7 Unified inbox", start: 101, steps: [
    "Chapter two. The Unified inbox. Every lead lands in one list, whatever the source: website registration, WhatsApp, a project page, or a lead form.",
    "Filter by stage or by source when the list is long. Lists show five rows at a time, with a View more button. If a lead looks missing, tap View more and check your filters before concluding anything.",
    "Search by name, phone or email before creating anyone new. Duplicate records split the conversation history and cause double follow-up.",
    "Spam leads are silent by design. They do not notify, and you do not need to reject or chase them.",
    "If a lead shows no contact details, open the record. The contact buttons only appear when a number or email is actually on file."] },
  { title: "3 \u00b7 Assign + next action", start: 153, steps: [
    "Chapter three. Assigning and next actions. This is the most important habit in the whole CRM.",
    "Every lead needs an owner. Assignment is manual by Sam. There is no round-robin and no automatic assignment, so if a lead is unassigned, it is waiting for Sam, not for the system.",
    "Every lead also needs a next action with a date. Call Tuesday at eleven thirty. Send options Friday. Follow up after the showing. A next action without a date is just a wish.",
    "Before you leave any lead record, check two things: owner set, next action dated. If either is missing, fix it now, while the context is fresh.",
    "When you complete a next action, immediately set the following one. A lead should never sit in the system with nothing scheduled."] },
  { title: "4 \u00b7 Customer 360", start: 207, steps: [
    "Chapter four. Customer 360. Open any person and you see one timeline: their leads, saved homes, showing requests, notes and tasks, all together.",
    "Call, WhatsApp, Text and Email buttons appear when the matching detail is on file. No button usually means no number or email saved yet. Add it, and the buttons appear.",
    "Read the timeline before you contact anyone. It tells you what they saved, what they asked, and what was already promised.",
    "One warning. WhatsApp chats from a personal phone are unlogged. They do not appear in this timeline. If you speak to a client personally, add a short note here so the team can see it.",
    "Before leaving Customer 360, add a task with the next step and due date. Same rule as everywhere: owner, next action, date."] },
  { title: "5 \u00b7 Pipeline stages", start: 260, steps: [
    "Chapter five. Pipeline stages. One vocabulary everywhere: New, Contacted, Qualified, Showing, Offer, Closed, with Nurture and Lost as side exits.",
    "New means nobody has replied yet. Contacted means a real two-way conversation happened, not just a message sent. Qualified means budget, city, bedrooms and timeline are confirmed.",
    "Showing means a real appointment is booked. Offer means a real offer is being prepared or submitted. Closed means the deal closed, with a date.",
    "Not ready yet goes to Nurture, and the relationship stays warm with scheduled check-ins. Lost requires a Lost reason, and it must be a real one, because reports and retargeting depend on honest reasons.",
    "Check the pipeline by stage and the aging view daily. A lead sitting in one stage too long is either stuck or mislabelled. Fix the stage, or set the next action."] },
  { title: "6 \u00b7 Tasks", start: 324, steps: [
    "Chapter six. Tasks. Tasks are how next actions become real. Create each task with an owner, a clear action, and a due date.",
    "Write tasks as actions, not topics. Call about the budget is an action. Budget is a topic nobody can complete.",
    "Complete a task when it is done. If it cannot be done, reschedule it with a note. Never delete a task just to make the list look clean, because the history matters.",
    "New leads can create an auto-task, a fast first follow-up reminder. The system previews these and caps how many are created, and spam leads never create tasks or alerts.",
    "Your Today queue is built from these tasks. Good tasks in the morning means a clear day. No tasks means the CRM cannot protect your leads."] },
  { title: "7 \u00b7 WhatsApp team inbox", start: 377, steps: [
    "Chapter seven. The WhatsApp team inbox. One company number, separate team logins, assigned conversations. Nobody shares a phone, and nobody sees chats that are not theirs.",
    "Unassigned chats land in a triage queue for Sam only. Sam assigns manually. There is no round-robin. Agents see their own chats only, Sam sees all, and finance sees finance only.",
    "Internal notes and mentions live inside the chat but are never seen by the client. Use notes for context: budget confirmed, prefers weekends, already has a pre-approval call booked.",
    "Human sends are supervised. A person drafts, Sam approves, then it sends. The A I draft button fills the compose box only. It never sends by itself.",
    "The twenty-four hour window matters. Inside twenty-four hours of the client's last message, free text is allowed. Outside it, only an approved template can restart the conversation, and the inbox locks free text to protect the number.",
    "Quick replies are for inside the window: greeting, consent, qualify, showing times, price disclaimer, polite close. Templates are for outside the window, and marketing templates need consent on file."] },
  { title: "8 \u00b7 WhatsApp intake bot", start: 463, steps: [
    "Chapter eight. The intake bot. When a new person messages the Findle number, the bot answers instantly, with a typing indicator, and runs a contact-first intake.",
    "First it greets and captures name and number. Then it asks consent to continue on WhatsApp. Then it qualifies: city, tappable budget ranges, tappable bedroom options. Tapping is easier than typing, and free text still works.",
    "Listings are shared only after consent. No consent, no listings, no exceptions. Prices are never invented, and the bot never promises a home it cannot verify.",
    "Safety gates run the whole time. STOP stops everything, silently. Spam stays silent and never alerts anyone. If someone refuses, or already has an agent, there is no pitch at all. Sam gets a draft and an alert instead.",
    "If the bot does not understand an answer, it re-asks once in different words. If it still cannot understand, it hands off to the team and alerts Sam, rather than repeating itself or going quiet.",
    "Handoffs, refusals and has-agent cases alert Sam with the name, number, reason and last message. A guard check restarts the bot if it ever dies, and Sam can pause it instantly. A deliberate pause is always respected."] },
  { title: "9 \u00b7 Templates + 24-hour window", start: 562, steps: [
    "Chapter nine. Templates and the twenty-four hour window. WhatsApp only allows free text within twenty-four hours of the client's last message. Outside that window, only a Meta-approved template can restart the chat.",
    "Findle has five approved templates. The appointment reminder is a utility template. Follow-up, next-step, price update and reactivation are marketing templates, and marketing means consent on file is required before sending.",
    "The inbox enforces this for you. Closed window, free text locks, template picker opens. Do not work around the lock from a personal phone. That is how numbers get restricted.",
    "Consent, clean STOP handling and supervised sends keep the number quality green. Protecting the number protects every future lead conversation."] },
  { title: "10 \u00b7 Marketing suite \u2014 gated", start: 615, steps: [
    "Chapter ten. The marketing suite, and it is gated. Campaigns, templates, segments, automation journeys, landing pages and forms, surveys, events, analytics and the consent centre all exist for building and previewing.",
    "Drafts go to the Approval inbox and the dry-run queue. Approve in dry-run only previews who would receive it. It sends nothing, to nobody, ever.",
    "Live sending needs Sam's separate go, every time. If an automation appears to do nothing, that is correct behaviour, not a bug. Do not test-send to real leads to check.",
    "Consent is the foundation. Marketing only goes to people with consent on file, and unsubscribes and STOPs are honoured across channels. Build the audience honestly now, and sending later becomes easy."] },
  { title: "11 \u00b7 Finance introductions", start: 674, steps: [
    "Chapter eleven. Finance introductions. When a buyer needs mortgage help, the introduction carries contact details and a project reference only. Never financial details, never income, never documents through the realty CRM.",
    "Finance is handled by Nidhi Sharma at Mortgage Alliance, in a finance-only role. Finance leads do not belong in the realty pipeline. If one lands there, flag Sam to route it instead of working it yourself.",
    "The finance pipeline runs lead, application, submitted, conditions, approval, then funded. Each stage change should have a dated next step, same as realty.",
    "If an introduction fails to deliver, it shows with a red banner. Do not resend blindly and do not message the client about the failure. Flag Sam, and it gets fixed at the source.",
    "Finance ads are held and instant sends are gated. Nothing in finance sends automatically until Sam says go."] },
  { title: "12 \u00b7 AI Visibility \u2014 manual", start: 737, steps: [
    "Chapter twelve. A I Visibility. This workspace tracks how Findle appears in A I search answers, so the team can improve the pages A I systems cite.",
    "Collection is manual only right now. Automated collection stays off until provider credentials are in place. That is a deliberate gate, not a failure.",
    "If a check fails, the error is shown plainly. The workspace never invents a result to fill the table. An honest error beats a confident fake, every time."] },
  { title: "13 \u00b7 Help centre", start: 771, steps: [
    "Chapter thirteen. The Help centre, at slash C R M slash help, linked from the CRM navigation. When you are stuck, start here before asking anyone.",
    "Search a task, like assigning a lead, or search a problem, like a lead looks missing. The I'm stuck paths pair each common problem with its fix, step by step.",
    "The feature status board labels every feature honestly: working, gated, broken or missing. If something is gated, Help says so, and tells you whose go it needs.",
    "This video tutorial lives with Help, chapter by chapter, so you can watch only the part you need."] },
  { title: "14 \u00b7 Tracker + status board", start: 811, steps: [
    "Chapter fourteen. The tracker. Behind the scenes, a tracker bot checks the CRM every thirty minutes: routes and gating, database counts, the WhatsApp bot, its watchdog, guard and alerts, template status, and listing sync freshness.",
    "Sam is alerted only when something breaks or recovers, with duplicates suppressed. An alert always means action. No alert means the checks passed.",
    "A deliberately paused bot reports as paused, not broken. The tracker respects Sam's pause exactly like the guard does.",
    "The status board in Help is fed by this tracker, so what you see there is checked, dated information, not a guess."] },
  { title: "15 \u00b7 Pricing \u2014 Coming soon", start: 854, steps: [
    "Chapter fifteen. Pricing. Subscription plans exist as Coming soon, with a Join waitlist option. There are no public prices yet and no checkout.",
    "Nothing can charge anyone. No card is collected, and Sam's rule stands: nothing is charged without his explicit consent, ever.",
    "If a client or agent asks about pricing, the honest answer is: plans are coming soon, join the waitlist, and Sam will announce details when they are final. Do not quote a price that does not exist."] },
  { title: "16 \u00b7 Roles + permissions", start: 890, steps: [
    "Chapter sixteen. Roles and permissions. Sam sees everything, assigns manually, and approves sends. Agents see their own leads and their own WhatsApp chats only. Finance sees the finance pipeline only, never the realty book.",
    "These rules are enforced by the server, not just hidden buttons. If you cannot see a lead, it is almost certainly assigned to someone else, and that is the system working correctly.",
    "Never share logins. Every person uses their own account, so notes, assignments and sends always show who did what.",
    "If your role looks wrong, do not work around it with someone else's login. Flag Sam and get the role fixed properly."] },
  { title: "17 \u00b7 Daily routine \u2014 put it together", start: 937, steps: [
    "Chapter seventeen. The daily routine, putting it all together. Morning: open Today, clear overdue, answer hot, work due today, and bring unassigned to zero.",
    "All day: every lead you touch ends with an owner and a dated next action. WhatsApp chats get notes. Personal-phone conversations get noted in Customer 360.",
    "Evening: check the pipeline and aging view. Stages honest, stale leads rescued with a next step or moved to Nurture with a reason, and tomorrow's queue already built.",
    "That routine, done daily, is the whole system. The CRM protects leads only when the routine feeds it."] },
  { title: "18 \u00b7 Removed / not live \u2014 do not look for these", start: 982, steps: [
    "Chapter eighteen. Removed and not live, so nobody wastes time looking. The legacy WhatsApp Instant simulator was removed from navigation. The team inbox and intake bot replaced it.",
    "E-sign has no provider yet, so signing follows the route Sam directs. Marketing live sending, A I Visibility auto-collection and subscription checkout are gated off. Finance instant sends and finance ads are held.",
    "Self-serve team management, duplicate merge and contact editing do not exist yet. Team changes are a manual admin task through Sam. If you find a duplicate, flag it instead of creating a third record.",
    "Anything on this list returns only when it is fixed properly and Sam approves it. Fix it, or remove it. That is the rule, and Help and this tutorial follow it.",
    "That is the full Findle CRM. Today first, every lead owned, every next step dated, consent before listings or marketing, and Help whenever you are stuck. Welcome to Findle CRM."] },
];
export function chapterTimeLabel(start: number): string {
  return `${Math.floor(start / 60)}:${String(start % 60).padStart(2, '0')}`;
}
// HTTP Range parsing for gated video streaming (seek support).
// Returns null = serve whole file (200); 'invalid' = 416.
export function parseRange(header: string | null, size: number):
  { start: number; end: number } | null | 'invalid' {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return 'invalid';
  let start: number, end: number;
  if (m[1] === '') { // suffix range: last N bytes
    const n = Number(m[2]);
    if (n <= 0) return 'invalid';
    start = Math.max(0, size - n); end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start > end || start >= size) return 'invalid';
  return { start, end };
}
