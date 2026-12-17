/**
 * Branches restantes de proposeProviderForCsm.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  findOne: vi.fn(),
  insertOne: vi.fn(),
  updateOne: vi.fn(),
  find: vi.fn(),
  sendNotification: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock('@/lib/database/mongodb', () => ({
  getMongoClient: vi.fn(async () => ({
    db: () => ({
      collection: () => ({
        findOne: h.findOne,
        insertOne: h.insertOne,
        updateOne: h.updateOne,
        find: h.find,
      }),
    }),
  })),
}));
vi.mock('@/lib/cache/redis', () => ({ invalidateAppCache: h.invalidate }));
vi.mock('@/services/notification/notification.service', () => ({
  notificationService: { sendNotification: h.sendNotification },
}));

import { ProviderProposalSchema, type ProviderProposal } from '@/lib/csm/provider-proposal';
import { proposeProviderForCsm } from '@/services/csm/propose-provider.use-case';

const CSM_ID = '64d2f9c3e6a1b2c3d4e5f678';
const oid = (id: string) => ({ toString: () => id });

beforeEach(() => {
  vi.clearAllMocks();
  h.findOne.mockResolvedValue(null);
  h.find.mockReturnValue({ toArray: async () => [{ _id: oid('admin1') }] });
  h.insertOne.mockResolvedValue({ insertedId: oid('newprov1') });
  h.sendNotification.mockResolvedValue(undefined);
});

describe('proposeProviderForCsm — branches', () => {
  it('rattache un prestataire au nom incomplet, y compris si le rôle n’est pas en capitales', async () => {
    h.findOne.mockResolvedValueOnce({ _id: oid('p1'), roles: ['provider'] });
    const byEmail = ProviderProposalSchema.parse({ lastName: 'Diallo', email: 'awa@exemple.fr' });
    const linked = await proposeProviderForCsm(byEmail, { csmId: CSM_ID, csmName: 'Camille' });
    expect(linked).toMatchObject({ status: 'linked', providerName: 'Diallo' });

    h.findOne.mockResolvedValueOnce(null);
    h.findOne.mockResolvedValueOnce({ _id: oid('p2'), firstName: 'Moussa', roles: ['PROVIDER'] });
    const byPhone = ProviderProposalSchema.parse({
      lastName: 'Sow',
      email: 'absent@exemple.fr',
      phone: '0612345678',
    });
    const phoneHit = await proposeProviderForCsm(byPhone, { csmId: CSM_ID });
    expect(phoneHit).toMatchObject({ status: 'linked', providerName: 'Moussa' });
    expect(h.findOne).toHaveBeenCalledWith({
      phone: { $in: ['0612345678'] },
      roles: 'PROVIDER',
    });
  });

  it('signale un conflit quand les rôles ne sont pas une liste', async () => {
    h.findOne.mockResolvedValueOnce({ _id: oid('c1'), name: 'Client' });
    const proposal = ProviderProposalSchema.parse({ lastName: 'Client', email: 'client@exemple.fr' });
    const out = await proposeProviderForCsm(proposal, { csmId: CSM_ID });
    expect(out.status).toBe('conflict');
  });

  it('crée un établissement au registre étranger et un SIRET espacé', async () => {
    const foreign = ProviderProposalSchema.parse({
      type: 'INSTITUTION',
      companyName: 'Clinic',
      registrationNumber: 'RC-LONDON-1',
      managerName: 'Awa',
      email: 'clinic@exemple.sn',
      category: 'HEALTH',
    });
    await proposeProviderForCsm(foreign, { csmId: CSM_ID, baseUrl: 'https://app.test' });
    const foreignDoc = h.insertOne.mock.calls[0]?.[0] as {
      providerInfo: { institution: { registrationNumbers?: unknown }; professionalAddress?: unknown };
      csmProposal: { csmName?: string; notes?: string };
    };
    expect(foreignDoc.providerInfo.institution.registrationNumbers).toBeUndefined();
    expect(foreignDoc.providerInfo.professionalAddress).toBeUndefined();
    expect(foreignDoc.csmProposal.csmName).toBeUndefined();
    expect(foreignDoc.csmProposal.notes).toBeUndefined();

    const siret = ProviderProposalSchema.parse({
      type: 'INSTITUTION',
      companyName: 'Cabinet',
      registrationNumber: '1234 5678 9012 34',
      managerName: 'Grace',
      phone: '0611111111',
      city: 'Dakar',
    });
    await proposeProviderForCsm(siret, { csmId: CSM_ID, csmName: 'Camille' });
    const siretDoc = h.insertOne.mock.calls[2]?.[0] as {
      providerInfo: { institution: { registrationNumbers: { siret: string } } };
      email: string;
    };
    expect(siretDoc.providerInfo.institution.registrationNumbers.siret).toBe('12345678901234');
    expect(siretDoc.email).toMatch(/@a-completer\.invalid$/);
  });

  it('notifie sans contact, sans URL et sans admin', async () => {
    const bare = {
      type: 'INDIVIDUAL',
      firstName: 'Ada',
      lastName: 'Lovelace',
    } as ProviderProposal;
    const created = await proposeProviderForCsm(bare, { csmId: CSM_ID });
    expect(created.status).toBe('created');
    const notice = h.sendNotification.mock.calls[0]?.[0] as { data: Record<string, string> };
    expect(notice.data['contact']).toBe('non renseigné');
    expect(notice.data['csmName']).toBe('Un CSM');
    expect(notice.data['providerUrl']).toBe('/dashboard/users/newprov1');
    expect(notice.data['missingLine']).toContain('e-mail');

    h.find.mockReturnValueOnce({ toArray: async () => [] });
    h.sendNotification.mockClear();
    await proposeProviderForCsm(bare, { csmId: CSM_ID, csmName: 'Camille', baseUrl: 'https://app.test' });
    expect(h.sendNotification).not.toHaveBeenCalled();
  });

  it('rédige une note vide quand rien ne manque et rien n’est commenté', async () => {
    const complete = ProviderProposalSchema.parse({
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@exemple.fr',
      phone: '0612345678',
      category: 'HEALTH',
      city: 'Paris',
    });
    await proposeProviderForCsm(complete, { csmId: CSM_ID });
    const application = h.insertOne.mock.calls[1]?.[0] as { note: string; email: string; phone: string };
    expect(application.note).toBe('');
    expect(application.email).toBe('ada@exemple.fr');
    expect(application.phone).toBe('0612345678');
    const notice = h.sendNotification.mock.calls[0]?.[0] as { data: { missingLine: string; contact: string } };
    expect(notice.data.missingLine).toContain('informations principales');
    expect(notice.data.contact).toContain('ada@exemple.fr');
    expect(notice.data.contact).toContain('0612345678');
  });
});
