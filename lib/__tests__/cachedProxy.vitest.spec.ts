// `@cached` in a class `Reactive()` does not make, whose object is put into a Vue proxy.
import { describe, expect, it, vi } from 'vitest';
import { reactive, readonly, ref, shallowReactive, toRaw } from 'vue';
import { cached } from '../cached';

const proxies: Record<string, <T extends object>(page: T) => T> = {
  reactive: (page) => reactive(page) as typeof page,
  shallowReactive: (page) => shallowReactive(page) as typeof page,
  readonly: (page) => readonly(page) as typeof page,
  'ref()': (page) => ref(page).value as typeof page,
};

describe.each(Object.entries(proxies))('an object and its %s proxy', (_name, proxyOf) => {
  it.each(['object', 'proxy'])('share one value, made once, the %s asking first', (first) => {
    const make = vi.fn(() => ({ name: 'store' }));
    class Page {
      @cached get store() {
        return make();
      }
    }
    const page = new Page();
    const proxy = proxyOf(page);
    const askers = first === 'object' ? [page, proxy] : [proxy, page];
    const values = [...askers, ...askers].map((asker) => toRaw(asker.store));

    expect(make).toHaveBeenCalledTimes(1);
    expect(new Set(values)).toEqual(new Set([make.mock.results[0].value]));
  });
});

it('two objects behind proxies keep a value each', () => {
  class Page {
    constructor(readonly name: string) {}
    @cached get store() {
      return { of: this.name };
    }
  }
  const pages = ['Oslo', 'Bergen'].map((name) => reactive(new Page(name)));
  expect(pages.map((page) => page.store.of)).toEqual(['Oslo', 'Bergen']);
});
