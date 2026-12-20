'use client';
import { useNotificationManager } from '@/components/ui/Notification';
/**
 * Education Inquiry Form - DiaspoMoney
 * Formulaire de demande de renseignements éducation
 */
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { PhoneInput } from 'react-international-phone';
import {
  BookOpen,
  GraduationCap,
  Mail,
  Phone,
  Users,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Button } from '../ui';
import { Badge } from '../ui/Badge';
import { Separator } from '../ui/Separator';
import { Textarea } from '../ui/Textarea';

const STUDENT_TYPES = [
  { value: 'SELF', label: 'Pour moi-même' },
  { value: 'CHILD', label: 'Pour mon enfant' },
  { value: 'DEPENDENT', label: 'Pour un proche' },
] as const;

const GENDERS = [
  { value: 'MALE', label: 'Homme' },
  { value: 'FEMALE', label: 'Femme' },
  { value: 'OTHER', label: 'Autre' },
] as const;

const ACADEMIC_LEVELS = [
  { value: 'Primaire', label: 'Primaire' },
  { value: 'Collège', label: 'Collège' },
  { value: 'Seconde', label: 'Seconde' },
  { value: 'Première', label: 'Première' },
  { value: 'Terminale', label: 'Terminale' },
  { value: 'Licence', label: 'Licence' },
  { value: 'Master', label: 'Master' },
  { value: 'Doctorat', label: 'Doctorat' },
  { value: 'Formation adulte', label: 'Formation adulte' },
] as const;

const DEFAULT_PROGRAMS = [
  { name: 'Licence en Informatique', level: 'BACHELOR', duration: 36 },
  { name: 'Master en Gestion', level: 'MASTER', duration: 24 },
  { name: 'Formation Technique', level: 'CERTIFICATE', duration: 12 },
] as const;

const LANGUAGES = [
  { value: 'fr', label: 'Français' },
  { value: 'en', label: 'Anglais' },
] as const;

const SCHEDULES = [
  { value: 'FULL_TIME', label: 'Temps plein' },
  { value: 'PART_TIME', label: 'Temps partiel' },
] as const;

const RELATIONSHIPS = [
  { value: 'PARENT', label: 'Parent' },
  { value: 'GUARDIAN', label: 'Tuteur' },
  { value: 'SPOUSE', label: 'Conjoint(e)' },
  { value: 'SIBLING', label: 'Frère/Sœur' },
  { value: 'OTHER', label: 'Autre' },
] as const;

function academicYearOptions(fromYear: number, count = 5): string[] {
  return Array.from({ length: count }, (_, i) => {
    const start = fromYear + i;
    return `${start}-${start + 1}`;
  });
}

interface EducationInquiryFormProps {
  school?: {
    id: string;
    name: string;
    type: 'PRIMARY' | 'SECONDARY' | 'UNIVERSITY' | 'TECHNICAL' | 'VOCATIONAL';
    level: 'PRIMARY' | 'SECONDARY' | 'HIGHER' | 'ADULT';
    rating: number;
    reviewCount: number;
    contact: {
      phone: string;
      email: string;
      website?: string;
    };
    programs: {
      name: string;
      level: string;
      duration: number;
    }[];
  };
}

interface InquiryFormData {
  studentType: 'SELF' | 'CHILD' | 'DEPENDENT';
  studentInfo: {
    firstName: string;
    lastName: string;
    dateOfBirth: string;
    gender: 'MALE' | 'FEMALE' | 'OTHER';
    nationality: string;
  };
  academicInfo: {
    currentLevel: string;
    desiredProgram: string;
    academicYear: string;
    previousEducation: string;
  };
  contact: {
    name: string;
    email: string;
    phone: string;
    relationship: string;
  };
  preferences: {
    language: string;
    schedule: string;
    budget: number;
    urgency: 'LOW' | 'MEDIUM' | 'HIGH';
  };
  questions: string;
}

export default function EducationInquiryForm({
  school,
}: EducationInquiryFormProps) {
  const notifier = useNotificationManager();
  const [formData, setFormData] = useState<InquiryFormData>({
    studentType: 'SELF',
    studentInfo: {
      firstName: '',
      lastName: '',
      dateOfBirth: '',
      gender: 'MALE',
      nationality: '',
    },
    academicInfo: {
      currentLevel: '',
      desiredProgram: '',
      academicYear: '',
      previousEducation: '',
    },
    contact: {
      name: '',
      email: '',
      phone: '',
      relationship: '',
    },
    preferences: {
      language: 'fr',
      schedule: 'FULL_TIME',
      budget: 0,
      urgency: 'MEDIUM',
    },
    questions: '',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  const programs = useMemo(
    () => (school?.programs?.length ? school.programs : [...DEFAULT_PROGRAMS]),
    [school?.programs],
  );
  const academicYears = useMemo(
    () => academicYearOptions(new Date().getFullYear()),
    [],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      // Envoyer la demande de renseignements via l'API
      const response = await fetch('/api/education/inquiry', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...formData,
          schoolId: school?.id,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Erreur lors de l'envoi de la demande");
      }

      // Afficher un message de succès
      notifier.addSuccess('Votre demande de renseignements a été envoyée avec succès !');

      // Réinitialiser le formulaire
      setFormData({
        studentType: 'SELF',
        studentInfo: {
          firstName: '',
          lastName: '',
          dateOfBirth: '',
          gender: 'MALE',
          nationality: '',
        },
        academicInfo: {
          currentLevel: '',
          desiredProgram: '',
          academicYear: '',
          previousEducation: '',
        },
        contact: {
          name: '',
          email: '',
          phone: '',
          relationship: '',
        },
        preferences: {
          language: 'fr',
          schedule: 'FULL_TIME',
          budget: 0,
          urgency: 'MEDIUM',
        },
        questions: '',
      });
    } catch (error) {
      console.error('Erreur envoi demande:', error);
      notifier.addError(error instanceof Error
          ? error.message
          : "Erreur lors de l'envoi de la demande");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className='max-w-4xl mx-auto p-6 space-y-6'>
      {/* Header */}
      <div className='text-center space-y-2'>
        <h1 className='text-3xl font-bold flex items-center justify-center gap-2'>
          <GraduationCap className='h-8 w-8 text-green-600' />
          Demande de Renseignements Éducation
        </h1>
        <p className='text-gray-600'>
          Obtenez des informations détaillées sur nos programmes éducatifs
        </p>
      </div>

      <div className='grid grid-cols-1 lg:grid-cols-3 gap-6'>
        {/* Formulaire principal */}
        <div className='lg:col-span-2'>
          <Card>
            <CardHeader>
              <CardTitle>Informations de l'étudiant</CardTitle>
              <CardDescription>
                Remplissez les informations pour recevoir des renseignements
                personnalisés
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className='space-y-6'>
                {/* Type d'étudiant */}
                <div className='space-y-2'>
                  <label htmlFor='education-inquiry-form-student-type' className='text-sm font-medium'>
                    Type de demande *
                  </label>
                  <Select
                    id='education-inquiry-form-student-type'
                    value={formData.studentType}
                    onChange={e =>
                      setFormData(prev => ({
                        ...prev,
                        studentType: e.target.value as InquiryFormData['studentType'],
                      }))
                    }
                  >
                    {STUDENT_TYPES.map(option => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>

                {/* Informations de l'étudiant */}
                <div className='space-y-4'>
                  <h3 className='text-lg font-semibold'>
                    Informations de l'étudiant
                  </h3>

                  <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
                    <div className='space-y-2'>
                      <label htmlFor='education-inquiry-form-first-name' className='text-sm font-medium'>Prénom *</label>
                      <Input id='education-inquiry-form-first-name'
                        placeholder="Prénom de l'étudiant"
                        value={formData.studentInfo.firstName}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            studentInfo: {
                              ...prev.studentInfo,
                              firstName: e.target.value,
                            },
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <label htmlFor='education-inquiry-form-last-name' className='text-sm font-medium'>Nom *</label>
                      <Input id='education-inquiry-form-last-name'
                        placeholder="Nom de l'étudiant"
                        value={formData.studentInfo.lastName}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            studentInfo: {
                              ...prev.studentInfo,
                              lastName: e.target.value,
                            },
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
                    <div className='space-y-2'>
                      <label htmlFor='education-inquiry-form-date-of-birth' className='text-sm font-medium'>
                        Date de naissance *
                      </label>
                      <Input id='education-inquiry-form-date-of-birth'
                        type='date'
                        value={formData.studentInfo.dateOfBirth}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            studentInfo: {
                              ...prev.studentInfo,
                              dateOfBirth: e.target.value,
                            },
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <label htmlFor='education-inquiry-form-gender' className='text-sm font-medium'>Genre *</label>
                      <Select
                        id='education-inquiry-form-gender'
                        value={formData.studentInfo.gender}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            studentInfo: {
                              ...prev.studentInfo,
                              gender: e.target.value as InquiryFormData['studentInfo']['gender'],
                            },
                          }))
                        }
                      >
                        {GENDERS.map(option => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>

                  <div className='space-y-2'>
                    <label htmlFor='education-inquiry-form-nationality' className='text-sm font-medium'>Nationalité *</label>
                    <Input
                      id='education-inquiry-form-nationality'
                      placeholder='Ex: Sénégalaise'
                      value={formData.studentInfo.nationality}
                      onChange={e =>
                        setFormData(prev => ({
                          ...prev,
                          studentInfo: {
                            ...prev.studentInfo,
                            nationality: e.target.value,
                          },
                        }))
                      }
                    />
                  </div>
                </div>

                {/* Informations académiques */}
                <div className='space-y-4'>
                  <h3 className='text-lg font-semibold'>
                    Informations académiques
                  </h3>

                  <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
                    <div className='space-y-2'>
                      <label htmlFor='education-inquiry-form-current-level' className='text-sm font-medium'>
                        Niveau actuel *
                      </label>
                      <Select
                        id='education-inquiry-form-current-level'
                        value={formData.academicInfo.currentLevel}
                        placeholder='Choisir…'
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            academicInfo: {
                              ...prev.academicInfo,
                              currentLevel: e.target.value,
                            },
                          }))
                        }
                      >
                        {ACADEMIC_LEVELS.map(option => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className='space-y-2'>
                      <label htmlFor='education-inquiry-form-desired-program' className='text-sm font-medium'>
                        Programme souhaité *
                      </label>
                      <Select
                        id='education-inquiry-form-desired-program'
                        value={formData.academicInfo.desiredProgram}
                        placeholder='Choisir…'
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            academicInfo: {
                              ...prev.academicInfo,
                              desiredProgram: e.target.value,
                            },
                          }))
                        }
                      >
                        {programs.map(program => (
                          <option key={program.name} value={program.name}>
                            {program.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>

                  <div className='space-y-2'>
                    <label htmlFor='education-inquiry-form-academic-year' className='text-sm font-medium'>
                      Année académique souhaitée *
                    </label>
                    <Select
                      id='education-inquiry-form-academic-year'
                      value={formData.academicInfo.academicYear}
                      placeholder='Choisir…'
                      onChange={e =>
                        setFormData(prev => ({
                          ...prev,
                          academicInfo: {
                            ...prev.academicInfo,
                            academicYear: e.target.value,
                          },
                        }))
                      }
                    >
                      {academicYears.map(year => (
                        <option key={year} value={year}>
                          {year}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className='space-y-2'>
                    <label htmlFor='education-inquiry-form-previous-education' className='text-sm font-medium'>
                      Formation précédente
                    </label>
                    <Textarea
                      id='education-inquiry-form-previous-education'
                      placeholder='Décrivez votre formation précédente...'
                      value={formData.academicInfo.previousEducation}
                      onChange={e =>
                        setFormData(prev => ({
                          ...prev,
                          academicInfo: {
                            ...prev.academicInfo,
                            previousEducation: e.target.value,
                          },
                        }))
                      }
                      rows={3}
                    />
                  </div>
                </div>

                {/* Préférences */}
                <div className='space-y-4'>
                  <h3 className='text-lg font-semibold'>Préférences</h3>

                  <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
                    <div className='space-y-2'>
                      <label htmlFor='education-inquiry-form-language' className='text-sm font-medium'>
                        Langue d'enseignement
                      </label>
                      <Select
                        id='education-inquiry-form-language'
                        value={formData.preferences.language}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            preferences: {
                              ...prev.preferences,
                              language: e.target.value,
                            },
                          }))
                        }
                      >
                        {LANGUAGES.map(option => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className='space-y-2'>
                      <label htmlFor='education-inquiry-form-schedule' className='text-sm font-medium'>
                        Type de formation
                      </label>
                      <Select
                        id='education-inquiry-form-schedule'
                        value={formData.preferences.schedule}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            preferences: {
                              ...prev.preferences,
                              schedule: e.target.value,
                            },
                          }))
                        }
                      >
                        {SCHEDULES.map(option => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>

                  <div className='space-y-2'>
                    <label htmlFor='education-inquiry-form-budget' className='text-sm font-medium'>
                      Budget disponible (XOF)
                    </label>
                    <Input id='education-inquiry-form-budget'
                      type='number'
                      placeholder='Ex: 500000'
                      value={formData.preferences.budget || ''}
                      onChange={e =>
                        setFormData(prev => ({
                          ...prev,
                          preferences: {
                            ...prev.preferences,
                            budget: parseInt(e.target.value) || 0,
                          },
                        }))
                      }
                    />
                  </div>
                </div>

                {/* Informations de contact */}
                <Separator />
                <div className='space-y-4'>
                  <h3 className='text-lg font-semibold'>
                    Informations de contact
                  </h3>

                  <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
                    <div className='space-y-2'>
                      <label htmlFor='education-inquiry-form-name' className='text-sm font-medium'>
                        Nom complet *
                      </label>
                      <Input id='education-inquiry-form-name'
                        placeholder='Votre nom'
                        value={formData.contact.name}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            contact: { ...prev.contact, name: e.target.value },
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <label htmlFor='education-inquiry-form-email' className='text-sm font-medium'>Email *</label>
                      <Input id='education-inquiry-form-email'
                        type='email'
                        placeholder='votre@email.com'
                        value={formData.contact.email}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            contact: { ...prev.contact, email: e.target.value },
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
                    <div className='space-y-2'>
                      <label className='text-sm font-medium'>Téléphone</label>
                      <PhoneInput
                        defaultCountry="fr"
                        value={formData.contact.phone}
                        onChange={(phone) =>
                          setFormData(prev => ({
                            ...prev,
                            contact: { ...prev.contact, phone: phone },
                          }))
                        }
                        className="w-full"
                        inputClassName="w-full px-3 py-2 border border-gray-300 rounded-lg focus-visible:ring-2 focus-visible:ring-brand-600 focus:border-transparent"
                      />
                    </div>
                    <div className='space-y-2'>
                      <label htmlFor='education-inquiry-form-relationship' className='text-sm font-medium'>
                        Relation avec l'étudiant
                      </label>
                      <Select
                        id='education-inquiry-form-relationship'
                        value={formData.contact.relationship}
                        placeholder='Choisir…'
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            contact: {
                              ...prev.contact,
                              relationship: e.target.value,
                            },
                          }))
                        }
                      >
                        {RELATIONSHIPS.map(option => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                </div>

                {/* Questions */}
                <div className='space-y-2'>
                  <label htmlFor='education-inquiry-form-questions' className='text-sm font-medium'>
                    Questions spécifiques
                  </label>
                  <Textarea id='education-inquiry-form-questions'
                    placeholder="Avez-vous des questions spécifiques sur le programme, les frais, les conditions d'admission, etc. ?"
                    value={formData.questions}
                    onChange={e =>
                      setFormData(prev => ({
                        ...prev,
                        questions: e.target.value,
                      }))
                    }
                    rows={4}
                  />
                </div>

                {/* Bouton de soumission */}
                <Button
                  type='submit'
                  disabled={
                    isSubmitting ||
                    !formData.studentInfo.firstName ||
                    !formData.studentInfo.lastName ||
                    !formData.contact.name ||
                    !formData.contact.email
                  }
                  className='w-full'
                >
                  {isSubmitting
                    ? 'Envoi en cours...'
                    : 'Demander des renseignements'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Sidebar */}
        <div className='space-y-6'>
          {/* École */}
          {school && (
            <Card>
              <CardHeader>
                <CardTitle>École sélectionnée</CardTitle>
              </CardHeader>
              <CardContent className='space-y-4'>
                <div>
                  <h4 className='font-semibold'>{school.name}</h4>
                  <Badge>{school.type}</Badge>
                </div>

                <div className='space-y-2'>
                  <div className='flex items-center gap-2 text-sm'>
                    <Phone className='h-4 w-4' />
                    {school.contact.phone}
                  </div>
                  <div className='flex items-center gap-2 text-sm'>
                    <Mail className='h-4 w-4' />
                    {school.contact.email}
                  </div>
                  {school.contact.website && (
                    <div className='flex items-center gap-2 text-sm'>
                      <BookOpen className='h-4 w-4' />
                      <a
                        href={school.contact.website}
                        target='_blank'
                        rel='noopener noreferrer'
                        className='text-brand-700 hover:underline'
                      >
                        Site web
                      </a>
                    </div>
                  )}
                </div>

                <div className='flex items-center gap-2'>
                  <div className='flex items-center gap-1'>
                    <span className='text-yellow-500'>★</span>
                    <span className='font-medium'>{school.rating}</span>
                  </div>
                  <span className='text-sm text-gray-600'>
                    ({school.reviewCount} avis)
                  </span>
                </div>

                <div className='space-y-1'>
                  <p className='text-sm font-medium'>Programmes disponibles:</p>
                  <div className='space-y-1'>
                    {school.programs.slice(0, 3).map((program, index) => (
                      <div key={index} className='text-xs text-gray-600'>
                        • {program.name}
                      </div>
                    ))}
                    {school.programs.length > 3 && (
                      <div className='text-xs text-gray-500'>
                        +{school.programs.length - 3} autres programmes
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Informations */}
          <Card>
            <CardHeader>
              <CardTitle>Comment ça marche ?</CardTitle>
            </CardHeader>
            <CardContent className='space-y-3'>
              <div className='flex items-start gap-3'>
                <div className='w-6 h-6 bg-green-100 rounded-full flex items-center justify-center text-xs font-semibold text-green-600'>
                  1
                </div>
                <div>
                  <p className='text-sm font-medium'>
                    Remplissez le formulaire
                  </p>
                  <p className='text-xs text-gray-600'>
                    Décrivez vos besoins éducatifs
                  </p>
                </div>
              </div>
              <div className='flex items-start gap-3'>
                <div className='w-6 h-6 bg-green-100 rounded-full flex items-center justify-center text-xs font-semibold text-green-600'>
                  2
                </div>
                <div>
                  <p className='text-sm font-medium'>
                    Recevez des informations
                  </p>
                  <p className='text-xs text-gray-600'>
                    Programmes, frais, conditions
                  </p>
                </div>
              </div>
              <div className='flex items-start gap-3'>
                <div className='w-6 h-6 bg-green-100 rounded-full flex items-center justify-center text-xs font-semibold text-green-600'>
                  3
                </div>
                <div>
                  <p className='text-sm font-medium'>Planifiez un entretien</p>
                  <p className='text-xs text-gray-600'>
                    Rencontrez nos conseillers
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Avantages */}
          <Card>
            <CardHeader>
              <CardTitle className='flex items-center gap-2'>
                <Users className='h-5 w-5' />
                Avantages
              </CardTitle>
            </CardHeader>
            <CardContent className='space-y-2'>
              <div className='flex items-center gap-2 text-sm'>
                <div className='w-2 h-2 bg-green-500 rounded-full'></div>
                <span>Conseil personnalisé</span>
              </div>
              <div className='flex items-center gap-2 text-sm'>
                <div className='w-2 h-2 bg-green-500 rounded-full'></div>
                <span>Accompagnement complet</span>
              </div>
              <div className='flex items-center gap-2 text-sm'>
                <div className='w-2 h-2 bg-green-500 rounded-full'></div>
                <span>Paiement sécurisé</span>
              </div>
              <div className='flex items-center gap-2 text-sm'>
                <div className='w-2 h-2 bg-green-500 rounded-full'></div>
                <span>Suivi des progrès</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
