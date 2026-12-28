import { NextResponse } from 'next/server';
import { isAppConfigured } from '@/lib/auth';

export function GET() {
  return NextResponse.json({ ok: true, configured: isAppConfigured() });
}
