export * from './Reactive';
// Types cost nothing: a component's props are typed from here, and made by `ivue/extras`.
export type {
  VuePropsObject,
  VuePropsWithDefaults,
  AnyFn,
  RecordToUnion,
  ValueOf,
  UnionToIntersection,
  PrefixKeys,
  ExtractEmitTypes,
  ExtractPropDefaultTypes,
  ExtendSlots,
  FnParameter,
  IFnParameters,
  IFnParameter,
} from './props';
