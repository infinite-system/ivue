---
title: API Reference
description: The complete public surface — runtime functions plus the class, component, and utility types that support them.
relatedPosts: [one-kilobyte-feature]
---

# API Reference

The entire public surface of the library, one entry per export. The *why*
behind each design is in the guide.

There are two entries:

- **`ivue`** is `Reactive`, `cached` and the types.
- **`ivue/extras`** has the helpers: `definePropTypes`, `propsWithDefaults`,
  `nestedProps`, `clone`, `isClass`, `LazyShared`, and `cached` again for code
  that has no Vue.

`dist/index.umd.js` is the `ivue` entry as a plain script, for
[a page with no build](/guide/getting-started#a-page-with-no-build).

## `Reactive(Class)`

Transforms a class's prototype **in place** — once, idempotently — and
returns the same constructor, typed as a reactive class.

```ts
function Reactive<C>(
  targetClass: C,
): ReactiveClass<C> & { Instance: ReactiveInstance<InstanceType<C>> }
```

What the transform does:

- Getters returning `ref()`/`computed()` become lazily-cached Refs/Computeds —
  created on first access, the same object forever after
  ([Reactive State](/guide/state)).
- Getters returning plain values de-optimize back to native prototype
  getters — the recommended default for derivations; reach for `computed()`
  only when the work is expensive or you need render suppression
  ([Computed & Watch](/guide/computed-watch)).
- Getters marked [`@cached`](#cached) keep whatever they return, a ref or
  not: the place of a composable or a store.
- Methods become lazily-bound, referentially-stable functions: `this` is
  always correct, `instance.method === instance.method` is always true.
- Injects `$watch`, `$watchEffect` and `$stopEffects` on the prototype.
- **Idempotent** — safe to call many times and at every level of an
  inheritance chain; each prototype is processed once.

```ts
class $Counter {
  get count() {
    return ref(0)
  }
  increment() {
    this.count.value++
  }
}
const Counter = Reactive($Counter)

new Counter().increment()
```

For anything with a future — parents, children, cross-file references —
export through the [namespace pattern](/guide/modules).

## `@cached` {#cached}

A getter whose result is stored. It runs at its first read, and later reads
hand out what it returned.

```ts
import { cached } from 'ivue';

class $Page {
  // one for each class that reads it, through that class's own overrides
  @cached static get NAMES(): string[] {
    return ['title', 'author'];
  }

  // one for each instance, until $stopEffects()
  @cached protected get project() {
    return useProjectStore();
  }
}
```

- **Static getters** of any class are stored for each class that reads them. A
  child never sees its parent's result. `super.NAMES` runs the parent's getter
  for the child.
- **Instance getters** are stored for each instance. In a `Reactive()` class
  the value is one of the engine's cells, and `$stopEffects()` clears it.
- **It never refreshes.** What has to change is a ref.
- **Any value is kept,** `undefined` among them. A getter that throws stores
  nothing.
- **Both kinds of decorators work:** the standard one, and the one TypeScript
  compiles under `experimentalDecorators`.

A server takes it from `ivue/extras`, which imports no Vue.

### `cached(value)`

Where nothing compiles the `@`, a getter of a `Reactive()` class returns its
value through `cached()`, the way it returns a `ref()`:

```js
class $Cart {
  get shop() {
    return cached({ name: 'Oslo' });
  }
}
```

Only an instance getter of a `Reactive()` class knows a value returned this
way. The guide is [Statics & @cached](/guide/static).

## `instance.$watch(source, callback, options?)`

Same signature as Vue's
[`watch`](https://vuejs.org/api/reactivity-core.html#watch), but the
watcher registers in the instance's **own lazily-created, detached effect
scope** — owned by the instance, not by whichever component constructed it.
Use it for instances that outlive components; component-scoped instances
use plain `watch` in the constructor instead
([Lifecycle & Teardown](/guide/lifecycle-teardown)).

```ts
const stop = instance.$watch(
  () => instance.count.value,
  (count, oldCount) => console.log(count, oldCount),
)
stop() // stop just this watcher
```

The scope is allocated on the first `$watch`/`$watchEffect` call only —
pure-data instances that never watch allocate nothing.

## `instance.$watchEffect(effect, options?)`

Vue's `watchEffect`, registered in the same lazy per-instance scope.
Returns the stop handle.

```ts
instance.$watchEffect(() => render(instance.width.value, instance.height.value))
```

## `instance.$stopEffects(options?)`

Disposes the instance, in order:

1. stops the effect scope — every `$watch` / `$watchEffect` watcher;
2. clears all cached Refs/Computeds, bound methods and what `@cached` keeps,
   so the instance can be garbage-collected.

```ts
instance.$stopEffects()                 // stop + clear (disposal is a reset)
instance.$stopEffects({ reset: false }) // stop the watchers ONLY
```

Accessing a member after the default call re-materializes it fresh — the
initializers run again. With `{ reset: false }` every cached cell survives
with its current value: the watchers die, the state stays, and the
instance can `$watch` again in a fresh scope — the suspend/resume pattern
(keep watcher wiring in a `startWatchers()` method the constructor calls,
and resuming is one call). There are no teardown hooks — richer cleanup is
an ordinary method of yours that does its own work and then calls
`$stopEffects()` ([Lifecycle & Teardown](/guide/lifecycle-teardown)).

## `definePropTypes(types)` — from `ivue/extras`

Returns the prop types it is given, and nothing else. Passed through a call,
`required: true` keeps the type `true`. In a bare object TypeScript widens it
to `boolean`, and a required prop would read as optional.

```ts
import { definePropTypes } from 'ivue/extras';

const types = definePropTypes({
  title: { type: String, required: true },
  size: { type: Number },
});
```

## `propsWithDefaults(defaults, typedProps, cloner?)` — from `ivue/extras`

Merges plain default values into `defineComponent`-style prop definitions,
wrapping object and array defaults in factory functions that copy their
plain containers for each component instance.

```ts
import { propsWithDefaults } from 'ivue/extras';

const props = propsWithDefaults(
  { size: { w: 10, h: 10 }, label: 'box', items: [] },
  {
    size:  { type: Object },
    label: { type: String },
    items: { type: Array },
  },
)
```

- **Default cloner:** `clone` copies acyclic plain-object and array
  trees. Nested callbacks, class constructors, class instances and other
  opaque objects (`Map`, `Set`, `Date`, typed arrays) retain their references.
- **`cloner` override:** pass `structuredClone` for supported data when
  built-in objects need independent copies or the data contains cycles.
  A custom cloner can supply other ownership rules.
- Required props and primitive/function/class defaults pass through
  unwrapped.

## `clone(value)` — from `ivue/extras`

The configuration copier used by `propsWithDefaults` and `nestedProps`.
It recursively copies plain objects and arrays, preserving sparse array
holes and null object prototypes. Other values retain their identity,
including nested class constructors and callbacks. Container trees must
be acyclic; opaque objects remain shared.

```ts
function clone<T>(value: T): T
```

## `nestedProps(props, defaults, customCloner?)` — from `ivue/extras`

Fills every nested object prop from the class's own defaults, in place,
at the seam where props enter the class, and returns the props typed as
complete (`NestedProps<P, D>`; `NestedPartial<T>` is what a page may
pass). Vue resolves a default only when a prop is absent, so a supplied
partial object arrives with its sibling leaves gone; this completes it.
Arrays are taken whole. `customCloner` is the copy policy for each
default branch written in, the same knob `propsWithDefaults` has:
`clone` by default, `structuredClone` for `Date`/`Map`/`Set` copies, the
identity only when the caller owns a fresh tree per instance.

```ts
function nestedProps<P extends object, D extends object>(
  props: P,
  defaults: D,
  customCloner?: (value: unknown) => unknown
): NestedProps<P, D>
```

## `Static(Class)` — from `ivue/extras`

**Deprecated.** `Static($X)` returns a subclass of `$X`. Its static methods are
bound to the class they are read from, and its static `$` getters are kept for
each class. Classes that use it still work.

A class is published as itself now. [`@cached`](#cached) keeps what a static
getter works out, and a static that uses `this` is called on its class. The
three steps are on
[Statics & @cached](/guide/static#classes-written-with-static).

## `LazyShared<T>` — from `ivue/extras`

```ts
class LazyShared<T> {
  constructor(make: () => T);
  get value(): T; // constructs on first read, then memoizes
  reset(): void; // drop the value; the next read constructs again
}
```

The **shared-store cell** for statics. It has two properties no other
member has together:

- `@cached` keeps one value **for each class** — right for memos and
  per-class tuning, wrong for a shared store: a subclass reading it gets
  a store of its own.
- A plain `static readonly` field is shared and never forks — but its
  initializer runs at **module load**, so constructing another
  namespace's class there races import cycles.
- `LazyShared` is both: the field eagerly stores the CELL (load-safe —
  a thunk evaluates nothing), the thunk runs on the first `.value`
  read (cycle-safe — every module in any import cycle has finished
  loading), and memoization lives inside the cell (fork-safe — no
  receiver, subclass included, can fork it).

```ts
import { LazyShared } from 'ivue/extras';

class $SearchRegistry {
  // ONE backend for the whole hierarchy — the field IS the pin
  protected static readonly sharedBackend = new LazyShared(
    () => new SearchBackend.Class(),
  );

  static search(text: string) {
    return this.sharedBackend.value.search(text);
  }
}

export namespace SearchRegistry {
  export const $Class = $SearchRegistry;
  export let Class = $Class;
}
```

Guarantees:

- A thunk that reads its own cell (directly or through another cell)
  throws a **named cycle error** instead of a bare stack overflow.
- A thunk that throws leaves the cell **retryable, never poisoned** —
  the next read runs the thunk again.
- `reset()` exists for tests and process recomposition; production
  code never resets.

The pattern in full — when a store is shared, and when each class has
its own — is in
[Caches, Registries & self](/guide/caches-and-registries).

## `isClass(value)` — from `ivue/extras`

```ts
function isClass(value: any): boolean
```

`true` for ES classes, `false` for arrow functions, normal functions, and
non-functions. Used internally by `propsWithDefaults`; exported because it
keeps being useful.

## Types

All types are erased from production output. The first group supports ivue's
extensible-component architecture directly; the later groups are available
when an application needs their narrower transformations.

### Extensible component types

| Type | Meaning |
|---|---|
| `ExtractPropDefaultTypes<O>` | Extracts the resolved prop values from a Vue runtime props object and marks every key as assigned, matching a defaults object consumed by `propsWithDefaults()` |
| `ExtractEmitTypes<T>` | Converts an object of emit validators into the overloaded emit function accepted by `defineEmits` and class constructors |
| `ExtendSlots<T>` | Keeps every slot in `T` and adds typed `before--*` and `after--*` extension slots around each one |

These three types keep inherited props, emits, and slots aligned as a component
grows. The complete pattern and examples live in
[Extensible Components](/guide/extensible-components).

### Reactive class types

| Type | Meaning |
|---|---|
| `ReactiveInstance<T>` | `T` plus `$watch`/`$watchEffect`/`$stopEffects`, with ref-returning getters re-typed as **writable** — the type of every unwrapping surface (`defineExpose`, `reactive()` interop) |
| `ReactiveClass<C>` | Preserves `C`'s constructor parameters and produces `ReactiveInstance<InstanceType<C>>` |

### Props utility types

| Type | Meaning |
|---|---|
| `VuePropsObject` | The runtime-props shape accepted by `propsWithDefaults()`: `Record<string, { type; default?; required? }>` |
| `VuePropsWithDefaults<T>` | The output shape of `propsWithDefaults()`, with every descriptor's `default` key present in the type |

### General utility types

These exports are optional conveniences. Applications can use their own
equivalents without changing how ivue works.

| Type | Meaning |
|---|---|
| `AnyFn` | Any callable function type |
| `RecordToUnion<T>` | Converts a record into the union of its value types |
| `ValueOf<T, K>` | Selects the value type at key `K` |
| `UnionToIntersection<U>` | Converts a union into an intersection |
| `PrefixKeys<T, P>` | Remaps every string key in `T` with prefix `P` |
| `FnParameter<F, K>` | Selects parameter `K` from function `F` |
| `IFnParameters<T, K>` | Extracts the full parameter tuple from function member `K` of `T` |
| `IFnParameter<T, P, K>` | Selects parameter `K` from function member `P` of `T`, including optional members |

## The formal specification

Each guarantee the engine maintains — its mechanism, and what it makes
impossible — is on [The Invariants Behind ivue](/reference/invariants).
