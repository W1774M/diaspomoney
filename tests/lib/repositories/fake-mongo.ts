/**
 * Faux client Mongo pour tester les repositories sans base.
 * Trois modes : `fail` (chaque opération échoue), `empty` (rien trouvé)
 * et `doc` (chaque lecture renvoie `state.doc`).
 */
import { ObjectId } from 'mongodb';

export type FakeMode = 'fail' | 'empty' | 'doc';

export const OID = '507f1f77bcf86cd799439011';

export const state: { mode: FakeMode; doc: Record<string, unknown>; calls: Array<[string, unknown[]]> } = {
  mode: 'empty',
  doc: {},
  calls: [],
};

export const dbError = new Error('base indisponible');

function rows() {
  return state.mode === 'doc' ? [{ ...state.doc }] : [];
}

function cursor(): unknown {
  const pending = rows();
  const target = {
    toArray: async () => {
      if (state.mode === 'fail') throw dbError;
      return rows();
    },
    next: async () => {
      if (state.mode === 'fail') throw dbError;
      return pending.shift() ?? null;
    },
    hasNext: async () => {
      if (state.mode === 'fail') throw dbError;
      return pending.length > 0;
    },
    [Symbol.asyncIterator]: async function* () {
      if (state.mode === 'fail') throw dbError;
      yield* rows();
    },
  };
  const proxy: unknown = new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop as keyof typeof t];
      if (prop === 'then') return undefined;
      return () => proxy;
    },
  });
  return proxy;
}

async function result(method: string): Promise<unknown> {
  if (state.mode === 'fail') throw dbError;
  const found = state.mode === 'doc';
  switch (method) {
    case 'findOne':
      return found ? { ...state.doc } : null;
    case 'findOneAndUpdate':
    case 'findOneAndDelete':
    case 'findOneAndReplace':
      return found ? { ...state.doc } : null;
    case 'insertOne':
      return { acknowledged: true, insertedId: (state.doc['_id'] as ObjectId | undefined) ?? new ObjectId(OID) };
    case 'insertMany':
      return { acknowledged: true, insertedCount: 1, insertedIds: { 0: new ObjectId(OID) } };
    case 'countDocuments':
    case 'estimatedDocumentCount':
      return found ? 1 : 0;
    case 'distinct':
      return found ? ['x'] : [];
    case 'deleteOne':
    case 'deleteMany':
      return { acknowledged: true, deletedCount: found ? 1 : 0 };
    default:
      return {
        acknowledged: true,
        matchedCount: found ? 1 : 0,
        modifiedCount: found ? 1 : 0,
        upsertedCount: 0,
        deletedCount: found ? 1 : 0,
      };
  }
}

export const collection = new Proxy(
  {},
  {
    get(_t, prop) {
      const method = String(prop);
      if (method === 'then') return undefined;
      return (...args: unknown[]) => {
        state.calls.push([method, args]);
        if (method === 'find' || method === 'aggregate' || method === 'listIndexes') return cursor();
        return result(method);
      };
    },
  },
);

export const fakeClient = {
  db: () => ({ collection: () => collection }),
};

export function reset(mode: FakeMode, doc: Record<string, unknown> = {}) {
  state.mode = mode;
  state.doc = doc;
  state.calls = [];
}

/** Arguments plausibles déduits du nom des paramètres. */
export function argsFor(fn: (...a: never[]) => unknown): unknown[] {
  const src = fn.toString();
  const open = src.indexOf('(');
  let depth = 0;
  let end = open;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '(') depth++;
    if (src[i] === ')') depth--;
    if (depth === 0) {
      end = i;
      break;
    }
  }
  const names = src
    .slice(open + 1, end)
    .split(',')
    .map((p) => p.trim().replace(/[=:].*$/s, '').trim())
    .filter(Boolean);
  return names.map((name) => {
    if (/ids$/i.test(name)) return [OID];
    if (/id$/i.test(name)) return OID;
    if (/date|from|to$|since|before|after/i.test(name)) return new Date('2026-01-01T00:00:00Z');
    if (/limit|days|count|amount|hours|page|offset|ttl/i.test(name)) return 10;
    if (/email/i.test(name)) return 'test@example.com';
    if (/status|type|role|language|channel|category|action|code|name|token|key|slug|reason/i.test(name)) return 'ACTIVE';
    if (/text|search|term|query$/i.test(name)) return 'abc';
    return {};
  });
}

export function publicMethods(instance: object): string[] {
  const proto = Object.getPrototypeOf(instance);
  return Object.getOwnPropertyNames(proto).filter(
    (k) => k !== 'constructor' && typeof proto[k] === 'function' && !/^(map|to|getCollection|build|normalize|parse|format)/.test(k),
  );
}
