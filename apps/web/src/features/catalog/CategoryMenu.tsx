import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Drawer } from "../../components/Drawer";
import { Icon } from "../../components/icons";
import { categoryName, useCategories } from "./api";
import { useCurrentCategory } from "./useCurrentCategory";

export function CategoryMenu({
  className,
  children,
  menu = false,
}: {
  className: string;
  children: ReactNode;
  /** Open as a narrow menu from the left, not as a panel from the right. */
  menu?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const categories = useCategories();
  const current = useCurrentCategory();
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
      <Drawer open={open} menu={menu} title={t("nav.allCategories")} close={close}>
        <ul className="divide-y divide-stone-200 px-5">
          <li>
            <Link
              to="/products"
              onClick={close}
              className="flex min-h-12 items-center font-semibold text-brand-700 hover:underline"
            >
              {t("catalog.allProducts")}
            </Link>
          </li>
          {categories.data?.map((category) => (
            <li key={category.slug}>
              <Link
                to={`/c/${category.slug}`}
                onClick={close}
                aria-current={category === current ? "true" : undefined}
                className="flex min-h-12 items-center justify-between gap-3 py-2 font-medium hover:underline aria-[current]:font-bold aria-[current]:text-brand-700"
              >
                {categoryName(category, i18n.language)}
                {category === current ? (
                  <Icon name="check" className="size-5 shrink-0" />
                ) : (
                  <Icon name="chevron" className="size-4 shrink-0 text-stone-500" />
                )}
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
    </>
  );
}
