/**
 * `ivue/extras` — the ivue toolkit beyond the reactive core.
 *
 * Kept out of the primary `ivue` entry so that entry stays minimal (the
 * reactive engine, 1 kB). Import these explicitly:
 *
 *   import { LazyShared } from 'ivue/extras';
 */
export { Static, type ClassConstructor } from './Static';
export { LazyShared } from './LazyShared';
export { nestedProps, type NestedPartial, type NestedProps } from './nestedProps';
export { clone } from './clone';
export * from './props';
import { cached as cachedOfTheEngine, type CachedDecorator } from './cached';

/**
 * Nothing here needs Vue, so a server takes `@cached` from here. `return
 * cached(value)` is the engine's own, and comes from `ivue` alone.
 */
export const cached: CachedDecorator = cachedOfTheEngine as CachedDecorator;
