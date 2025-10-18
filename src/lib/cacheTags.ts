export const cacheTags = {
  novels: {
    all: () => 'novels',
    detail: (novelId: string | number) => `novel:${novelId}`,
    chapters: (novelId: string | number) => `novel:${novelId}:chapters`,
  },
  chapters: {
    detail: (novelId: string | number, chapterNumber: string | number) =>
      `chapter:${novelId}:${chapterNumber}`,
  },
  comments: {
    forNovel: (novelId: string | number) => `comments:novel:${novelId}`,
    forChapter: (novelId: string | number, chapterNumber: string | number) =>
      `comments:chapter:${novelId}:${chapterNumber}`,
    forParagraph: (
      novelId: string | number,
      chapterNumber: string | number,
      paragraphId: string
    ) => `comments:chapter:${novelId}:${chapterNumber}:${paragraphId}`,
  },
  bookmarks: {
    forUser: (userId: string) => `bookmarks:user:${userId}`,
  },
  ratings: {
    forNovel: (novelId: string | number) => `ratings:novel:${novelId}`,
  },
} as const;
