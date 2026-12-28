/**
 * Under this a `@cached` getter has what it computes, so `Reactive()` stores and
 * reads an instance's the way it does a Ref cell. One for every copy of ivue.
 */
export const CACHED = Symbol.for('ivue.cached');

/**
 * What `cached(value)` hands a getter to return: `Reactive()` stores the value,
 * and never the wrapping. Told by its class, since a value may refuse to be
 * asked anything.
 */
export class Kept {
  constructor(readonly value: any) {}
}

/**
 * A getter whose result is stored: worked out at the first read, and handed out
 * at every read after it. A static one has a result for each class that reads
 * it, one of an instance a result for each instance, until `$stopEffects()`.
 *
 *   class $Fields {
 *     @cached static get NAMES() {
 *       return ['first_name', ...this.OWN];
 *     }
 *   }
 *   class $ContactFields extends $Fields {
 *     @cached static override get NAMES() {
 *       return [...super.NAMES, 'email'];
 *     }
 *   }
 *
 *   class $Page {
 *     @cached get quasar() {
 *       return useQuasar();
 *     }
 *   }
 *
 * A class that extends another has a result of its own, worked out through its
 * own overrides, and `super` reaches the parent's getter: the result is stored
 * under a symbol of the accessor, never under its name.
 *
 * It never refreshes. A value that has to change is state, and belongs in a ref.
 *
 * It takes both forms of decorators: the standard one, and the older one a
 * compiler uses under `experimentalDecorators`. In a page with no build step,
 * where a browser reads no `@`, a getter of a `Reactive()` class returns its
 * value through it, the way it returns a `ref()`; a class's own values are
 * static fields there:
 *
 *   class $Page {
 *     static NAMES = ['first_name'];
 *     get quasar() {
 *       return cached(useQuasar());
 *     }
 *   }
 */
export function cached<Value>(
  getter: () => Value,
  context: GetterContext,
): () => Value;
export function cached(
  target: object,
  key: string | symbol,
  descriptor: PropertyDescriptor,
): PropertyDescriptor;
export function cached<Value>(value: Value): Value;
export function cached(
  getterOrTarget: unknown,
  contextOrKey?: GetterContext | string | symbol,
  descriptor?: PropertyDescriptor,
): unknown {
  if (!contextOrKey) return new Kept(getterOrTarget);

  const compute = (descriptor ? descriptor.get : getterOrTarget) as (
    this: object,
  ) => unknown;
  const storedUnder = Symbol(compute.name);

  function read(this: { [storedUnder]?: Stored }): unknown {
    const stored = this[storedUnder];
    // One found through the prototype chain is a parent's, not this class's own.
    // The owner is asked first, being quicker. Vue's proxy of an object is not
    // the owner, and has the object's own all the same
    if (stored?.owner === this || Object.hasOwn(this, storedUnder))
      return stored!.value;
    const value = compute.call(this);
    Object.defineProperty(this, storedUnder, {
      configurable: true,
      value: { owner: this, value },
    });
    return value;
  }

  (read as unknown as Record<symbol, unknown>)[CACHED] = compute;

  return descriptor ? { ...descriptor, get: read } : read;
}

/** What a standard decorator is told of a getter, by the part read here: no compiler library is asked for. */
export interface GetterContext {
  readonly kind: 'getter';
  readonly name: string | symbol;
}

interface Stored {
  owner: object;
  value: unknown;
}

/** `@cached` alone: what a server takes, where no `Reactive()` stores a value returned through it. */
export interface CachedDecorator {
  <Value>(getter: () => Value, context: GetterContext): () => Value;
  (
    target: object,
    key: string | symbol,
    descriptor: PropertyDescriptor,
  ): PropertyDescriptor;
}
