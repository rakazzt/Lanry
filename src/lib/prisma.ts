import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const createPrismaStub = (): PrismaClient => {
  const missingDatabaseError = () => new Error('Database is not configured.');

  const modelHandler: ProxyHandler<object> = {
    get(_target, property) {
      if (typeof property !== 'string') {
        return undefined;
      }

      if (property === 'findMany') {
        return async () => [];
      }

      if (property === 'findUnique' || property === 'findFirst') {
        return async () => null;
      }

      if (property === 'count') {
        return async () => 0;
      }

      return async () => {
        throw missingDatabaseError();
      };
    },
  };

  const clientHandler: ProxyHandler<object> = {
    get(_target, property) {
      if (property === '$connect' || property === '$disconnect') {
        return async () => {};
      }

      if (property === '$transaction') {
        return async () => {
          throw missingDatabaseError();
        };
      }

      if (typeof property === 'string' && property.startsWith('$')) {
        return () => {
          throw missingDatabaseError();
        };
      }

      return new Proxy({}, modelHandler);
    },
  };

  return new Proxy({}, clientHandler) as PrismaClient;
};

const createPrismaClient = () => {
  if (!process.env.DATABASE_URL) {
    console.warn('DATABASE_URL is not configured. Prisma client will be a no-op stub.');
    return createPrismaStub();
  }

  return new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  });
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production' && process.env.DATABASE_URL) {
  globalForPrisma.prisma = prisma;
}
