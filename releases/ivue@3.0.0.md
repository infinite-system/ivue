# ivue@3.0.0 — @cached, a smaller `ivue` entry, a script for pages with no build

This release makes ivue smaller to learn. One decorator, `@cached`, keeps what
a getter returns, on an instance and on a class. It replaces two older ways: a
getter whose name begins with `$`, and `Static()`. The `ivue` entry is now
`Reactive` and `cached`, and the props helpers come from `ivue/extras`.

Some code has to change. Each change below is a search through your project.

### Breaking

**1. A getter whose name begins with `$` is a getter like any other.**

Before, `Reactive()` kept whatever `get $mouse()` returned. Now the getter runs
at every read, unless it returns a ref. A composable in it would be called
again each time. Mark the getter, and give it a plain name:

```ts
// 2.x
protected get $mouse() {
  return useMouse();
}

// 3.0
import { cached, Reactive } from 'ivue';

@cached protected get mouse() {
  return useMouse();
}
```

To find them, search for `get $`. The checker refuses each one. Static `$`
getters of a class wrapped by `Static()` still work.

**2. The props helpers moved to `ivue/extras`.**

`definePropTypes`, `propsWithDefaults`, `clone` and `isClass` come from there.
So does `@cached` for code that runs without Vue. Types such as
`ExtractPropDefaultTypes` and `ExtractEmitTypes` come from `ivue`, as before.

```ts
// 2.x
import { definePropTypes, propsWithDefaults, Reactive } from 'ivue';

// 3.0
import { Reactive } from 'ivue';
import { definePropTypes, propsWithDefaults } from 'ivue/extras';
```

**3. The checker's rules have changed.**

This is for projects that run the checker with a gate or a skip list of their
own. A name it no longer knows is refused, so replace these:

| 2.x | 3.0 |
| --- | --- |
| `the_anchor_is_static_only_when_statics_exist` | gone |
| `static_binds_methods_and_caches_dollar_getters_per_receiver` | gone |
| `a_composable_is_injected_by_a_one_call_dollar_getter` | `a_composable_is_injected_by_a_one_call_cached_getter` |
| `a_derived_static_getter_is_lower_camel_case` | `an_uncached_derived_static_getter_is_lower_camel_case` |

A gate that extends ours reads `this.GRAMMAR` and `this.FIXTURES` in place of
`this.$grammar` and `this.$fixtures`.

### Your build has to compile the `@`

Browsers don't read decorators yet, and Vite leaves them in place during
development. Add one line to its config:

```ts
export default defineConfig({
  plugins: [vue()],
  esbuild: { target: 'es2022' },
});
```

Without it the browser says "Invalid or unexpected token", while the tests
pass. `@cached` also works under TypeScript's `experimentalDecorators`.

### Deprecated

- **`Static()`** still works, and still comes from `ivue/extras`. The checker
  gives notice of it and refuses nothing. To move a class on:
  1. Write `export const $Class = $X`, without the call.
  2. Write `@cached static get NAMES()` for `static get $names()`. Do this in
     the same step: without `Static()`, nothing keeps the old getter's value.
  3. Call a static that uses `this` on its class:
     `rows.map((row) => Words.Class.drawn(row))`.
  4. Where code reached the raw class through the wrapper, with
     `Object.getPrototypeOf(X.$Class)`, write `X.$Class`. It is the raw class now,
     and one step up from it is its parent.

### Added

- **`@cached`** keeps what a getter returns. A static getter has a value for each
  class, worked out through that class's own overrides. An
  instance getter has one for each instance, until `$stopEffects()`. An object
  and Vue's proxy of it share one value.
- **`cached(value)`** does the same where nothing compiles the `@`: a getter
  of a `Reactive()` class returns its value through it.
- **`dist/index.umd.js`** is all of ivue as a plain script, everything of
  `ivue/extras` with it. A page loads it after Vue and has a global `ivue`.
- **New rules in the checker.** A getter named `$x` is refused where nothing
  keeps it. Some composables ask Vue who is being set up, as `useRouter`
  does. Those have to be read once in the constructor.
- **The checker takes a bare folder:**
  `npx vite-node node_modules/ivue/skills/ivue/ivue-standards-check.ts -- src`.
  In 2.x that command checked no file and reported success.

### Changed

- **Refs, bound methods and kept values are read faster.** A read of what is
  already there takes one lookup.
- **The standard is shorter.** `npx ivue skill` installs a much shorter
  manual, with the 3.0 shape.

### Fixed

- **`super.method()` in a static override calls the parent's method** in a class
  wrapped by `Static()`. It used to call itself without end.

### Measured

| Nanoseconds, over 1,000 objects | 2.6 | 3.0 |
| --- | --- | --- |
| Read a ref | 10.3 | 5.0 |
| Read a bound method and call it | 12.9 | 4.6 |
| Read a kept value (`$x` before, `@cached` now) | 12.2 | 1.9 |

Chromium 149, medians of nine rounds, the two versions in turns. Making an
object takes as long as before. Making a class takes about 0.2 microseconds
longer, once for each class.

The `ivue` entry is 1,015 bytes gzipped, with `@cached` in it. It was 1,087.
The build refuses more than 1,024. Every line and branch of the library is
tested.
