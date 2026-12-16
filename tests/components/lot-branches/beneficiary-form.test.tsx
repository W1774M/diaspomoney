/**
 * Formulaire bénéficiaire : création, édition et champs optionnels.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-international-phone', () => ({
  PhoneInput: ({
    value,
    onChange,
  }: {
    value?: string;
    onChange?: (value: string) => void;
  }) => (
    <input
      aria-label="Téléphone"
      value={value || ''}
      onChange={(event) => onChange?.(event.target.value)}
    />
  ),
}));

import BeneficiaryForm from '@/components/beneficiaries/BeneficiaryForm';

const base = {
  'Prénom *': 'Awa',
  'Nom *': 'Diop',
  'Adresse *': '1 rue',
  'Ville *': 'Dakar',
  'Pays *': 'Sénégal',
};

function fill(values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}

function submit() {
  fireEvent.submit(screen.getByRole('button', { name: /Ajouter|Modifier|Ajout|Modification/ }).closest('form')!);
}

describe('Formulaire bénéficiaire', () => {
  it('crée un bénéficiaire avec les champs optionnels et chaque relation', () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    render(<BeneficiaryForm onSubmit={onSubmit} onCancel={onCancel} isSubmitting={false} />);

    expect(screen.getByRole('heading', { name: 'Ajouter un bénéficiaire' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeEnabled();
    fill({ ...base, Email: 'awa@ex.fr', 'Code postal': '11000' });
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '+221770000000' } });
    fireEvent.change(screen.getByLabelText('Relation *'), { target: { value: 'Enfant' } });
    submit();

    expect(onSubmit).toHaveBeenCalledWith({
      firstName: 'Awa',
      lastName: 'Diop',
      relationship: 'CHILD',
      email: 'awa@ex.fr',
      phone: '+221770000000',
      location: { address: '1 rue', city: 'Dakar', country: 'Sénégal', postalCode: '11000' },
    });

    const relations: Array<[string, string]> = [
      ['Époux/Épouse', 'SPOUSE'],
      ['Parent', 'PARENT'],
      ['Frère/Sœur', 'SIBLING'],
      ['Ami(e)', 'FRIEND'],
      ['Autre', 'OTHER'],
      ['Inconnue', 'OTHER'],
    ];
    for (const [label, code] of relations) {
      onSubmit.mockClear();
      fireEvent.change(screen.getByLabelText('Relation *'), { target: { value: label } });
      submit();
      expect(onSubmit.mock.calls[0]?.[0].relationship).toBe(code);
    }

    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('omet les champs vides et préremplit une modification', () => {
    const onSubmit = vi.fn();
    const view = render(
      <BeneficiaryForm onSubmit={onSubmit} onCancel={vi.fn()} isSubmitting={false} />,
    );
    fill(base);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: '   ' } });
    fireEvent.change(screen.getByLabelText('Code postal'), { target: { value: '   ' } });
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '   ' } });
    fireEvent.change(screen.getByLabelText('Relation *'), { target: { value: 'Parent' } });
    submit();
    expect(onSubmit.mock.calls[0]?.[0]).toEqual({
      firstName: 'Awa',
      lastName: 'Diop',
      relationship: 'PARENT',
      location: { address: '1 rue', city: 'Dakar', country: 'Sénégal' },
    });

    view.unmount();
    const beneficiary = {
      _id: 'b1',
      firstName: 'Moussa',
      lastName: 'Fall',
      email: 'm@ex.fr',
      phone: '+33601020304',
      relationship: 'SPOUSE',
      location: { address: '2 av', city: 'Lyon', country: 'France', postalCode: '69000' },
    };
    const edit = render(
      <BeneficiaryForm
        beneficiary={beneficiary as never}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
        isSubmitting={false}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Modifier le bénéficiaire' })).toBeInTheDocument();
    expect(screen.getByLabelText('Prénom *')).toHaveValue('Moussa');
    expect(screen.getByLabelText('Téléphone')).toHaveValue('+33601020304');
    expect(screen.getByRole('button', { name: 'Modifier' })).toBeInTheDocument();

    edit.rerender(
      <BeneficiaryForm
        beneficiary={beneficiary as never}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
        isSubmitting
      />,
    );
    expect(screen.getByRole('button', { name: 'Modification...' })).toBeDisabled();

    edit.rerender(<BeneficiaryForm onSubmit={onSubmit} onCancel={vi.fn()} isSubmitting />);
    expect(screen.getByRole('button', { name: 'Ajout...' })).toBeDisabled();
  });
});
