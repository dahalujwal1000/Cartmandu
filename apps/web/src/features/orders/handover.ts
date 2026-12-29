/** An order speaks of the rider and the door, unless it is collected at a counter (ADR 0035): then
 * a text "key_pickup" is used wherever there is one. */
export const handover = (order: { pickup?: boolean }) =>
  order.pickup ? { context: "pickup" } : {};
