"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { supabase, isAdmin as isAdminUser } from '../../lib/supabase';

export default function AdminNavLink() {
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    async function checkAdmin() {
      const { data: { user } } = await supabase.auth.getUser();
      if (isAdminUser(user)) setIsAdmin(true);
    }
    checkAdmin();
  }, []);

  if (!isAdmin) return null;

  // D1 (navigation plan, 2026-11-28): "Admin" opens /crm — never
  // bare /admin (404).
  return (
    <Link
      href="/crm"
      className="text-[12px] font-semibold tracking-wide uppercase text-red-600 hover:text-red-500 transition duration-300"
    >
      ADMIN
    </Link>
  );
}