# Contributing Guidelines

## Caching & Data Consistency

- Use the canonical React Query keys exposed in [`src/lib/queryKeys.ts`](src/lib/queryKeys.ts). Creating ad-hoc keys makes it difficult to coordinate cache invalidation across features.
- When adding server data loaders, wrap heavy Prisma reads with `unstable_cache` and tag them with the helpers in [`src/lib/cacheTags.ts`](src/lib/cacheTags.ts).
- Server mutations should call `revalidateTag` for the affected entities and return an `invalidate` payload containing the tags and query keys that client code should invalidate.

Following these patterns keeps incremental static regeneration and React Query caches aligned after writes.
