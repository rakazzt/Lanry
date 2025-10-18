import { NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { forumService } from '@/services/forumService';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const cookieStore = cookies();
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
    
    // Get the session from the request header
    const authHeader = request.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return new NextResponse(
        JSON.stringify({ error: 'Missing or invalid authorization header' }),
        { status: 401 }
      );
    }

    const token = authHeader.split(' ')[1];
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);

    if (authError || !user) {
      return new NextResponse(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401 }
      );
    }

    const { title, content, categoryId } = await request.json();

    // Validate input
    if (!title || !content || !categoryId) {
      return new NextResponse(
        JSON.stringify({ error: 'Missing required fields' }),
        { status: 400 }
      );
    }

    const rateLimitResponse = await enforceRateLimit({
      request,
      identifier: 'forum-threads:create',
      userId: user.id,
      ipLimit: { limit: 10, window: 300 },
      userLimit: { limit: 5, window: 300 },
      metadata: { categoryId },
    });

    if (rateLimitResponse) {
      return rateLimitResponse;
    }

    const thread = await forumService.createThread(categoryId, title, content, user.id);

    return new NextResponse(JSON.stringify(thread), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
      }
    });
  } catch (error) {
    console.error('Error creating thread:', error);
    return new NextResponse(
      JSON.stringify({ error: 'Failed to create thread' }),
      { status: 500 }
    );
  }
} 