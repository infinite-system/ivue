import {
  customRef,
  effect,
  isReadonly,
  isRef,
  reactive,
  readonly,
  ref,
  shallowReactive,
  shallowReadonly,
  shallowRef,
  watchEffect,
  type Ref,
} from 'vue';
import { describe, expect, it } from 'vitest';
import { Reactive } from '../Reactive';

const inner = () => ref(5);

class $Box {
  get count() {
    return ref(1);
  }
  /** A cell whose value is a ref itself. */
  get holder() {
    const cell = shallowRef<unknown>(null);
    cell.value = inner();
    return cell;
  }
}
const Box = Reactive($Box);

class $Counter {
  get count() {
    return ref(0);
  }
  add(by = 1) {
    this.count.value += by;
    return this;
  }
  name() {
    return 'counter';
  }
}
const Counter = Reactive($Counter);

class $Loud extends Counter {
  override name() {
    return `loud ${super.name()}`;
  }
}
const Loud = Reactive($Loud);

describe('a method that is bound already', () => {
  it('is the same function at every read, and works taken off its instance', () => {
    const counter = new Counter();
    const { add } = counter;
    expect(counter.add).toBe(add);
    add();
    add(2);
    expect(counter.count.value).toBe(3);
  });

  it('is the instance’s own through every kind of proxy, whoever asks first', () => {
    for (const wrap of [reactive, shallowReactive, readonly]) {
      const counter = new Counter();
      const byProxy = (wrap(counter) as unknown as typeof counter).add;
      expect(counter.add).toBe(byProxy);
      expect((wrap(counter) as unknown as typeof counter).add).toBe(byProxy);
      byProxy(4);
      expect(counter.count.value).toBe(4);
    }
  });

  it('never belongs to another instance', () => {
    const [one, other] = [new Counter(), new Counter()];
    one.add();
    other.add(5);
    expect([one.count.value, other.count.value]).toEqual([1, 5]);
    expect(one.add).not.toBe(other.add);
  });

  it('reaches its parent’s by super, at the first call and after it', () => {
    const loud = new Loud();
    expect([loud.name(), loud.name()]).toEqual(['loud counter', 'loud counter']);
  });

  it('that was replaced on an instance is the one replaced, there alone', () => {
    const [mocked, other] = [new Counter(), new Counter()];
    mocked.name();
    mocked.name = () => 'mocked';
    expect([mocked.name(), other.name()]).toEqual(['mocked', 'counter']);
  });
});

describe('a ref that is there already', () => {
  it('is the same ref at every read, on the instance itself', () => {
    const box = new Box();
    expect(isRef(box.count)).toBe(true);
    expect(box.count).toBe(box.count);
  });

  it('is handed out unwrapped once by reactive(), at the first read and after it', () => {
    const box = new Box();
    const wrapped = reactive(box) as unknown as { count: number };
    expect([wrapped.count, wrapped.count]).toEqual([1, 1]);
    expect(isRef(box.count)).toBe(true);
  });

  it('that holds a ref reads through reactive() the same at every read', () => {
    const box = new Box();
    const wrapped = reactive(box) as unknown as { holder: unknown };
    const first = wrapped.holder;
    expect(wrapped.holder).toBe(first);
    expect(box.holder).toBe(box.holder);
    expect(isRef(box.holder.value)).toBe(true);
  });

  it('stays itself through shallowReactive(), and unwritable through readonly()', () => {
    const box = new Box();
    expect(shallowReactive(box).count).toBe(box.count);
    const seen = readonly(box) as unknown as { count: number };
    expect([seen.count, seen.count]).toEqual([1, 1]);
    expect(isReadonly(seen)).toBe(true);
  });

  it('is followed by an effect that reads it through reactive()', () => {
    const box = new Box();
    const wrapped = reactive(box) as unknown as { count: number };
    const told: number[] = [];
    watchEffect(() => told.push(wrapped.count), { flush: 'sync' });
    box.count.value = 2;
    wrapped.count; // read again, now by the short way
    box.count.value = 3;
    expect(told).toEqual([1, 2, 3]);
  });
});

describe('a read through reactive() of what is there already', () => {
  class $Source {
    asked = 0;
    get value() {
      return customRef((track) => ({
        get: () => {
          track();
          return (this.asked += 1);
        },
        set: () => undefined,
      }));
    }
    act() {
      return 1;
    }
  }
  const Source = Reactive($Source);

  it('asks a customRef once', () => {
    const source = new Source();
    const wrapped = reactive(source) as unknown as { value: number };
    void wrapped.value;
    const before = source.asked;
    void wrapped.value;
    expect(source.asked).toBe(before + 1);
  });

  it('has an effect follow the ref and the names it read, and no key of the engine', () => {
    const counter = new Counter();
    const wrapped = reactive(counter) as unknown as {
      count: number;
      add: unknown;
    };
    void [wrapped.count, wrapped.add];
    const followed: unknown[] = [];
    effect(() => void [wrapped.count, wrapped.add], {
      onTrack: ({ key }) => followed.push(key),
    });
    expect(followed.filter((key) => typeof key === 'symbol')).toEqual([]);
    expect(followed).toHaveLength(3);
  });
});

it('a ref that holds a ref loses one layer, and never two, through an object made of a reactive()', () => {
  const box = new Box();
  const made = Object.create(reactive(box)) as { holder: Ref<number> };
  const first = made.holder;
  expect(isRef(first)).toBe(true);
  expect(made.holder).toBe(first);
  expect(made.holder.value).toBe(5);
});

// Vue's own name, and no public one: `Reactive()` reads it once to tell a proxy from the instance itself.
it('is told a proxy from the instance by what Vue answers to __v_raw', () => {
  const raw: { __v_raw?: unknown } = {};
  expect(raw.__v_raw).toBe(undefined);
  for (const wrap of [reactive, shallowReactive, readonly, shallowReadonly])
    expect((wrap(raw) as typeof raw).__v_raw, wrap.name).toBe(raw);
});
