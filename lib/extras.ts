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
// Nothing here needs Vue, so a server takes `cached` from here; the app, from `ivue`.
export { cached } from './cached';
