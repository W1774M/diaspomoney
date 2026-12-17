/**
 * Modale native : showModal/close, fond, et repli pointeur hors de la boîte.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  if (typeof HTMLDialogElement === 'undefined') return;
  const proto = HTMLDialogElement.prototype;
  Reflect.deleteProperty(proto, 'closedBy');
  proto.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  proto.close = function close() {
    this.removeAttribute('open');
  };
});

import { NativeModal } from '@/components/ui/NativeModal';

function box(dialog: HTMLElement) {
  dialog.getBoundingClientRect = () =>
    ({
      left: 10,
      right: 110,
      top: 20,
      bottom: 120,
      width: 100,
      height: 100,
      x: 10,
      y: 20,
      toJSON: () => ({}),
    }) as DOMRect;
}

describe('NativeModal — branches restantes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('ouvre avec showModal, ferme avec close, et ignore la fermeture si déjà fermée', () => {
    const onClose = vi.fn();
    const view = render(
      <NativeModal open labelledBy="titre-modale" onClose={onClose} className="extra">
        <h2 id="titre-modale">Titre</h2>
      </NativeModal>,
    );

    const dialog = document.querySelector('dialog') as HTMLDialogElement;
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAttribute('closedby', 'any');
    expect(screen.getByText('Titre')).toBeInTheDocument();

    fireEvent(dialog, new Event('close'));
    expect(onClose).toHaveBeenCalledTimes(1);

    view.rerender(
      <NativeModal open={false} labelledBy="titre-modale" onClose={onClose} lightDismiss={false}>
        <h2 id="titre-modale">Titre</h2>
      </NativeModal>,
    );
    expect(dialog).not.toHaveAttribute('open');
    expect(dialog).toHaveAttribute('closedby', 'closerequest');
    expect(screen.queryByText('Titre')).not.toBeInTheDocument();

    fireEvent(dialog, new Event('close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ferme au relâchement hors de la boîte et ignore les autres gestes', () => {
    const onClose = vi.fn();
    const close = vi.spyOn(HTMLDialogElement.prototype, 'close');
    render(
      <NativeModal open labelledBy="titre-modale" onClose={onClose}>
        <h2 id="titre-modale">Titre</h2>
      </NativeModal>,
    );
    const dialog = document.querySelector('dialog') as HTMLDialogElement;
    box(dialog);

    fireEvent.pointerDown(dialog, { clientX: 0, clientY: 50 });
    fireEvent.pointerUp(dialog, { clientX: 200, clientY: 50 });
    fireEvent.pointerDown(dialog, { clientX: 50, clientY: 0 });
    fireEvent.pointerUp(dialog, { clientX: 50, clientY: 200 });
    expect(close).toHaveBeenCalledTimes(2);

    close.mockClear();
    fireEvent.pointerDown(dialog, { clientX: 40, clientY: 40 });
    fireEvent.pointerUp(dialog, { clientX: 40, clientY: 40 });
    expect(close).not.toHaveBeenCalled();

    fireEvent.pointerDown(dialog, { clientX: 0, clientY: 40 });
    fireEvent.pointerUp(dialog, { clientX: 0, clientY: 40 });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('n’arme pas le repli quand le clic sur le fond est désactivé', () => {
    const close = vi.spyOn(HTMLDialogElement.prototype, 'close');
    render(
      <NativeModal open labelledBy="titre-modale" onClose={vi.fn()} lightDismiss={false}>
        <h2 id="titre-modale">Titre</h2>
      </NativeModal>,
    );
    const dialog = document.querySelector('dialog') as HTMLDialogElement;
    box(dialog);
    fireEvent.pointerDown(dialog, { clientX: 0, clientY: 0 });
    fireEvent.pointerUp(dialog, { clientX: 0, clientY: 0 });
    expect(close).not.toHaveBeenCalled();
  });
});
