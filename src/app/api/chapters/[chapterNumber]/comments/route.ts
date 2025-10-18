import { NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { revalidateTag, unstable_cache } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { cacheTags } from '@/lib/cacheTags';
import { queryKeys } from '@/lib/queryKeys';
import type { ChapterComment as PrismaChapterComment, Profile } from '@prisma/client';

interface ChapterCommentDto {
  id: string;
  created_at: string;
  updated_at: string;
  chapter_number: number;
  paragraph_id: string;
  content: string;
  profile_id: string;
  novel_id: string;
  profile?: {
    id?: string;
    username: string | null;
    avatar_url?: string | null;
    role?: Profile['role'];
  };
}

type ChapterCommentWithProfile = PrismaChapterComment & {
  profile: Pick<Profile, 'id' | 'username' | 'avatarUrl' | 'role'> | null;
};

const mapToDto = (comment: ChapterCommentWithProfile): ChapterCommentDto => ({
  id: comment.id,
  created_at: comment.createdAt.toISOString(),
  updated_at: comment.updatedAt.toISOString(),
  chapter_number: comment.chapterNumber,
  paragraph_id: comment.paragraphId,
  content: comment.content,
  profile_id: comment.profileId,
  novel_id: comment.novel_id,
  profile: comment.profile
    ? {
        id: comment.profile.id,
        username: comment.profile.username,
        avatar_url: comment.profile.avatarUrl,
        role: comment.profile.role,
      }
    : {
        username: 'Anonymous',
      },
});

const getCachedChapterComments = (chapterNumber: number, novelId: string) =>
  unstable_cache(
    async () => {
      const comments = await prisma.chapterComment.findMany({
        where: {
          chapterNumber,
          novel_id: novelId,
        },
        include: {
          profile: {
            select: {
              id: true,
              username: true,
              avatarUrl: true,
              role: true,
            },
          },
        },
        orderBy: {
          createdAt: 'asc',
        },
      });

      return comments.map(mapToDto);
    },
    ['chapter-comments', novelId, String(chapterNumber)],
    {
      tags: [
        cacheTags.novels.all(),
        cacheTags.novels.detail(novelId),
        cacheTags.novels.chapters(novelId),
        cacheTags.chapters.detail(novelId, chapterNumber),
        cacheTags.comments.forNovel(novelId),
        cacheTags.comments.forChapter(novelId, chapterNumber),
      ],
    },
  )();

const revalidateCommentTags = (novelId: string, chapterNumber: number, paragraphId?: string) => {
  const tags = [
    cacheTags.novels.all(),
    cacheTags.novels.detail(novelId),
    cacheTags.novels.chapters(novelId),
    cacheTags.chapters.detail(novelId, chapterNumber),
    cacheTags.comments.forNovel(novelId),
    cacheTags.comments.forChapter(novelId, chapterNumber),
  ];

  if (paragraphId) {
    tags.push(cacheTags.comments.forParagraph(novelId, chapterNumber, paragraphId));
  }

  tags.forEach((tag) => revalidateTag(tag));

  return tags;
};

export async function GET(
  request: Request,
  { params }: { params: { chapterNumber: string } },
) {
  try {
    const chapterNumber = parseInt(params.chapterNumber, 10);

    if (Number.isNaN(chapterNumber)) {
      return NextResponse.json({ error: 'Invalid chapter number' }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const novelId = searchParams.get('novelId');

    if (!novelId) {
      return NextResponse.json({ error: 'Novel ID is required' }, { status: 400 });
    }

    const comments = await getCachedChapterComments(chapterNumber, novelId);

    return NextResponse.json(comments);
  } catch (error) {
    console.error('Error fetching comments:', error);
    return NextResponse.json({ error: 'Failed to fetch comments' }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: { chapterNumber: string } },
) {
  try {
    const chapterNumber = parseInt(params.chapterNumber, 10);

    if (Number.isNaN(chapterNumber)) {
      return NextResponse.json({ error: 'Invalid chapter number' }, { status: 400 });
    }

    const { paragraphId, content, novelId } = await request.json();

    if (!novelId || !paragraphId || !content?.trim()) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const cookieStore = cookies();
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const comment = await prisma.chapterComment.create({
      data: {
        chapterNumber,
        paragraphId,
        content,
        novel: {
          connect: { id: novelId },
        },
        profile: {
          connect: { id: session.user.id },
        },
      },
      include: {
        profile: {
          select: {
            id: true,
            username: true,
            avatarUrl: true,
            role: true,
          },
        },
      },
    });

    const dto = mapToDto(comment);

    const tags = revalidateCommentTags(novelId, chapterNumber, paragraphId);

    return NextResponse.json({
      comment: dto,
      invalidate: {
        tags,
        queryKeys: [
          queryKeys.comments.forNovel(novelId),
          queryKeys.comments.forChapter(novelId, chapterNumber),
          queryKeys.comments.forParagraph(novelId, chapterNumber, paragraphId),
        ],
      },
    });
  } catch (error) {
    console.error('Error creating comment:', error);
    return NextResponse.json({ error: 'Failed to create comment' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { chapterNumber: string } },
) {
  try {
    const chapterNumber = parseInt(params.chapterNumber, 10);

    if (Number.isNaN(chapterNumber)) {
      return NextResponse.json({ error: 'Invalid chapter number' }, { status: 400 });
    }

    const { commentId } = await request.json();

    if (!commentId) {
      return NextResponse.json({ error: 'Comment ID is required' }, { status: 400 });
    }

    const cookieStore = cookies();
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const existingComment = await prisma.chapterComment.findUnique({
      where: { id: commentId },
      select: {
        id: true,
        profileId: true,
        paragraphId: true,
        chapterNumber: true,
        novel_id: true,
      },
    });

    if (!existingComment) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
    }

    if (existingComment.profileId !== session.user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await prisma.chapterComment.delete({
      where: { id: commentId },
    });

    const tags = revalidateCommentTags(
      existingComment.novel_id,
      existingComment.chapterNumber,
      existingComment.paragraphId,
    );

    return NextResponse.json({
      commentId,
      invalidate: {
        tags,
        queryKeys: [
          queryKeys.comments.forNovel(existingComment.novel_id),
          queryKeys.comments.forChapter(existingComment.novel_id, existingComment.chapterNumber),
          queryKeys.comments.forParagraph(
            existingComment.novel_id,
            existingComment.chapterNumber,
            existingComment.paragraphId,
          ),
        ],
      },
    });
  } catch (error) {
    console.error('Error deleting comment:', error);
    return NextResponse.json({ error: 'Failed to delete comment' }, { status: 500 });
  }
}
