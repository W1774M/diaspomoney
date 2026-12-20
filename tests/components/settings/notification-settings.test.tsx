/**
 * Notifications : langue, fuseau, bascules globales, emails par type, tout activer / tout désactiver.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import NotificationSettings from '@/components/settings/NotificationSettings';

const base = {
  language: 'fr',
  timezone: 'Europe/Paris',
  notifications: true,
  emailNotifications: true,
  smsNotifications: false,
  notificationEmailByType: {} as Record<string, boolean>,
};

describe('NotificationSettings', () => {
  it('met à jour langue, fuseau et bascules globales puis sauvegarde', () => {
    const setData = vi.fn();
    const onSave = vi.fn();
    render(<NotificationSettings data={base} setData={setData} onSave={onSave} saving={false} />);

    fireEvent.change(screen.getByLabelText(/^Langue/), { target: { value: 'en' } });
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ language: 'en' }));

    fireEvent.change(screen.getByLabelText(/Fuseau horaire/), { target: { value: 'Europe/London' } });
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ timezone: 'Europe/London' }));

    fireEvent.click(screen.getByTitle('Notifications générales'));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ notifications: false }));

    fireEvent.click(screen.getByTitle('Notifications par email'));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ emailNotifications: false }));

    fireEvent.click(screen.getByRole('button', { name: /Sauvegarder/ }));
    expect(onSave).toHaveBeenCalled();
  });

  it('laisse les emails transactionnels forcés désactivés et bascule un type optionnel', () => {
    const setData = vi.fn();
    render(<NotificationSettings data={base} setData={setData} onSave={vi.fn()} saving={false} />);

    const paymentRow = screen.getByText('PAYMENT_SUCCESS').closest('div.flex') as HTMLElement;
    const payment = paymentRow.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(payment).toBeDisabled();
    expect(payment).toBeChecked();

    const welcomeRow = screen.getByText('WELCOME_EMAIL').closest('div.flex') as HTMLElement;
    const welcome = welcomeRow.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(welcome).not.toBeDisabled();
    fireEvent.click(welcome);
    expect(setData).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationEmailByType: expect.objectContaining({ WELCOME_EMAIL: false }),
      }),
    );
  });

  it('active ou désactive tous les types optionnels', () => {
    const setData = vi.fn();
    render(
      <NotificationSettings
        data={{ ...base, notificationEmailByType: { WELCOME_EMAIL: true } }}
        setData={setData}
        onSave={vi.fn()}
        saving={false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Tout activer/ }));
    expect(setData).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationEmailByType: expect.objectContaining({
          WELCOME_EMAIL: true,
          APPOINTMENT_REMINDER: true,
        }),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: /Tout désactiver/ }));
    expect(setData).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationEmailByType: expect.objectContaining({
          WELCOME_EMAIL: false,
          APPOINTMENT_REMINDER: false,
        }),
      }),
    );
  });
});
