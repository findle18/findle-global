"use client";

import React from 'react';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function AboutPage() {
  useEffect(() => {
    document.title = "About Findle Global | Findle";
  }, []);
  const router = useRouter();

  return (
    <div className="min-h-screen bg-[#060D36] text-[#D9D9D9] font-sans selection:bg-[#151C67]/30">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'AboutPage',
                '@id': 'https://www.findle.global/about#webpage',
                url: 'https://www.findle.global/about',
                name: 'About Findle Global',
                about: { '@id': 'https://www.findle.global/about#sam-sharma' },
              },
              {
                '@type': 'Person',
                '@id': 'https://www.findle.global/about#sam-sharma',
                name: 'Sam Sharma',
                jobTitle: 'REALTOR®',
                image: 'https://www.findle.global/sam-sharma.jpg',
                telephone: '+1-905-805-4955',
                email: 'realty@samsharma.homes',
                worksFor: {
                  '@type': 'Organization',
                  name: 'Century 21 Property Zone Realty Inc.',
                },
                address: {
                  '@type': 'PostalAddress',
                  streetAddress: '5 Montpelier Street, Unit 313',
                  addressLocality: 'Brampton',
                  addressRegion: 'ON',
                  postalCode: 'L6Y 6H4',
                  addressCountry: 'CA',
                },
                identifier: {
                  '@type': 'PropertyValue',
                  name: 'RECO licence',
                  value: '9628895',
                },
              },
            ],
          }),
        }}
      />
      {/* Background Effect */}
      <div className="fixed inset-0 bg-[radial-gradient(circle_at_50%_0%,_rgba(49,46,129,0.2),_transparent_70%)]" />

      <main className="relative max-w-4xl mx-auto px-6 py-20">
        
        {/* Header & Back Button */}
        <div className="flex items-center gap-6 mb-12">
          <button 
            onClick={() => router.back()}
            className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-[#9A9CA8] hover:text-[#FFFFFF] transition-all border border-[#263C6D] px-4 py-2 rounded-md hover:border-[#42E5F7]/50"
          >
            <span>←</span> Exit
          </button>
        </div>

        {/* Hero Section */}
        <header className="mb-24">
          <h2 className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-6">About Findle Global</h2>
          <h1 className="text-5xl md:text-7xl font-bold text-[#FFFFFF] mb-8 leading-[1.1]">
            Tomorrow's best properties <br />
            <span className="text-purple-400">are available today.</span>
          </h1>
          <p className="text-xl text-[#D9D9D9] max-w-xl">
            Most people just don't know where to look. Findle Global exists to change that.
          </p>
        </header>

        {/* Content Blocks */}
        <div className="space-y-24">
          
          <section className="grid md:grid-cols-2 gap-12">
            <div>
              <h3 className="text-lg font-bold text-[#FFFFFF] mb-4">The Problem</h3>
              <p className="text-[#D9D9D9] text-sm leading-relaxed">
                The preconstruction market is full of opportunity — and full of barriers. The best projects launch quietly. Prices aren't listed publicly. By the time most buyers hear about a development, the best units are already gone. The system was built for insiders. Findle Global was built for everyone else.
              </p>
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#FFFFFF] mb-4">Who We Are</h3>
              <p className="text-[#D9D9D9] text-sm leading-relaxed">
                Findle Global is a preconstruction real estate marketplace on a simple mission: make tomorrow's properties discoverable today. Findle is owned and operated by Sam Sharma Realty. Brokerage services on this website are provided by Sam Sharma, REALTOR&reg;, Century 21 Property Zone Realty Inc., Brokerage.
              </p>
            </div>
          </section>


          {/* Operator profile — facts on file only (Sam Sharma). */}
          <section className="grid md:grid-cols-[220px_1fr] gap-10 items-start bg-[#0E144E]/50 border border-[#263C6D] p-8 md:p-10 rounded-2xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img decoding="async"
              src="/sam-sharma.jpg"
              alt="Sam Sharma"
              width={440}
              height={440}
              className="w-full max-w-[220px] aspect-square object-cover rounded-xl"
            />
            <div>
              <h3 className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">Owner: Sam Sharma Realty</h3>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img decoding="async" src="/assets/century21-property-zone-brokerage-logo.jpg" alt="Century 21 Property Zone Realty Inc., Brokerage" width={1065} height={237} className="w-full max-w-[340px] h-auto bg-white rounded-lg p-3 mb-4" />
              <p className="text-2xl font-bold text-[#FFFFFF] mb-2">Sam Sharma</p>
              <p className="text-[#D9D9D9] text-sm leading-relaxed mb-4">
                Sam Sharma, REALTOR&reg;, Century 21 Property Zone Realty Inc., Brokerage, based in
                Brampton, owns and operates Findle through Sam Sharma Realty. His focus is luxury pre-construction
                and investor deals.
              </p>
              <ul className="text-[#D9D9D9] text-sm leading-relaxed space-y-1">
                <li>
                  <a href="tel:+19058054955" className="underline decoration-[#42E5F7] underline-offset-2 hover:text-[#FFFFFF]">905-805-4955</a>
                  {' · '}
                  <a href="mailto:realty@samsharma.homes" className="underline decoration-[#42E5F7] underline-offset-2 hover:text-[#FFFFFF]">realty@samsharma.homes</a>
                </li>
                <li>5 Montpelier Street, Unit 313, Brampton, ON L6Y 6H4</li>
                <li>RECO licence 9628895</li>
              </ul>
            </div>
          </section>

          {/* Differentiators Grid */}
          <section>
            <h3 className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-8">What We Do Differently</h3>
            <div className="grid md:grid-cols-2 gap-6">
              {[
                { title: "Discover Tomorrow", desc: "No aggregated noise. Just real projects, real details, at the right time." },
                { title: "Project Updates", desc: "Registered users can follow plans, pricing, and timelines for projects they register interest in; availability is confirmed with the builder." },
                { title: "Global Reach", desc: "Built for local buyers, NRI investors, and seasoned portfolio builders." },
                { title: "Total Transparency", desc: "Every listing shows its source. Unconfirmed details are labelled. No bait-and-switch. No guesswork." }
              ].map((item, idx) => (
                <div key={idx} className="p-6 bg-[#0E144E]/50 border border-[#263C6D] rounded-xl">
                  <h4 className="font-bold text-[#FFFFFF] mb-2">{item.title}</h4>
                  <p className="text-[#D9D9D9] text-sm">{item.desc}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Vision & Expansion */}
          <section className="bg-indigo-900/10 border border-[#42E5F7]/10 p-10 rounded-2xl">
            <h3 className="text-lg font-bold text-[#FFFFFF] mb-4">Our Vision</h3>
            <p className="text-[#D9D9D9] mb-8 italic">"The next great property shouldn't be a secret."</p>
            <p className="text-sm text-[#D9D9D9] leading-relaxed mb-6">
              We're currently focused on Ontario, Canada — with expansion underway into additional Canadian cities and international markets including the UAE, India, and the United Kingdom. The future of real estate is global. So are we.
            </p>
            
            <div className="flex gap-4">
              <button type="button" onClick={() => router.push('/directory')} className="px-6 py-3 bg-[#42E5F7] text-[#060D36] text-xs font-bold uppercase tracking-widest rounded hover:bg-[#151C67] hover:text-[#FFFFFF] transition-all">Explore Projects</button>
              <button type="button" onClick={() => router.push('/partner')} className="px-6 py-3 border border-[#263C6D] text-[#FFFFFF] text-xs font-bold uppercase tracking-widest rounded hover:bg-[#0E144E] transition-all">Partner With Us</button>
            </div>
          </section>

        </div>
      </main>
    </div>
  );
}