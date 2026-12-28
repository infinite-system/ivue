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
