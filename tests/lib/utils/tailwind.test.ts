import { describe, expect, it } from 'vitest';

import { createButton, createCard, createInput, createNotification } from '@/lib/utils/tailwind';

describe('classes d’interface', () => {
  it('assemble un bouton, avec un statut qui remplace la variante', () => {
    expect(createButton({ className: 'extra' })).toContain('extra');
    expect(createButton({ status: 'error' })).toContain('bg-error-500');
  });

  it('assemble une carte, un champ et une notification', () => {
    expect(createCard({ variant: 'elevated', className: 'carte' })).toContain('shadow-lg');
    expect(createCard({ variant: 'outlined' })).toContain('border-2');
    expect(createInput({ size: 'sm', status: 'success', className: 'champ' })).toContain('border-success-500');
    expect(createInput({})).toContain('text-base');
    expect(createNotification({ type: 'warning', className: 'note' })).toContain('bg-warning-50');
  });
});
