// What a page with no build loads: `dist/index.umd.js` is made from `lib/umd.ts`.
import { expect, it } from 'vitest';
import * as core from '../index';
import * as extras from '../extras';
import * as umd from '../umd';

it('the script has everything of both entries, and nothing else', () => {
  expect(Object.keys(umd).sort()).toEqual(
    [...new Set([...Object.keys(core), ...Object.keys(extras)])].sort(),
  );
});

it('a value returned through its cached is kept, and its wrapping never seen', () => {
  let made = 0;
  class $Page {
    get store() {
      made++;
      return umd.cached({ name: 'Oslo' });
    }
  }
  const page = new (umd.Reactive($Page))();
  expect(page.store).toEqual({ name: 'Oslo' });
  expect(page.store).toBe(page.store);
  expect(made).toBe(1);
});
