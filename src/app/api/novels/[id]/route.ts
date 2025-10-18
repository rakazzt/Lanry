import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { generateNovelSlug } from '@/lib/utils';
import { revalidateTag, unstable_cache } from 'next/cache';
import { cacheTags } from '@/lib/cacheTags';
import { queryKeys } from '@/lib/queryKeys';

const getCachedNovel = (novelId: string) =>
  unstable_cache(
    async () => {
      const novel = await prisma.novel.findUnique({
        where: { id: novelId },
        select: {
          id: true,
          title: true,
          author: true,
          description: true,
          coverImageUrl: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          chapters: {
            orderBy: { createdAt: 'desc' },
            take: 3,
            select: {
              id: true,
              title: true,
              createdAt: true,
            },
          },
          _count: {
            select: { bookmarks: true },
          },
        },
      });

      if (!novel) {
        return null;
      }

      return {
        ...novel,
        coverImage: novel.coverImageUrl ?? undefined,
        bookmarks: novel._count.bookmarks,
      };
    },
    ['api-novel-detail', novelId],
    {
      tags: [
        cacheTags.novels.all(),
        cacheTags.novels.detail(novelId),
        cacheTags.novels.chapters(novelId),
      ],
    },
  )();

const revalidateNovelTags = (novelId: string) => {
  const tags = [
    cacheTags.novels.all(),
    cacheTags.novels.detail(novelId),
    cacheTags.novels.chapters(novelId),
  ];

  tags.forEach((tag) => revalidateTag(tag));

  return tags;
};

export async function GET(
  request: Request,
  { params }: { params: { id: string } },
) {
  try {
    const novel = await getCachedNovel(params.id);

    if (!novel) {
      return NextResponse.json(null, { status: 404 });
    }

    return NextResponse.json(novel);
  } catch (error) {
    console.error('Error fetching novel:', error);
    return NextResponse.json(
      { error: 'Failed to fetch novel' },
      { status: 500 },
    );
  }
}

export async function PUT(
  request: Request,
  { params }: { params: { id: string } },
) {
  try {
    const body = await request.json();
    const { title, author, description, status } = body;

    if (!title || !author || !description || !status) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 },
      );
    }

    const slug = generateNovelSlug(title);

    const novel = await prisma.novel.update({
      where: { id: params.id },
      data: {
        title,
        author,
        description,
        status: status.toUpperCase(),
        slug,
      },
    });

    const tags = revalidateNovelTags(params.id);

    return NextResponse.json({
      ...novel,
      invalidate: {
        tags,
        queryKeys: [
          queryKeys.novels.detail(params.id),
          queryKeys.novels.list(),
        ],
      },
    });
  } catch (error) {
    console.error('Error updating novel:', error);

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2025') {
        return NextResponse.json(
          { error: 'Novel not found' },
          { status: 404 },
        );
      }
      return NextResponse.json(
        { error: 'Database operation failed' },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } },
) {
  try {
    await prisma.novel.delete({
      where: { id: params.id },
    });

    const tags = revalidateNovelTags(params.id);

    return NextResponse.json(
      {
        message: 'Novel deleted successfully',
        invalidate: {
          tags,
          queryKeys: [
            queryKeys.novels.detail(params.id),
            queryKeys.novels.list(),
          ],
        },
      },
      { status: 200 },
    );
  } catch (error) {
    console.error('Error deleting novel:', error);

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2025') {
        return NextResponse.json(
          { error: 'Novel not found' },
          { status: 404 },
        );
      }
      return NextResponse.json(
        { error: 'Database operation failed' },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
