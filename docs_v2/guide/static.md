---
title: Statics & @cached
description: Where a class keeps its constants, tables and registries, and how @cached works a value out once for each class or instance that reads it.
relatedPosts: [module-level-state, discovered-not-invented, the-test-is-a-subclass]
---

# Statics & `@cached`

A class has values that all its instances share: a limit, a table of names, a
registry, a parser. In ivue they are statics of the class. A child class or a
test can say another value there. A constant beside the class is fixed for both.

This page says which form each kind takes. One of them is new to most readers:
`@cached`, a getter that is worked out once.

## The form for each kind {#where-a-constant-lives}

| What it is | Form |
| --- | --- |
| Data: a number or a table | `static readonly MAX: number = 15` |
| Worked out from other statics, or from another class | `@cached static get NAMES()` |
| Asked anew each time: a component's contract, or the time | `static get` |
| One thing every class shares: a registry | `static readonly entries = new Map()` |
| The same, when making it needs another class | `static readonly backend = new LazyShared(() => new Backend.Class())` |

The last two rows have a page of their own,
[Caches, Registries & self](/guide/caches-and-registries).

### Say the wide type

```ts
class $Upload {
  static readonly MAX_FILES: number = 15;
}

class $AvatarUpload extends $Upload {
  static override readonly MAX_FILES: number = 1;
}
```

Without `: number`, TypeScript gives the field the type `15`. The child's `1`
is then a compile error.

### A field runs while files load

A static field gets its value when its file loads. Another file may still be
waiting for its turn. A field that reads a class from there meets `undefined`.
A getter runs at its first read, when every file is there. So a value made from
another class takes `@cached`.

## `@cached` {#cached-static-getters}

```ts
import { cached } from 'ivue';

class $Fields {
  static readonly OWN: readonly string[] = [];

  @cached static get NAMES(): string[] {
    return ['first_name', 'last_name', ...this.OWN];
  }
}

class $ContactFields extends $Fields {
  static override readonly OWN: readonly string[] = ['phone'];

  @cached static override get NAMES(): string[] {
    return [...super.NAMES, 'email'];
  }
}

$ContactFields.NAMES; // ['first_name', 'last_name', 'phone', 'email']
$ContactFields.NAMES === $ContactFields.NAMES; // true: worked out once
$Fields.NAMES; // ['first_name', 'last_name']
```

The getter runs at its first read, and what it returned is stored. Later reads
hand out the stored value.

- **Each class has its own.** `$ContactFields` works `NAMES` out through its
  own `OWN`, whichever class is read first. A child that overrides nothing
  still gets a value of its own.
- **`super` reaches the parent's getter.** The parent's body then runs for the
  child: `this.OWN` in it is the child's.
- **It never refreshes.** A value that has to change is state, and state is a
  [ref](/guide/state).
- **Any value is kept,** `undefined` and `null` among them. A getter that
  throws is asked again at the next read.

ivue freezes nothing. A `Map` behind `@cached` can serve as a memo table that
each class fills for itself.

### On an instance

The same decorator keeps one value for each instance. That is the place of a
composable, a store, or another model:

```ts
import { useMouse } from '@vueuse/core';
import { cached } from 'ivue';

class $Pointer {
  @cached protected get mouse() {
    return useMouse();
  }
  get x() {
    return this.mouse.x;
  }
}
```

`useMouse()` runs once for each pointer. `$stopEffects()` clears the stored
value together with the instance's refs. Who ends the listeners of a composable
is on [Composables & Stores](/guide/composables#who-owns-the-composable-s-effects).

A getter's name means nothing to ivue. `get $mouse()` is a getter like any
other, and calls `useMouse()` at every read.

### What compiles the `@`

Browsers don't read decorators yet, so the build has to compile them. Vite
leaves them in place during development. One line in its config changes that:

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  esbuild: { target: 'es2022' },
});
```

`@cached` works as a standard decorator and as the older kind that TypeScript
compiles under `experimentalDecorators`. A page with no build at all has
[a form of its own](/guide/getting-started#a-page-with-no-build).

## A class of functions

Many classes are never constructed. They are a bag of functions for git, a
parser, the clock. Such a class is published as it is, with no `Reactive()`:

```ts
// GitCommands.ts
import { cached } from 'ivue';
import { execute } from './execute';

class $GitCommands {
  static readonly BINARY: string = 'git';

  @cached static get ENVIRONMENT(): Record<string, string> {
    return { GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: this.BINARY };
  }

  static stage(path: string) {
    return this.run(['add', '--', path]);
  }

  static run(argumentList: readonly string[]) {
    return execute(this.BINARY, argumentList, this.ENVIRONMENT);
  }
}

export namespace GitCommands {
  export const $Class = $GitCommands; // children `extends` this
  export let Class = $Class; // you call this; tests and plugins replace it
}
```

Everyone calls `GitCommands.Class.stage(path)`. `Class` is read at the moment
of the call. A test or a plugin that puts another class there is followed at
once.

### A static that uses `this` keeps its class

`stage` calls `this.run`. In `GitCommands.Class.stage(path)` the class stands
before the dot, and `this` is that class. Handed on by itself, the function
loses it:

```ts
paths.map((path) => GitCommands.Class.stage(path)); // right
paths.map(GitCommands.Class.stage); // `this` is undefined
```

A router's handler follows the same rule. The arrow also reads `Class` at each
request, so it follows a class that was replaced:

```ts
router.post('/stage', (request) => GitCommands.Class.stage(request.path));
```

A static that never says `this` may be taken off its class. An instance's
methods are [bound by `Reactive()`](/guide/state#methods), so
`@click="box.grow"` is safe.

### In a hot loop

Take the class out once, above the loop. Inside the function, so a replaced
class is still found:

```ts
function fill(rowCount: number, values: Float64Array) {
  const logic = SheetLogic.Class;
  for (let row = 0; row < rowCount; row++) values[row] = logic.valueOf(row);
}
```

## Reading your own statics

Inside a static, `this` is the class. An instance reads its class by `self`,
one getter that every class with statics has:

```ts
class $Tooltip {
  static readonly DWELL_SECONDS: number = 0.4;

  protected get self() {
    return this.constructor as typeof $Tooltip;
  }

  show() {
    this.startTimer(this.self.DWELL_SECONDS);
  }

  protected startTimer(seconds: number) {
    /* … */
  }
}
```

A child that says `0.1` is honoured. `Tooltip.Class.DWELL_SECONDS` would read
the parent's `0.4`.

## Testing

A test double is a child class. It overrides what the test needs, and
`GitCommands.Class` takes it:

```ts
class $RecordingGit extends GitCommands.$Class {
  static readonly calls: string[][] = [];

  static override run(argumentList: readonly string[]) {
    this.calls.push([...argumentList]);
    return '';
  }
}

GitCommands.Class = $RecordingGit;
GitCommands.Class.stage('src/index.ts');
$RecordingGit.calls; // [['add', '--', 'src/index.ts']]

GitCommands.Class = GitCommands.$Class; // put the real one back
```

TypeScript checks the double against the real class. A method that no longer
fits is a compile error. [The test is a subclass](/blog/the-test-is-a-subclass)
has the longer argument.

## On a server

A server writes the same class and namespace. It takes `cached` from
`ivue/extras`, an entry that works without Vue. Code shared by the server and
the app does the same.

```ts
import { cached } from 'ivue/extras';

class $Rates {
  static readonly BASE: number = 1.25;

  @cached static get TABLE(): number[] {
    return [1, 2, 3].map((step) => step * this.BASE);
  }
}

export namespace Rates {
  export const $Class = $Rates;
  export let Class = $Class;
}
```

A class calls another inside a function body, by `Orders.Class`. By then
every file has loaded, and two files may import each other. The
[Namespace Pattern](/guide/namespace-pattern) page has the details for Node.

`Class` is one answer for the whole process. A value that differs by request or
by tenant is passed as an argument.

## Classes written with `Static()`

`Static()` from `ivue/extras` is deprecated. Classes that use it still work. A
class moves on in these steps:

| With `Static()` | Now |
| --- | --- |
| `export const $Class = Static($X)` | `export const $Class = $X` |
| `static get $names()` | `@cached static get NAMES()` |
| `list.map(X.Class.format)`, where `format` uses `this` | `list.map((item) => X.Class.format(item))` |
| `Object.getPrototypeOf(X.$Class)`, to reach the class inside the wrapper | `X.$Class` |

The second row matters most. Without `Static()`, nothing keeps what
`static get $names()` returns, and a store made there is made again at every
read. The [checker](/guide/standard) refuses such a getter.

## See it running

- [Extensible Kernel](/examples/extensible-kernel): plugins extend a class by its namespace.
- [Flyweight Grid: 20M Cells](/examples/flyweight-grid): twenty million cells at 4.7 bytes each.
- [Invar, a terminal IDE](/examples/invar): 108,000 lines of classes in production.

A constant is a value somebody will one day want to change. On a class they can.
