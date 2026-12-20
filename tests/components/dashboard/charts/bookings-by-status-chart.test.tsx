/**
 * Graphique réservations par statut : filtre des zéros et libellés.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const pie = vi.hoisted(() => ({
  label: null as null | ((props: { name?: string; percent?: number }) => string),
  cells: [] as Array<{ fill?: string }>,
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: ({
    data,
    label,
    children,
  }: {
    data: Array<{ name: string; value: number }>;
    label?: (props: { name?: string; percent?: number }) => string;
    children?: React.ReactNode;
  }) => {
    pie.label = label ?? null;
    return (
      <div data-testid="pie">
        {data.map(item => (
          <span key={item.name}>
            {item.name}:{item.value}
          </span>
        ))}
        {children}
      </div>
    );
  },
  Cell: (props: { fill?: string }) => {
    pie.cells.push(props);
    return <span data-fill={props.fill} />;
  },
  Tooltip: () => null,
  Legend: () => null,
}));

import BookingsByStatusChart from '@/components/dashboard/charts/BookingsByStatusChart';

describe('BookingsByStatusChart', () => {
  it('filtre les valeurs nulles et exécute le label avec ou sans pourcentage', () => {
    pie.label = null;
    pie.cells = [];
    render(
      <BookingsByStatusChart
        data={{ completed: 4, pending: 0, cancelled: 1, others: 2 }}
      />,
    );
    expect(screen.getByText('Répartition des réservations par statut')).toBeInTheDocument();
    expect(screen.getByText('Terminées:4')).toBeInTheDocument();
    expect(screen.getByText('Annulées:1')).toBeInTheDocument();
    expect(screen.getByText('Autres:2')).toBeInTheDocument();
    expect(screen.queryByText(/En attente/)).not.toBeInTheDocument();
    expect(pie.cells.length).toBe(3);
    const label = pie.label as unknown as (props: { name?: string; percent?: number }) => string;
    expect(label({ name: 'Terminées', percent: 0.5 })).toBe('Terminées: 50%');
    expect(label({ name: 'Autres' })).toBe('Autres: 0%');
  });

  it('accepte un jeu entièrement positif', () => {
    pie.cells = [];
    render(
      <BookingsByStatusChart
        data={{ completed: 1, pending: 1, cancelled: 1, others: 1 }}
      />,
    );
    expect(pie.cells).toHaveLength(4);
    expect(pie.cells.every(cell => typeof cell.fill === 'string')).toBe(true);
  });
});
