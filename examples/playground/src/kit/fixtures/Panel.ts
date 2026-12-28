import type { ExtractPropTypes, PropType } from 'vue';
import { Reactive } from '../../ivue';
import { definePropTypes, propsWithDefaults, type ExtractPropDefaultTypes } from '../../props';
import { nestedProps } from '../../nestedProps';
import { Static } from '../../Static';
import { Kit } from '../Kit';
import { KitContainer } from '../KitContainer';
import { Card } from './Card';
import CardView from './Card.vue';

// A root above the card: two levels, so an override can reach a leaf two
// hops down through `subkit`.
class $Panel extends KitContainer.$Class<Panel.Roles> {
  static override get $kit(): Panel.Roles {
    return {
      Card: { view: CardView, namespace: Card }
    };
  }

  static get propsTypes() {
    return definePropTypes({
        titles: { type: Array as PropType<string[]> },
        kit: { type: Object as PropType<Kit.Entry<typeof Panel>> }
      });
  }

  static get propsDefaults(): ExtractPropDefaultTypes<typeof $Panel.propsTypes> {
    return { titles: [], kit: undefined };
  }

  static get props() {
    return propsWithDefaults(this.propsDefaults, this.propsTypes);
  }

  constructor(public props: Panel.Props) {
    super();
    nestedProps(props, this.self.propsDefaults);
  }

  protected override get self() {
    return this.constructor as typeof $Panel;
  }

  get titles(): string[] {
    return this.props.titles;
  }

  itemsFor(title: string): string[] {
    return [`${title}-alpha`, `${title}-beta`];
  }
}

export namespace Panel {
  /** the roles this class composes — declared, so a view's props and this kit never name each other's inferred types */
  export type Roles = { Card: Kit.Entry<$Panel, undefined, typeof Card> };
  export const $Class = Static($Panel);
  export let Class = Reactive($Class);
  export type Instance = typeof Class.Instance;
  export type Props = ExtractPropTypes<typeof $Class.props>;
}
