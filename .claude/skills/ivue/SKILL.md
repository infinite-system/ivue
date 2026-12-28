---
name: ivue
description: Use when writing or editing ivue `Reactive()` classes, converting a Vue component or composable to ivue, or resolving any `.value`-in-template, `defineExpose`/`reactive()` instance-typing, `$watch`, `@cached`, own-statics (`self`) or namespace-export question. The operating manual for class-based Vue 3 reactivity.
---

# ivue

Reactive logic is a plain `class $X`, published by a namespace as `Class = Reactive($Class)`.
Three lines carry everything else:

- **State is a getter that returns a ref.** It is made at its first read and is `.value` everywhere.
- **What follows from state is a plain getter.** It costs nothing and is reactive by what it reads.
- **The namespace is the seam.** Others read `X.Class` late, so it can be replaced; children extend `X.$Class`.

`ivue` must be a dependency (or a local module that re-exports it; never both). The reasons and measurements
behind each rule are on https://ivue.dev/guide/standard.

## The class: copy this shape

One file holds imports, the class, the namespace, and nothing else. Members in this order: statics,
constructor, state, props, derived, methods.

```ts
import { computed, onMounted, ref, shallowRef, watch, type ExtractPropTypes, type PropType, type ShallowUnwrapRef } from 'vue';
import { cached, Reactive, type ExtractEmitTypes, type ExtractPropDefaultTypes } from 'ivue';
import { definePropTypes, propsWithDefaults } from 'ivue/extras';
import { useProjectStore } from './project.store';

class $Box {
  // ===== CONTRACT: always four getters =====
  static get propsTypes() {
    return definePropTypes({
      title: { type: String as PropType<string>, required: true },
      size: { type: Number as PropType<number> },
      maxHeight: { type: Number as PropType<number> },
    });
  }
  /** Every optional prop stands here; `undefined` says "no default, on purpose". */
  static get propsDefaults(): ExtractPropDefaultTypes<typeof $Box.propsTypes> {
    return { size: this.DEFAULT_SIZE, maxHeight: undefined };
  }
  static get props() {
    return propsWithDefaults(this.propsDefaults, this.propsTypes);
  }
  static get emits() {
    return { close: (title: string) => true };
  }

  static readonly DEFAULT_SIZE: number = 400;

  /** The class this instance was made of, a child's where it is a child's. */
  protected get self() {
    return this.constructor as typeof $Box;
  }

  // The constructor runs where you `new`: in setup() it IS setup code.
  constructor(
    public props: Box.Props,
    public emit: Box.Emits,
  ) {
    watch(() => this.height.value, (height) => this.onResize(height));
    onMounted(() => this.focus());
  }

  // ===== STATE =====
  get height() {
    return ref(4);
  }
  get rows() {
    return shallowRef<Box.Row[]>([]); // replaced whole; a change inside tells nobody
  }
  get boxEl() {
    return ref<HTMLElement | null>(null);
  }

  // ===== DERIVED: plain getters =====
  get title() {
    return this.props.title;
  }
  get hasTitle() {
    return this.title !== '';
  }
  get area() {
    return this.props.size * this.height.value;
  }

  // computed() only for expensive work, a result that must stop a re-render, or a
  // ref somebody needs to hold. Its body is one call.
  get sortedRows() {
    return computed(() => this.sortRows());
  }

  // A store, a composable, another model: `@cached` keeps what it returns, one for each instance.
  @cached protected get project() {
    return useProjectStore();
  }

  // ===== METHODS =====
  sortRows() {
    return [...this.rows.value].sort((row, other) => other.score - row.score);
  }

  grow() {
    this.height.value++;
  }

  focus() {
    this.boxEl.value?.focus();
  }

  onResize(height: number) {
    /* … */
  }
}

export namespace Box {
  export const $Class = $Box; // children `extends` this
  export let Class = Reactive($Class); // you `new` this; tests and plugins replace it
  export type Instance = typeof Class.Instance; // the type of every unwrapping surface

  export type Props = ExtractPropTypes<typeof $Class.props>;
  export type Emits = ExtractEmitTypes<typeof $Class.emits>;
  export type Exposed = ShallowUnwrapRef<Instance>;
  export interface Row {
    id: string;
    name: string;
    score: number;
  }
}
```

- The namespace holds identity and **types** alone, derived from the class. No `const`, `let` or `function` in it, or
  beside the class: a child could not override it.
- A class with no component has no contract. One that is never `new`ed, a bag of functions, is
  `export let Class = $Class`, with no `Reactive()`.
- A getter returns a ref always or never. One that first returns a plain value is a plain getter from then on, for every
  instance, and a ref it returns later is a new one at each read.
- A parent's constructor runs before a child's fields are set. What it needs of a child is a getter or a method.
- Where classes hold raw instances of each other, add `export type Model = InstanceType<typeof Class>` for
  collections and parameters. `Instance` is for unwrapping surfaces alone.
- Generic: `export let Class = Reactive($Class) as unknown as typeof $Class;` and
  `export type Instance<T extends Item> = ReactiveInstance<$Scroller<T>>;` Its component casts the one prop no runtime map
  can say: `defineProps(Scroller.Class.props) as unknown as Scroller.Props<T>`.

## A plain getter, not `computed()`

**A getter is already reactive.** While a template, a watcher or a `computed` runs, Vue notes every ref that is read, however
many getters lie between. `area` reads `height.value`, so whoever draws `area` is drawn again when `height` changes.
`computed()` adds nothing to that. It adds a **cache**, and a cache has a price:

| | Plain getter | `computed()` |
| --- | --- | --- |
| Reactive | yes | yes |
| Memory | none: it stands once on the class | about 300 bytes for each instance |
| Each read | runs its body | checks whether the cache still holds, then hands it out |
| Extended by a child | yes: `super.total + 1` | yes: `computed(() => super.total.value + 1)`, one more cache for each level |

For `this.width * this.height.value` the check costs as much as the sum. So derive by getters, as many as make the code
read well: a name for a condition is free. Take `computed()` when you can say which of these three it is for:

1. **The work is expensive,** and read more often than it changes: sorting or filtering a long list.
2. **The result often stays the same while its refs change,** and drawing again is what costs: `scrollTop` moves with every pixel,
   `firstRow` only now and then.
3. **Somebody needs a ref to hold:** a `v-model` with a setter, a prop or a composable that takes a ref.

```ts
get fahrenheit() {
  return computed({
    get: () => this.toFahrenheit(),
    set: (degrees: number) => this.setFahrenheit(degrees),
  });
}
```

## The component: copy this shape

```vue
<script lang="ts" setup>
import { Box } from './Box';

const props = defineProps(Box.Class.props);
const emit = defineEmits(Box.Class.emits) as Box.Emits;

const box = new Box.Class(props, emit);

const {
  // state refs
  height,
  // computed refs
  sortedRows,
  // element refs
  boxEl,
} = box;

defineExpose(box as Box.Instance);
</script>

<template>
  <input ref="boxEl" v-model.number="height" />
  <h2 v-if="box.hasTitle">{{ box.title }}</h2>
  <li v-for="row in sortedRows" :key="row.id">{{ row.name }}</li>
  <button @click="box.grow()">Area {{ box.area }}</button>
</template>
```

- **One component, one class.** `<script setup>` wires and does nothing else: no `ref`, `computed`, `watch`, hook or function
  beside the instance. A leaf that only draws needs no class.
- **Every ref the template touches is destructured; nothing else is.** `v-if="box.someRef"` is always true. A getter
  or method stays dotted, which also tells the reader what it is.
- **No logic in the template.** A condition, a text put together, a disabled state, a width: each is a getter or a method
  named for what it means (`box.canEdit`, `box.sendLabel`, `media.exists(index)`). Structure stays: `v-if` on a name, `v-for`.
- An item of a `v-for` keeps its refs: `item.title.value`. A component that replaces its instance destructures nothing.
- A state name never equals a prop's: it would hide the prop.
- Slots are a type, `Box.Slots`, given to `defineSlots<Box.Slots>()`.
- Vue fills in a prop that is absent, never the missing part of an object that is there. For a prop of settings the
  constructor says `this.props = nestedProps(props, this.self.propsDefaults)` (`ivue/extras`), once.
- One event, one handler, named for it: a cancel has `onPointerCancel`, though its body is one line.
- Type a template ref to it as `ShallowUnwrapRef<Box.Instance>`; read it with `?.`, since it is null until mounted.

## Statics: where a constant lives

| What it is | Form |
| --- | --- |
| Data: a number, a word, a table | `static readonly MAX: number = 15` (say the wide type, so a child may say another) |
| Worked out from other statics, or from another class | `@cached static get NAMES()` |
| Has to be asked anew each time: the contract, the browser, the time | `static get` |
| One thing all share: a registry | `static readonly entries = new Map()` |
| The same, but making it needs another class | `static readonly backend = new LazyShared(() => new Backend.Class())`, read `.value` |

```ts
import { cached } from 'ivue';

class $ContactFields extends Fields.$Class {
  static override readonly MAX: number = 7;
  @cached static override get NAMES() {
    return [...super.NAMES, 'email'];
  }
}
```

- `@cached` works its getter out at the first read and stores it: a static's for each class that reads it, through that
  class's own overrides, an instance's for each instance, until `$stopEffects()`. It never refreshes: what has to change
  is state, and a ref.
- A field is set while files are still loading. One that reads another class can meet `undefined`: use `@cached`.
- A registry behind `@cached` would be a new, empty one for each child. It is a field.
- **An instance reads its own statics by `this.self.MAX`,** never `Box.Class.MAX`, which would miss a child's. Two reads or
  a loop: `const { self } = this;`. A child that adds statics writes `self` again with its own type. Only its own class
  reads a static? Then a plain instance getter is enough.
- **An override keeps what the parent promised.** Over a field stands a field (`{ ...super.TABLE, mine: 1 }`) or a `@cached`
  getter, the same object at each read. Over a `static get` stands a getter, a new one at each.

## Calling another class

- **`Other.Class.fn()`, inside a body, never at the top of a file.** That reads the class of the moment, and import circles
  stop mattering. `extends Other.$Class`, never `Other.Class`.
- **A static that uses `this` keeps its class:** `rows.map((row) => Words.Class.drawn(row))`, not `rows.map(Words.Class.drawn)`.
  In a hot loop take the class out, `const words = Words.Class;`. One without `this` may be taken out itself.
- An **instance's** methods are bound: `@click="box.grow"` and `addEventListener('x', box.onX)` are safe.
- Extend a component by its class, overriding by name, never by functions around it. Every override says `override`
  (`noImplicitOverride`). Extend a contract by `super`; whoever adds a prop writes the line of `props` again:

```ts
class $TaggedBox extends Box.$Class {
  static override get propsTypes() {
    return definePropTypes({ ...super.propsTypes, tag: { type: String as PropType<string> } });
  }
  static override get propsDefaults(): ExtractPropDefaultTypes<typeof $TaggedBox.propsTypes> {
    return { ...super.propsDefaults, tag: '' };
  }
  static override get props() {
    return propsWithDefaults(this.propsDefaults, this.propsTypes);
  }
}
```

- Never `private`: `public` is for templates and callers, `protected` for children.

## Watching, and who ends it

| The instance | Watch by | Ended by |
| --- | --- | --- |
| lives with a component | plain `watch`, `watchEffect`, `onMounted` in the constructor | the component |
| outlives it: a store, an entity | `this.$watch`, `this.$watchEffect` | its owner, by `$stopEffects()` |

```ts
class $Session {
  constructor() {
    this.startWatchers();
  }

  startWatchers() {
    this.$watch(() => this.user.value, (user) => this.onUser(user));
  }

  dispose() {
    this.disconnect();
    this.$stopEffects(); // the watchers end, and the refs begin anew at the next read
  }
}
interface $Session extends ReactiveHelpers {} // types $watch and its two siblings
```

- The source is a function: `watch(() => box.area, …)`. `watch(box.area, …)` watches a dead number.
- A callback and a `computed` hold one call to a method. Never `computed(this.sortRows)`: Vue hands it the old value.
- Made inside a component or another scope, an instance that uses `this.$watch` can end with it:
  `getCurrentScope() && onScopeDispose(() => this.$stopEffects());`
- `$stopEffects({ reset: false })` ends the watchers and keeps the values, to be started again.
- ivue calls nothing by itself: no `init()`, no teardown.

## A store: one instance behind `use()`

```ts
class $AppStore {
  @cached protected static get shared(): AppStore.Instance {
    return new AppStore.Class(); // by the slot, so a test's double is what is made
  }
  static use(): AppStore.Instance {
    return this.shared;
  }
  get isSignedIn() {
    return ref(false);
  }
}

// whoever needs it
@cached protected get app() {
  return AppStore.Class.use();
}
```

What asks Vue who is being set up (`useQuasar`, `useRouter`, `useRoute`, `useSlots`, any `inject`) must be read once in the
constructor, since a first read from a click comes too late: `constructor() { void this.quasar; }`.

Never a store in a field (`app = useApp()` runs too early), nor handed down as a prop. Props are for what differs
between instances. A store outlives components, so it watches by `this.$watch`. One to be read with no `.value` returns
`reactive(new AppStore.Class() as AppStore.Instance)` from `shared`; `use()` stays the one door.

## On a server, and in a page with no build

**A server, or code it shares with the app,** writes the same class and namespace, with `Class = $Class` and no
`Reactive()`. It has no Vue, so it takes `cached` from `ivue/extras`; the app takes it from `ivue`.

```ts
import { cached } from 'ivue/extras';

class $Rates {
  static readonly BASE: number = 1.25;
  @cached static get TABLE() {
    return [1, 2, 3].map((step) => step * this.BASE);
  }
}
export namespace Rates {
  export const $Class = $Rates;
  export let Class = $Class;
}
```

**A page with no build** loads `dist/index.umd.js` after Vue, as `ivue`, the extras on it too. A browser reads no `@`, so a getter returns its
value through `cached()`, as it returns a `ref()`; a class's own constants are static fields.

```html
<script src="https://unpkg.com/vue@3/dist/vue.global.prod.js"></script>
<script src="https://unpkg.com/ivue/dist/index.umd.js"></script>
<div id="app"><button @click="cart.add">{{ cart.count }} in {{ cart.shop.name }}</button></div>
<script>
  const { Reactive, cached } = ivue;

  class $Cart {
    static CURRENCIES = ['EUR', 'NOK'];
    get count() { return Vue.ref(0); }
    get shop() { return cached({ name: 'Oslo' }); }
    add() { this.count.value++; }
  }
  const Cart = Reactive($Cart);

  Vue.createApp({ setup: () => ({ cart: new Cart() }) }).mount('#app');
</script>
```

`{{ cart.count }}` is unwrapped; anywhere else in that template a ref is asked for its value, `v-if="cart.count.value"`.
Only a class made by `Reactive()` knows a value returned through `cached()`; everywhere else it is `@cached`.
It is returned at once, `return cached(value)`, and never held on to first.

## State by key

Cells, rows by id, anything whose names aren't known: a `Map` of refs. Reading makes the ref, writing only tells one that is there.

```ts
protected readonly versions = new Map<number, Ref<number>>();

protected track(cellKey: number) {
  let version = this.versions.get(cellKey);
  if (!version) this.versions.set(cellKey, (version = ref(0)));
  void version.value;
}
protected changed(cellKey: number) {
  const version = this.versions.get(cellKey);
  if (version) version.value++;
}
```

The values stand in plain storage; the refs only say "read again". Whoever makes them releases them.

## What is no state

- **Bookkeeping nothing draws** (a memo, a queue, scratch): a `readonly` container changed in place. A plain field that is
  assigned again tells nobody, and a ref nobody watches is waste.
- **A getter never asks the DOM.** A method measures once and puts the result in a `shallowRef`; the getter returns it.
- **In a hot loop** read once above the loop: the ref (`const { count } = this;`), the class, the table. Do less first
  (fewer samples, one result for each batch), then hoist.

## Naming and spacing

Words of the domain, whole: `row`, `cellValue`, `previousTotal`, never `r`, `cv`, `old`; in loops, callbacks, `v-for`
and tests as well. A yes or no is `isOpen`, `hasRows`. CAPITALS are constants nobody writes into.

Getters of one kind stand together without blank lines, as a table. A blank line comes before a comment, a body of several
lines, another kind, and every method.

## When it doesn't compile, or nothing happens

| You see | It is |
| --- | --- |
| `Cannot assign to 'x' because it is a read-only property` | that surface wants the type `X.Instance` |
| `Type 'boolean' is not assignable to type 'Ref<boolean>'` | `.value` is missing on the left |
| `'X' is possibly null` in a watch | `?.` on the template ref |
| `$watch` does not exist on type | `interface $X extends ReactiveHelpers {}` beside the class |
| A `v-if` that is always true | a ref reached by the instance: destructure it |
| A child's constant is ignored | read by `X.Class`, not by `this.self` |
| `Cannot read properties of undefined` while loading | another class read in a field or at the top of a file |
| A static's `this` is undefined | it was handed on without its class |
| "Invalid or unexpected token" in the browser, tests green | nothing compiles the `@`: `esbuild: { target: 'es2022' }` in Vite's config |

## Before you hand it over

1. State is a getter with a ref, read and written by `.value`; what follows is a plain getter; each `computed` has a reason.
2. The file is imports, class, namespace; the namespace holds types; every constant has its form from the table.
3. The component makes one instance, destructures its refs and only those, and its template holds no logic.
4. Own statics by `this.self`, other classes by `X.Class` inside a body, children from `$Class` with `override`.
5. Each watcher has whoever ends it. No `private`, no short names, no getter that measures.

Then `npx vite-node <ivue>/skills/ivue/ivue-standards-check.ts -- <your source folder>`.
