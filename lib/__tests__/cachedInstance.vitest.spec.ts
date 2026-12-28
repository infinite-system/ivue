import { reactive } from 'vue';
import { expect, it } from 'vitest';
import { cached } from '../cached';
import { Reactive } from '../Reactive';

let made = 0;
class $Page {
  @cached get project(): { id: number; by: string } {
    return { id: (made += 1), by: 'parent' };
  }
}
const Page = Reactive($Page);
class $Child extends $Page {
  @cached override get project(): { id: number; by: string } {
    return { ...super.project, by: 'child' };
  }
}
const Child = Reactive($Child);

it('is worked out at the first read, one for each instance', () => {
  const [one, other] = [new Page(), new Page()];
  expect(made).toBe(0);
  expect(one.project).toBe(one.project);
  expect(one.project).not.toBe(other.project);
});
it('lets a child add to its parent’s, by super', () => {
  const child = new Child();
  expect(child.project.by).toBe('child');
  expect(child.project).toBe(child.project);
});
it('is the same one through reactive()', () => {
  const page = new Page();
  const wrapped = reactive(page) as unknown as typeof page;
  expect(wrapped.project.id).toBe(page.project.id);
});
it('is worked out anew after $stopEffects()', () => {
  const page = new Page();
  const before = page.project;
  page.$stopEffects();
  expect(page.project).not.toBe(before);
});
it('stores what is no object, null and undefined among it', () => {
  let asked = 0;
  class $Of {
    constructor(readonly value: unknown) {}
    @cached get got(): unknown {
      asked += 1;
      return this.value;
    }
  }
  const Of = Reactive($Of);
  for (const value of [0, '', false, null, undefined, 7]) {
    const one = new Of(value);
    asked = 0;
    expect([one.got, one.got, one.got]).toEqual([value, value, value]);
    expect(asked).toBe(1);
  }
});
it('is stored in a class that is not reactive too', () => {
  class Plain {
    @cached get list(): number[] {
      return [1];
    }
  }
  const [one, other] = [new Plain(), new Plain()];
  expect(one.list).toBe(one.list);
  expect(one.list).not.toBe(other.list);
});
it('is returned through, where nothing compiles the @, as a ref is', () => {
  let made = 0;
  class $Cart {
    get shop(): { name: string; by?: string } {
      made += 1;
      return cached({ name: 'Oslo' });
    }
    get none() {
      made += 1;
      return cached(null);
    }
  }
  class $Child extends $Cart {
    override get shop() {
      return cached({ ...super.shop, by: 'child' });
    }
  }
  const [Cart, Child] = [Reactive($Cart), Reactive($Child)];
  const [one, other, child] = [new Cart(), new Cart(), new Child()];
  expect(one.shop).toEqual({ name: 'Oslo' });
  expect(one.shop).toBe(one.shop);
  expect(one.shop).not.toBe(other.shop);
  expect(child.shop).toEqual({ name: 'Oslo', by: 'child' });
  expect(child.shop).toBe(child.shop);
  made = 0;
  expect([one.none, one.none]).toEqual([null, null]);
  expect(made).toBe(1);
  const before = one.shop;
  one.$stopEffects();
  expect(one.shop).not.toBe(before);
});
it('is the only way: a name that begins with $ is a getter like any other', () => {
  class $Old {
    get $service() {
      return {};
    }
  }
  const one = new (Reactive($Old))();
  expect(one.$service).not.toBe(one.$service);
});
it('is known to the engine from another copy of ivue: a server’s, or `ivue/cached`', async () => {
  // @ts-expect-error a query makes the module anew, as a second copy is
  const copy = (await import('../cached?another')) as typeof import('../cached');
  expect(copy.cached).not.toBe(cached);
  class $Page {
    @copy.cached get kept(): object {
      return {};
    }
    get returned(): object {
      return copy.cached({ by: 'copy' });
    }
  }
  const one = new (Reactive($Page))();
  expect(one.kept).toBe(one.kept);
  expect(one.returned).toEqual({ by: 'copy' });
  expect(one.returned).toBe(one.returned);
});
