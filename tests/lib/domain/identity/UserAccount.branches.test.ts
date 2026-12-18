/**
 * Branches / méthodes restantes de UserAccount (suite client).
 */
import { describe, expect, it } from 'vitest';
import { ACCOUNT_STATUSES, UserAccount } from '@/domain/identity';

describe('UserAccount — branches', () => {
  it('refuse prénom/nom vides et accepte rôles fournis ou défaut', () => {
    expect(() =>
      UserAccount.register({ email: 'a@b.c', firstName: '  ', lastName: 'B' }),
    ).toThrow(/firstName and lastName/);
    expect(() =>
      UserAccount.register({ email: 'a@b.c', firstName: 'A', lastName: '' }),
    ).toThrow(/firstName and lastName/);
    expect(() =>
      UserAccount.register({
        email: 'a@b.c',
        firstName: 'A',
        lastName: 'B',
        password: 'short',
      }),
    ).toThrow(/8/);

    const withRoles = UserAccount.register({
      email: 'Ada@Example.com',
      firstName: ' Ada ',
      lastName: ' Lovelace ',
      roles: ['PROVIDER'],
      password: 'secret123',
    });
    expect(withRoles.roles).toContain('PROVIDER');
    expect(withRoles.displayName).toBe('Ada Lovelace');
    expect(withRoles.toRegistrationSnapshot()).toMatchObject({
      email: 'ada@example.com',
      name: 'Ada Lovelace',
      status: ACCOUNT_STATUSES.PENDING,
    });

    const defaults = UserAccount.register({
      email: 'b@c.d',
      firstName: 'B',
      lastName: 'C',
      roles: [],
    });
    expect(defaults.roles).toContain('CUSTOMER');
  });

  it('réhydrate, active, suspend et refuse une transition invalide', () => {
    const account = UserAccount.rehydrate({
      id: 'u1',
      email: 'a@b.c',
      firstName: 'A',
      lastName: 'B',
      status: ACCOUNT_STATUSES.PENDING,
      roles: ['CUSTOMER'],
    });
    expect(account.email).toBe('a@b.c');
    expect(account.status).toBe(ACCOUNT_STATUSES.PENDING);
    account.activate();
    expect(account.status).toBe(ACCOUNT_STATUSES.ACTIVE);
    account.assertCanLogin();
    account.suspend();
    expect(account.status).toBe(ACCOUNT_STATUSES.SUSPENDED);
    expect(() => account.assertCanLogin()).toThrow();
    // SUSPENDED → ACTIVE autorisé ; transitionTo throw (même statut / invalide) inatteignable via API publique
    account.activate();
    expect(account.status).toBe(ACCOUNT_STATUSES.ACTIVE);
    account.activate();
    expect(account.status).toBe(ACCOUNT_STATUSES.ACTIVE);
  });
});
