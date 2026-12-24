import type { IconName } from "../../components/icons";

// The same meanings as the order badges: navy in progress, juniper good news, amber needs
// attention, stone closed, brass money held. Madder is a discount.
const TONE = {
  going: "bg-brand-50 text-brand-700 ring-brand-100",
  good: "bg-juniper-50 text-juniper-700 ring-juniper-100",
  attention: "bg-amber-50 text-amber-900 ring-amber-200",
  closed: "bg-stone-100 text-stone-700 ring-stone-200",
  money: "bg-brass-50 text-brass-800 ring-brass-100",
  discount: "bg-madder-50 text-madder-700 ring-madder-700/15",
} as const;

type Look = { icon: IconName; tone: string };

const look = (icon: IconName, tone: keyof typeof TONE): Look => ({ icon, tone: TONE[tone] });

/** The icon and colour of each kind of update. */
export const KIND_LOOK: Record<string, Look> = {
  "buyer.order_confirmed": look("check", "going"),
  "buyer.payment_received": look("money", "money"),
  "buyer.payment_expired": look("clock", "closed"),
  "buyer.order_cancelled": look("cross", "closed"),
  "buyer.order_not_sent": look("undo", "good"),
  "buyer.order_shipped": look("scooter", "going"),
  "buyer.delivery_failed": look("scooter", "attention"),
  "buyer.parcel_given_back": look("undo", "attention"),
  "buyer.order_delivered": look("box", "good"),
  "buyer.order_disputed": look("shield", "attention"),
  "buyer.return_accepted": look("undo", "good"),
  "buyer.return_contested": look("shield", "attention"),
  "buyer.return_rejected": look("undo", "closed"),
  "buyer.order_refunded": look("undo", "good"),
  "buyer.dispute_released": look("shield", "closed"),
  "buyer.price_drop": look("tag", "discount"),
  "buyer.back_in_stock": look("heart", "good"),
  "buyer.question_answered": look("chat", "going"),
  "buyer.complaint_answered": look("megaphone", "going"),
  "buyer.pickup_ready": look("pin", "going"),
  "seller.new_order": look("box", "going"),
  "seller.ship_reminder": look("clock", "attention"),
  "seller.order_not_sent": look("cross", "attention"),
  "seller.order_cancelled": look("cross", "closed"),
  "seller.delivery_failed": look("scooter", "attention"),
  "seller.parcel_given_back": look("undo", "attention"),
  "seller.order_delivered": look("money", "good"),
  "seller.order_disputed": look("shield", "attention"),
  "seller.return_requested": look("undo", "attention"),
  "seller.order_refunded": look("undo", "closed"),
  "seller.dispute_released": look("shield", "good"),
  "seller.new_question": look("chat", "going"),
};

/** A kind this version of the app does not know yet still gets a bell. */
export const lookOf = (kind: string): Look => KIND_LOOK[kind] ?? look("bell", "going");
