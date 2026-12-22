import { type RefObject, useId } from "react";
import { useTranslation } from "react-i18next";

import { describeChoices, type Variant } from "./choice";

type Props = {
  variants: Variant[];
  /** Clothes: plain numbers are the waist in inches. */
  garment: boolean;
  chosen: Variant | undefined;
  onChoose: (variantId: string) => void;
  /** The buyer pressed a button that needs a choice first. */
  asked: boolean;
  boxRef: RefObject<HTMLFieldSetElement>;
};

/**
 * The sizes of a shoe or a shirt, as radio buttons that look like keys. Nothing is chosen in
 * advance: a size that the buyer did not pick is an order that comes back.
 */
export function OptionPicker({ variants, garment, chosen, onChoose, asked, boxRef }: Props) {
  const { t } = useTranslation();
  const name = useId();
  const messageId = useId();
  const { heading, labels } = describeChoices(variants, garment, t);
  const missing = asked && !chosen;
  return (
    <fieldset
      ref={boxRef}
      className="scroll-mt-40"
      aria-describedby={missing ? messageId : undefined}
    >
      <legend className="text-[0.95rem] font-semibold text-stone-900">{heading}</legend>
      <div className="mt-2 flex flex-wrap gap-1.5 sm:gap-2">
        {variants.map((variant, n) => {
          const soldOut = !variant.offers.some((offer) => offer.stock > 0);
          return (
            <label key={variant.id} className="option">
              <input
                type="radio"
                name={name}
                checked={variant.id === chosen?.id}
                disabled={soldOut}
                onChange={() => onChoose(variant.id)}
                className="sr-only"
              />
              {labels[n]}
              {soldOut && <span className="sr-only">{t("options.soldOut")}</span>}
            </label>
          );
        })}
      </div>
      {missing && (
        <p id={messageId} role="alert" className="mt-2 text-sm font-semibold text-red-700">
          {t("options.choose")}
        </p>
      )}
    </fieldset>
  );
}
