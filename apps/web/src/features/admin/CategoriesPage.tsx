import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { api, type AdminCategory } from "../../api/client";
import { SkeletonRows, StatusChip } from "../../components/Panel";
import { Icon } from "../../components/icons";
import { formatNumber } from "../../lib/money";
import { withSession } from "../cart/api";
import { cartErrorKey } from "../cart/errors";

const adminCategoriesKey = ["admin", "categories"] as const;

/** A 44px square for the arrows; the words are in each button's label. */
const ARROW =
  "btn h-11 w-11 px-0 text-stone-600 hover:bg-stone-100 hover:text-stone-900 disabled:text-stone-300";

/** Admin categories (Nepal roadmap N10): rename in English and Nepali, reorder, hide, add and
 * delete. A category with products can only be hidden; every change is audited. */
export function CategoriesPage() {
  const { t } = useTranslation();
  const rows = useQuery({
    queryKey: adminCategoriesKey,
    queryFn: () => withSession(() => api.GET("/api/v1/admin/categories")),
  });
  const [done, setDone] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string[]>([]);
  const report = { onDone: setDone, onProblem: setProblem };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="page-title">{t("admin.categories.title")}</h1>
        <p className="page-lead">{t("admin.categories.intro")}</p>
      </div>
      {done && (
        <p role="status" className="rounded-lg bg-juniper-50 px-3 py-2 text-juniper-800">
          {done}
        </p>
      )}
      {problem && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-800">
          {problem}
        </p>
      )}
      {rows.isPending ? (
        <SkeletonRows rows={6} label={t("common.loading")} />
      ) : rows.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(rows.error))}
        </p>
      ) : (
        <>
          <AddForm tops={rows.data.filter((r) => r.parent_slug === null)} {...report} />
          <input
            type="search"
            aria-label={t("admin.categories.find")}
            placeholder={t("admin.categories.find")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="field w-full sm:max-w-sm"
          />
          {visible(rows.data, query, open).length === 0 && (
            <p role="status" className="text-stone-600">
              {t("admin.categories.none")}
            </p>
          )}
          <div className="surface @container">
            <table
              aria-label={t("admin.categories.tableLabel")}
              className="panel-table w-full text-left text-sm"
            >
              <thead className="border-b border-stone-200 bg-stone-50/60 text-stone-600">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">{t("admin.categories.name")}</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">
                    {t("admin.categories.products")}
                  </th>
                  <th className="px-4 py-2.5 text-right font-semibold">
                    {t("admin.categories.actions")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {visible(rows.data, query, open).map((row) => (
                  <Row
                    key={row.id}
                    row={row}
                    all={rows.data}
                    open={open.includes(row.slug)}
                    onToggle={
                      query.trim()
                        ? undefined
                        : () =>
                            setOpen((now) =>
                              now.includes(row.slug)
                                ? now.filter((slug) => slug !== row.slug)
                                : [...now, row.slug],
                            )
                    }
                    {...report}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

/** Groups stay closed until opened; a search looks through every category. */
function visible(rows: AdminCategory[], query: string, open: string[]): AdminCategory[] {
  const words = query.trim().toLowerCase();
  if (words)
    return rows.filter((r) => `${r.name_en} ${r.name_ne ?? ""}`.toLowerCase().includes(words));
  return rows.filter((r) => r.parent_slug === null || open.includes(r.parent_slug));
}

interface Report {
  onDone: (message: string | null) => void;
  onProblem: (message: string | null) => void;
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: adminCategoriesKey });
    void queryClient.invalidateQueries({ queryKey: ["categories"] });
    void queryClient.invalidateQueries({ queryKey: ["category"] });
  };
}

function Row({
  row,
  all,
  open,
  onToggle,
  onDone,
  onProblem,
}: {
  row: AdminCategory;
  all: AdminCategory[];
  open: boolean;
  /** Missing during a search, when every match is already listed. */
  onToggle?: () => void;
} & Report) {
  const { t, i18n } = useTranslation();
  const inside = all.filter((r) => r.parent_slug === row.slug);
  const subs = inside.length;
  // Its subcategories may be closed, so a group's number covers them too.
  const products = inside.reduce((sum, r) => sum + r.product_count, row.product_count);
  const subsText = t("admin.categories.subs", { count: subs });
  const [sure, setSure] = useState(false);
  const refresh = useRefresh();
  const [nameEn, setNameEn] = useState(row.name_en);
  const [nameNe, setNameNe] = useState(row.name_ne ?? "");
  const siblings = all.filter((r) => r.parent_slug === row.parent_slug);
  const index = siblings.findIndex((r) => r.id === row.id);
  const name = row.name_en;
  const fail = (error: unknown) => {
    onDone(null);
    onProblem(t(cartErrorKey(error)));
  };
  const ok = (message: string) => {
    onProblem(null);
    onDone(message);
    refresh();
  };

  const patch = useMutation({
    mutationFn: (body: { name_en?: string; name_ne?: string | null; is_hidden?: boolean }) =>
      withSession(() =>
        api.PATCH("/api/v1/admin/categories/{category_id}", {
          params: { path: { category_id: row.id } },
          body,
        }),
      ),
    onError: fail,
  });
  const reorder = useMutation({
    mutationFn: (ids: string[]) =>
      withSession(() => api.POST("/api/v1/admin/categories/reorder", { body: { ids } })),
    onSuccess: () => ok(t("admin.categories.moved", { name })),
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: () =>
      withSession(() =>
        api.DELETE("/api/v1/admin/categories/{category_id}", {
          params: { path: { category_id: row.id } },
        }),
      ),
    onSuccess: () => ok(t("admin.categories.deleted", { name })),
    onError: fail,
  });

  function move(by: -1 | 1) {
    const ids = siblings.map((r) => r.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + by, 0, moved!);
    reorder.mutate(ids);
  }

  function save(e: FormEvent) {
    e.preventDefault();
    patch.mutate(
      { name_en: nameEn.trim(), name_ne: nameNe.trim() || null },
      { onSuccess: () => ok(t("admin.categories.saved", { name: nameEn.trim() })) },
    );
  }

  const busy = patch.isPending || reorder.isPending || remove.isPending;
  // Save wakes up once a name changes, so sixty rows don't each shout "Save".
  const edited = nameEn.trim() !== row.name_en || nameNe.trim() !== (row.name_ne ?? "");
  return (
    <tr className={row.is_hidden ? "bg-stone-50 text-stone-500" : undefined}>
      <td className="py-2 pr-3 pl-4">
        <form
          onSubmit={save}
          className={`flex items-center gap-2 @max-[52rem]:flex-wrap ${row.parent_slug ? "pl-6" : ""}`}
        >
          <input
            aria-label={t("admin.categories.nameEnOf", { name })}
            value={nameEn}
            maxLength={80}
            onChange={(e) => setNameEn(e.target.value)}
            className="field min-w-0 flex-[1_1_12rem]"
          />
          <input
            aria-label={t("admin.categories.nameNeOf", { name })}
            value={nameNe}
            maxLength={80}
            lang="ne"
            onChange={(e) => setNameNe(e.target.value)}
            className="field min-w-0 flex-[1_1_10rem]"
          />
          <button
            type="submit"
            disabled={busy || !edited || nameEn.trim().length < 2}
            aria-label={t("admin.categories.saveLabel", { name })}
            className={edited ? "btn-secondary shrink-0" : "btn-ghost shrink-0"}
          >
            {t("admin.categories.save")}
          </button>
          {row.is_hidden && <StatusChip>{t("admin.categories.hidden")}</StatusChip>}
        </form>
      </td>
      <td className="money px-3 py-2 whitespace-nowrap text-stone-600">
        {t("admin.categories.count", {
          count: products,
          n: formatNumber(products, i18n.language),
        })}
        {subs > 0 && onToggle && (
          <button
            type="button"
            aria-expanded={open}
            aria-label={t("admin.categories.subsOf", { subs: subsText, name })}
            onClick={onToggle}
            className="flex min-h-11 items-center gap-1 font-semibold text-brand-700"
          >
            {subsText}
            <Icon name="chevron" className={`size-4 ${open ? "-rotate-90" : "rotate-90"}`} />
          </button>
        )}
      </td>
      <td className="py-2 pr-4 pl-3">
        <span className="flex flex-wrap items-center justify-end gap-0.5">
          <button
            type="button"
            disabled={busy || index <= 0}
            aria-label={t("admin.categories.upLabel", { name })}
            title={t("admin.categories.up")}
            onClick={() => move(-1)}
            className={ARROW}
          >
            <Icon name="chevron" className="h-5 w-5 -rotate-90" />
          </button>
          <button
            type="button"
            disabled={busy || index >= siblings.length - 1}
            aria-label={t("admin.categories.downLabel", { name })}
            title={t("admin.categories.down")}
            onClick={() => move(1)}
            className={ARROW}
          >
            <Icon name="chevron" className="h-5 w-5 rotate-90" />
          </button>
          <button
            type="button"
            disabled={busy}
            aria-label={t(
              row.is_hidden ? "admin.categories.showLabel" : "admin.categories.hideLabel",
              {
                name,
              },
            )}
            onClick={() =>
              patch.mutate(
                { is_hidden: !row.is_hidden },
                {
                  onSuccess: () =>
                    ok(
                      t(row.is_hidden ? "admin.categories.shown" : "admin.categories.hid", {
                        name,
                      }),
                    ),
                },
              )
            }
            className="btn-ghost"
          >
            {t(row.is_hidden ? "admin.categories.show" : "admin.categories.hide")}
          </button>
          {/* Only an empty category can go, and only on a second tap. */}
          {row.product_count === 0 && subs === 0 && (
            <button
              type="button"
              disabled={busy}
              aria-label={sure ? undefined : t("admin.categories.deleteLabel", { name })}
              onClick={() => (sure ? remove.mutate() : setSure(true))}
              onBlur={() => setSure(false)}
              className={
                sure
                  ? "btn-danger px-3"
                  : "btn px-3 text-red-800 hover:bg-red-50 disabled:text-stone-400"
              }
            >
              {t(sure ? "admin.categories.deleteSure" : "admin.categories.delete")}
            </button>
          )}
        </span>
      </td>
    </tr>
  );
}

function AddForm({ tops, onDone, onProblem }: { tops: AdminCategory[] } & Report) {
  const { t } = useTranslation();
  const refresh = useRefresh();
  const [nameEn, setNameEn] = useState("");
  const [nameNe, setNameNe] = useState("");
  const [parent, setParent] = useState("");
  const create = useMutation({
    mutationFn: () =>
      withSession(() =>
        api.POST("/api/v1/admin/categories", {
          body: {
            name_en: nameEn.trim(),
            name_ne: nameNe.trim() || null,
            parent_slug: parent || null,
          },
        }),
      ),
    onSuccess: (row) => {
      onProblem(null);
      onDone(t("admin.categories.added", { name: row.name_en }));
      setNameEn("");
      setNameNe("");
      setParent("");
      refresh();
    },
    onError: (error) => {
      onDone(null);
      onProblem(t(cartErrorKey(error)));
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (nameEn.trim().length < 2) return onProblem(t("admin.categories.nameNeeded"));
    create.mutate();
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="surface grid gap-3 p-5 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
    >
      <h2 className="panel-title sm:col-span-4">{t("admin.categories.new")}</h2>
      <label className="space-y-1 text-sm font-medium">
        <span className="block">{t("admin.categories.nameEn")}</span>
        <input
          value={nameEn}
          maxLength={80}
          onChange={(e) => setNameEn(e.target.value)}
          className="field w-full"
        />
      </label>
      <label className="space-y-1 text-sm font-medium">
        <span className="block">{t("admin.categories.nameNe")}</span>
        <input
          value={nameNe}
          maxLength={80}
          lang="ne"
          onChange={(e) => setNameNe(e.target.value)}
          className="field w-full"
        />
      </label>
      <label className="space-y-1 text-sm font-medium">
        <span className="block">{t("admin.categories.under")}</span>
        <select value={parent} onChange={(e) => setParent(e.target.value)} className="field w-full">
          <option value="">{t("admin.categories.topLevel")}</option>
          {tops.map((top) => (
            <option key={top.slug} value={top.slug}>
              {top.name_en}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={create.isPending} className="btn-primary">
        {t("admin.categories.add")}
      </button>
    </form>
  );
}
