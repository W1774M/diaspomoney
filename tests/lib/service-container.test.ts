// @vitest-environment node
/**
 * ServiceContainer : singletons, services éphémères, instances, dépendances circulaires
 * et helper createService.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { createService, Inject, ServiceContainer, serviceContainer } from '@/containers/service-container';
import { logger } from '@/lib/logger';

afterEach(() => {
  serviceContainer.reset();
  vi.clearAllMocks();
});

describe('ServiceContainer', () => {
  it('met en cache un singleton et recrée un service éphémère', () => {
    const container = new ServiceContainer();
    const singleton = vi.fn(() => ({ id: Math.random() }));
    const transient = vi.fn(() => ({ id: Math.random() }));
    container.register('cache', singleton);
    container.register('req', transient, false);

    expect(container.resolve('cache')).toBe(container.resolve('cache'));
    expect(singleton).toHaveBeenCalledTimes(1);
    expect(container.resolve('req')).not.toBe(container.resolve('req'));
    expect(transient).toHaveBeenCalledTimes(2);
    expect(container.has('cache')).toBe(true);
    expect(container.has('absent')).toBe(false);
  });

  it('prévient en cas de réenregistrement', () => {
    const container = new ServiceContainer();
    const key = Symbol('db');
    container.register(key, () => 1);
    container.register(key, () => 2);
    expect(logger.warn).toHaveBeenCalledWith({ key: 'Symbol(db)' }, 'Service Symbol(db) is already registered, overwriting...');
    expect(container.resolve(key)).toBe(2);
  });

  it('refuse un service inconnu', () => {
    expect(() => new ServiceContainer().resolve('absent')).toThrow("Service absent not found. Make sure it's registered.");
  });

  it('détecte une dépendance circulaire et journalise l’échec', () => {
    const container = new ServiceContainer();
    container.register('a', () => container.resolve('b'));
    container.register('b', () => container.resolve('a'));
    expect(() => container.resolve('a')).toThrow('Circular dependency detected for service: a');
    expect(logger.error).toHaveBeenCalled();

    container.register('boom', () => {
      throw new Error('construction');
    });
    expect(() => container.resolve('boom')).toThrow('construction');
    container.register('ok', () => 'prêt');
    expect(container.resolve('ok')).toBe('prêt');
  });

  it('enregistre une instance, liste et réinitialise', () => {
    const container = new ServiceContainer();
    const instance = { name: 'mock' };
    container.registerInstance('mock', instance);
    container.register('autre', () => 0);
    expect(container.resolve('mock')).toBe(instance);
    expect(container.getRegisteredServices()).toEqual(['mock', 'autre']);

    container.reset();
    expect(container.getRegisteredServices()).toEqual([]);
    expect(logger.info).toHaveBeenCalledWith('Service container reset');
  });
});

describe('createService et Inject', () => {
  it('construit une classe avec ses dépendances résolues', () => {
    class Greeter {
      constructor(readonly prefix: string, readonly suffix: string) {}
    }
    serviceContainer.registerInstance('prefix', 'Bonjour');
    serviceContainer.register('suffix', () => '!');
    expect(createService(Greeter, ['prefix', 'suffix'])).toMatchObject({ prefix: 'Bonjour', suffix: '!' });
  });

  it('fournit un décorateur de paramètre sans effet', () => {
    expect(Inject('x')({}, undefined, 0)).toBeUndefined();
  });
});
