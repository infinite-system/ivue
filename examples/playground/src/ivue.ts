import {
  effectScope,
  isRef,
  toRaw,
  watch,
  watchEffect,
  type Ref,
} from 'vue';
import { CACHED, Kept } from './cached';

export { cached } from './cached';

/**
 * Constants & Helpers
 */
const hasOwn = Object.hasOwn;
const getPrototypeOf = Object.getPrototypeOf;
const getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
const getOwnPropertyNames = Object.getOwnPropertyNames;
const defineProperty = Object.defineProperty;
const objectPrototype = Object.prototype;

// Identity symbols are global so every bundled copy agrees with objects
// stamped by another copy of the engine.
const RAW = Symbol.for('ivue.raw'); // Per-instance back-pointer to the raw object
const SCOPE = Symbol.for('ivue.scope'); // Lazily-created per-instance effect scope
// Marks a prototype level as "Reactified"; its VALUE is the list of
// engine-created instance-cache symbols for that level, so teardown can
// remove exactly the engine's cells and nothing else.
const PROCESSED = Symbol.for('ivue.processed');

/**
 * Resolve the TRUE raw instance from whatever `this` the engine was entered
 * with — the raw object itself, a Vue `reactive()` proxy, or a foreign proxy
 * chain such as Vue's component expose proxy.
 *
 * Neither primitive is sufficient alone:
 *
 * - `toRaw(this)` cannot unwrap a foreign (non-Vue-reactive) proxy — e.g.
 *   Vue's component expose proxy — so it can return the proxy unchanged.
 * - The RAW back-pointer read through a Vue reactive proxy comes back
 *   DEEP-WRAPPED: a reactive proxy wraps symbol-keyed object reads in
 *   `reactive(raw)`. Binding a method (or computed closure) to that wrapped
 *   value poisons the per-instance cache with ref-unwrapping `this`
 *   semantics — `this.x.value` then crashes, because `this.x` auto-unwraps
 *   to the plain value.
 *
 * So: try `toRaw()` first (one step for the common reactive-proxy path —
 * consulting the pointer first costs a wrap+unwrap round-trip per access),
 * and fall back to the pointer, normalized with `toRaw()`, for everything
 * `toRaw()` cannot see through.
 */
function resolveRaw(self: any, inner = self.__v_raw) {
  const unwrapped = inner ? toRaw(inner) : self;
  if (unwrapped !== self) {
    // Genuine Vue reactive proxy. Stamp the back-pointer (once, directly on
    // the raw — no proxy set traps) so foreign proxy chains can still
    // resolve the true raw through it.
    return unwrapped[RAW] ?? (unwrapped[RAW] = unwrapped);
  }
  // `self` is the raw object itself, or a foreign proxy over it.
  const viaPointer = self[RAW];
  if (viaPointer) {
    // A pointer read through a proxy chain may come back deep-wrapped —
    // normalize; on the raw object it is already the raw itself.
    return viaPointer === self ? viaPointer : toRaw(viaPointer);
  }
  // First-ever engine access on a plain raw instance (direct `new Class()`).
  return (self[RAW] = self);
}

/**
 * Convert a method to a lazy-bound prototype method.
 *
 * The bound function is created once, on first access, and cached on the raw
 * object under a unique per-(prototype,key) symbol — giving referentially
 * stable, correctly-bound methods with zero per-instance construction cost.
 */
function convertToLazyBoundMethod(
  proto: any,
  key: string,
  superKey: symbol,
  originalFn: (...args: any[]) => any,
) {
  defineProperty(proto, key, {
    configurable: true,
    enumerable: false,
    get(this: any) {
      // Bound already, and asked of the instance itself: one lookup
      const inner = this.__v_raw;
      let raw = this;
      if (inner === undefined && this[RAW] === this) {
        const bound = this[superKey];
        if (typeof bound === 'function') return bound;
      } else raw = resolveRaw(this, inner);

      return raw[superKey] ?? (raw[superKey] = originalFn.bind(raw));
    },
    set(this: any, newFn: any) {
      resolveRaw(this)[superKey] = newFn;
    },
  });
}

/**
 * Convert a getter to a lazily-cached Ref cell.
 *
 * Only ever called when the descriptor has a getter, so `originalGetter` is
 * always defined here. A getter that returns any Ref — ref(), shallowRef(),
 * computed() (a ComputedRef IS a Ref) — is cached under the instance symbol
 * (stable reactive identity); a getter that returns a plain value
 * de-optimizes back to a native getter on the prototype, removing all
 * overhead for future instances. One marked `@cached` keeps whatever it
 * returns, a Ref or not, read the way a Ref cell is.
 */
function convertToLazyRef(
  proto: any,
  key: string,
  superKey: symbol,
  getter: (this: any) => any,
  originalSetter: ((this: any, v: any) => any) | undefined,
) {
  const cachedGetter = (getter as any)[CACHED];
  /** Whether an instance has stored what this getter returned: from then on it is no plain getter. */
  let isStored = false;
  const set =
    originalSetter &&
    function (this: any, v: any) {
      return originalSetter.call(resolveRaw(this), v);
    };

  defineProperty(proto, key, {
    configurable: true,
    enumerable: false,
    get(this: any) {
      // The way nearly every read goes: `this` is the instance itself, and the
      // cell is there. A Vue proxy is told apart first, since a lookup through it
      // is tracked, and hands a Ref out unwrapped.
      // An object made of a proxy (Object.create) says nothing of it; that it is
      // not the instance the cells were stored on, it can't hide.
      const inner = this.__v_raw;
      let raw = this;
      if (inner === undefined && this[RAW] === this) {
        // Only what is to be kept is ever stored, so it is handed out unasked:
        // a value may refuse every question, as another site's window does.
        const cell = this[superKey];
        if (cell !== undefined) return cell;
      } else raw = resolveRaw(this, inner);

      // 1. Check cache
      if (superKey in raw) return raw[superKey];

      // 2. Execute original
      if (cachedGetter) return (raw[superKey] = cachedGetter.call(raw));
      const result = getter.call(raw);

      // 3. Handle result
      const isKept = result instanceof Kept;
      if (isKept || isRef(result)) {
        isStored = true;
        return (raw[superKey] = isKept ? result.value : result);
      }

      // DE-OPTIMIZATION: It's just a value. Restore a native getter on the
      // prototype, removing the wrapper overhead for all future instances.
      if (!isStored)
        defineProperty(proto, key, {
          configurable: true,
          enumerable: false,
          get(this: any) {
            const value = getter.call(resolveRaw(this));
            return value instanceof Kept ? value.value : value;
          },
          set,
        });

      return result;
    },
    set,
  });
}

/**
 * Create a reactive class.
 * @param targetClass The class to make reactive.
 * @returns A reactive version of the class (the same class, transformed in place).
 */
export function Reactive<C extends new (...args: any) => any>(
  targetClass: C,
): ReactiveClass<C> & { Instance: ReactiveInstance<InstanceType<C>> } {
  const chain: any[] = [];

  let targetPrototype = targetClass.prototype;
  while (targetPrototype && targetPrototype !== objectPrototype) {
    chain.push(targetPrototype);
    targetPrototype = getPrototypeOf(targetPrototype);
  }

  // Process Base -> Child
  chain.reverse();

  for (const prototype of chain) {
    // OPTIMIZATION: Skip if this prototype layer is already "Reactified".
    // This handles diamond inheritance and multiple Reactive children safely.
    if (hasOwn(prototype, PROCESSED)) continue;

    const names = getOwnPropertyNames(prototype);

    const cacheKeys: symbol[] = [];

    for (const key of names) {
      if (key === 'constructor') continue;
      const desc = getOwnPropertyDescriptor(prototype, key)!;

      if (typeof desc.value === 'function') {
        // A fresh symbol per (prototype,key). Because each prototype level gets
        // its own symbol, a child override and its `super` counterpart cache
        // under different keys and never collide.
        const superKey = Symbol(key);
        cacheKeys.push(superKey);
        convertToLazyBoundMethod(prototype, key, superKey, desc.value);
      } else if (desc.get) {
        const superKey = Symbol(key);
        cacheKeys.push(superKey);
        convertToLazyRef(prototype, key, superKey, desc.get, desc.set);
      }
    }

    // The marker carries the level's engine cache keys (see PROCESSED above).
    defineProperty(prototype, PROCESSED, { value: cacheKeys });
  }

  // Inject the $watch/$watchEffect/$stopEffects helpers. The guard is an
  // IDEMPOTENCY SENTINEL only — one key stands for the whole trio, so a
  // repeated Reactive() call (diamond imports, duplicate bundled engine
  // copies) skips re-injection. It is NOT override protection: the $-helper
  // names are reserved engine API (richer cleanup is an ordinary method
  // that calls $stopEffects() itself — ivue never auto-calls user code).
  if (!hasOwn(targetClass.prototype, '$stopEffects')) {
    /**
     * `$watch` and `$watchEffect`: Vue's own, with their signatures, in this
     * instance's effect scope. The scope is made at the first use, so a class
     * that never watches pays nothing.
     */
    for (const [name, register] of [
      ['$watch', watch],
      ['$watchEffect', watchEffect],
    ] as Array<[string, (...args: any[]) => unknown]>)
      defineProperty(targetClass.prototype, name, {
        enumerable: false,
        configurable: true,
        writable: true,
        value: function (this: any, ...args: any[]) {
          const raw = resolveRaw(this);
          const scope =
            raw[SCOPE] ?? (raw[SCOPE] = effectScope(true /* detached */));
          return scope.run(() => register(...args));
        },
      });

    /**
     * Tear down the instance: stop its effect scope (any watchers created via
     * $watch) and drop all cached cells so refs/computeds become collectable —
     * the next touch re-materializes fresh cells (disposal is a reset).
     * Pass { reset: false } to stop the watchers ONLY: every cached cell
     * survives with its current value, and the instance can $watch again in a
     * fresh scope. No hooks — ivue never calls user code; compose richer
     * cleanup as an ordinary method that does its own work and then calls
     * $stopEffects().
     */
    defineProperty(targetClass.prototype, '$stopEffects', {
      enumerable: false,
      configurable: true,
      writable: true,
      value: function (this: any, options?: { reset?: boolean }) {
        const raw = resolveRaw(this);
        try {
          const scope = raw[SCOPE];
          if (scope) scope.stop();
        } finally {
          // SCOPE is ivue-owned but is not a method/getter cache key.
          delete raw[SCOPE];

          // { reset: false } = stop watchers only; cells keep their
          // values (a `return` here would swallow a throwing stop()).
          if (options?.reset !== false) {
            // Each processed prototype's PROCESSED marker carries the
            // symbols it may cache on an instance. Walk Child -> Base and
            // remove only those known keys.
            let prototype = getPrototypeOf(raw);
            while (prototype && prototype !== objectPrototype) {
              for (const cacheKey of prototype[PROCESSED])
                delete raw[cacheKey];
              prototype = getPrototypeOf(prototype);
            }
          }
        }
      },
    });
  }

  return targetClass as any;
}

/**
 * Type Utilities
 */
type GetterKeys<T> = {
  [K in keyof T]: T[K] extends (...args: any[]) => any
    ? never
    : T[K] extends undefined
      ? never
      : K;
}[keyof T];

type GetterReturn<T, K extends keyof T> = T[K] extends (...args: any[]) => any
  ? never
  : T[K];
type WritableComputedLike = Ref<any> & { set: (...args: any[]) => any };
type IsWritableGetter<R> =
  R extends Ref<any> ? true : R extends WritableComputedLike ? true : false;

type WritableGetters<T> = {
  [
    K in GetterKeys<T> as IsWritableGetter<GetterReturn<T, K>> extends true
      ? K
      : never
  ]-?: T[K];
};

/**
 * The members `Reactive()` installs on every instance's prototype. A raw
 * class body cannot see them (the transform runs after the class is typed),
 * so a class that calls them merges this interface into its own instance
 * type — one declaration beside the class, zero runtime:
 *
 *   class $Session { constructor() { this.$watch(…) } }
 *   interface $Session extends ReactiveHelpers {}
 */
export interface ReactiveHelpers {
  /** Register a watcher in the instance's lazy effect scope (same signature as Vue `watch`). */
  $watch: typeof watch;
  /** Register a watchEffect in the instance's lazy effect scope (same signature as Vue `watchEffect`). */
  $watchEffect: typeof watchEffect;
  /** Stop the instance's effect scope and drop cached cells (the next
   * touch re-materializes). `{ reset: false }` stops watchers only —
   * every cached cell survives with its current value. */
  $stopEffects: (options?: { reset?: boolean }) => void;
}

export type ReactiveInstance<T> = T & WritableGetters<T> & ReactiveHelpers;

export type ReactiveClass<C extends new (...args: any) => any> = {
  [Key in keyof C]: C[Key];
} & (new (...args: ConstructorParameters<C>) => ReactiveInstance<InstanceType<C>>);
