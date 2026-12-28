import type { ExtractPropTypes } from 'vue';
import { clone } from './clone';

/**
 * Vue props interface in defineComponent() style.
 */
export type VuePropsObject = Record<
  string,
  { type: any; default?: any; required?: boolean }
>;

/**
 * Vue Props with default properties declared as existing and having values.
 */
export type VuePropsWithDefaults<T extends VuePropsObject> = {
  [K in keyof T]: {
    type: T[K]['type'];
    default: T[K]['default'];
    required?: boolean;
  };
};

/**
 * Determines if the value is a JavaScript Class.
 * Note that class is a class function in JavaScript.
 *
 * @param val Any value
 * @returns boolean If it's a JavaScript Class returns true
 */
export function isClass(val: any): boolean {
  if (typeof val !== 'function') return false; // Not a function, so not a class function either

  if (!val.prototype) return false; // Arrow function, so not a class

  // Finally -> distinguish between a normal function and a class function
  if (Object.getOwnPropertyDescriptor(val, 'prototype')?.writable) {
    // Has writable prototype
    return false; // Normal function
  } else {
    return true; // Class -> Not a function
  }
}
/**
 * Creates props with defaults in defineComponent() style.
 *
 * Merge defaults regular object with Vue types object
 * declared in defineComponent() style.
 *
 * This is made so that the defaults can be declared "as they are"
 * without requiring objects to be function callbacks returning an object.
 *
 * // You don't need to wrap objects in () => ({ nest: { nest :{} } })
 * // You can just delcare them normally.
 * const defaults = {
 *    nest: {
 *      nest
 *    }
 * }
 *
 * This function will create the Vue expected callbacks for Objects, Arrays & Classes
 * but leave primitive properties and functions intact so that
 * the final object is fully defineComponent() style compatible.
 *
 * The default cloner copies acyclic plain-object and array trees while
 * retaining callbacks, class constructors and opaque objects by reference.
 * For independent Map/Set/Date values or cyclic data, pass a `customCloner`
 * such as `structuredClone` when the values support it.
 *
 * @param defaults Regular object of default key -> values
 * @param typedProps Props declared in defineComponent() style with type and possibly required declared, but without default
 * @param customCloner Optional cloner used for object/array defaults (defaults to clone)
 * @returns Props declared in defineComponent() style with all properties having default property declared.
 */
export function propsWithDefaults<T extends VuePropsObject>(
  defaults: Record<string, any>,
  typedProps: T,
  // Optional: Choose different ownership semantics for opaque objects or cycles.
  customCloner?: (val: any) => any,
): VuePropsWithDefaults<T> {
  // NON-MUTATING: descriptor objects are routinely SHARED between props
  // maps (`{ ...baseParamsTypes, extra }` — the spread copies the outer
  // object but every inner `{ type }` descriptor stays the same reference).
  // Writing `.default` in place would silently rewrite the base component's
  // defaults; each descriptor is copied instead.
  const result: Record<string, any> = {};
  for (const prop in typedProps) {
    const def = defaults?.[prop];
    const typed = typedProps[prop];
    result[prop] = { ...typed };

    if (typed.required || def === undefined) continue;

    if (typeof def === 'object' && def !== null) {
      result[prop].default = () =>
        customCloner ? customCloner(def) : clone(def);
    } else {
      if (isClass(def)) {
        result[prop].default = () => def;
      } else {
        result[prop].default = def;
      }
    }
  }
  return result as VuePropsWithDefaults<T>;
}

/**
 * Component-authoring type utilities (types only — erased at build time).
 * These complement `propsWithDefaults` for the params/defaults component
 * architecture: object-declared emits, extensible slots, and precise
 * handler-parameter extraction.
 */

/** Any JavaScript function of any type. */
export type AnyFn = (...args: any[]) => any;

/** Convert Record to Union Type. */
export type RecordToUnion<T extends Record<string, any>> = T[keyof T];

/** Gets object T property by key K. */
export type ValueOf<T extends Record<any, any>, K extends keyof T> = T[K];

/** Convert Union Type to Intersection Type. */
export type UnionToIntersection<U> = (
  U extends any ? (k: U) => void : never
) extends (k: infer I) => void
  ? I
  : never;

/** Prefix keys of an interface T with a prefix P. */
export type PrefixKeys<T, P extends string | undefined = undefined> = {
  [K in Extract<keyof T, string> as P extends string ? `${P}${K}` : K]: T[K];
};

/** Extracts object-declared emit validators into the emit-function interface. */
export type ExtractEmitTypes<T extends Record<string, any>> =
  UnionToIntersection<
    RecordToUnion<{
      [K in keyof T]: (evt: K, ...args: Parameters<T[K]>) => void;
    }>
  >;

/**
 * Extract properties as all-assigned (non-optional) because every one of
 * them carries a default — the honesty check: a declared type without a
 * default is a compile error. Props declared `required: true` are FILTERED
 * OUT automatically (a required prop can never carry a default —
 * propsWithDefaults skips them at runtime), so no manual `Omit` is needed;
 * a deliberately default-free OPTIONAL prop is declared `key: undefined`,
 * stating the ruling in the defaults object itself. The `required: true`
 * literal survives `typeof` only through generic inference — declare the
 * types map with `definePropTypes({...})`, never as a bare object const.
 */
export type ExtractPropDefaultTypes<O> = {
  [K in keyof O as O[K] extends { required: true }
    ? never
    : K]: K extends keyof ExtractPropTypes<O> ? ExtractPropTypes<O>[K] : never;
};

/**
 * Identity helper for a prop-TYPES map. Exists for one reason: in a bare
 * `const propsTypes = {...}`, TypeScript widens `required: true` to
 * `boolean`, which blinds ExtractPropDefaultTypes' required-key filter —
 * generic inference through this call preserves the literal. Costs
 * nothing at runtime.
 */
export function definePropTypes<T extends VuePropsObject>(types: T): T {
  return types;
}

/**
 * Extend a slots interface T with prefixed 'before--' & 'after--' slots to
 * create fully extensible wrapped components.
 */
export type ExtendSlots<T> = PrefixKeys<T, 'before--'> &
  T &
  PrefixKeys<T, 'after--'>;

/** Get function arguments Parameters<F> parameter by index K. */
export type FnParameter<F extends AnyFn, K extends number> = Parameters<F>[K];

/** Get interface T property K's function arguments as Parameters. */
export type IFnParameters<
  T extends Record<any, any>,
  K extends string,
> = Parameters<Required<Pick<T, K>>[K]>;

/** Get interface T property P's function parameter by index K. */
export type IFnParameter<
  T extends Record<any, any>,
  P extends keyof T,
  K extends number,
> = FnParameter<NonNullable<T[P]> extends AnyFn ? NonNullable<T[P]> : never, K>;
