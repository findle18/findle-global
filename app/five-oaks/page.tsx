import type { Metadata } from 'next';
import Link from 'next/link';
import Footer from '../components/Footer';
import FiveOaksRegisterForm from './FiveOaksRegisterForm';

export const metadata: Metadata = {
	title: 'Five Oaks Oakville | Coming Soon by Caivan Communities | Findle',
	description: 'Register your interest in Five Oaks, a coming-soon freehold community of detached homes and townhomes beside Sixteen Mile Creek and Lions Valley Park in Oakville.',
	alternates: { canonical: 'https://www.findle.global/five-oaks' },
};

const faqs = [
	{ question: 'Where is Five Oaks?', answer: 'Five Oaks is planned for 1303 Dundas Street West in North Oakville, on the north side of Dundas West near Pavilion Path and Lions Valley Park.' },
	{ question: 'Who is building Five Oaks?', answer: 'Five Oaks is being marketed by Caivan Communities. The planning application is associated with Argo Lions Valley Ltd. under files Z.1323.01 and 24T-25002/1323.' },
	{ question: 'What home types are planned?', answer: 'The community is planned as a low-rise freehold neighbourhood with two-storey single-detached homes and three-storey townhomes. Final home plans have not been released.' },
	{ question: 'When will Five Oaks launch, and what will it cost?', answer: 'Caivan has not yet released an official sales launch date, pricing, deposit structure, floor plans, or occupancy date. Register for first access when details are published.' },
];

export default function FiveOaksPage() {
	return (
		<main className="min-h-screen overflow-x-hidden bg-background font-sans text-[#D9D9D9] selection:bg-[#151C67] selection:text-[#FFFFFF]">
			<div className="pointer-events-none fixed inset-0 z-0 bg-[url('https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=2000&q=85')] bg-cover bg-center opacity-[0.12] grayscale" />
			<div className="pointer-events-none fixed inset-0 z-0 opacity-60 [background-image:linear-gradient(rgba(99,102,241,0.06)_1px,transparent_1px),linear-gradient(90deg,rgba(99,102,241,0.06)_1px,transparent_1px)] [background-size:72px_72px] [mask-image:linear-gradient(to_bottom,black,transparent_65%)]" />

			<div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
				<section className="grid min-h-[670px] items-end gap-10 py-16 lg:grid-cols-[1.1fr_0.9fr] lg:py-24">
					<div className="pb-4">
						{/* <div className="mb-7 flex flex-wrap items-center gap-3 font-sans text-[10px] uppercase tracking-[0.24em]"><span className="border border-emerald-400/40 bg-emerald-400/10 px-3 py-2 text-[#FFFFFF]">● Verified Research</span><span className="border border-[#42E5F7]/30 bg-[#151C67]/10 px-3 py-2 text-[#FFFFFF]">Coming Soon</span></div> */}
						<p className="mb-5 font-sans text-[11px] uppercase tracking-[0.32em] text-[#FFFFFF]">North Oakville - 1303 Dundas Street West</p>
						<h1 className="max-w-4xl text-6xl font-black uppercase leading-[0.9] tracking-[-0.06em] text-[#FFFFFF] sm:text-8xl">Five<br />{' '}<span className="text-[#FFFFFF]">Oaks</span></h1>
						<p className="mt-8 max-w-xl font-sans text-lg leading-8 text-[#D9D9D9]">An exclusive new community of freehold homes, beautifully situated alongside Sixteen Mile Creek and Lions Valley Park.</p>
						<div className="mt-9 flex flex-wrap gap-3"><a href="#register" className="bg-[#151C67] px-6 py-4 text-xs font-bold uppercase tracking-[0.18em] text-slate-950 transition hover:bg-[#0E144E]">Register Interest</a><a href="#details" className="border border-[#263C6D] px-6 py-4 text-xs font-bold uppercase tracking-[0.18em] text-[#D9D9D9] transition hover:border-[#42E5F7] hover:text-[#FFFFFF]">Explore the Brief</a></div>
					</div>
					<div className="relative min-h-[390px] overflow-hidden border border-[#263C6D]/70 bg-[#0E144E]/30 lg:min-h-[500px]">
						<div className="absolute inset-0 bg-[url('/five-oaks.jpeg')] bg-cover bg-center" /><div className="absolute inset-0 bg-gradient-to-t from-[#030305] via-[#030305]/20 to-[#0E144E]/10" />
						<div className="absolute bottom-0 left-0 right-0 border-t border-white/10 bg-[#060D36]/70 p-5 backdrop-blur-md"><p className="font-sans text-[9px] uppercase tracking-[0.24em] text-[#9A9CA8]">Natural heritage edge</p><p className="mt-2 font-sans text-sm uppercase tracking-wider text-[#FFFFFF]">Sixteen Mile Creek // Lions Valley Park</p></div><span className="absolute right-4 top-4 bg-black/60 px-3 py-2 font-sans text-[9px] uppercase tracking-widest text-[#D9D9D9]">Area image</span>
					</div>
				</section>

				<section id="details" className="border-y border-[#263C6D]/70 py-8"><div className="grid grid-cols-2 gap-6 sm:grid-cols-4">{[['Status', 'Coming soon', 'Caivan RSVP'], ['Ownership', 'Freehold', 'No condo fee indicated'], ['Homes', '~132', 'On-site planning count'], ['Setting', 'Ravine edge', 'Permanent greenspace backdrop']].map(([label, value, note]) => <div key={label} className="border-l border-[#42E5F7]/40 pl-4"><p className="font-sans text-[9px] uppercase tracking-[0.2em] text-[#9A9CA8]">{label}</p><p className="mt-2 text-lg font-bold uppercase text-[#FFFFFF] sm:text-xl">{value}</p><p className="mt-1 text-xs text-[#9A9CA8]">{note}</p></div>)}</div></section>

				<section className="grid gap-12 py-20 lg:grid-cols-[0.8fr_1.2fr]"><div><p className="mb-4 text-[10px] uppercase tracking-[0.28em] text-[#FFFFFF]">The signal</p><h2 className="max-w-md text-4xl font-bold uppercase leading-tight tracking-[-0.05em] text-[#FFFFFF] sm:text-5xl">A quieter edge of Oakville.</h2><p className="mt-6 max-w-md font-sans text-sm leading-7 text-[#D9D9D9]">Five Oaks pairs a small, ground-oriented community with the rare feeling of living directly beside a protected natural heritage system. The site is roughly one kilometre west of Neyagawa Boulevard, with fast access to the Dundas corridor, Oakville Trafalgar Memorial Hospital, Sheridan College and GTA highways.</p><Link href="https://www.google.com/maps/search/?api=1&query=1303+Dundas+Street+West+Oakville" target="_blank" rel="noreferrer" className="mt-7 inline-flex border-b border-cyan-400 pb-2 text-[10px] uppercase tracking-[0.2em] text-[#FFFFFF] hover:text-[#FFFFFF]">Open location map ↗</Link></div><div className="grid gap-3 sm:grid-cols-2">{[['01', 'Nature at the doorstep', 'Backing onto Sixteen Mile Creek and Lions Valley Park, with trails, forest and a permanent greenspace outlook.'], ['02', 'Freehold ground-oriented living', 'Single-detached homes and townhomes are planned for buyers looking beyond the condo market.'], ['03', 'Connected by road and rail', 'Access to Highway 403, 407 and the QEW, plus Oakville and Bronte GO stations.'], ['04', 'A builder with a different process', 'Caivan brings factory-built construction technology and modern open-plan design to its communities.']].map(([number, title, copy]) => <article key={number} className="border border-[#263C6D] bg-[#0E144E]/30 p-6 transition hover:border-[#42E5F7]/60 hover:bg-[#0E144E]/80"><span className="text-xs text-[#FFFFFF]">{number}</span><h3 className="mt-8 text-sm font-bold uppercase tracking-wider text-[#FFFFFF]">{title}</h3><p className="mt-3 font-sans text-sm leading-6 text-[#9A9CA8]">{copy}</p></article>)}</div></section>

				<section className="border-t border-[#263C6D]/70 py-16"><div className="mb-8 flex flex-wrap items-end justify-between gap-4"><div><p className="mb-3 text-[10px] uppercase tracking-[0.28em] text-[#FFFFFF]">Release monitor</p><h2 className="text-3xl font-bold uppercase tracking-[-0.04em] text-[#FFFFFF]">What is known so far</h2></div><span className="text-[10px] uppercase tracking-widest text-[#9A9CA8]">Last reviewed // September 2026</span></div><div className="grid gap-px border border-[#263C6D] bg-[#0E144E] sm:grid-cols-2 lg:grid-cols-3">{['Pricing', 'Floor plans', 'Deposit structure', 'Square footage', 'Sales launch', 'Occupancy'].map((item) => <div key={item} className="bg-[#08090d] p-6"><div className="flex items-center justify-between gap-4"><span className="text-sm uppercase text-[#D9D9D9]">{item}</span><span className="text-[9px] uppercase tracking-widest text-[#FFFFFF]">TBA</span></div><p className="mt-3 font-sans text-xs leading-5 text-[#9A9CA8]">Not officially released. Register for first access.</p></div>)}</div><p className="mt-5 font-sans text-xs leading-6 text-[#9A9CA8]">Planning counts can change as the application proceeds. The approximately 132 on-site dwellings figure is based on Town of Oakville material; marketing references may round the community to approximately 140 homes.</p></section>

				<section id="register" className="grid gap-10 border-y border-[#42E5F7]/20 bg-indigo-950/10 py-16 lg:grid-cols-[1fr_0.8fr] lg:px-8"><div><p className="mb-4 text-[10px] uppercase tracking-[0.28em] text-[#FFFFFF]">Priority list</p><h2 className="max-w-xl text-4xl font-bold uppercase leading-tight tracking-[-0.05em] text-[#FFFFFF]">Be close when the details go live.</h2><p className="mt-5 max-w-lg font-sans text-sm leading-7 text-[#D9D9D9]">Join the Findle list for verified launch updates, official pricing and floor plans when Caivan releases them.</p></div><FiveOaksRegisterForm /></section>

				<section className="py-20"><p className="mb-3 text-[10px] uppercase tracking-[0.28em] text-[#FFFFFF]">Field notes</p><h2 className="mb-8 text-3xl font-bold uppercase tracking-[-0.04em] text-[#FFFFFF]">Five Oaks / FAQ</h2><div className="divide-y divide-[#263C6D] border-y border-[#263C6D]">{faqs.map((faq) => <details key={faq.question} className="group py-5"><summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-sm font-bold uppercase tracking-wider text-[#FFFFFF]"><span>{faq.question}</span><span className="text-xl font-normal text-[#FFFFFF] transition group-open:rotate-45">+</span></summary><p className="max-w-3xl pt-4 font-sans text-sm leading-7 text-[#9A9CA8]">{faq.answer}</p></details>)}</div></section>
			</div>
			<div className="relative z-10"><Footer /></div>
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map((faq) => ({ '@type': 'Question', name: faq.question, acceptedAnswer: { '@type': 'Answer', text: faq.answer } })) }) }} />
		</main>
	);
}
