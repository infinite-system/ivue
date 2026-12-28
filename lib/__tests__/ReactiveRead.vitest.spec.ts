import {
  isReadonly,
  isRef,
  reactive,
  readonly,
  ref,
  shallowReactive,
  shallowRef,
  watchEffect,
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
