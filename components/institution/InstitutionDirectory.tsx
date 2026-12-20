'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';

import type { InstitutionSection } from '@/lib/institution/sections';

interface DirectoryEntry {
  id: string;
  name: string;
  note?: string;
}

export function InstitutionDirectory({ section }: { section: InstitutionSection }) {
  const [entries, setEntries] = useState<DirectoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const response = await fetch(`/api/institution/directory?section=${encodeURIComponent(section.slug)}`);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setEntries([]);
      setError(typeof body.error === 'string' ? body.error : 'Impossible de charger la liste.');
      return;
    }
    setEntries(Array.isArray(body.entries) ? body.entries : []);
  }, [section.slug]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await load();
      } catch {
        if (!cancelled) {
          setEntries([]);
          setError('Impossible de charger la liste.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const response = await fetch('/api/institution/directory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          section: section.slug,
          name,
          ...(note.trim() ? { note } : {}),
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof body.error === 'string' ? body.error : 'Impossible d\'enregistrer.');
        return;
      }
      setName('');
      setNote('');
      await load();
    } catch {
      setError('Impossible d\'enregistrer.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    setError(null);
    const response = await fetch(`/api/institution/directory/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      setError(typeof body.error === 'string' ? body.error : 'Impossible de retirer cette entrée.');
      return;
    }
    await load();
  }

  return (
    <section aria-labelledby="institution-directory-title">
      <h1 id="institution-directory-title" className="text-2xl font-semibold text-slate-900">
        {section.title}
      </h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">{section.description}</p>

      <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label htmlFor="institution-directory-name" className="block text-sm font-medium text-slate-800">
            Nom
          </label>
          <input
            id="institution-directory-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            maxLength={120}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          />
        </div>
        <div className="min-w-0 flex-1">
          <label htmlFor="institution-directory-note" className="block text-sm font-medium text-slate-800">
            Précision, facultatif
          </label>
          <input
            id="institution-directory-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={240}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? 'Enregistrement…' : 'Ajouter'}
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="mt-6 rounded-xl border border-slate-200 bg-white px-6 py-6">
        {entries === null ? (
          <p role="status" className="text-sm text-slate-600">Chargement de la liste…</p>
        ) : entries.length === 0 ? (
          <>
            <p role="status" className="font-medium text-slate-900">{section.empty}</p>
            <p className="mt-1 max-w-xl text-sm leading-6 text-slate-600">{section.hint}</p>
          </>
        ) : (
          <ul className="divide-y divide-slate-200">
            {entries.map((entry) => (
              <li key={entry.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">{entry.name}</p>
                  {entry.note && <p className="text-sm text-slate-600">{entry.note}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => void remove(entry.id)}
                  className="self-start rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
                >
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
