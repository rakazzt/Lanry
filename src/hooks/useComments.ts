'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import supabase from '@/lib/supabaseClient';
import type { ChapterComment, CommentsByParagraph } from '@/types/database';
import { queryKeys } from '@/lib/queryKeys';

type CommentMutationResponse = {
  comment?: ChapterComment;
  commentId?: string;
  invalidate?: {
    tags: string[];
    queryKeys: unknown[][];
  };
};

const normalizeComment = (comment: ChapterComment): ChapterComment => ({
  ...comment,
  profile: {
    id: comment.profile?.id,
    username: comment.profile?.username ?? 'Anonymous',
    avatar_url: comment.profile?.avatar_url ?? null,
    role: comment.profile?.role ?? 'USER',
  },
});

const groupByParagraph = (comments: ChapterComment[]): CommentsByParagraph => {
  return comments.reduce<CommentsByParagraph>((acc, comment) => {
    const key = comment.paragraph_id;
    if (!acc[key]) {
      acc[key] = [];
    }
    acc[key].push(normalizeComment(comment));
    return acc;
  }, {});
};

const fetchChapterComments = async (
  novelId: string,
  chapterNumber: number,
): Promise<CommentsByParagraph> => {
  const response = await fetch(
    `/api/chapters/${chapterNumber}/comments?novelId=${encodeURIComponent(novelId)}`,
    {
      credentials: 'include',
    },
  );

  if (!response.ok) {
    throw new Error('Failed to fetch comments');
  }

  const data: ChapterComment[] = await response.json();
  return groupByParagraph(data);
};

const postComment = async (
  novelId: string,
  chapterNumber: number,
  payload: { paragraphId: string; content: string },
): Promise<CommentMutationResponse> => {
  const response = await fetch(`/api/chapters/${chapterNumber}/comments`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      novelId,
      paragraphId: payload.paragraphId,
      content: payload.content,
    }),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody?.error ?? 'Failed to create comment');
  }

  return response.json();
};

const deleteCommentRequest = async (
  chapterNumber: number,
  commentId: string,
): Promise<CommentMutationResponse> => {
  const response = await fetch(`/api/chapters/${chapterNumber}/comments`, {
    method: 'DELETE',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ commentId }),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody?.error ?? 'Failed to delete comment');
  }

  return response.json();
};

interface AddCommentVariables {
  paragraphId: string;
  content: string;
}

interface OptimisticAddContext {
  previous?: CommentsByParagraph;
  optimisticId: string;
  paragraphId: string;
}

interface OptimisticDeleteContext {
  previous?: CommentsByParagraph;
}

export function useComments(novelId: string, chapterNumber: number) {
  const queryClient = useQueryClient();
  const [userId, setUserId] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    const initAuth = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (mounted) {
          setUserId(session?.user?.id ?? null);
        }
      } catch (error) {
        console.error('[Init] Error:', error);
      } finally {
        if (mounted) setAuthLoading(false);
      }
    };

    initAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      setUserId(session?.user?.id ?? null);
      setAuthLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const commentsQueryKey = queryKeys.comments.forChapter(novelId, chapterNumber);

  const commentsQuery = useQuery<CommentsByParagraph>({
    queryKey: commentsQueryKey,
    queryFn: () => fetchChapterComments(novelId, chapterNumber),
    staleTime: 60 * 1000,
  });

  const addCommentMutation = useMutation<CommentMutationResponse, Error, AddCommentVariables, OptimisticAddContext>({
    mutationFn: ({ paragraphId, content }) =>
      postComment(novelId, chapterNumber, { paragraphId, content }),
    onMutate: async ({ paragraphId, content }) => {
      if (!userId) {
        throw new Error('Not authenticated');
      }

      await queryClient.cancelQueries({ queryKey: commentsQueryKey });

      const previous = queryClient.getQueryData<CommentsByParagraph>(commentsQueryKey);

      const optimisticId = `optimistic-${Date.now()}`;
      const optimisticComment: ChapterComment = normalizeComment({
        id: optimisticId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        novel_id: novelId,
        chapter_number: chapterNumber,
        paragraph_id: paragraphId,
        content,
        profile_id: userId,
        profile: {
          id: userId,
          username: 'You',
          avatar_url: null,
          role: 'USER',
        },
      });

      queryClient.setQueryData<CommentsByParagraph>(commentsQueryKey, (prev = {}) => {
        const existing = prev[paragraphId] ?? [];
        return {
          ...prev,
          [paragraphId]: [...existing, optimisticComment],
        };
      });

      return { previous, optimisticId, paragraphId };
    },
    onError: (error, _variables, context) => {
      console.error('Error adding comment:', error);
      if (context?.previous) {
        queryClient.setQueryData(commentsQueryKey, context.previous);
      }
    },
    onSuccess: (response, variables, context) => {
      if (!response?.comment) {
        return;
      }

      const comment = normalizeComment(response.comment);

      queryClient.setQueryData<CommentsByParagraph>(commentsQueryKey, (prev = {}) => {
        const list = prev[variables.paragraphId] ?? [];
        const filtered = list.filter((item) => item.id !== context?.optimisticId);
        return {
          ...prev,
          [variables.paragraphId]: [...filtered, comment],
        };
      });

      if (response.invalidate?.queryKeys) {
        response.invalidate.queryKeys.forEach((key) => {
          if (Array.isArray(key)) {
            queryClient.invalidateQueries({ queryKey: key as unknown[] });
          }
        });
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: commentsQueryKey });
    },
  });

  const deleteCommentMutation = useMutation<CommentMutationResponse, Error, string, OptimisticDeleteContext>({
    mutationFn: (commentId: string) => deleteCommentRequest(chapterNumber, commentId),
    onMutate: async (commentId: string) => {
      if (!userId) {
        throw new Error('Not authenticated');
      }

      await queryClient.cancelQueries({ queryKey: commentsQueryKey });

      const previous = queryClient.getQueryData<CommentsByParagraph>(commentsQueryKey);

      queryClient.setQueryData<CommentsByParagraph>(commentsQueryKey, (prev = {}) => {
        const next: CommentsByParagraph = {};
        Object.entries(prev).forEach(([paragraphId, comments]) => {
          const filtered = comments.filter((comment) => comment.id !== commentId);
          if (filtered.length > 0) {
            next[paragraphId] = filtered;
          }
        });
        return next;
      });

      return { previous };
    },
    onError: (error, _variables, context) => {
      console.error('Error deleting comment:', error);
      if (context?.previous) {
        queryClient.setQueryData(commentsQueryKey, context.previous);
      }
    },
    onSuccess: (response) => {
      if (response.invalidate?.queryKeys) {
        response.invalidate.queryKeys.forEach((key) => {
          if (Array.isArray(key)) {
            queryClient.invalidateQueries({ queryKey: key as unknown[] });
          }
        });
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: commentsQueryKey });
    },
  });

  const addComment = async (paragraphId: string, content: string) => {
    if (!content.trim()) {
      return;
    }

    await addCommentMutation.mutateAsync({ paragraphId, content });
  };

  const deleteComment = async (commentId: string) => {
    await deleteCommentMutation.mutateAsync(commentId);
  };

  const isAuthenticated = Boolean(userId);
  const isLoading = commentsQuery.isLoading || authLoading;

  return {
    comments: commentsQuery.data ?? {},
    addComment,
    deleteComment,
    isAuthenticated,
    isLoading,
    userId,
  };
}
