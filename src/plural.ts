/**
 * Plural names for scaffolded entities (`Delivery` → `Deliveries`).
 *
 * Entity names are PascalCase, so only the last word is pluralised
 * (`PurchaseOrder` → `PurchaseOrders`, `WorkOrderStatus` →
 * `WorkOrderStatuses`). The word rules are `@fastyoke/lang`'s, the same
 * table the `.yoke` pattern engine uses, so `fy app create` and
 * `fy app pattern` agree on a noun's plural.
 */
import { pluralizeWord } from '@fastyoke/lang';

/** Plural of a PascalCase (or plain) name: only its last word changes. */
export function pluralize(name: string): string {
  const m = /^(.*?)([A-Z]?[a-z0-9]+|[A-Z]+)$/.exec(name);
  if (!m) return `${name}s`;
  return m[1]! + pluralizeWord(m[2]!);
}

/**
 * The names the scaffold derives from an entity name.
 * - `plural`: display plural (`Deliveries`), used in headings.
 * - `route`: URL segment (`deliveries`).
 * - `listHook`: the list hook's stem (`useDeliveries`). When the plural
 *   equals the singular (`Series`, `Equipment`), it becomes `<Name>List`
 *   so it can't collide with the single-record hook `use<Name>`.
 */
export function entityNames(name: string): { plural: string; route: string; listHook: string } {
  const plural = pluralize(name);
  return {
    plural,
    route: plural.toLowerCase(),
    listHook: plural === name ? `${name}List` : plural,
  };
}
