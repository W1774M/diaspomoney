/**
 * Graphique utilisateurs par rôle : filtre des zéros et libellés.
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

import UsersByRoleChart from '@/components/dashboard/charts/UsersByRoleChart';

describe('UsersByRoleChart', () => {
  it('filtre les valeurs nulles et exécute le label avec ou sans pourcentage', () => {
    pie.label = null;
    pie.cells = [];
    render(
      <UsersByRoleChart data={{ customers: 10, providers: 0, admins: 2, others: 1 }} />,
    );
    expect(screen.getByText('Répartition des utilisateurs par rôle')).toBeInTheDocument();
    expect(screen.getByText('Clients:10')).toBeInTheDocument();
    expect(screen.getByText('Administrateurs:2')).toBeInTheDocument();
    expect(screen.getByText('Autres:1')).toBeInTheDocument();
    expect(screen.queryByText(/Prestataires/)).not.toBeInTheDocument();
    const label = pie.label as unknown as (props: { name?: string; percent?: number }) => string;
    expect(label({ name: 'Clients', percent: 0.25 })).toBe('Clients: 0%');
    expect(label({ name: 'Autres', percent: 0 })).toBe('Autres: 0%');
  });

  it('accepte un jeu entièrement positif', () => {
    pie.cells = [];
    render(
      <UsersByRoleChart data={{ customers: 1, providers: 1, admins: 1, others: 1 }} />,
    );
    expect(pie.cells).toHaveLength(4);
    expect(pie.cells.every(cell => typeof cell.fill === 'string')).toBe(true);
  });
});
