---
title: The Standard Operating Manual
description: The complete ivue operating manual, the same text an AI agent loads as a skill, and under it the reason and the measurement behind each rule.
relatedPosts: [ban-private, reactive-framework-for-the-ai-era, uniformity-is-a-measuring-device, patterns-the-author-never-wrote]
---

# The Standard Operating Manual

The first half of this page is the `/ivue` skill itself, the text an AI agent
reads before it writes a class. Nothing is copied: the page shows
[the skill's own file](https://github.com/infinite-system/ivue/blob/main/.claude/skills/ivue/SKILL.md).
The second half, [Why each rule](#why-each-rule), holds the reasons and the
measurements, which an agent doesn't need and a person may ask for.

::: info Install it as a skill
One command copies the skill into your project, in the version of the ivue
you have installed:

```sh
npm install ivue        # first: the command ships inside the package
npx ivue skill          # Claude Code: .claude/skills/ivue/
npx ivue skill --all    # and every other agent the project already uses
```

`--all` looks for `.cursor/`, `.github/` and `AGENTS.md`, and adds nothing for
a tool you don't use. `--cursor`, `--copilot` and `--agents` name one.
:::

<p class="skill-begins" aria-hidden="true"><span>Skill begins</span></p>

<!--@include: ../../.claude/skills/ivue/SKILL.md{8,}-->

<p class="skill-begins" aria-hidden="true"><span>Skill ends</span></p>

## Why each rule

### State is a getter that returns a ref

`Reactive()` changes the class once, when it is made, and never the instances.
The first read of `height` runs the getter, and the ref it returns is stored on
the instance. Every later read hands out that ref. A state nobody reads is
never made, so an instance with fifty of them that shows two pays for two.

A field, `height = ref(4)`, would make all fifty at once, in each instance, and
a child could not replace one without the parent's having been made first.

### Whatever follows from state is a plain getter

Vue tracks refs, not the functions between them. A getter that reads a ref is
tracked through that ref, so it needs nothing of its own. When its first run
returns a plain value, the engine stops looking for one to store, for every
instance.

A `computed()` costs about 300 bytes an instance. A list
of ten thousand rows with five computeds each holds 15 MB of caches for sums
that take a nanosecond.

A named getter is free, and that is what makes "no logic in the template" a
rule that can be kept. With a `computed()` for each condition, nobody does.

### A kept value says so

`@cached` is a word on the line above, where a reader looks. The value is stored
the way a ref is, and a read costs no more:

| Nanoseconds a read, over 1,000 objects | |
| --- | --- |
| A ref | 5.0 |
| A bound method | 4.6 |
| A `@cached` value | 1.9 |
| A ref read through `reactive()`, one object | 52 |

Measured in Chromium 149, the median of nine rounds. The last row is why an
instance is never wrapped in `reactive()` for its own class. Each read would go
through Vue's proxy.

### The file holds imports, the class and the namespace

Whatever stands beside a class is out of a child's reach. A `const` at the top
of the file can't be overridden, isn't inherited, and stays the old one when a
test puts another class in `X.Class`. On the class the same value is one word
away from being replaced. Types cost nothing at run time, so they may stand in
the namespace, where they are read as `Box.Row`.

The contract, `propsTypes`, `propsDefaults`, `props` and `emits`, is on the
class for the same reason. A child adds a prop with `super`, and
`defineProps(Box.Class.props)` is handed an object that exists, so the compiler
never has to follow a type into another file.

They are always getters, since a contract is what gets merged between classes.
Defaults have to be new at each read: one array shared by all instances is the
bug Vue's own factory functions exist to prevent. `propsWithDefaults` writes
those functions for you.

### A constant is a field, unless it reads something else

A static getter runs its body at every read. One that returns a table makes the
table anew each time, which in a function called for each sample of each track
was a measurable part of every frame. A field is one object for the life of the
class, and a child replaces it all the same.

A field is worked out while the files are still loading. Its own class and its
parent are there by then. Another class may not be, when two files import each
other. `@cached static get` waits for the first read, when everything is loaded.

`readonly MAX = 15` has the type `15`. Without `: number` a child's `7` is
refused.

What a child gets of its own and what all share is decided by the form.
`@cached` gives each class its own, worked out through its own overrides. A
registry must be one, and a child that read a new, empty one would lose every
entry without a word, so it is a field.

### An instance asks `self`

`Box.Class` names whichever class stands there now. `this.constructor` is the
class this instance was made of. A tooltip that read its delay from
`Tooltip.Class` kept `0.4` in a child that had set `0.1`. TypeScript types
`constructor` as a bare `Function`, so there is one cast, and `self` is where
it stands.

A read of `self` costs about 2 ns. In a loop, `const { self } = this;` above it
brings that to nothing.

### Another class is read inside a body

`Other.Class.fn()` in a method runs long after every file has loaded, so two
classes may use each other in any order. It also finds the class that stands
there at that moment, which is how a test, a plugin or a hot reload replaces it.
Read at the top of a file it can be `undefined`, and it is never replaced.

`extends Other.$Class` is the exception. A class has to have its parent when it
is made, and `$Class` never changes.

### `private` is banned

`private` stops nobody at run time. The one it stops is the person extending the
class, whose only way on is to copy the file. `protected` keeps a member out of
templates and callers and leaves the door open to children. With
`noImplicitOverride` a parent that renames a member breaks each child's build at
that very line.

### One class behind each template

A second place for logic beside the class can't be inherited or tested without
mounting. A condition with a name is found by that name, is tested by reading
it, and is changed by a child in one place.

One event has one handler for the same reason. `onPointerUp` bound to
`pointercancel` as well leaves a child no way to treat a cancel differently,
except by asking the event what it is.

A ref reached by the instance, `v-if="box.isOpen"`, is an object, and an object
is true. Taken out of the instance in `<script setup>` it is unwrapped by Vue in
every position. So all are taken out, and what is still written with a dot is
never a ref.

### `computed` and `watch` make one call

The function handed to them is stored for each instance, with whatever it
closes over. One that only calls a method stores next to nothing, and the method
can be called in a test and overridden by a child.

`computed(this.sortRows)` works until `sortRows` gets a parameter. Vue hands the
previous value to it.

### Who ends a watcher

A plain `watch` in a constructor belongs to the component being set up, and goes
with it. An instance that lives longer has no component, so `this.$watch` keeps
its watchers in a scope of its own, made at the first use. Vue can't see that
scope. Whoever made the instance ends it, by `$stopEffects()`.

ivue calls none of your methods. A class with sockets closes them in a method of
its own, and calls `$stopEffects()` there.

### `Instance` is for surfaces that unwrap

`defineExpose` and `reactive()` hand a ref out as its value and take a write to
it. TypeScript sees a getter with no setter and refuses the write. `Instance`
takes the `readonly` off, and the type says what happens. Everywhere else the
instance is raw, and its type is `Model`.

### State by key

A getter stands for one member, and a million cells have no names. A `Map` of refs
makes a ref when somebody reads a key. A write to a key nobody reads makes
nothing and tells nobody. The [flyweight grid](/guide/flyweight) holds 20 million
cells this way, at 4.7 bytes a cell. A ref stays in the map until it is
deleted. The class needs a way to release them.

### The hot loop

In a scene of 37 tracks, working out the shared geometry once for each batch took
8,880 lookups to 240. Sampling every 250 ms, and letting the browser fill in the
rest, took 35,000 keyframes to 2,000. Taking a read out of the loop comes after
both.

### Names

In a file where `c` is a cell, then a column, then a value, each reader works
out which. `cell`, `column` and `cellValue` leave nothing to work out. An alias
in a `v-for` is a name like any other.
