// ComposableExample.ts — the route's ONE model. It hosts the two demos
// behind `@cached` getters: a class that HOSTS a composable (Pointer over
// useMouse) and a class PUBLISHED as one (GroceryList over the same
// UndoHistory that useUndoHistory() hands a composable consumer).
import { cached, Reactive } from '../../ivue';
import { GroceryList } from './GroceryList';
import { Pointer } from './Pointer';

class $ComposableExample {
  constructor() {
    // First touch INSIDE setup on purpose: useMouse's listeners must land
    // in the component's scope so unmount cleans them up.
    void this.pointer;
  }

  @cached get pointer() {
    return new Pointer.Class();
  }

  @cached get list() {
    return new GroceryList.Class();
  }

  get history() {
    return this.list.history;
  }
}

export namespace ComposableExample {
  export const $Class = $ComposableExample; // raw — children `extends` this
  export let Class = Reactive($Class); // reactive — you `new` this
  export type Instance = typeof Class.Instance; // defineExpose type & reactive() interop
}
