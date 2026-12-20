/**
 * Dialogue d'annonce : stockage, liens, image, délai et fermeture.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/image', () => ({
  default: ({ alt, src }: { alt: string; src: string }) => <img alt={alt} src={src} />,
}));
vi.mock('next/link', () => ({
  default: ({
    children,
    href,
    onClick,
    className,
    ...rest
  }: {
    children: ReactNode;
    href: string;
    onClick?: () => void;
    className?: string;
  }) => (
    <a href={href} className={className} {...(onClick ? { onClick } : {})} {...rest}>
      {children}
    </a>
  ),
}));

import {
  AnnouncementContent,
  default as HomeAnnouncementDialog,
} from '@/components/features/home/HomeAnnouncementDialog';
import { OPEN_HOME_ANNOUNCEMENT_EVENT } from '@/components/features/home/HomeAnnouncementBannerButton';
import type { HomeAnnouncement } from '@/lib/home-content';

const STORAGE_KEY = 'diaspomoney.homeDialog.lastShownAt';
const VERSION_KEY = 'diaspomoney.homeDialog.version';
const NOW = new Date('2026-06-15T10:00:00.000Z');

function announcement(overrides?: {
  title?: string;
  message?: string;
  imageUrl?: string;
  imageAlt?: string;
  href?: string;
  ctaLabel?: string;
  frequencyHours?: number;
  version?: string;
}): HomeAnnouncement {
  return {
    id: 'a1',
    title: overrides?.title ?? 'Offre spéciale',
    message: overrides?.message ?? "Texte de l'annonce",
    imageUrl: overrides?.imageUrl ?? '/img/offre.jpg',
    imageAlt: overrides?.imageAlt ?? 'Visuel offre',
    href: overrides?.href ?? '/services',
    ctaLabel: overrides?.ctaLabel ?? "Voir l'offre",
    isActive: true,
    startsAt: null,
    endsAt: null,
    frequencyHours: overrides?.frequencyHours ?? 1,
    version: overrides?.version ?? 'a1:1',
  };
}

function dialog() {
  return document.querySelector('dialog');
}

describe('HomeAnnouncementDialog — branches restantes', () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it('varie lien externe ou interne, image, message et fermeture optionnelle', () => {
    const onClose = vi.fn();
    const external = render(
      <AnnouncementContent
        announcement={announcement({
          href: 'https://example.com/offre',
          message: 'Bonjour',
          ctaLabel: 'Continuer',
        })}
        onClose={onClose}
        titleId="preview-title"
      />,
    );

    expect(document.getElementById('preview-title')).toHaveTextContent('Offre spéciale');
    const imageLink = screen.getByRole('link', { name: 'Visuel offre - ouvrir le lien associé' });
    expect(imageLink).toHaveAttribute('href', 'https://example.com/offre');
    expect(imageLink).toHaveAttribute('target', '_blank');
    expect(imageLink).toHaveAttribute('rel', 'noopener noreferrer');
    const cta = screen.getByRole('link', { name: 'Continuer' });
    expect(cta).toHaveAttribute('target', '_blank');
    fireEvent.click(imageLink);
    fireEvent.click(cta);
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalledTimes(3);
    external.unmount();

    render(
      <AnnouncementContent
        announcement={announcement({
          href: '/services/sante',
          ctaLabel: '',
          message: 'Sans bouton',
        })}
      />,
    );
    const internal = screen.getByRole('link', { name: 'Visuel offre - ouvrir le lien associé' });
    expect(internal).toHaveAttribute('href', '/services/sante');
    expect(internal).not.toHaveAttribute('target');
    expect(screen.getByText('Sans bouton')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Fermer' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: "Voir l'offre" })).not.toBeInTheDocument();
    expect(document.getElementById('home-announcement-dialog-title')).toBeInTheDocument();
    fireEvent.click(internal);
  });

  it("affiche l'image seule, ou le texte sans image ni bouton", () => {
    const plain = render(
      <AnnouncementContent
        announcement={announcement({
          imageUrl: '/img/seule.jpg',
          href: '',
          ctaLabel: 'Ignoré',
          message: 'Image seule',
        })}
      />,
    );
    expect(screen.getByRole('img', { name: 'Visuel offre' })).toHaveAttribute('src', '/img/seule.jpg');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Image seule')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ignoré' })).not.toBeInTheDocument();
    plain.unmount();

    render(
      <AnnouncementContent
        announcement={announcement({
          imageUrl: '',
          href: 'https://example.com/cta',
          ctaLabel: 'Ouvrir',
          message: '',
        })}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByText("Texte de l'annonce")).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ouvrir' })).toHaveAttribute(
      'href',
      'https://example.com/cta',
    );
  });

  it('réouvre si la version change, si la date est vide ou illisible, et ignore une annonce absente', () => {
    window.localStorage.setItem(VERSION_KEY, 'a1:0');
    window.localStorage.setItem(STORAGE_KEY, String(NOW.getTime()));
    const mismatch = render(<HomeAnnouncementDialog announcement={announcement()} />);
    expect(dialog()).toHaveAttribute('open');
    mismatch.unmount();

    window.localStorage.clear();
    window.localStorage.setItem(VERSION_KEY, 'a1:1');
    const empty = render(<HomeAnnouncementDialog announcement={announcement()} />);
    expect(dialog()).toHaveAttribute('open');
    empty.unmount();

    window.localStorage.setItem(VERSION_KEY, 'a1:1');
    window.localStorage.setItem(STORAGE_KEY, 'pas-un-nombre');
    const invalid = render(<HomeAnnouncementDialog announcement={announcement()} />);
    expect(dialog()).toHaveAttribute('open');
    invalid.unmount();

    const add = vi.spyOn(window, 'addEventListener');
    render(<HomeAnnouncementDialog announcement={null} />);
    act(() => {
      window.dispatchEvent(new Event(OPEN_HOME_ANNOUNCEMENT_EVENT));
    });
    expect(dialog()).toBeNull();
    expect(add).not.toHaveBeenCalledWith(OPEN_HOME_ANNOUNCEMENT_EVENT, expect.any(Function));
    add.mockRestore();
  });

  it('retire l’écouteur quand l’annonce disparaît', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const view = render(<HomeAnnouncementDialog announcement={announcement()} />);
    view.rerender(<HomeAnnouncementDialog announcement={null} />);
    expect(dialog()).toBeNull();
    expect(remove).toHaveBeenCalledWith(OPEN_HOME_ANNOUNCEMENT_EVENT, expect.any(Function));
    act(() => {
      window.dispatchEvent(new Event(OPEN_HOME_ANNOUNCEMENT_EVENT));
    });
    expect(dialog()).toBeNull();
    remove.mockRestore();
  });

  it('ne rouvre pas une annonce à chaque visite déjà fermée, et mémorise la fermeture', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    render(<HomeAnnouncementDialog announcement={announcement({ frequencyHours: 0 })} />);
    expect(dialog()).toHaveAttribute('open');

    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(dialog()).not.toHaveAttribute('open');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(String(NOW.getTime()));
    expect(window.localStorage.getItem(VERSION_KEY)).toBe('a1:1');

    act(() => {
      vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    });
    expect(dialog()).not.toHaveAttribute('open');
  });

  it('ouvre après le délai, ou tout de suite via l’événement, puis enregistre la fermeture', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    window.localStorage.setItem(VERSION_KEY, 'a1:1');
    window.localStorage.setItem(STORAGE_KEY, String(NOW.getTime() - 1000));

    const waiting = render(
      <HomeAnnouncementDialog announcement={announcement({ frequencyHours: 2 })} />,
    );
    expect(dialog()).not.toHaveAttribute('open');
    act(() => {
      window.dispatchEvent(new Event(OPEN_HOME_ANNOUNCEMENT_EVENT));
    });
    expect(dialog()).toHaveAttribute('open');
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(dialog()).not.toHaveAttribute('open');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(String(NOW.getTime()));
    expect(window.localStorage.getItem(VERSION_KEY)).toBe('a1:1');
    waiting.unmount();

    window.localStorage.setItem(STORAGE_KEY, String(NOW.getTime() - 1000));
    render(<HomeAnnouncementDialog announcement={announcement({ frequencyHours: 2 })} />);
    expect(dialog()).not.toHaveAttribute('open');
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 60 * 1000);
    });
    expect(dialog()).toHaveAttribute('open');
  });

  it('annule le minuteur au démontage', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const clear = vi.spyOn(window, 'clearTimeout');
    window.localStorage.setItem(VERSION_KEY, 'a1:1');
    window.localStorage.setItem(STORAGE_KEY, String(NOW.getTime()));
    const view = render(
      <HomeAnnouncementDialog announcement={announcement({ frequencyHours: 2 })} />,
    );
    expect(dialog()).not.toHaveAttribute('open');
    view.unmount();
    expect(clear).toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 60 * 1000);
    });
    expect(dialog()).toBeNull();
    clear.mockRestore();
  });
});
