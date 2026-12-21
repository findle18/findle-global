import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
export async function POST(req:Request){
  const b=await req.json().catch(()=>null);
  if(!b?.name||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email??'')||!b.listingKey||!Array.isArray(b.times)||!b.times.length||b.consent!==true)
    return NextResponse.json({error:'Name, valid email, at least one preferred time and contact consent are required.'},{status:400});
  if(String(b.name).length>120||b.times.length>3) return NextResponse.json({error:'Please shorten your request.'},{status:400});
  const sb=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL??'',process.env.SUPABASE_SERVICE_ROLE_KEY??process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY??'',{auth:{persistSession:false}});
  const {error}=await sb.from('leads').insert({
    full_name:String(b.name).trim(),email:String(b.email).trim(),phone:b.phone?String(b.phone).trim():null,
    target_property:`MLS ${b.listingKey}`,source:'showing_request',stage:'New',intent:'showing',
    requested_action:'Book a showing',contact_consent:true,consent_at:new Date().toISOString(),
    notes:`Showing request for ${b.address??''} (MLS ${b.listingKey}). Preferred times: ${b.times.join('; ')}. Availability not confirmed — Sam/agent to confirm with listing brokerage.`,
    next_action:'Confirm showing availability with listing brokerage',user_id:b.userId??null});
  if(error) return NextResponse.json({error:'Could not send request. Call Sales at 905-805-4955.'},{status:500});
  return NextResponse.json({ok:true,message:'Request received. Sales will confirm availability with the listing brokerage and contact you — your preferred times are not booked yet.'});
}
