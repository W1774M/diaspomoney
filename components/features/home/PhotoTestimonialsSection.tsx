'use client';

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import Image from 'next/image';

const FONT = { fontFamily: 'var(--font-plus-jakarta-sans), sans-serif' } as const;

/** Photos déjà publiées sur l’accueil : des lieux de soin partenaires. */
const PHOTO_TESTIMONIALS = [
  {
    id: 'cabinet-dentaire',
    src: '/img/partners/WhatsApp Image 2026-02-05 at 14.59.59 (1).jpeg',
    alt: 'Cabinet dentaire d’une clinique partenaire, fauteuil et équipement de soins',
    caption: 'Cabinet dentaire partenaire',
  },
  {
    id: 'radiologie',
    src: '/img/partners/WhatsApp Image 2026-02-25 at 12.18.54.jpeg',
    alt: 'Salle de radiologie du House of Health Medical Complex à Douala',
    caption: 'Salle de radiologie, Douala',
  },
  {
    id: 'soin',
    src: '/img/partners/WhatsApp Image 2026-02-05 at 14.59.59.jpeg',
    alt: 'Une dentiste soigne une patiente dans une clinique partenaire',
    caption: 'Soin dans une clinique partenaire',
  },
];

/** Même largeur de carte que le carrousel des cliniques partenaires. */
const CARD_CLASS = 'w-[320px] shrink-0 snap-start md:w-[380px]';

function PhotoCard({ photo }: { photo: (typeof PHOTO_TESTIMONIALS)[number] }) {
  return (
    <figure className="overflow-hidden rounded-2xl border border-orange-100 bg-white shadow-sm">
      <div className="relative aspect-[3/4] bg-orange-50">
        <Image
          src={photo.src}
          alt={photo.alt}
          fill
          className="object-cover"
          sizes="(min-width: 768px) 380px, 320px"
        />
      </div>
      <figcaption className="px-4 py-3 text-sm font-medium text-stone-700" style={FONT}>
        {photo.caption}
      </figcaption>
    </figure>
  );
}

function ArrowButton({
  direction,
  disabled,
  buttonRef,
  onClick,
}: {
  direction: 'previous' | 'next';
  disabled: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onClick: () => void;
}) {
  const isPrevious = direction === 'previous';
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`absolute top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 touch-manipulation items-center justify-center rounded-full border border-orange-100 bg-white text-stone-700 shadow-sm hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
        isPrevious ? 'left-1' : 'right-1'
      }`}
      aria-label={isPrevious ? 'Photos précédentes' : 'Photos suivantes'}
    >
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d={isPrevious ? 'M15 19l-7-7 7-7' : 'M9 5l7 7-7 7'}
        />
      </svg>
    </button>
  );
}

/**
 * Rangée de cartes, comme les cliniques partenaires, sans défilement automatique.
 * Les flèches et le défilement n’existent que si les cartes dépassent la largeur disponible.
 */
export function PhotoTestimonialsSection() {
  const trackRef = useRef<HTMLDivElement>(null);
  const prevRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(true);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const measure = () => {
      const nextOverflows = track.scrollWidth - track.clientWidth > 2;
      const nextAtStart = track.scrollLeft <= 2;
      const nextAtEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
      setOverflows(nextOverflows);
      setAtStart(nextAtStart);
      setAtEnd(nextAtEnd);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    track.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      track.removeEventListener('scroll', measure);
    };
  }, []);

  const scrollByCard = (direction: 1 | -1) => {
    const track = trackRef.current;
    const card = track?.firstElementChild;
    if (!track || !(card instanceof HTMLElement)) return;
    const styles = window.getComputedStyle(track);
    const gap = Number.parseFloat(styles.columnGap || styles.gap) || 0;
    const smooth = window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
    track.scrollBy({
      left: direction * (card.offsetWidth + gap),
      behavior: smooth ? 'smooth' : 'auto',
    });
  };

  useEffect(() => {
    if (!overflows) return;
    if (atStart && document.activeElement === prevRef.current) nextRef.current?.focus();
    if (atEnd && document.activeElement === nextRef.current) prevRef.current?.focus();
  }, [overflows, atStart, atEnd]);

  return (
    <section id="photo-testimonials" aria-labelledby="photo-journey-title" className="bg-white py-16 md:py-20">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-6 flex justify-center">
          <span
            className="inline-block rounded-full px-4 py-1.5 text-sm font-medium text-white"
            style={{ ...FONT, backgroundColor: 'var(--brand-600)' }}
          >
            Témoignages en images
          </span>
        </div>
        <div className="mb-10 text-center">
          <h2
            id="photo-journey-title"
            className="mb-4 text-3xl font-bold text-stone-900 md:text-4xl lg:text-5xl"
            style={FONT}
          >
            Notre parcours en <span className="text-brand-600">images</span>
          </h2>
          <p className="mx-auto max-w-2xl text-lg text-stone-600" style={FONT}>
            Découvrez en images comment DiaspoMoney connecte la diaspora aux soins de leurs proches.
          </p>
        </div>

        <div className="relative">
          {overflows ? (
            <ArrowButton
              direction="previous"
              disabled={atStart}
              buttonRef={prevRef}
              onClick={() => scrollByCard(-1)}
            />
          ) : null}
          {overflows ? (
            <ArrowButton
              direction="next"
              disabled={atEnd}
              buttonRef={nextRef}
              onClick={() => scrollByCard(1)}
            />
          ) : null}

          <div
            ref={trackRef}
            className={`flex gap-6 py-2 ${
              overflows
                ? 'snap-x snap-mandatory touch-manipulation overflow-x-auto overscroll-x-contain scrollbar-hide'
                : 'justify-center overflow-x-hidden'
            }`}
            tabIndex={overflows ? 0 : undefined}
            role={overflows ? 'region' : undefined}
            aria-label={overflows ? 'Photos du parcours' : undefined}
          >
            {PHOTO_TESTIMONIALS.map((photo) => (
              <div key={photo.id} className={CARD_CLASS}>
                <PhotoCard photo={photo} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default PhotoTestimonialsSection;
