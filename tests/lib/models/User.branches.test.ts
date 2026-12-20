// @vitest-environment node
/**
 * Branches restantes du modèle User : hash pre-save, rôles, comparePassword, réutilisation.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';

import { ROLES } from '@/lib/constants';
import User from '@/models/User';

type UserHost = {
  password?: string;
  roles: string[];
  isModified: (path: string) => boolean;
};

type UserMethods = UserHost & {
  comparePassword: (candidate: string) => Promise<boolean>;
  hasRole: (role: string) => boolean;
  hasAnyRole: (roles: string[]) => boolean;
  addRole: (role: string) => void;
  removeRole: (role: string) => void;
};

function asMethods(doc: unknown) {
  return doc as UserMethods;
}

function preSaveHooks(): Array<(this: UserHost) => Promise<void>> {
  const hooks = (
    User.schema as unknown as {
      s: { hooks: { _pres: Map<string, Array<{ fn: (this: UserHost) => Promise<void> }>> } };
    }
  ).s.hooks;
  return (hooks._pres.get('save') ?? []).map((entry) => entry.fn);
}

describe('User — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hash le mot de passe au pre-save et compare correctement', async () => {
    const hashPassword = preSaveHooks().find((fn) => /password|bcrypt|genSalt/.test(fn.toString()));
    expect(hashPassword).toBeTypeOf('function');

    const host: UserHost = {
      password: 'password12',
      roles: [ROLES.CUSTOMER],
      isModified: (path) => path === 'password',
    };
    await hashPassword!.call(host);
    expect(host.password).not.toBe('password12');
    expect(host.password!.length).toBeGreaterThan(20);

    const compare = User.schema.methods['comparePassword'] as (
      this: { password?: string },
      candidate: string,
    ) => Promise<boolean>;
    expect(await compare.call({} as { password?: string }, 'x')).toBe(false);
    expect(await compare.call(host, 'password12')).toBe(true);
    expect(await compare.call(host, 'wrong')).toBe(false);

    const unchanged: UserHost = {
      password: 'plain',
      roles: [],
      isModified: () => false,
    };
    await hashPassword!.call(unchanged);
    expect(unchanged.password).toBe('plain');

    const empty: UserHost = {
      password: '',
      roles: [],
      isModified: () => true,
    };
    await hashPassword!.call(empty);
    expect(empty.password).toBe('');
  });

  it('gère hasRole / hasAnyRole / addRole / removeRole', () => {
    const doc = asMethods(
      new User({
        email: 'r@x.fr',
        name: 'Role',
        roles: [ROLES.CUSTOMER],
      }),
    );
    expect(doc.hasRole(ROLES.CUSTOMER)).toBe(true);
    expect(doc.hasRole(ROLES.ADMIN)).toBe(false);
    expect(doc.hasAnyRole([ROLES.ADMIN, ROLES.CUSTOMER])).toBe(true);
    expect(doc.hasAnyRole([ROLES.ADMIN])).toBe(false);

    doc.addRole(ROLES.ADMIN);
    expect(doc.roles).toContain(ROLES.ADMIN);
    doc.addRole(ROLES.ADMIN);
    expect(doc.roles.filter((r) => r === ROLES.ADMIN)).toHaveLength(1);

    doc.removeRole(ROLES.CUSTOMER);
    expect(doc.roles).not.toContain(ROLES.CUSTOMER);
  });

  it('réutilise le modèle déjà compilé', async () => {
    if (mongoose.models['User']) mongoose.deleteModel('User');
    vi.resetModules();
    const created = await import('@/models/User');
    expect(created.default.modelName).toBe('User');

    vi.resetModules();
    const reused = await import('@/models/User');
    expect(reused.default).toBe(mongoose.models['User']);
  });
});
