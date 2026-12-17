/**
 * Éditeur de planning : fuseau vide, début à minuit, copie vers le jour source.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ScheduleEditor } from '@/components/availabilities/ScheduleEditor';
import type { ProviderSchedule } from '@/lib/types/schedule.types';

const schedule: ProviderSchedule = {
  id: 's1',
  host: 'p1',
  name: 'Semaine',
  timeZone: '',
  isDefault: false,
  rules: [{ days: [1], start: '24:00', end: '24:00' }],
  overrides: [],
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

describe('ScheduleEditor — branches restantes', () => {
  it('garde un fuseau vide et affiche 23:59 pour un début à minuit', () => {
    render(<ScheduleEditor schedule={schedule} onSave={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText('Lundi début 1')).toHaveValue('23:59');
    expect(screen.getByLabelText('Lundi fin 1')).toHaveValue('23:59');
    expect(screen.getByRole('option', { name: 'Africa/Abidjan' })).toBeInTheDocument();
  });
});
