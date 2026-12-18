import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Drawer } from "./Drawer";
import { Icon } from "./icons";

const steps = [
  ["order", "box"],
  ["receive", "scooter"],
  ["confirm", "shield"],
] as const;

export function BuyerProtection({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={
          className ??
          "inline-flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-brand-800 underline underline-offset-4 hover:text-brand-600"
        }
      >
        {children ?? (
          <>
            <Icon name="shield" className="size-4" />
            {t("protection.label")}
          </>
        )}
      </button>
      {open &&
        createPortal(
          <Drawer centered title={t("protection.title")} close={() => setOpen(false)}>
            <ol className="divide-y divide-stone-200 px-5 sm:px-6">
              {steps.map(([key, icon]) => (
                <li key={key} className="flex gap-4 py-5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brass-50 text-brand-900">
                    <Icon name={icon} />
                  </span>
                  <div>
                    <h3 className="font-sans text-base font-semibold text-brand-900">
                      {t(`protection.${key}`)}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-stone-700">
                      {t(`protection.${key}Note`)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Drawer>,
          document.body,
        )}
    </>
  );
}
