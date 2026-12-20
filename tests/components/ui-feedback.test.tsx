/**
 * Notifications (zone d'annonce, durée, fermeture), boîte de confirmation,
 * indicateur de force du mot de passe et modale de téléchargement du résumé.
 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import DownloadSummaryModal from '@/components/bookings/DownloadSummaryModal';
import { ConfirmProvider, useConfirm } from '@/components/ui/ConfirmProvider';
import NotificationContainer, { useNotificationManager } from '@/components/ui/Notification';
import { PasswordStrengthIndicator } from '@/components/ui/PasswordStrengthIndicator';
import { useSimpleStore } from '@/store/simple-store';

const notifications = () => useSimpleStore.getState().notifications as Array<{ id: string; type: string; message: string; duration?: number }>;

describe('Notifications', () => {
  beforeEach(() => {
    useSimpleStore.setState({ notifications: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (document as Document & { ariaNotify?: unknown }).ariaNotify;
  });

  it('useNotificationManager ajoute chaque type avec sa durée par défaut ou choisie', () => {
    const { result } = renderHook(() => useNotificationManager());
    act(() => {
      result.current.addSuccess('Enregistré');
      result.current.addError('Échec');
      result.current.addWarning('Attention');
      result.current.addInfo('Info', 1000);
    });
    expect(notifications().map(({ type, message, duration }) => ({ type, message, duration }))).toEqual([
      { type: 'success', message: 'Enregistré', duration: 5000 },
      { type: 'error', message: 'Échec', duration: 8000 },
      { type: 'warning', message: 'Attention', duration: 6000 },
      { type: 'info', message: 'Info', duration: 1000 },
    ]);
  });

  it('affiche les toasts, les annonce dans les régions live et ferme au clic', () => {
    render(<NotificationContainer />);
    const { result } = renderHook(() => useNotificationManager());
    act(() => {
      result.current.addSuccess('Profil mis à jour');
      result.current.addError('Paiement refusé');
    });

    const region = screen.getByRole('region', { name: 'Notifications' });
    expect(region).toHaveTextContent('Succès : Profil mis à jour');
    expect(region).toHaveTextContent('Erreur : Paiement refusé');
    expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent('Succès : Profil mis à jour');
    expect(document.querySelector('[aria-live="assertive"]')).toHaveTextContent('Erreur : Paiement refusé');

    fireEvent.click(screen.getAllByRole('button', { name: 'Fermer la notification' })[0]!);
    expect(notifications().map((n) => n.message)).toEqual(['Paiement refusé']);
  });

  it('traite un type inconnu comme une information et utilise ariaNotify s’il existe', () => {
    const ariaNotify = vi.fn();
    (document as Document & { ariaNotify?: unknown }).ariaNotify = ariaNotify;
    useSimpleStore.setState({
      notifications: [
        { id: 'n1', type: 'autre', message: 'Bienvenue' },
        { id: 'n2', type: 'error', message: 'Erreur réseau' },
      ] as never,
    });
    render(<NotificationContainer />);
    expect(screen.getByText('Information :')).toBeInTheDocument();
    expect(ariaNotify).toHaveBeenCalledWith('Information : Bienvenue', { priority: 'normal' });
    expect(ariaNotify).toHaveBeenCalledWith('Erreur : Erreur réseau', { priority: 'high' });
    expect(document.querySelector('[aria-live="assertive"]')).toBeEmptyDOMElement();
  });

  it('retire un toast après sa durée, sauf survol, et garde les erreurs', () => {
    vi.useFakeTimers();
    useSimpleStore.setState({
      notifications: [
        { id: 'ok', type: 'success', message: 'OK', duration: 1000 },
        { id: 'ko', type: 'error', message: 'KO', duration: 1000 },
        { id: 'def', type: 'info', message: 'Défaut' },
      ] as never,
    });
    render(<NotificationContainer />);
    const okToast = screen.getByText('OK').closest('li')!;

    fireEvent.pointerEnter(okToast);
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByText('OK')).toBeInTheDocument();

    fireEvent.pointerLeave(okToast);
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByText('OK')).not.toBeInTheDocument();

    const infoToast = screen.getByText('Défaut').closest('li')!;
    fireEvent.focus(infoToast);
    act(() => vi.advanceTimersByTime(7000));
    expect(screen.getByText('Défaut')).toBeInTheDocument();
    fireEvent.blur(infoToast, { relatedTarget: document.body });
    act(() => vi.advanceTimersByTime(6000));
    expect(screen.queryByText('Défaut')).not.toBeInTheDocument();

    expect(screen.getByText('KO')).toBeInTheDocument();
  });

  it('déplace le focus vers le toast suivant, puis vers le contenu, à la fermeture', async () => {
    const main = document.createElement('main');
    main.id = 'contenu';
    main.tabIndex = -1;
    document.body.appendChild(main);
    useSimpleStore.setState({
      notifications: [
        { id: 'a', type: 'error', message: 'Premier' },
        { id: 'b', type: 'error', message: 'Second' },
      ] as never,
    });
    render(<NotificationContainer />);

    const [first] = screen.getAllByRole('button', { name: 'Fermer la notification' });
    first!.focus();
    fireEvent.click(first!);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fermer la notification' })));

    fireEvent.click(document.activeElement as HTMLElement);
    await waitFor(() => expect(document.activeElement).toBe(main));
    main.remove();
  });
});

describe('ConfirmProvider', () => {
  function Asker({ options, onResult }: { options: Parameters<ReturnType<typeof useConfirm>>[0]; onResult: (v: boolean) => void }) {
    const confirm = useConfirm();
    return (
      <button type="button" onClick={async () => onResult(await confirm(options))}>
        Demander
      </button>
    );
  }

  it('résout vrai à la confirmation avec les libellés par défaut', async () => {
    const onResult = vi.fn();
    render(
      <ConfirmProvider>
        <Asker options="Envoyer le devis ?" onResult={onResult} />
      </ConfirmProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Demander' }));
    expect(screen.getByRole('heading', { name: 'Confirmer' })).toBeInTheDocument();
    expect(screen.getByText('Envoyer le devis ?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
    expect(screen.queryByText('Envoyer le devis ?')).not.toBeInTheDocument();
  });

  it('variante danger : libellés de suppression, Annuler résout faux', async () => {
    const onResult = vi.fn();
    render(
      <ConfirmProvider>
        <Asker options={{ message: 'Supprimer ce bénéficiaire ?', variant: 'danger' }} onResult={onResult} />
      </ConfirmProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Demander' }));
    expect(screen.getByRole('heading', { name: 'Confirmer la suppression' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
  });

  it('libellés personnalisés, et une nouvelle demande annule la précédente', async () => {
    const results: boolean[] = [];
    render(
      <ConfirmProvider>
        <Asker options={{ title: 'Archiver', message: 'Archiver ?', confirmText: 'Oui', cancelText: 'Non' }} onResult={(v) => results.push(v)} />
      </ConfirmProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Demander' }));
    fireEvent.click(screen.getByRole('button', { name: 'Demander' }));
    await waitFor(() => expect(results).toEqual([false]));
    expect(screen.getByRole('heading', { name: 'Archiver' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Oui' }));
    await waitFor(() => expect(results).toEqual([false, true]));
  });

  it('hors provider, se rabat sur window.confirm', async () => {
    const nativeConfirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { result } = renderHook(() => useConfirm());
    await expect(result.current({ message: 'Continuer ?' })).resolves.toBe(true);
    await expect(result.current('Encore ?')).resolves.toBe(true);
    expect(nativeConfirm).toHaveBeenNthCalledWith(1, 'Continuer ?');
    expect(nativeConfirm).toHaveBeenNthCalledWith(2, 'Encore ?');
    nativeConfirm.mockRestore();
  });
});

describe('PasswordStrengthIndicator', () => {
  it.each([
    ['', 'Très faible', 0],
    ['a', 'Très faible', 20],
    ['aB', 'Faible', 40],
    ['aB1', 'Moyen', 60],
    ['aB1!', 'Fort', 80],
    ['aB1!aaaa', 'Très fort', 100],
  ])('« %s » : %s (%i %)', (password, label, percent) => {
    render(<PasswordStrengthIndicator password={password} />);
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String(percent));
  });

  it('liste les exigences remplies et non remplies', () => {
    const { rerender } = render(<PasswordStrengthIndicator password="" />);
    expect(screen.queryByText(/Exigences/)).not.toBeInTheDocument();

    rerender(<PasswordStrengthIndicator password="abc1" className="mt-2" />);
    expect(screen.getByText('Exigences (2/5)')).toBeInTheDocument();
    expect(screen.getByText('Au moins une minuscule')).toHaveClass('line-through');
    expect(screen.getByText('Au moins 8 caractères')).not.toHaveClass('line-through');
  });

  it('bascule l’affichage du mot de passe', () => {
    const onToggle = vi.fn();
    const { rerender } = render(<PasswordStrengthIndicator password="x" onTogglePassword={onToggle} />);
    fireEvent.click(screen.getByRole('button', { name: 'Afficher le mot de passe' }));
    expect(onToggle).toHaveBeenCalledTimes(1);
    rerender(<PasswordStrengthIndicator password="x" onTogglePassword={onToggle} showPassword />);
    expect(screen.getByRole('button', { name: 'Masquer le mot de passe' })).toBeInTheDocument();
  });
});

describe('DownloadSummaryModal', () => {
  const ALL = [
    'clientInfo',
    'beneficiaryInfo',
    'serviceDetails',
    'paymentInfo',
    'appointmentInfo',
    'additionalOptions',
    'progressHistory',
    'providerInfo',
  ];

  it('n’affiche rien fermée', () => {
    const { container } = render(<DownloadSummaryModal isOpen={false} onClose={vi.fn()} onDownload={vi.fn()} downloading={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('télécharge les éléments cochés et se désactive si tout est décoché', async () => {
    const onDownload = vi.fn().mockResolvedValue(undefined);
    render(<DownloadSummaryModal isOpen onClose={vi.fn()} onDownload={onDownload} downloading={false} />);

    fireEvent.click(screen.getByRole('button', { name: 'Télécharger' }));
    await waitFor(() => expect(onDownload).toHaveBeenLastCalledWith(ALL));

    fireEvent.click(screen.getByLabelText('Informations client'));
    fireEvent.click(screen.getByLabelText('Informations prestataire'));
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger' }));
    await waitFor(() => expect(onDownload).toHaveBeenLastCalledWith(ALL.slice(1, -1)));

    for (const label of [
      'Informations bénéficiaire',
      'Détails du service',
      'Informations de paiement',
      'Informations de rendez-vous',
      'Options supplémentaires',
      'Historique de progression',
    ]) {
      fireEvent.click(screen.getByLabelText(label));
    }
    expect(screen.getByRole('button', { name: 'Télécharger' })).toBeDisabled();
  });

  it('ferme par Annuler, la croix ou le fond, sauf pendant la génération', () => {
    const onClose = vi.fn();
    const { container, rerender } = render(<DownloadSummaryModal isOpen onClose={onClose} onDownload={vi.fn()} downloading={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    fireEvent.click(container.firstChild as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(3);

    rerender(<DownloadSummaryModal isOpen onClose={onClose} onDownload={vi.fn()} downloading />);
    expect(screen.getByText('Génération...')).toBeInTheDocument();
    expect(screen.getByLabelText('Informations client')).toBeDisabled();
    fireEvent.click(container.firstChild as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
