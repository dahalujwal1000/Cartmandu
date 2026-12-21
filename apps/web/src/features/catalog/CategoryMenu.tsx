import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Drawer } from "../../components/Drawer";
import { Icon } from "../../components/icons";
import { categoryName, useCategories } from "./api";

export function CategoryMenu({ className, children }: { className: string; children: ReactNode }) {
  const { t, i18n } = useTranslation();
  const categories = useCategories();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <>
      <button
        type="button"
        className={className}
        aria-haspopup="dialog"
        aria-label={t("nav.allCategories")}
        onClick={() => setOpen(true)}
      >
        {children}
      </button>
      {open && (
        <Drawer title={t("nav.allCategories")} close={close}>
          <ul className="divide-y divide-stone-200 px-5">
            <li>
              <Link
                to="/products"
                onClick={close}
                className="flex min-h-12 items-center font-semibold text-brand-700"
              >
                {t("catalog.allProducts")}
              </Link>
            </li>
            {categories.data?.map((category) => (
              <li key={category.slug}>
                <Link
                  to={`/c/${category.slug}`}
                  onClick={close}
                  className="flex min-h-12 items-center justify-between gap-3 py-2 font-medium"
                >
                  {categoryName(category, i18n.language)}
                  <Icon name="chevron" className="size-4 text-stone-500" />
                </Link>
              </li>
            ))}
          </ul>
          {categories.isPending && (
            <p role="status" className="px-5 py-3">
              {t("common.loading")}
            </p>
          )}
          {categories.isError && (
            <button
              type="button"
              className="btn-secondary mx-5"
              onClick={() => void categories.refetch()}
            >
              {t("catalog.retry")}
            </button>
          )}
        </Drawer>
      )}
    </>
  );
}
