import type { ListCard, SingleCard } from "@swaff-y/thunder-core";

/**
 * The `ActionCard` caption each card kind wears. The inline cards and the
 * overlay both read it from here, so the overlay stays the inline card with
 * room rather than a copy that can drift from it.
 */
export function listCaption(card: ListCard): string {
  return `${card.tool} · ${card.metricLabel}`;
}

export function singleCaption(card: SingleCard): string {
  return `${card.tool} · ${card.entityLabel}`;
}
