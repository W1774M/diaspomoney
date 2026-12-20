import Link from "next/link";
import { Check, GraduationCap, Heart, Home, type LucideIcon } from "lucide-react";

/** Ancre de la section sur la home : cible des liens « Nos services » / « Commencer ». */
export const OFFERS_SECTION_ID = "services";

const FONT = { fontFamily: "var(--font-plus-jakarta-sans), sans-serif" } as const;

interface ServiceOffer {
  /** Segment de route de la page détail : /services/[id] */
  id: "health" | "edu" | "immo";
  title: string;
  description: string;
  price: string;
  delivery: string;
  features: string[];
  cta: string;
  Icon: LucideIcon;
}

const SERVICE_OFFERS: ServiceOffer[] = [
  {
    id: "health",
    title: "Santé",
    description: "Accès à un réseau de professionnels de santé certifiés",
    price: "À partir de 10€",
    delivery: "Rendez-vous sous 24-48h",
    features: [
      "Réseau de médecins vérifiés",
      "Consultation en présentiel ou téléconsultation",
      "Paiement sécurisé",
      "Rapport médical inclus",
    ],
    cta: "Prendre rendez-vous",
    Icon: Heart,
  },
  {
    id: "edu",
    title: "Éducation",
    description: "Paiement direct et sécurisé des frais d'éducation",
    price: "Selon établissement",
    delivery: "Paiement sous 48h",
    features: [
      "Paiement direct à l'établissement",
      "Reçu officiel garanti",
      "Suivi de paiement en temps réel",
      "Support pour les démarches administratives",
    ],
    cta: "Payer les frais de scolarité",
    Icon: GraduationCap,
  },
  {
    id: "immo",
    title: "Immobilier",
    description:
      "Accompagnement dans la recherche, la location et la construction de biens immobiliers",
    price: "À partir de 100€",
    delivery: "Proposition sous 7 jours",
    features: [
      "Recherche personnalisée selon vos critères",
      "Faire déplacer un professionnel pour un devis",
      "Visites guidées",
      "Support jusqu'à la signature du contrat",
    ],
    cta: "Demander un devis",
    Icon: Home,
  },
];

export function OffersSection() {
  return (
    <section
      id={OFFERS_SECTION_ID}
      aria-labelledby="offers-title"
      className="scroll-mt-4 bg-gray-50 py-16 md:py-20"
    >
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-6 flex justify-center">
          <span
            className="inline-block rounded-full px-4 py-1.5 text-sm font-medium text-white"
            style={{ ...FONT, backgroundColor: "var(--brand-600)" }}
          >
            Services
          </span>
        </div>
        <div className="mb-12 text-center">
          <h2
            id="offers-title"
            className="mb-4 text-3xl font-bold text-stone-900 md:text-4xl lg:text-5xl"
            style={FONT}
          >
            Nos <span className="text-brand-600">offres</span>
          </h2>
          <p className="mx-auto max-w-2xl text-lg text-stone-600" style={FONT}>
            Maximisez votre impact avec nos services complets, conçus pour vous
            accompagner à chaque étape du soutien à vos proches.
          </p>
        </div>

        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 md:grid-cols-3 lg:gap-8">
          {SERVICE_OFFERS.map(({ id, title, description, price, delivery, features, cta, Icon }) => (
            <article
              key={id}
              className="flex flex-col rounded-2xl border border-orange-100 bg-white p-6 shadow-sm motion-safe:transition-shadow motion-safe:hover:shadow-lg"
              style={FONT}
            >
              <div
                className="mb-4 flex h-12 w-12 items-center justify-center rounded-full"
                style={{ backgroundColor: "var(--brand-600)" }}
              >
                <Icon className="h-6 w-6 text-white" aria-hidden="true" />
              </div>
              <h3 className="mb-2 text-xl font-bold text-stone-900">{title}</h3>
              <p className="mb-4 text-sm leading-relaxed text-stone-600 md:min-h-12">{description}</p>
              <div className="mb-4">
                <p className="text-2xl font-bold text-brand-700">{price}</p>
                <p className="mt-1 text-sm text-stone-500">{delivery}</p>
              </div>
              <ul className="mb-6 space-y-2">
                {features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-5 w-5 flex-shrink-0 text-brand-600" aria-hidden="true" />
                    <span className="text-sm text-stone-700">{feature}</span>
                  </li>
                ))}
              </ul>
              <Link
                href={`/services/${id}`}
                className="mt-auto block w-full rounded-full bg-brand-600 py-3 text-center font-semibold text-white transition hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
              >
                {cta}
              </Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
