# ivue@3.0.0 — @cached replaces $ and Static(), reads up to 5.7× as fast, a shorter standard

One decorator, `@cached`, keeps what a getter returns, on an instance and on a
class. It replaces two older ways: a getter whose name begins with `$`, and
`Static()`. Reading a ref, a method or a kept value is 2.6 to 5.7 times as fast
as before. The entry got smaller all the same, from 1,087 bytes to 1,015. The
standard was written again, at a third of its length.

Some code has to change. Each change under [Breaking](#breaking) is a search
through your project.

### Faster

| Nanoseconds | 2.6 | 3.0 | |
| --- | --- | --- | --- |
| Read a ref | 16.4 | 4.1 | 4.0× |
| Read a method and call it | 14.9 | 5.7 | 2.6× |
| Read a kept value (`$x` before, `@cached` now) | 13.4 | 2.3 | 5.7× |
| Read a ref through `reactive()` | 54.0 | 47.0 | 1.1× |
| Read a class's kept value | 4.3 | 2.3 | 1.8× |
| Call a static method | 5.2 | 0.7 | 7.5× |

The first three rows go through 1,000 objects, each with several members in
use. The last two compare a class wrapped by `Static()` with the same class as
it is.

Measured in Chromium 149 with Vue 3.5, each time in a fresh page. The two
versions took turns, and the numbers are medians of nine rounds. A second copy
of 2.6 ran beside them, and came within 1% of the first on every row. Making an
object costs what it did, and so does the first read of a member.

Where it comes from:

- **The usual read is settled in the getter.** The object itself asks, and the
  value is there. 2.6 looked for the object behind a Vue proxy at every read,
  even where there was no proxy.
- **A static method is a plain method again.** `Static()` put a getter in front
  of each one. Wrapping a class took 2.2 microseconds, and nothing is wrapped
  now.

### Why `$` and `Static()` go

**The behaviour hung on a name.** `get $rows()` was kept and `get rows()`
was not. Renaming a getter turned the keeping off, and nothing said so: the code
still worked, and ran its body at every read. `@cached` stands on the line above
the getter, where a reader looks, and the getter has a plain name.

**It worked only inside a wrapper.** A static `$names` was kept if somebody had
remembered `Static()`. Without it the same line made a new table each time.
`@cached` doesn't need a wrapper. It works on an instance, on a class, and on a server
with no Vue.

**The wrapper made a second class around yours.** A tool that printed a class
or looked for its parent had to see past it. Each static method went through a
getter that bound it. That getter is also where `super.method()` called itself
without end.

What `Static()` gave in return was `rows.map(Words.Class.drawn)`, a method handed
on without its class. Now that is written as a call:

```ts
rows.map((row) => Words.Class.drawn(row));
```

### A standard you can read in one sitting

The standard is what a person or an AI agent reads before writing a class. In
2.6 it had 1,367 lines. It is written again from the start:

- **442 lines, 2,900 words** where there were 9,200. An agent reads it whole.
- **One class to copy stands at the top,** with every kind of member in its
  place. The rules that follow explain that class.
- **Each rule is said once.** Its reason and its measurement moved to the page
  [The Standard Operating Manual](https://ivue.dev/guide/standard), under "Why
  each rule".
- **The page and the skill are one file.** The page shows the skill itself, so
  the two can't disagree.
- **Its samples compile and run.**

`npx ivue skill` installs it.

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

### Fixed

- **`super.method()` in a static override calls the parent's method** in a class
  wrapped by `Static()`. It used to call itself without end.

### Size and tests

The `ivue` entry is 1,015 bytes gzipped, with `@cached` in it. It was 1,087. The
build refuses more than 1,024. `ivue/extras` is 1.2 kB. All 559 tests pass, and
every line and branch of the library is tested.
