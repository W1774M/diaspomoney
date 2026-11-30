"use client";

import { useAuth } from "@/hooks/auth/useAuth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Building, CheckCircle, Clock, AlertCircle, FileText, MapPin, Star, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PROVIDER_APPLICATION_DOCUMENTS,
  type ProviderApplicationDocument,
  type ProviderApplicationDocumentKind,
} from "@/lib/provider-applications";

export default function ProviderApplyPage() {
  const { isCustomer } = useAuth();
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [files, setFiles] = useState<Partial<Record<ProviderApplicationDocumentKind, File>>>({});
  const [submittedDocuments, setSubmittedDocuments] = useState<ProviderApplicationDocument[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/provider-applications", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled) return;
        const documents = data?.application?.documents;
        if (Array.isArray(documents) && documents.length > 0) {
          setSubmittedDocuments(documents);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!isCustomer()) {
    return (
      <div className="p-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900">Accès non autorisé</h1>
          <p className="text-gray-600 mt-2">Vous devez être un client pour devenir prestataire.</p>
        </div>
      </div>
    );
  }

  const handleApply = async () => {
    if (!files.identity) {
      setError("Ajoutez votre pièce d'identité pour soumettre la candidature.");
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const body = new FormData();
      for (const document of PROVIDER_APPLICATION_DOCUMENTS) {
        const file = files[document.kind];
        if (file) body.append(document.kind, file);
      }
      const response = await fetch("/api/provider-applications", { method: "POST", body });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof data.error === "string" ? data.error : "La candidature n'a pas pu être envoyée",
        );
      }
      setSubmittedDocuments(Array.isArray(data.documents) ? data.documents : []);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "La candidature n'a pas pu être envoyée");
    } finally {
      setIsSubmitting(false);
    }
  };

  const requirements = [
    {
      title: "Documents requis",
      items: [
        "Pièce d'identité valide",
        "Justificatif de domicile",
        "Certificats de compétences",
        "Assurance responsabilité civile",
      ],
    },
    {
      title: "Expérience professionnelle",
      items: [
        "Minimum 2 ans d'expérience",
        "Références professionnelles",
        "Portfolio de réalisations",
      ],
    },
    {
      title: "Engagements",
      items: [
        "Respecter le code de conduite",
        "Maintenir la qualité de service",
        "Disponibilité minimale requise",
      ],
    },
  ];

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="mb-8">
        <div className="flex items-center space-x-3 mb-4">
          <div className="p-3 bg-brand-500/10 rounded-lg">
            <Building className="h-8 w-8 text-brand-700" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Devenir prestataire</h1>
            <p className="text-gray-600 mt-1">Rejoignez notre réseau de prestataires qualifiés</p>
          </div>
        </div>
      </div>

      {/* Statut actuel */}
      <Card className="mb-8">
        <CardHeader>
          <CardTitle className="flex items-center">
            <Clock className="h-5 w-5 mr-2 text-brand-700" />
            Statut de votre candidature
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-lg font-medium text-gray-900">
                {submittedDocuments ? "Candidature envoyée" : "En attente de candidature"}
              </p>
              <p className="text-gray-600">
                {submittedDocuments
                  ? "Vos pièces ont été transmises. Notre équipe les examine sous 2 à 3 jours ouvrés."
                  : "Vous n'avez pas encore soumis de candidature pour devenir prestataire."}
              </p>
            </div>
            <div className="flex items-center text-brand-700">
              {submittedDocuments ? (
                <CheckCircle className="h-5 w-5 mr-2" />
              ) : (
                <Clock className="h-5 w-5 mr-2" />
              )}
              <span className="font-medium">{submittedDocuments ? "Envoyée" : "Non candidaté"}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Avantages de devenir prestataire */}
      <div className="grid md:grid-cols-2 gap-6 mb-8">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Star className="h-5 w-5 mr-2 text-yellow-500" />
              Avantages
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3">
              <li className="flex items-center">
                <CheckCircle className="h-5 w-5 text-green-500 mr-3" />
                <span>Accès à une clientèle qualifiée</span>
              </li>
              <li className="flex items-center">
                <CheckCircle className="h-5 w-5 text-green-500 mr-3" />
                <span>Tarifs compétitifs</span>
              </li>
              <li className="flex items-center">
                <CheckCircle className="h-5 w-5 text-green-500 mr-3" />
                <span>Support technique dédié</span>
              </li>
              <li className="flex items-center">
                <CheckCircle className="h-5 w-5 text-green-500 mr-3" />
                <span>Formation continue</span>
              </li>
              <li className="flex items-center">
                <CheckCircle className="h-5 w-5 text-green-500 mr-3" />
                <span>Paiements sécurisés</span>
              </li>
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <MapPin className="h-5 w-5 mr-2 text-brand-700" />
              Zones d'intervention
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex items-center">
                <CheckCircle className="h-5 w-5 text-green-500 mr-3" />
                <span>France métropolitaine</span>
              </div>
              <div className="flex items-center">
                <CheckCircle className="h-5 w-5 text-green-500 mr-3" />
                <span>Outre-mer</span>
              </div>
              <div className="flex items-center">
                <CheckCircle className="h-5 w-5 text-green-500 mr-3" />
                <span>Services à distance</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Exigences */}
      <Card className="mb-8">
        <CardHeader>
          <CardTitle className="flex items-center">
            <FileText className="h-5 w-5 mr-2 text-gray-600" />
            Exigences pour devenir prestataire
          </CardTitle>
          <CardDescription>
            Assurez-vous de remplir tous les critères avant de soumettre votre candidature
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid md:grid-cols-3 gap-6">
            {requirements.map((section, index) => (
              <div key={index}>
                <h4 className="font-medium text-gray-900 mb-3">{section.title}</h4>
                <ul className="space-y-2">
                  {section.items.map((item, itemIndex) => (
                    <li key={itemIndex} className="flex items-start">
                      <AlertCircle className="h-4 w-4 text-orange-500 mr-2 mt-0.5 flex-shrink-0" />
                      <span className="text-sm text-gray-600">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Processus de candidature */}
      <Card className="mb-8">
        <CardHeader>
          <CardTitle>Processus de candidature</CardTitle>
          <CardDescription>
            Voici les étapes pour devenir prestataire sur notre plateforme
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="flex items-center">
              <div className="w-8 h-8 bg-brand-600 text-white rounded-full flex items-center justify-center text-sm font-medium mr-4">
                1
              </div>
              <div>
                <h4 className="font-medium text-gray-900">Soumission de candidature</h4>
                <p className="text-gray-600">Remplissez le formulaire et joignez vos documents</p>
              </div>
            </div>
            <div className="flex items-center">
              <div className="w-8 h-8 bg-gray-300 text-gray-600 rounded-full flex items-center justify-center text-sm font-medium mr-4">
                2
              </div>
              <div>
                <h4 className="font-medium text-gray-900">Vérification des documents</h4>
                <p className="text-gray-600">Notre équipe examine vos documents (2-3 jours ouvrés)</p>
              </div>
            </div>
            <div className="flex items-center">
              <div className="w-8 h-8 bg-gray-300 text-gray-600 rounded-full flex items-center justify-center text-sm font-medium mr-4">
                3
              </div>
              <div>
                <h4 className="font-medium text-gray-900">Entretien de validation</h4>
                <p className="text-gray-600">Entretien téléphonique pour valider votre profil</p>
              </div>
            </div>
            <div className="flex items-center">
              <div className="w-8 h-8 bg-gray-300 text-gray-600 rounded-full flex items-center justify-center text-sm font-medium mr-4">
                4
              </div>
              <div>
                <h4 className="font-medium text-gray-900">Activation du compte</h4>
                <p className="text-gray-600">Votre compte prestataire est activé et vous pouvez commencer</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="mb-8">
        <CardHeader>
          <CardTitle className="flex items-center">
            <Upload className="h-5 w-5 mr-2 text-brand-700" />
            Pièces justificatives
          </CardTitle>
          <CardDescription>
            Joignez vos documents, puis envoyez la candidature. PDF, JPEG, PNG ou WebP, 5 Mo maximum par fichier.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {submittedDocuments ? (
            <ul className="space-y-2">
              {submittedDocuments.map((document) => (
                <li key={document.fileId} className="flex items-center text-sm text-gray-700">
                  <CheckCircle className="h-4 w-4 text-green-500 mr-2 shrink-0" />
                  <a
                    href={`/api/provider-applications/files/${document.fileId}`}
                    className="text-brand-700 hover:underline"
                  >
                    {PROVIDER_APPLICATION_DOCUMENTS.find((item) => item.kind === document.kind)?.label ??
                      document.fileName}
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {PROVIDER_APPLICATION_DOCUMENTS.map((document) => (
                <label key={document.kind} className="block text-sm">
                  <span className="mb-1 block font-medium text-gray-900">
                    {document.label}
                    {document.required ? " (obligatoire)" : " (facultatif)"}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp"
                    aria-label={document.label}
                    disabled={isSubmitting}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      setFiles((current) => ({ ...current, [document.kind]: file }));
                      setError(null);
                    }}
                    className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand-800 hover:file:bg-brand-100"
                  />
                </label>
              ))}
            </div>
          )}
          {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
        </CardContent>
      </Card>

      {/* Actions */}
      <div className="flex justify-center space-x-4">
        {submittedDocuments === null && (
        <Button
          onClick={handleApply}
          disabled={isSubmitting}
          className="bg-brand-600 hover:bg-brand-700/90 px-8 py-3"
        >
          {isSubmitting ? (
            <>
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
              Soumission en cours...
            </>
          ) : (
            <>
              <Building className="h-4 w-4 mr-2" />
              Soumettre ma candidature
            </>
          )}
        </Button>
        )}
        <Button variant="outline" onClick={() => router.back()}>
          Annuler
        </Button>
      </div>
    </div>
  );
}
