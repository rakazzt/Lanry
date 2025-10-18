export const queryKeys = {
  novels: {
    all: () => ['novels'] as const,
    list: (params?: Record<string, unknown>) => ['novels', 'list', params ?? {}] as const,
    detail: (novelId: string) => ['novels', 'detail', novelId] as const,
    chapters: (novelId: string) => ['novels', 'detail', novelId, 'chapters'] as const,
  },
  chapters: {
    detail: (novelId: string, chapterNumber: string | number) => ['chapters', novelId, String(chapterNumber)] as const,
  },
  comments: {
    forNovel: (novelId: string) => ['comments', 'novel', novelId] as const,
    forChapter: (novelId: string, chapterNumber: string | number) =>
      ['comments', 'chapter', novelId, String(chapterNumber)] as const,
    forParagraph: (novelId: string, chapterNumber: string | number, paragraphId: string) =>
      ['comments', 'chapter', novelId, String(chapterNumber), 'paragraph', paragraphId] as const,
  },
  bookmarks: {
    forUser: (userId: string) => ['bookmarks', 'user', userId] as const,
  },
  ratings: {
    forNovel: (novelId: string) => ['ratings', 'novel', novelId] as const,
  },
  readingHistory: {
    forUser: (userId: string) => ['readingHistory', 'user', userId] as const,
  },
  profile: {
    detail: (userId: string) => ['profile', userId] as const,
    self: () => ['profile', 'self'] as const,
  },
} as const;

// Utility type helpers
export type ValueOf<T> = T[keyof T];

type ExtractFactories<T> = T extends (...args: any[]) => readonly unknown[]
  ? T
  : T extends Record<string, infer U>
    ? ExtractFactories<U>
    : never;

export type QueryKeyFactory = ExtractFactories<typeof queryKeys>;
export type AnyQueryKey = QueryKeyFactory extends (...args: any[]) => infer R ? R : never;

export const serializeQueryKey = (key: AnyQueryKey): string => JSON.stringify(key);
