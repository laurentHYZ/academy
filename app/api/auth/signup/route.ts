import { handleAuth } from '@/lib/auth-http';

export const dynamic = 'force-dynamic';

export function POST(request: Request) {
  return handleAuth(request, 'signup');
}
