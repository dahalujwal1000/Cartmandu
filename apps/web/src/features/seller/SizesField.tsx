import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import type { NewSize } from "../../api/client";
import { FormField } from "../../components/FormField";
import { sizeName } from "../../lib/options";
import { quantitySchema } from "./schemas";
import { StockPerSize } from "./StockPerSize";
import { shortSize, usualSizes } from "./usualSizes";

const MAX_LENGTH = 16; // as on the server

export type SizeDraft = { size: string; stock: string };

/** The sizes with their stock as numbers, or null while there are none or one has no stock. */
export function readSizes(sizes: SizeDraft[]): NewSize[] | null {
  const ready = sizes.flatMap(({ size, stock }) => {
    const parsed = quantitySchema.safeParse(stock);
    return parsed.success ? [{ size, stock: parsed.data }] : [];
  });
  return ready.length > 0 && ready.length === sizes.length ? ready : null;
}

/** "eu41" and "EU 41" are one size, on the server too. */
const sameSize = (a: string, b: string) =>
  a.replace(/\s/g, "").toLowerCase() === b.replace(/\s/g, "").toLowerCase();

/** Which sizes there are and how many of each. The usual ones of the category are one tap away. */
export function SizesField({
  category,
  value,
  taken = [],
  asked,
  onChange,
}: {
  category: string;
  value: SizeDraft[];
  /** Sizes the product has already. */
  taken?: string[];
  /** The seller tried to save: say what is missing. */
  asked: boolean;
  onChange: (sizes: SizeDraft[]) => void;
}) {
  const { t } = useTranslation();
  const errorId = useId();
  const groups = usualSizes(category)
    .map((group) => ({ ...group, sizes: group.sizes.filter((size) => !taken.includes(size)) }))
    .filter((group) => group.sizes.length > 0);
  const usual = groups.flatMap((group) => group.sizes);
  const own = value.map((item) => item.size).filter((size) => !usual.includes(size));
  const missing = asked && value.length === 0;

  function toggle(size: string) {
    if (value.some((item) => item.size === size)) {
      onChange(value.filter((item) => item.size !== size));
      return;
    }
    const order = [...usual, ...own, size];
    onChange(
      [...value, { size, stock: "" }].sort((a, b) => order.indexOf(a.size) - order.indexOf(b.size)),
    );
  }

  function addOwn(typed: string) {
    const known = [...usual, ...own].find((size) =>
      [size, shortSize(size), sizeName(size, t)].some((name) => sameSize(name, typed)),
    );
    const size = known ?? typed;
    if (!value.some((item) => item.size === size)) toggle(size);
  }

  const keys = (sizes: string[], text = (size: string) => size) =>
    sizes.map((size) => (
      <SizeKey
        key={size}
        size={size}
        text={text(size)}
        checked={value.some((item) => item.size === size)}
        onToggle={() => toggle(size)}
      />
    ));

  return (
    <div className="space-y-4">
      <fieldset aria-describedby={missing ? errorId : undefined} className="space-y-3">
        <legend className="text-sm font-semibold text-stone-900">
          {t(taken.length > 0 ? "seller.sizes.whichMore" : "seller.sizes.which")}
        </legend>
        {groups.map((group) => (
          <div key={group.name} className="space-y-1.5">
            <p className="text-sm text-stone-600">{t(`seller.sizes.groups.${group.name}`)}</p>
            <div className="flex flex-wrap gap-1.5">{keys(group.sizes, shortSize)}</div>
          </div>
        ))}
        <OwnSize onAdd={addOwn} />
        {own.length > 0 && <div className="flex flex-wrap gap-1.5">{keys(own)}</div>}
        {missing && (
          <p id={errorId} className="text-sm text-red-700">
            {t("seller.sizes.none")}
          </p>
        )}
      </fieldset>
      {value.length > 0 && (
        <StockPerSize
          rows={value.map(({ size, stock }) => ({ id: size, size, stock }))}
          wrong={
            new Set(
              value
                .filter(({ stock }) => asked && !quantitySchema.safeParse(stock).success)
                .map(({ size }) => size),
            )
          }
          onChange={(id, stock) =>
            onChange(value.map((item) => (item.size === id ? { ...item, stock } : item)))
          }
        />
      )}
    </div>
  );
}

function SizeKey({
  size,
  text,
  checked,
  onToggle,
}: {
  size: string;
  /** What the key shows: its group may say "EU" already. */
  text: string;
  checked: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  return (
    <label className="option">
      <input
        type="checkbox"
        className="sr-only"
        aria-label={sizeName(size, t)}
        checked={checked}
        onChange={onToggle}
      />
      {sizeName(text, t)}
    </label>
  );
}

/** A size that is not in the list. Enter adds it instead of sending the whole form. */
function OwnSize({ onAdd }: { onAdd: (size: string) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");

  function add() {
    const size = text.trim().replace(/\s+/g, " ");
    if (size) onAdd(size);
    setText("");
  }

  return (
    <div className="flex max-w-sm items-start gap-2">
      <div className="min-w-0 flex-1">
        <FormField
          label={t("seller.sizes.own")}
          hint={t("seller.sizes.ownHint")}
          maxLength={MAX_LENGTH}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            add();
          }}
        />
      </div>
      <button type="button" onClick={add} className="btn-secondary mt-6">
        {t("seller.sizes.addOwn")}
      </button>
    </div>
  );
}
