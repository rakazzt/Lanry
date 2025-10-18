import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { generateChapterSlug } from '@/lib/utils';
import { Prisma } from '@prisma/client';
import { revalidateTag, unstable_cache } from 'next/cache';
import { cacheTags } from '@/lib/cacheTags';
import { queryKeys } from '@/lib/queryKeys';

const getCachedChapters = (novelId: string) =>
  unstable_cache(
    async () => {
      const [chapters, volumes] = await Promise.all([
        prisma.chapter.findMany({
          where: {
            novelId,
          },
          include: {
            volume: true,
          },
          orderBy: {
            chapterNumber: 'asc',
          },
        }),
        prisma.volume.findMany({
          where: {
            novelId,
          },
          orderBy: {
            volumeNumber: 'asc',
          },
        }),
      ]);

      return { chapters, volumes };
    },
    ['novel-chapters', novelId],
    {
      tags: [
        cacheTags.novels.detail(novelId),
        cacheTags.novels.chapters(novelId),
      ],
      revalidate: 60,
    },
  )();

const revalidateChapterTags = (novelId: string, chapterNumber: number) => {
  const tags = [
    cacheTags.novels.all(),
    cacheTags.novels.detail(novelId),
    cacheTags.novels.chapters(novelId),
    cacheTags.chapters.detail(novelId, chapterNumber),
  ];

  tags.forEach((tag) => revalidateTag(tag));

  return tags;
};

export async function POST(
  request: Request,
  { params }: { params: { id: string } },
) {
  try {
    const body = await request.json();
    const { chapterNumber, title, content, publishAt } = body;
    const novelId = params.id;

    // Validate required fields
    if (typeof chapterNumber !== 'number' || !content?.trim()) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 },
      );
    }

    // Generate simple slug
    const slug = generateChapterSlug(chapterNumber);

    const chapter = await prisma.chapter.create({
      data: {
        chapterNumber,
        title: title?.trim() ?? '',
        content: content.trim(),
        slug,
        publishAt: publishAt ? new Date(publishAt) : null,
        novel: {
          connect: { id: novelId },
        },
      },
    });

    const tags = revalidateChapterTags(novelId, chapter.chapterNumber);

    return NextResponse.json({
      chapter,
      invalidate: {
        tags,
        queryKeys: [
          queryKeys.chapters.detail(novelId, chapter.chapterNumber),
          queryKeys.novels.chapters(novelId),
          queryKeys.novels.detail(novelId),
        ],
      },
    });
  } catch (error) {
    console.error('Error creating chapter:', error);
    
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        return NextResponse.json(
          { error: 'A chapter with this number already exists' },
          { status: 400 },
        );
      }
    }
    
    return NextResponse.json(
      { error: 'Error creating chapter' },
      { status: 500 },
    );
  }
}

export async function GET(
  request: Request,
  { params }: { params: { id: string } },
) {
  try {
    const { chapters, volumes } = await getCachedChapters(params.id);

    return NextResponse.json({ chapters, volumes });
  } catch (error) {
    console.error('Error fetching chapters:', error);
    return NextResponse.json(
      { error: 'Error fetching chapters' }, 
      { status: 500 },
    );
  }
}
