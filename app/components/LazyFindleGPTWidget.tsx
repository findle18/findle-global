'use client';
import dynamic from 'next/dynamic';
// Phase 5: chat loads after main content, not in the initial bundle path.
const FindleGPTWidget = dynamic(() => import('./FindleGPTWidget'), { ssr: false });
export default function LazyFindleGPTWidget() { return <FindleGPTWidget />; }
