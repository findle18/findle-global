"use client";

import React from 'react';
import Navbar from '@/app/components/AdminNavLink'; // Update path if needed
import {useRouter} from 'next/navigation';

// C4 (Phase C): the client-side document.title override ("Partner With Us |
// Findle Global") is removed — the layout metadata is the source of truth.

export default function PartnerPage() {
    const router = useRouter();
  return (
    <div className="min-h-screen bg-[#060D36] text-[#D9D9D9] font-sans selection:bg-[#151C67]/30">
      
      {/* Background Effect */}
      <div className="fixed inset-0 bg-[radial-gradient(circle_at_50%_50%,_rgba(49,46,129,0.15),_transparent_70%)]" />

      <main className="relative max-w-5xl mx-auto px-6 py-20">

        <div className="absolute top-8 left-6 md:left-0">
          <button 
            onClick={() => router.back()}
            className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-[#9A9CA8] hover:text-[#FFFFFF] transition-all"
          >
            <span className="text-lg">←</span> Exit
          </button>
        </div>
        
        {/* Header */}
        <header className="mb-20 text-center">
          <h2 className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">Partner With Us</h2>
          <h1 className="text-4xl md:text-6xl font-bold text-[#FFFFFF] mb-6">Grow With Ontario&apos;s Pre-Construction Marketplace</h1>
          {/* C4 (Phase C): 200+ word intro. No pricing, terms or eligibility
              claims — none are published; the next step is a conversation. */}
          <div className="max-w-2xl mx-auto text-lg text-[#D9D9D9] space-y-4 text-left">
            <p>
              Findle Global, Ontario&apos;s pre-construction marketplace — the place
              Ontario buyers research new developments before they ever speak to a
              salesperson. Partnering with Findle puts your projects, or your clients,
              in front of that audience — buyers who are already comparing, and already
              serious.
            </p>
            <p>
              For builders and developers: list a development on Findle Global so buyers
              can find it, compare it and register interest. A listing covers the
              project end to end — the details buyers ask about first, and a direct
              route for buyers to register interest with your sales team, with
              availability confirmed with the builder. You also
              get real-time buyer interest data and access to our partner agent network.
              See how listings appear in the{' '}
              <a href="/directory" className="text-[#FFFFFF] underline underline-offset-2">project directory</a>.
            </p>
            <p>
              For agents and brokers: partner as an agent and keep your clients attached
              to you when they find a project on Findle. You get the full project
              inventory, matched buyer leads and updates on new launches, with
              availability confirmed with the builder. We work
              for you, not around you.
            </p>
            <p>
              The next step is a conversation. Email connect@findle.global and tell us
              whether you are a builder or an agent and what you would like to list or
              discuss — or use the{' '}
              <a href="/contact" className="text-[#FFFFFF] underline underline-offset-2">contact form</a>
              {' '}and choose your role there. Either way, the team will get back to you
              and talk through the next step together. If you have a buyer question in
              the meantime,{' '}
              <a href="/talk-to-sam" className="text-[#FFFFFF] underline underline-offset-2">Talk to Sales</a>
              {' '}is the faster route.
            </p>
          </div>
        </header>

        {/* Section: Builders */}
        <section className="mb-32">
          <div className="bg-[#0E144E]/30 border border-[#263C6D] p-8 md:p-12 rounded-2xl backdrop-blur-md">
            <h2 className="text-2xl font-bold text-[#FFFFFF] mb-8 flex items-center gap-3">
              FOR BUILDERS & DEVELOPERS
            </h2>
            
            <div className="grid md:grid-cols-2 gap-8 mb-12">
              <div className="space-y-4">
                <h3 className="font-bold text-[#FFFFFF] text-lg">Why List on Findle Global?</h3>
                <p className="text-[#D9D9D9] text-sm leading-relaxed">
                  The way buyers discover preconstruction has changed. They're researching online, comparing projects, and registering interest before they ever speak to a salesperson. Findle Global is where that research happens.
                </p>
              </div>
              <div className="space-y-4">
                <h3 className="font-bold text-[#FFFFFF] text-lg">What You Get</h3>
                <ul className="space-y-2 text-sm text-[#D9D9D9]">
                  <li>✓ Complete Digital Project Listing</li>
                  <li>✓ Project Updates &amp; Registration Interest</li>
                  <li>✓ Real-Time Buyer Interest Data</li>
                  <li>✓ Partner Agent Network Access</li>
                </ul>
              </div>
            </div>

            {/* C4: was a dead <button> with no action — now a real link. */}
            <a href="mailto:connect@findle.global?subject=Builder%20partnership%20-%20Findle%20Global" className="block w-full text-center py-4 rounded-lg bg-[#42E5F7] hover:bg-[#151C67] hover:text-[#FFFFFF] text-[#060D36] font-bold transition-all uppercase tracking-widest text-xs">
              Apply as Builder
            </a>
          </div>
        </section>

        {/* Section: Agents */}
        <section className="mb-32">
          <div className="bg-[#0E144E]/30 border border-[#263C6D] p-8 md:p-12 rounded-2xl backdrop-blur-md">
            <h2 className="text-2xl font-bold text-[#FFFFFF] mb-8 flex items-center gap-3">
              FOR AGENTS & BROKERS
            </h2>
            
            <div className="grid md:grid-cols-2 gap-8 mb-12">
              <div className="space-y-4">
                <h3 className="font-bold text-[#FFFFFF] text-lg">Your Clients, Protected.</h3>
                <p className="text-[#D9D9D9] text-sm leading-relaxed">
                  Findle Global makes sure that when your clients find a project, you're the agent attached to that relationship. We work for you, not around you.
                </p>
              </div>
              <div className="space-y-4">
                <h3 className="font-bold text-[#FFFFFF] text-lg">Key Benefits</h3>
                <ul className="space-y-2 text-sm text-[#D9D9D9]">
                  <li>✓ Client Registration & Protection</li>
                  <li>✓ Full Project Inventory Access</li>
                  <li>✓ Matched Buyer Leads</li>
                  <li>✓ New Launch Updates</li>
                </ul>
              </div>
            </div>

            {/* C4: was a dead <button> with no action — now a real link. */}
            <a href="mailto:connect@findle.global?subject=Agent%20partnership%20-%20Findle%20Global" className="block w-full text-center py-4 rounded-lg border border-[#42E5F7]/50 hover:bg-[#151C67]/10 text-[#FFFFFF] font-bold transition-all uppercase tracking-widest text-xs">
              Apply as Agent
            </a>
          </div>
        </section>

        {/* Footer Contact */}
        <div className="text-center border-t border-[#263C6D] pt-12">
          <p className="text-[#9A9CA8] mb-6">Not sure which partnership is right for you? Let's talk.</p>
          <div className="flex flex-col md:flex-row justify-center gap-8 text-sm">
            <a href="tel:+19058054955" className="hover:text-[#FFFFFF] transition-colors">905-805-4955</a>
            <a href="mailto:connect@findle.global" className="hover:text-[#FFFFFF] transition-colors">connect@findle.global</a>
          </div>
          <p className="text-[12px] text-[#9A9CA8] mt-6">Last reviewed: December 1, 2026</p>
        </div>

      </main>
    </div>
  );
}