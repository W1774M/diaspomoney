import { describe, expect, it, vi } from 'vitest';

import {
  applyJSPDFBranding,
  generateJSPDFFooter,
  generatePDFKitFooter,
  generatePDFKitHeader,
} from '@/lib/pdf/branding';

function kit() {
  const doc: Record<string, unknown> = {
    page: { width: 600, height: 800 },
    y: 90,
  };
  for (const name of ['rect', 'fill', 'fillColor', 'fontSize', 'font', 'text', 'strokeColor', 'moveTo', 'lineTo', 'stroke']) {
    doc[name] = vi.fn(() => doc);
  }
  return doc;
}

function jsPdf() {
  return {
    internal: { pageSize: { getWidth: () => 200, getHeight: () => 400 } },
    setFillColor: vi.fn(),
    rect: vi.fn(),
    setTextColor: vi.fn(),
    setFontSize: vi.fn(),
    setFont: vi.fn(),
    text: vi.fn(),
    setDrawColor: vi.fn(),
    line: vi.fn(),
  };
}

describe('marque des PDF', () => {
  it('dessine l’en-tête avec ou sans logo, et retombe sur le texte si le dessin échoue', () => {
    const plain = kit();
    expect(generatePDFKitHeader(plain)).toBe(110);
    expect(generatePDFKitHeader(plain, { includeLogo: false })).toBe(110);

    const logo = kit();
    expect(generatePDFKitHeader(logo, { includeLogo: true })).toBe(110);

    const broken = kit();
    vi.mocked(broken['text'] as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => {
        throw new Error('image');
      })
      .mockImplementation(() => broken);
    expect(generatePDFKitHeader(broken, { includeLogo: true })).toBe(110);
  });

  it('dessine le pied de page PDFKit et jsPDF', () => {
    const doc = kit();
    generatePDFKitFooter(doc, 1, 3);
    expect(doc['text']).toHaveBeenCalled();

    const pdf = jsPdf();
    expect(applyJSPDFBranding(pdf)).toBe(40);
    generateJSPDFFooter(pdf, 2);
    expect(pdf.text).toHaveBeenCalled();
    expect(pdf.line).toHaveBeenCalled();
  });
});
