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
it('is asked for by a call where nothing compiles the @', () => {
  class $Fields {
    static get NAMES() {
      return ['first_name'];
    }
    get quasar() {
      return {};
    }
  }
  cached($Fields, 'NAMES');
  cached($Fields.prototype, 'quasar');
  const Fields = Reactive($Fields);
  expect(Fields.NAMES).toBe(Fields.NAMES);
  const [one, other] = [new Fields(), new Fields()];
  expect(one.quasar).toBe(one.quasar);
  expect(one.quasar).not.toBe(other.quasar);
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
