/**
 * Formulaire de demande de renseignements éducation : saisie de tous les champs,
 * activation de l'envoi, appel API, réinitialisation, erreurs et fiche école.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { notify } = vi.hoisted(() => ({
  notify: { addSuccess: vi.fn(), addError: vi.fn() },
}));

vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Téléphone" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import EducationInquiryForm from '@/components/education/EducationInquiryForm';

type School = NonNullable<ComponentProps<typeof EducationInquiryForm>['school']>;

const fetchMock = vi.mocked(global.fetch);

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const SCHOOL: School = {
  id: 'school-1',
  name: 'Institut Supérieur de Dakar',
  type: 'UNIVERSITY',
  level: 'HIGHER',
  rating: 4.2,
  reviewCount: 57,
  contact: { phone: '+221 33 800 00 00', email: 'admissions@isd.sn', website: 'https://isd.example.sn' },
  programs: [
    { name: 'Licence en Informatique', level: 'BACHELOR', duration: 36 },
    { name: 'Master en Gestion', level: 'MASTER', duration: 24 },
    { name: 'Formation Technique', level: 'CERTIFICATE', duration: 12 },
    { name: 'Licence en Droit', level: 'BACHELOR', duration: 36 },
    { name: 'Master Finance', level: 'MASTER', duration: 24 },
  ],
};

const field = (label: RegExp) =>
  screen.getByLabelText(label) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const change = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const submitButton = () => screen.getByRole('button', { name: /Demander des renseignements|Envoi en cours/ });

function fillRequired() {
  change(field(/^Prénom/), 'Fatou');
  change(field(/^Nom \*/), 'Ndiaye');
  change(field(/Nom complet/), 'Mariama Ndiaye');
  change(field(/^Email/), 'mariama@example.com');
}

function fillAll() {
  fillRequired();
  change(field(/Type de demande/), 'CHILD');
  change(field(/Date de naissance/), '2008-05-14');
  change(field(/Genre/), 'FEMALE');
  change(field(/Nationalité/), 'Sénégalaise');
  change(field(/Niveau actuel/), 'Terminale');
  change(field(/Programme souhaité/), 'Licence en Informatique');
  change(field(/Année académique/), '2027-2028');
  change(field(/Formation précédente/), 'Baccalauréat S');
  change(field(/Langue d'enseignement/), 'en');
  change(field(/Type de formation/), 'PART_TIME');
  change(field(/Budget disponible/), '750000');
  change(screen.getByLabelText('Téléphone'), '+221770000001');
  change(field(/Relation avec l'étudiant/), 'PARENT');
  change(field(/Questions spécifiques/), "Quels sont les frais d'inscription ?");
}

describe('EducationInquiryForm', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    notify.addSuccess.mockReset();
    notify.addError.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('affiche le formulaire avec les valeurs par défaut et sans fiche école', () => {
    render(<EducationInquiryForm />);
    expect(screen.getByRole('heading', { name: /Demande de Renseignements Éducation/ })).toBeInTheDocument();
    expect(field(/Type de demande/).tagName).toBe('SELECT');
    expect(field(/Type de demande/).value).toBe('SELF');
    expect(field(/Genre/).tagName).toBe('SELECT');
    expect(field(/Genre/).value).toBe('MALE');
    expect(field(/Nationalité/).tagName).toBe('INPUT');
    expect(field(/Niveau actuel/).tagName).toBe('SELECT');
    expect(field(/Programme souhaité/).tagName).toBe('SELECT');
    expect(field(/Année académique/).tagName).toBe('SELECT');
    expect(field(/Formation précédente/).tagName).toBe('TEXTAREA');
    expect(field(/Langue d'enseignement/).value).toBe('fr');
    expect(field(/Type de formation/).value).toBe('FULL_TIME');
    expect(field(/Relation avec l'étudiant/).tagName).toBe('SELECT');
    expect(field(/Budget disponible/).value).toBe('');
    expect(screen.queryByText('École sélectionnée')).not.toBeInTheDocument();
    expect(screen.getByText('Conseil personnalisé')).toBeInTheDocument();
  });

  it('n\'active l\'envoi que lorsque prénom, nom, nom du contact et email sont remplis', () => {
    render(<EducationInquiryForm />);
    expect(submitButton()).toBeDisabled();
    change(field(/^Prénom/), 'Fatou');
    change(field(/^Nom \*/), 'Ndiaye');
    change(field(/Nom complet/), 'Mariama Ndiaye');
    expect(submitButton()).toBeDisabled();
    change(field(/^Email/), 'mariama@example.com');
    expect(submitButton()).toBeEnabled();
    change(field(/^Prénom/), '');
    expect(submitButton()).toBeDisabled();
  });

  it('ramène un budget non numérique à zéro (champ vidé)', () => {
    render(<EducationInquiryForm />);
    change(field(/Budget disponible/), '300000');
    expect(field(/Budget disponible/).value).toBe('300000');
    change(field(/Budget disponible/), '');
    expect(field(/Budget disponible/).value).toBe('');
  });

  it('envoie tous les champs saisis, notifie le succès et réinitialise le formulaire', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    render(<EducationInquiryForm school={SCHOOL} />);
    fillAll();
    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(notify.addSuccess).toHaveBeenCalledWith(
        'Votre demande de renseignements a été envoyée avec succès !',
      ),
    );
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/education/inquiry');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({
      studentType: 'CHILD',
      studentInfo: {
        firstName: 'Fatou',
        lastName: 'Ndiaye',
        dateOfBirth: '2008-05-14',
        gender: 'FEMALE',
        nationality: 'Sénégalaise',
      },
      academicInfo: {
        currentLevel: 'Terminale',
        desiredProgram: 'Licence en Informatique',
        academicYear: '2027-2028',
        previousEducation: 'Baccalauréat S',
      },
      contact: {
        name: 'Mariama Ndiaye',
        email: 'mariama@example.com',
        phone: '+221770000001',
        relationship: 'PARENT',
      },
      preferences: { language: 'en', schedule: 'PART_TIME', budget: 750000, urgency: 'MEDIUM' },
      questions: 'Quels sont les frais d\'inscription ?',
      schoolId: 'school-1',
    });

    expect(field(/^Prénom/).value).toBe('');
    expect(field(/Type de demande/).value).toBe('SELF');
    expect((screen.getByLabelText(/Questions spécifiques/) as HTMLTextAreaElement).value).toBe('');
    expect(submitButton()).toBeDisabled();
    expect(notify.addError).not.toHaveBeenCalled();
  });

  it('affiche « Envoi en cours... » pendant l\'envoi', async () => {
    let resolve!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => { resolve = r; }));
    render(<EducationInquiryForm />);
    fillRequired();
    fireEvent.click(submitButton());

    expect(await screen.findByRole('button', { name: 'Envoi en cours...' })).toBeDisabled();
    resolve(jsonResponse(200, { success: true }));
    expect(await screen.findByRole('button', { name: 'Demander des renseignements' })).toBeInTheDocument();
  });

  it('notifie l\'erreur renvoyée par l\'API et conserve la saisie', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { success: false, error: 'Service indisponible' }));
    render(<EducationInquiryForm />);
    fillRequired();
    fireEvent.click(submitButton());

    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Service indisponible'));
    expect(notify.addSuccess).not.toHaveBeenCalled();
    expect(field(/^Prénom/).value).toBe('Fatou');
    expect(submitButton()).toBeEnabled();
  });

  it('notifie le message par défaut si l\'API échoue sans message', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: false }));
    render(<EducationInquiryForm />);
    fillRequired();
    fireEvent.click(submitButton());
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith("Erreur lors de l'envoi de la demande"),
    );
  });

  it('notifie le message par défaut si l\'erreur n\'est pas une Error', async () => {
    fetchMock.mockRejectedValueOnce('réseau coupé');
    render(<EducationInquiryForm />);
    fillRequired();
    fireEvent.click(submitButton());
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith("Erreur lors de l'envoi de la demande"),
    );
  });

  it('affiche la fiche de l\'école avec site web et programmes supplémentaires', () => {
    render(<EducationInquiryForm school={SCHOOL} />);
    const schoolCard = screen.getByText('École sélectionnée').closest('div')?.parentElement as HTMLElement;
    expect(screen.getByText('Institut Supérieur de Dakar')).toBeInTheDocument();
    expect(screen.getByText('UNIVERSITY').tagName).toBe('SPAN');
    expect(screen.getByText('+221 33 800 00 00')).toBeInTheDocument();
    expect(screen.getByText('admissions@isd.sn')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Site web' })).toHaveAttribute('href', 'https://isd.example.sn');
    expect(screen.getByText('4.2')).toBeInTheDocument();
    expect(screen.getByText('(57 avis)')).toBeInTheDocument();
    expect(schoolCard).toHaveTextContent('Licence en Informatique');
    expect(schoolCard).toHaveTextContent('Formation Technique');
    expect(schoolCard).not.toHaveTextContent('Licence en Droit');
    expect(screen.getByText('+2 autres programmes')).toBeInTheDocument();
    expect(field(/Programme souhaité/)).toHaveDisplayValue('Choisir…');
    expect(Array.from((field(/Programme souhaité/) as HTMLSelectElement).options).map(o => o.value)).toEqual(
      expect.arrayContaining(['Licence en Informatique', 'Master Finance']),
    );
  });

  it('masque le site web et le compteur de programmes quand ils sont absents', () => {
    const { website: _website, ...contact } = SCHOOL.contact;
    render(
      <EducationInquiryForm school={{ ...SCHOOL, contact, programs: SCHOOL.programs.slice(0, 2) }} />,
    );
    expect(screen.queryByRole('link', { name: 'Site web' })).not.toBeInTheDocument();
    expect(screen.queryByText(/autres programmes/)).not.toBeInTheDocument();
    const schoolCard = screen.getByText('École sélectionnée').closest('div')?.parentElement as HTMLElement;
    expect(schoolCard).toHaveTextContent('Master en Gestion');
  });
});
