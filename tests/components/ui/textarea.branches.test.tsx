/**
 * Branches de Textarea : nu, label/hint/erreur, aria.
 */
import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';

import { Textarea } from '@/components/ui/Textarea';

describe('Textarea — branches', () => {
  it('rend une zone nue sans enveloppe', () => {
    const ref = createRef<HTMLTextAreaElement>();
    render(<Textarea ref={ref} aria-label="Notes" defaultValue="bonjour" />);
    expect(screen.getByLabelText('Notes')).toHaveValue('bonjour');
    expect(ref.current).toBeInstanceOf(HTMLTextAreaElement);
  });

  it('affiche label, hint et erreur reliés', () => {
    render(
      <Textarea
        id="ta-1"
        label="Commentaire"
        hint="Max 200"
        error="Trop court"
        required
        aria-describedby="extra"
      />,
    );
    const field = screen.getByLabelText(/Commentaire/);
    expect(screen.getByText('*')).toBeInTheDocument();
    expect(screen.getByText('Max 200')).toBeInTheDocument();
    expect(screen.getByText('Trop court')).toBeInTheDocument();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field.getAttribute('aria-describedby')).toContain('extra');
    expect(field.getAttribute('aria-describedby')).toContain('ta-1-hint');
    expect(field.getAttribute('aria-describedby')).toContain('ta-1-error');
  });

  it('conserve aria-invalid fourni sans erreur', () => {
    render(<Textarea label="Bio" aria-invalid={true} />);
    expect(screen.getByLabelText('Bio')).toHaveAttribute('aria-invalid', 'true');
  });
});
