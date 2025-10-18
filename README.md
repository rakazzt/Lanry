# Lanry

A modern web platform for reading translated light novels.

## Project Overview

Lanry is a platform where readers can:
- Read translated light novels for free
- Track their reading progress
- Get notifications for new chapter releases
- Discuss chapters with other readers
- Support translators through donations

## Technology Stack

- Frontend: Next.js with TypeScript
- Styling: Tailwind CSS
- Backend: Next.js API routes
- Database: PostgreSQL with Prisma ORM
- Authentication: Supabase Auth
- Content Delivery: Supabase Storage

## Features

### For Readers
- Clean, distraction-free reading interface
- Bookmark system to track reading progress
- Dark/Light mode for comfortable reading
- Mobile-responsive design
- Chapter comments and discussions
- Search functionality

### For Content Management
- Efficient chapter upload system
- Content scheduling capabilities
- Translation progress tracking
- Built-in markdown editor
- Image optimization for novel covers
- Automated backup system

## Getting Started

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```
3. Set up environment variables:
   ```env
   DATABASE_URL="your-database-url"
   DIRECT_URL="your-direct-url"
   NEXT_PUBLIC_SUPABASE_URL="your-supabase-url"
   NEXT_PUBLIC_SUPABASE_ANON_KEY="your-supabase-key"
   ```
4. Run the development server:
   ```bash
   npm run dev
   ```
5. Open [http://localhost:3000](http://localhost:3000)

## Data Consistency & Caching

To keep server-rendered views and client state in sync, the project standardises on:

- **React Query keys** defined in [`src/lib/queryKeys.ts`](src/lib/queryKeys.ts). Use the helpers (e.g. `queryKeys.novels.detail(id)`) when reading or invalidating TanStack Query caches.
- **Next.js cache tags** centralised in [`src/lib/cacheTags.ts`](src/lib/cacheTags.ts). Server routes and data loaders attach these tags so that calls to `revalidateTag` refresh every dependent page.
- **Mutation responses** that return an optional `invalidate` payload. Server mutations trigger `revalidateTag` for their tags and provide the matching query keys so client code can invalidate without hard-coding key shapes.

Follow these conventions when introducing new data-fetching code or mutations to ensure cache coherence across ISR and React Query.

## Contributing

While this is primarily a personal project, bug reports and suggestions are welcome through GitHub issues.

## Legal Notice

All translations are either:
1. Original works translated with permission
2. Works in the public domain
3. Works translated under fair use guidelines
4. Fan translations

## License

This project's source code is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
