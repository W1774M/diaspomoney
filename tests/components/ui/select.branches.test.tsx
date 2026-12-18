/**
 * Branches de Select : placeholder, label/hint/erreur, aria.
 */
import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';

import { Select } from '@/components/ui/Select';

describe('Select — branches', () => {
  it('rend un select nu sans label ni erreur', () => {
    const ref = createRef<HTMLSelectElement>();
    render(
      <Select ref={ref} aria-label="Nu" defaultValue="a">
        <option value="a">A</option>
      </Select>,
    );
    expect(screen.getByLabelText('Nu')).toBeInTheDocument();
    expect(ref.current).toBeInstanceOf(HTMLSelectElement);
    expect(screen.queryByText('Choisir')).not.toBeInTheDocument();
  });

  it('ajoute un placeholder désactivé si required', () => {
    render(
      <Select label="Pays" placeholder="Choisir…" required defaultValue="">
        <option value="sn">Sénégal</option>
      </Select>,
    );
    const placeholder = screen.getByRole('option', { name: 'Choisir…' });
    expect(placeholder).toBeDisabled();
    expect(screen.getByText('*')).toBeInTheDocument();
  });

  it('ajoute un placeholder sélectionnable si non required', () => {
    render(
      <Select hint="Aide" placeholder="Optionnel" defaultValue="">
        <option value="x">X</option>
      </Select>,
    );
    expect(screen.getByText('Aide')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Optionnel' })).not.toBeDisabled();
  });

  it('relie erreur et aria-describedby externes', () => {
    render(
      <Select
        id="sel-1"
        label="Statut"
        error="Obligatoire"
        aria-describedby="extra"
        aria-invalid={false}
      >
        <option value="ok">OK</option>
      </Select>,
    );
    const select = screen.getByLabelText('Statut');
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(select.getAttribute('aria-describedby')).toContain('extra');
    expect(select.getAttribute('aria-describedby')).toContain('sel-1-error');
    expect(screen.getByText('Obligatoire')).toBeInTheDocument();
  });
});
