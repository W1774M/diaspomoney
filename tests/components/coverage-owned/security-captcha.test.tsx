/**
 * Captcha arithmétique : succès, échecs successifs et nouveau problème.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SecurityCaptcha } from '@/components/ui/SecurityCaptcha';

function reponseAttendue() {
  const question = screen.getByText(/Quel est le résultat/).textContent ?? '';
  const correspondance = question.match(/(\d+)\s+([+×-])\s+(\d+)/);
  if (!correspondance) throw new Error(question);
  const gauche = Number(correspondance[1]);
  const droite = Number(correspondance[3]);
  if (correspondance[2] === '+') return gauche + droite;
  if (correspondance[2] === '×') return gauche * droite;
  return gauche - droite;
}

describe('SecurityCaptcha', () => {
  it('valide la bonne réponse puis appelle le succès', async () => {
    const onSuccess = vi.fn();
    const onFail = vi.fn();
    render(<SecurityCaptcha onSuccess={onSuccess} onFail={onFail} className="zone-captcha" />);

    expect(screen.getByText('Vérification de sécurité')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vérifier' })).toBeDisabled();

    const attendu = reponseAttendue();
    fireEvent.click(screen.getByRole('button', { name: String(attendu) }));
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
    expect(onFail).not.toHaveBeenCalled();
    expect(document.querySelector('.zone-captcha')).toBeTruthy();
  });

  it('compte les mauvaises réponses, régénère le problème puis échoue au plafond', async () => {
    const onSuccess = vi.fn();
    const onFail = vi.fn();
    render(<SecurityCaptcha onSuccess={onSuccess} onFail={onFail} maxAttempts={2} />);

    const choisirFaux = () => {
      const attendu = String(reponseAttendue());
      const bouton = screen
        .getAllByRole('button')
        .find(element => element.textContent !== attendu && element.textContent !== 'Vérifier' && element.textContent !== 'Nouveau problème');
      if (!bouton) throw new Error('aucune mauvaise réponse');
      fireEvent.click(bouton);
      fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }));
    };

    choisirFaux();
    expect(await screen.findByText('Réponse incorrecte. Veuillez réessayer.')).toBeInTheDocument();
    expect(screen.getByText('Tentatives restantes : 1')).toBeInTheDocument();
    expect(onFail).not.toHaveBeenCalled();

    choisirFaux();
    await waitFor(() => expect(onFail).toHaveBeenCalledOnce(), { timeout: 2500 });
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('efface l erreur quand on demande un nouveau problème', async () => {
    render(<SecurityCaptcha onSuccess={vi.fn()} onFail={vi.fn()} />);
    const attendu = String(reponseAttendue());
    const bouton = screen
      .getAllByRole('button')
      .find(element => element.textContent !== attendu && !['Vérifier', 'Nouveau problème'].includes(element.textContent ?? ''));
    fireEvent.click(bouton!);
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }));
    expect(await screen.findByText(/Réponse incorrecte/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Nouveau problème' }));
    expect(screen.queryByText(/Réponse incorrecte/)).not.toBeInTheDocument();
    expect(screen.getByText(/Quel est le résultat/)).toBeInTheDocument();
  });
});
