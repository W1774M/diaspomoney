/**
 * Saisie téléphonique : indicatif, numéro et erreur.
 */
import { createRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PhoneInput } from '@/components/ui/PhoneInput';

describe('Saisie de téléphone', () => {
  it('affiche le libellé, l’erreur et un numéro déjà préfixé', () => {
    const onChange = vi.fn();
    const ref = createRef<HTMLInputElement>();
    const { rerender } = render(
      <PhoneInput ref={ref} label="Mobile" error="Numéro invalide" value="+221 77 00 00" onChange={onChange} />,
    );
    expect(screen.getByText('Mobile')).toBeInTheDocument();
    expect(screen.getByText('Numéro invalide')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('77 00 00');
    expect(screen.getByRole('textbox')).toHaveClass('border-error');
    expect(ref.current).toBeInstanceOf(HTMLInputElement);

    rerender(<PhoneInput value="0612345678" onChange={onChange} disabled />);
    expect(screen.queryByText('Mobile')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('0612345678');
    expect(screen.getByRole('textbox')).toBeDisabled();
  });

  it('change d’indicatif, saisit le numéro et se ferme au clic extérieur', () => {
    const onChange = vi.fn();
    render(<PhoneInput value="" onChange={onChange} className="champ" />);
    const toggle = screen.getByRole('button', { name: /\+33/ });
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: /Allemagne/ })).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('textbox'));
    expect(screen.getByRole('button', { name: /Allemagne/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Allemagne/ }));
    expect(onChange).toHaveBeenCalledWith('+49 ');
    expect(screen.queryByRole('button', { name: /Allemagne/ })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '151234' } });
    expect(onChange).toHaveBeenCalledWith('+49 151234');
    expect(screen.getByRole('textbox')).toHaveClass('champ');

    fireEvent.click(screen.getByRole('button', { name: /\+49/ }));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('button', { name: /France/ })).not.toBeInTheDocument();

    fireEvent.mouseDown(document.body);
    render(<PhoneInput />);
    fireEvent.click(screen.getAllByRole('button', { name: /\+33/ })[0]!);
    fireEvent.click(screen.getAllByRole('button', { name: /Sénégal/ })[0]!);
  });
});
