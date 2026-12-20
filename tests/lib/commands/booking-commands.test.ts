// @vitest-environment node
/**
 * Command Pattern : CommandHandler (historique, annulation, échecs) et commandes de réservation.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  createBookingWithPayment: vi.fn(),
  getBookingById: vi.fn(),
  updateBookingStatus: vi.fn(),
  refundTransaction: vi.fn(),
}));

vi.mock('@/facades/service-booking.facade', () => ({
  serviceBookingFacade: { createBookingWithPayment: h.createBookingWithPayment },
}));
vi.mock('@/services/booking/booking.service', () => ({
  bookingService: { getBookingById: h.getBookingById, updateBookingStatus: h.updateBookingStatus },
}));
vi.mock('@/services/transaction/transaction.service', () => ({
  transactionService: { refundTransaction: h.refundTransaction },
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { BaseCommand, CommandHandler } from '@/commands/base.command';
import {
  CancelBookingCommand,
  CreateBookingCommand,
  UpdateBookingStatusCommand,
} from '@/commands/booking.commands';

class Step extends BaseCommand<string> {
  protected commandName = 'Step';
  protected commandData: Record<string, unknown>;
  constructor(
    private readonly value: string,
    private readonly fail?: unknown,
  ) {
    super();
    this.commandData = { value };
  }
  async execute(): Promise<string> {
    if (this.fail !== undefined) throw this.fail;
    return this.value;
  }
}

class UndoableStep extends Step {
  undone = 0;
  undoError: Error | null = null;
  async undo(): Promise<void> {
    if (this.undoError) throw this.undoError;
    this.undone += 1;
  }
}

describe('CommandHandler', () => {
  it('exécute, garde l’historique des commandes annulables et le borne', async () => {
    const handler = new CommandHandler(2);
    expect(await handler.execute(new Step('sans undo'))).toMatchObject({
      success: true,
      data: 'sans undo',
      commandName: 'Step',
    });
    expect(handler.getHistorySize()).toBe(0);

    const first = new UndoableStep('a');
    await handler.execute(first);
    await handler.execute(new UndoableStep('b'));
    await handler.execute(new UndoableStep('c'));
    expect(handler.getHistory().map((c) => c.getData()['value'])).toEqual(['b', 'c']);

    handler.clearHistory();
    expect(handler.getHistorySize()).toBe(0);
  });

  it('renvoie l’échec de la commande, avec un message par défaut', async () => {
    const handler = new CommandHandler();
    expect(await handler.execute(new Step('x', new Error('refus')))).toMatchObject({
      success: false,
      error: 'refus',
    });
    expect(await handler.execute(new Step('x', new Error('')))).toMatchObject({
      success: false,
      error: 'Unknown error',
    });
  });

  it('refuse une exécution concurrente', async () => {
    const handler = new CommandHandler();
    let release: () => void = () => {};
    const slow = new (class extends Step {
      override async execute(): Promise<string> {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return 'lent';
      }
    })('lent');

    const running = handler.execute(slow);
    await expect(handler.execute(new Step('autre'))).rejects.toThrow('Une commande est déjà en cours');
    release();
    expect((await running).success).toBe(true);
  });

  it('annule la dernière commande, et la remet en cas d’échec', async () => {
    const handler = new CommandHandler();
    expect(await handler.undo()).toMatchObject({ success: false, error: 'Aucune commande à annuler' });

    const step = new UndoableStep('a');
    await handler.execute(step);
    expect(await handler.undo()).toMatchObject({ success: true, commandName: 'Step' });
    expect(step.undone).toBe(1);

    step.undoError = new Error('verrou');
    await handler.execute(step);
    expect(await handler.undo()).toMatchObject({ success: false, error: 'verrou' });
    expect(handler.getHistorySize()).toBe(1);

    step.undoError = new Error('');
    expect(await handler.undo()).toMatchObject({ success: false, error: 'Failed to undo command' });
  });

  it('refuse d’annuler une commande qui ne sait plus le faire', async () => {
    const handler = new CommandHandler();
    const step = new UndoableStep('a');
    await handler.execute(step);
    vi.spyOn(step, 'canUndo').mockReturnValue(false);
    expect(await handler.undo()).toMatchObject({
      success: false,
      error: 'Cette commande ne peut pas être annulée',
    });
  });
});

describe('CreateBookingCommand', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('crée la réservation puis l’annule et rembourse le paiement', async () => {
    h.createBookingWithPayment.mockResolvedValue({
      success: true,
      booking: { id: 'b1' },
      paymentResult: { success: true, transactionId: 't1' },
    });
    const command = new CreateBookingCommand({ serviceId: 's1' } as never);
    expect(command.getName()).toBe('CreateBooking');
    expect(command.getData()).toEqual({ serviceId: 's1' });
    expect(command.canUndo()).toBe(true);

    await command.execute();
    await command.undo();
    expect(h.updateBookingStatus).toHaveBeenCalledWith('b1', 'CANCELLED');
    expect(h.refundTransaction).toHaveBeenCalledWith('t1', 'Booking cancelled');
  });

  it('annule sans rembourser quand le paiement n’a pas abouti, avec un _id Mongo', async () => {
    h.createBookingWithPayment.mockResolvedValue({
      booking: { _id: { toString: () => 'mongo-1' } },
      paymentResult: { success: false },
    });
    const command = new CreateBookingCommand({} as never);
    await command.execute();
    await command.undo();
    expect(h.updateBookingStatus).toHaveBeenCalledWith('mongo-1', 'CANCELLED');
    expect(h.refundTransaction).not.toHaveBeenCalled();
  });

  it('ne fait rien sans réservation et échoue sans identifiant', async () => {
    const never = new CreateBookingCommand({} as never);
    await never.undo();
    expect(h.updateBookingStatus).not.toHaveBeenCalled();

    h.createBookingWithPayment.mockResolvedValue({ booking: {} });
    const command = new CreateBookingCommand({} as never);
    await command.execute();
    await expect(command.undo()).rejects.toThrow('Booking ID not found');
  });
});

describe.each([
  ['CancelBookingCommand', () => new CancelBookingCommand('b1', 'doublon'), 'CANCELLED'],
  ['UpdateBookingStatusCommand', () => new UpdateBookingStatusCommand('b1', 'CONFIRMED'), 'CONFIRMED'],
] as const)('%s', (_name, make, target) => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.getBookingById.mockResolvedValue({ status: 'PENDING' });
    h.updateBookingStatus.mockResolvedValue(true);
  });

  it('change le statut puis restaure le précédent', async () => {
    const command = make();
    expect(await command.execute()).toBe(true);
    expect(h.updateBookingStatus).toHaveBeenLastCalledWith('b1', target);

    await command.undo();
    expect(h.updateBookingStatus).toHaveBeenLastCalledWith('b1', 'PENDING');
  });

  it('n’annule rien avant exécution', async () => {
    await make().undo();
    expect(h.updateBookingStatus).not.toHaveBeenCalled();
  });

  it('remonte l’échec de l’exécution et de l’annulation', async () => {
    h.getBookingById.mockRejectedValueOnce(new Error('introuvable'));
    await expect(make().execute()).rejects.toThrow('introuvable');

    const command = make();
    await command.execute();
    h.updateBookingStatus.mockRejectedValueOnce(new Error('verrou'));
    await expect(command.undo()).rejects.toThrow('verrou');
  });
});

describe('CancelBookingCommand sans motif', () => {
  it('n’enregistre pas de motif vide', () => {
    expect(new CancelBookingCommand('b1').getData()).toEqual({ bookingId: 'b1' });
  });
});
