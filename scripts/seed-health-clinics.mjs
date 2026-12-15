#!/usr/bin/env node
/* global process, console */
/**
 * Crée les cliniques partenaires de data/health-clinics.json comme prestataires
 * (rôle PROVIDER, institution santé, statut ACTIVE) dans la base MONGODB_URI.
 *
 *   node scripts/seed-health-clinics.mjs           aperçu, n'écrit rien
 *   node scripts/seed-health-clinics.mjs --apply   crée les cliniques absentes
 *
 * Une clinique déjà présente (même providerInfo.slug) n'est jamais modifiée :
 * les changements faits ensuite dans l'admin sont conservés si on relance.
 * Les comptes n'ont ni mot de passe ni e-mail réel : l'adresse technique
 * « à compléter » est à remplacer dans l'admin avant d'envoyer l'activation.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PLACEHOLDER_EMAIL_DOMAIN = 'a-completer.invalid';
const DATA_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'health-clinics.json');

/** Même format que buildPlaceholderEmail (lib/csm/provider-proposal.ts). */
export function placeholderEmailFor(slug) {
  return `prestataire-${slug.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24)}@${PLACEHOLDER_EMAIL_DOMAIN}`;
}

export function buildClinicProviderDocument(clinic, now = new Date()) {
  return {
    email: placeholderEmailFor(clinic.slug),
    name: clinic.name,
    company: clinic.name,
    roles: ['PROVIDER'],
    status: 'ACTIVE',
    avatar: clinic.image,
    images: [clinic.image],
    // Champs de premier niveau lus par la liste admin des prestataires (/api/providers).
    category: 'HEALTH',
    specialties: clinic.specialties,
    city: clinic.city,
    recommended: false,
    providerInfo: {
      type: 'INSTITUTION',
      category: 'HEALTH',
      slug: clinic.slug,
      specialties: clinic.specialties,
      rating: 0,
      reviewCount: 0,
      isVerified: false,
      institution: { legalName: clinic.name, certifications: [] },
      professionalAddress: {
        district: clinic.district,
        city: clinic.city,
        country: clinic.country,
      },
      consultationPrices: clinic.consultationPrices,
    },
    emailVerified: false,
    isEmailVerified: false,
    preferences: { language: 'fr', timezone: 'Africa/Douala', notifications: true },
    createdAt: now,
    updatedAt: now,
  };
}

export async function loadClinics(file = DATA_FILE) {
  return JSON.parse(await readFile(file, 'utf8'));
}

/** Insère les cliniques absentes. Renvoie les slugs créés et ignorés. */
export async function seedHealthClinics(users, clinics, { apply = false, now = new Date() } = {}) {
  const created = [];
  const skipped = [];
  for (const clinic of clinics) {
    const existing = await users.findOne(
      { $or: [{ 'providerInfo.slug': clinic.slug }, { email: placeholderEmailFor(clinic.slug) }] },
      { projection: { _id: 1 } },
    );
    if (existing) {
      skipped.push(clinic.slug);
      continue;
    }
    if (apply) {
      await users.insertOne(buildClinicProviderDocument(clinic, now));
    }
    created.push(clinic.slug);
  }
  return { created, skipped };
}

async function main() {
  const apply = process.argv.includes('--apply');
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI manquant.');
    process.exit(1);
  }

  const { MongoClient } = await import('mongodb');
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db();
    const clinics = await loadClinics();
    const { created, skipped } = await seedHealthClinics(db.collection('users'), clinics, { apply });

    console.log(`Base : ${db.databaseName}`);
    console.log(`${apply ? 'Créées' : 'À créer'} (${created.length}) : ${created.join(', ') || '-'}`);
    console.log(`Déjà présentes, inchangées (${skipped.length}) : ${skipped.join(', ') || '-'}`);
    if (!apply && created.length > 0) {
      console.log('Aperçu uniquement : relancer avec --apply pour écrire.');
    }
  } finally {
    await client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
