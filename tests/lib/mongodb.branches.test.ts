// @vitest-environment node
/**
 * Branches d'initialisation de lib/mongodb : build, URI, pool, repli mongoose.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  uri: 'mongodb://config/diaspomoney',
  options: {
    maxPoolSize: 5,
    serverSelectionTimeoutMS: 2000,
    socketTimeoutMS: 3000,
    connectTimeoutMS: 4000,
  } as Record<string, number> | undefined,
  connect: vi.fn(),
  mongooseConnect: vi.fn(),
  instances: [] as Array<{ uri: string; options: { maxPoolSize?: number } }>,
  warn: vi.fn(),
}));

vi.mock('mongodb', () => ({
  MongoClient: class {
    uri: string;
    options: { maxPoolSize?: number };
    constructor(uri: string, options: { maxPoolSize?: number }) {
      this.uri = uri;
      this.options = options;
      state.instances.push(this);
    }
    connect() {
      return state.connect();
    }
  },
}));

vi.mock('mongoose', () => ({
  default: {
    connect: (...args: unknown[]) => state.mongooseConnect(...args),
  },
}));

vi.mock('@/config/app.config', () => ({
  config: {
    get database() {
      return { uri: state.uri, options: state.options };
    },
  },
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    warn: (...args: unknown[]) => state.warn(...args),
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

type MongoModule = typeof import('@/lib/mongodb');

function clearGlobals() {
  const g = globalThis as typeof globalThis & {
    _mongoClientPromise?: Promise<unknown>;
    mongoose?: { conn: unknown; promise: unknown };
  };
  delete g._mongoClientPromise;
  delete g.mongoose;
}

async function load(): Promise<MongoModule> {
  vi.resetModules();
  return import('@/lib/mongodb');
}

beforeEach(() => {
  clearGlobals();
  state.instances.length = 0;
  state.uri = 'mongodb://config/diaspomoney';
  state.options = {
    maxPoolSize: 5,
    serverSelectionTimeoutMS: 2000,
    socketTimeoutMS: 3000,
    connectTimeoutMS: 4000,
  };
  state.connect.mockReset();
  state.mongooseConnect.mockReset();
  state.warn.mockReset();
  state.connect.mockResolvedValue({
    close: vi.fn().mockResolvedValue(undefined),
    db: () => ({ collection: (name: string) => ({ name }) }),
  });
  state.mongooseConnect.mockResolvedValue({ disconnect: vi.fn().mockResolvedValue(undefined) });
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('MONGODB_URI', '');
  vi.stubEnv('NEXT_PHASE', '');
});

afterEach(() => {
  clearGlobals();
  vi.unstubAllEnvs();
});

describe('mongodb', () => {
  it('refuse toute connexion pendant le build et retient l’URI locale', async () => {
    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    const mod = await load();

    await expect(mod.mongoClient).rejects.toThrow('not available during build time');
    await expect(mod.default()).rejects.toThrow('not available during build time');
    expect(state.warn).toHaveBeenCalledWith(expect.stringContaining('phase-production-build'));
    expect(state.connect).not.toHaveBeenCalled();

    vi.stubEnv('NEXT_PHASE', 'phase-development-build');
    vi.stubEnv('MONGODB_URI', 'mongodb://env/diaspomoney');
    const withUri = await load();
    await expect(withUri.getMongoClient()).rejects.toThrow('not available during build time');
    expect(state.warn).toHaveBeenCalledTimes(1);
  });

  it('prend l’URI d’environnement, sinon celle de la configuration, avec les options fournies', async () => {
    vi.stubEnv('MONGODB_URI', 'mongodb://env/diaspomoney');
    const mod = await load();
    await mod.getMongoClient();
    expect(state.instances[0]?.uri).toBe('mongodb://env/diaspomoney');
    expect(state.instances[0]?.options.maxPoolSize).toBe(5);
    expect(state.instances[0]?.options).toMatchObject({
      serverSelectionTimeoutMS: 2000,
      socketTimeoutMS: 3000,
      connectTimeoutMS: 4000,
      maxIdleTimeMS: 30000,
    });
  });

  it('retombe sur les délais par défaut si la configuration n’en donne pas', async () => {
    state.options = undefined;
    const mod = await load();
    await mod.getMongoClient();
    expect(state.instances[0]?.uri).toBe('mongodb://config/diaspomoney');
    expect(state.instances[0]?.options).toMatchObject({
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      connectTimeoutMS: 10000,
    });

    state.options = { maxPoolSize: 0 };
    const partial = await load();
    await partial.getMongoClient();
    expect(state.instances.at(-1)?.options.maxPoolSize).toBe(10);
  });

  it('réutilise la promesse de développement et en ouvre une nouvelle après un échec', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const mod = await load();
    const first = await mod.getMongoClient();
    const second = await mod.getMongoClient();
    expect(second).toBe(first);
    expect(state.instances).toHaveLength(1);

    vi.resetModules();
    const reused = await import('@/lib/mongodb');
    await reused.getMongoClient();
    expect(state.instances).toHaveLength(1);

    state.connect.mockRejectedValueOnce(new Error('réseau'));
    clearGlobals();
    const failing = await load();
    await expect(failing.getMongoClient()).rejects.toThrow('réseau');
    const g = globalThis as { _mongoClientPromise?: unknown };
    expect(g._mongoClientPromise).toBeUndefined();

    state.connect.mockResolvedValueOnce({
      close: vi.fn(),
      db: () => ({ collection: () => ({}) }),
    });
    const again = await load();
    await expect(again.getMongoClient()).resolves.toBeDefined();
  });

  it('en production, oublie la promesse rejetée', async () => {
    state.connect.mockRejectedValueOnce(new Error('timeout'));
    const failing = await load();
    await expect(failing.mongoClient).rejects.toThrow('timeout');
    await expect(failing.getMongoClient()).rejects.toThrow('timeout');
    expect(state.instances).toHaveLength(1);
  });

  it('relie mongoose, lit une collection, puis ferme les deux clients', async () => {
    const disconnect = vi.fn().mockResolvedValue(undefined);
    const close = vi.fn().mockResolvedValue(undefined);
    state.connect.mockResolvedValue({
      close,
      db: () => ({ collection: (name: string) => ({ name }) }),
    });
    state.mongooseConnect.mockResolvedValue({ disconnect });

    const mod = await load();
    const conn = await mod.default();
    expect(conn).toEqual({ disconnect });
    const again = await mod.default();
    expect(again).toBe(conn);
    expect(state.mongooseConnect).toHaveBeenCalledTimes(1);

    const collection = await mod.getCollection('users');
    expect(collection).toEqual({ name: 'users' });
    expect(await mod.getDatabase()).toBeTruthy();
    expect(mod.getMongoDb).toBe(mod.getDatabase);

    await mod.closeConnection();
    expect(close).toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalled();
    expect(mod.closeMongoConnection).toBe(mod.closeConnection);
  });

  it('renvoie une connexion mongoose déjà en cache et ferme sans elle', async () => {
    const disconnect = vi.fn().mockResolvedValue(undefined);
    const cached = { id: 'deja-ouverte', disconnect };
    (globalThis as { mongoose?: { conn: unknown; promise: null } }).mongoose = {
      conn: cached,
      promise: null,
    };
    const close = vi.fn().mockResolvedValue(undefined);
    state.connect.mockResolvedValue({ close, db: () => ({ collection: () => ({}) }) });

    const mod = await load();
    await expect(mod.default()).resolves.toBe(cached);
    expect(state.mongooseConnect).not.toHaveBeenCalled();
    await mod.closeConnection();
    expect(close).toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalled();
  });

  it('oublie la promesse mongoose si la connexion échoue', async () => {
    state.mongooseConnect.mockRejectedValueOnce(new Error('auth'));
    const mod = await load();
    await expect(mod.default()).rejects.toThrow('auth');

    state.mongooseConnect.mockResolvedValueOnce({ disconnect: vi.fn() });
    await expect(mod.default()).resolves.toBeDefined();
    expect(state.mongooseConnect).toHaveBeenCalledTimes(2);
  });

  it('réexporte le même client depuis le module historique', async () => {
    const mod = await load();
    const legacy = await import('@/lib/database/mongodb');
    expect(legacy.getMongoClient).toBe(mod.getMongoClient);
    expect(legacy.default).toBe(mod.default);
    expect(legacy.getMongoDb).toBe(mod.getDatabase);
  });

  it('applique les délais mongoose par défaut et ferme sans connexion mongoose', async () => {
    state.options = undefined;
    const mod = await load();
    await mod.default();
    expect(state.mongooseConnect).toHaveBeenCalledWith(
      'mongodb://config/diaspomoney',
      expect.objectContaining({
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
        connectTimeoutMS: 10000,
      }),
    );

    clearGlobals();
    state.options = {
      maxPoolSize: 0,
      serverSelectionTimeoutMS: 0,
      socketTimeoutMS: 0,
      connectTimeoutMS: 0,
    };
    const partial = await load();
    await partial.default();
    expect(state.mongooseConnect.mock.calls.at(-1)?.[1]).toMatchObject({
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      connectTimeoutMS: 10000,
    });

    clearGlobals();
    const close = vi.fn().mockResolvedValue(undefined);
    state.connect.mockResolvedValue({ close, db: () => ({ collection: () => ({}) }) });
    const bare = await load();
    await bare.getMongoClient();
    await bare.closeConnection();
    expect(close).toHaveBeenCalled();
  });
});
