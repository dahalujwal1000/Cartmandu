import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import type {
  Cart,
  CartItem,
  DeliveryEstimate,
  Offer,
  OrderDetail,
  OrderStatus,
  ProductDetail,
} from "../api/client";
import { feeAtCounter, parcels, type Parcel } from "../features/cart/parcels";
import { describeChoices, hasChoice, onePerSeller, type Variant } from "../features/catalog/choice";
import { cheapestFirst, delivered } from "../features/catalog/offers";
import { priceTicks } from "../features/catalog/priceTicks";
import { inCentimetres, sizeChart, sizeFor } from "../features/catalog/sizeChart";
import { fieldErrors } from "../features/auth/schemas";
import {
  addressSchema,
  type AddressFormValues,
  qualityFlags,
} from "../features/checkout/addressSchema";
import { orderPriority } from "../features/orders/api";
import { orderNumberIs } from "../features/orders/orderNumber";
import { threadOf } from "../features/orders/OrderProgress";
import i18n, { switchLanguage } from "../i18n";
import { formatDate, formatDateTime, formatDay, formatTime, kathmanduIsoDay } from "../lib/dates";
import { discountPercent, formatNpr, formatNumber, nprInput, parseNpr } from "../lib/money";
import { productName } from "../lib/productName";

/** The website and the Android app write prices, dates and names with code of their own. These
 * examples are checked on both sides (apps/android, SharedRulesTest.kt), so they can't drift apart.
 * A rule that changes here changes in the file, and then the app's test fails until it follows. */
interface Both<T = string> {
  en: T;
  ne: T;
}
interface SizesExample {
  sizes: string[];
  parent: string;
  category: string;
  sold_out?: string[];
}
interface OfferExample {
  id: string;
  seller_id: string;
  price_paisa: number;
  delivery_fee_paisa: number;
  stock: number;
  sale_price_paisa: number | null;
  units_left: number | null;
}
interface LineExample {
  seller: string;
  offer: string;
  selected: boolean;
  issue: CartItem["issue"];
}
interface Examples {
  addresses: {
    typed: AddressFormValues;
    wrong: Partial<AddressFormValues>;
    address: object | null;
    flags: string[];
  }[];
  money: ({ paisa: number } & Both)[];
  numbers: ({ value: number } & Both)[];
  typedMoney: { text: string; paisa: number | null }[];
  inputMoney: { paisa: number; text: string }[];
  discounts: { price: number; mrp: number | null; percent: number | null }[];
  days: ({ day: string; withBs: Both } & Both)[];
  times: {
    at: string;
    isoDay: string;
    time: Both;
    dateTime: Both;
    dateTimeWithBs: Both;
    date: Both;
  }[];
  names: ({ name_en: string; name_ne: string | null } & Both)[];
  atTheDoor: {
    offer: OfferExample;
    quantity: number;
    district_fee_paisa: number | null;
    total: number;
  }[];
  offerOrder: { offers: OfferExample[]; cheapestFirst: string[]; onePerSeller: string[] };
  counterFees: { why: string; parcels: number[]; off: number; fee: number }[];
  parcels: {
    terms: Record<string, Parcel>;
    carts: { why: string; lines: LineExample[]; parcels: Record<string, Parcel> | null }[];
  };
  choices: ({
    garment: boolean;
    attributes: Record<string, string>[];
    asks: boolean;
  } & Both<{ heading: string; labels: string[] }>)[];
  priceAxis: { prices: number[]; ticks: number[] }[];
  sizeCharts: (SizesExample & {
    measure: string | null;
    rows: { label: string; from: number; to: number; uk?: number }[];
  })[];
  sizeAnswers: (SizesExample & {
    text: string;
    cm: number | null;
    inches: number | null;
    fits: string | null;
  })[];
  orderNumbers: { text: string; is: "whole" | "half" | "none" }[];
  orders: {
    status: OrderStatus;
    history: OrderStatus[];
    payment_method: OrderDetail["payment_method"];
    steps: string[];
    current: number;
    rank: number;
  }[];
}

const examples = JSON.parse(
  readFileSync(resolve(__dirname, "../../../../tests/shared/shopRules.json"), "utf8"),
) as Examples;

const LANGUAGES = ["en", "ne"] as const;

function toOffer({ units_left, ...offer }: OfferExample): Offer {
  return { ...offer, sale: units_left == null ? null : { units_left } } as Offer;
}
function inSizes({ sizes, parent, category, sold_out = [] }: SizesExample) {
  return {
    category: { slug: category },
    parent_category: { slug: parent },
    variants: sizes.map((size) => ({
      id: size,
      attributes: size ? { size } : {},
      offers: [{ stock: sold_out.includes(size) ? 0 : 5 }],
    })),
  } as unknown as ProductDetail;
}
const ids = (offers: Offer[]) => offers.map((offer) => offer.id);

describe.each(LANGUAGES)("the examples that app and website share, in %s", (lang) => {
  it("writes money and numbers the same", () => {
    for (const example of examples.money) {
      expect(formatNpr(example.paisa, lang)).toBe(example[lang]);
    }
    for (const example of examples.numbers) {
      expect(formatNumber(example.value, lang)).toBe(example[lang]);
    }
  });

  it("writes days and times the same", () => {
    for (const example of examples.days) {
      expect(formatDay(example.day, lang)).toBe(example[lang]);
      expect(formatDay(example.day, lang, { bs: true })).toBe(example.withBs[lang]);
    }
    for (const example of examples.times) {
      expect(kathmanduIsoDay(example.at)).toBe(example.isoDay);
      expect(formatTime(example.at, lang)).toBe(example.time[lang]);
      expect(formatDate(example.at, lang)).toBe(example.date[lang]);
      expect(formatDateTime(example.at, lang)).toBe(example.dateTime[lang]);
      expect(formatDateTime(example.at, lang, { bs: true })).toBe(example.dateTimeWithBs[lang]);
    }
  });

  it("names products the same", () => {
    for (const example of examples.names) expect(productName(example, lang)).toBe(example[lang]);
  });

  describe("sizes and other choices", () => {
    beforeAll(() => switchLanguage(lang));

    it("describes them the same", () => {
      for (const example of examples.choices) {
        const variants = example.attributes.map((attributes) => ({ attributes })) as Variant[];
        expect(hasChoice(variants)).toBe(example.asks);
        expect(describeChoices(variants, example.garment, i18n.t)).toEqual(example[lang]);
      }
    });
  });
});

describe("the sums that app and website share", () => {
  it("reads typed money, and never a wrong amount", () => {
    for (const { text, paisa } of examples.typedMoney) expect(parseNpr(text)).toBe(paisa);
    for (const { text, paisa } of examples.inputMoney) expect(nprInput(paisa)).toBe(text);
  });

  it("names the same savings", () => {
    for (const { price, mrp, percent } of examples.discounts) {
      expect(discountPercent(price, mrp)).toBe(percent);
    }
  });

  it("asks the same price at the door", () => {
    for (const { offer, quantity, district_fee_paisa, total } of examples.atTheDoor) {
      const estimate =
        district_fee_paisa == null
          ? undefined
          : ({ fee_paisa: district_fee_paisa } as DeliveryEstimate);
      expect(delivered(toOffer(offer), estimate, quantity)).toBe(total);
    }
  });

  it("puts the sellers in the same order", () => {
    const offers = examples.offerOrder.offers.map(toOffer);
    expect(ids(cheapestFirst(offers))).toEqual(examples.offerOrder.cheapestFirst);
    expect(ids(onePerSeller(offers))).toEqual(examples.offerOrder.onePerSeller);
  });

  it("puts together the same parcels, for the same fee", () => {
    const terms = new Map(Object.entries(examples.parcels.terms));
    for (const { why, lines, parcels: expected } of examples.parcels.carts) {
      const sellers = [...new Set(lines.map((line) => line.seller))];
      const groups = sellers.map((seller) => ({
        seller_id: seller,
        items: lines
          .filter((line) => line.seller === seller)
          .map(({ offer, selected, issue }) => ({ offer_id: offer, selected, issue })),
      }));
      const found = parcels({ groups } as unknown as Cart, terms);
      expect(found ? Object.fromEntries(found) : null, why).toEqual(expected);
    }
  });

  it("takes the same off the fee at a counter", () => {
    for (const { why, parcels: fees, off, fee } of examples.counterFees) {
      const sent = fees.map((fee_paisa) => ({ fee_paisa }));
      expect(feeAtCounter(sent, off), why).toBe(fee);
    }
  });

  it("draws the price history on the same scale", () => {
    for (const { prices, ticks } of examples.priceAxis) expect(priceTicks(prices)).toEqual(ticks);
  });

  it("gives the same measures for a size, and the same size for a measure", () => {
    const tenth = (cm: number) => Math.round(cm * 10) / 10;
    for (const { measure, rows, sold_out, ...sizes } of examples.sizeCharts) {
      const chart = sizeChart(inSizes({ ...sizes, sold_out }));
      expect(chart?.measure ?? null).toBe(measure);
      const found = chart?.rows.map(({ label, from, to, uk }) => {
        return { label, from: tenth(from), to: tenth(to), ...(uk === undefined ? {} : { uk }) };
      });
      expect(found ?? []).toEqual(rows);
      const gone = chart?.rows.filter((row) => row.soldOut).map((row) => row.size);
      expect(gone ?? []).toEqual(sold_out);
    }
    for (const { text, cm, inches, fits, ...sizes } of examples.sizeAnswers) {
      const chart = sizeChart(inSizes(sizes))!;
      const measured = inCentimetres(chart, text);
      expect([text, measured?.cm ?? null, measured?.inches ?? null]).toEqual([text, cm, inches]);
      const found = measured && sizeFor(chart, measured.cm);
      expect(typeof found === "object" ? (found?.label ?? null) : found).toBe(fits);
    }
  });

  it("knows half an order number from a whole one", () => {
    for (const { text, is } of examples.orderNumbers)
      expect([text, orderNumberIs(text)]).toEqual([text, is]);
  });

  it("puts an order at the same step, and in the same place of the list", () => {
    for (const { status, history, payment_method, steps, current, rank } of examples.orders) {
      const events = history.map((at) => ({ status: at })) as OrderDetail["events"];
      expect(threadOf({ status, events, payment_method })).toEqual({ steps, current });
      expect(orderPriority(status)).toBe(rank);
    }
  });

  it("checks a typed address", () => {
    for (const { typed, wrong, address, flags } of examples.addresses) {
      const checked = addressSchema.safeParse(typed);
      expect(checked.data ?? null).toEqual(address);
      expect(checked.error ? fieldErrors(checked.error) : {}).toEqual(wrong);
      expect(qualityFlags(typed)).toEqual(flags);
    }
  });
});
