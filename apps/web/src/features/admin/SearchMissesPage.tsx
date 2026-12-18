import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { EmptyState } from "../../components/Panel";
import { api } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNumber } from "../../lib/money";
import { withSession } from "../cart/api";
import { cartErrorKey } from "../cart/errors";

const missesKey = ["admin", "search-misses"] as const;
const synonymsKey = ["admin", "search-synonyms"] as const;

/** Searches that found nothing, and the synonyms that fix them (Nepal roadmap N3). Queries that
 * look like phone numbers are never stored, so nothing private shows here. */
export function SearchMissesPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const misses = useQuery({
    queryKey: missesKey,
    queryFn: () => withSession(() => api.GET("/api/v1/admin/search-misses")),
  });
  const synonyms = useQuery({
    queryKey: synonymsKey,
    queryFn: () => withSession(() => api.GET("/api/v1/admin/search-synonyms")),
  });
  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin"] });
  const remove = useMutation({
    mutationFn: (id: string) =>
      withSession(async () => {
        const { error, response } = await api.DELETE("/api/v1/admin/search-synonyms/{synonym_id}", {
          params: { path: { synonym_id: id } },
        });
        return { data: response.ok ? null : undefined, error, response };
      }),
    onSuccess: refresh,
  });

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="page-title">{t("admin.searches.title")}</h1>
        <p className="page-lead">{t("admin.searches.intro")}</p>
      </div>

      <section className="space-y-3">
        {misses.isPending ? (
          <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
            <p className="sr-only">{t("common.loading")}</p>
          </div>
        ) : misses.isError ? (
          <p role="alert" className="text-red-700">
            {t(cartErrorKey(misses.error))}
          </p>
        ) : misses.data.length === 0 ? (
          <EmptyState title={t("admin.searches.empty")} />
        ) : (
          <div className="surface @container">
            <table
              aria-label={t("admin.searches.tableLabel")}
              className="panel-table w-full text-left text-sm"
            >
              <thead className="border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="p-3 font-semibold">{t("admin.searches.query")}</th>
                  <th className="p-3 text-right font-semibold">{t("admin.searches.count")}</th>
                  <th className="p-3 font-semibold">{t("admin.searches.lastSeen")}</th>
                  <th className="p-3 font-semibold">{t("admin.searches.alsoFind")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {misses.data.map((m) => (
                  <tr key={m.query}>
                    <td className="p-3 font-medium">{m.query}</td>
                    <td data-label={t("admin.searches.count")} className="money p-3 text-right">
                      {formatNumber(m.count, lang)}
                    </td>
                    <td data-label={t("admin.searches.lastSeen")} className="p-3 text-stone-600">
                      {formatDateTime(m.last_seen, lang)}
                    </td>
                    <td className="p-3">
                      <AddSynonym term={m.query} onAdded={refresh} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="synonyms-heading" className="space-y-3">
        <h2 id="synonyms-heading" className="panel-title">
          {t("admin.searches.synonyms")}
        </h2>
        {remove.isError && (
          <p role="alert" className="text-sm text-red-700">
            {t(cartErrorKey(remove.error))}
          </p>
        )}
        {synonyms.data && synonyms.data.length > 0 ? (
          <ul
            aria-label={t("admin.searches.synonyms")}
            className="surface divide-y divide-stone-100"
          >
            {synonyms.data.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <span>
                  <span className="font-medium">{s.term}</span> → {s.expands_to.join(", ")}
                </span>
                <button
                  type="button"
                  onClick={() => remove.mutate(s.id)}
                  disabled={remove.isPending}
                  aria-label={t("admin.searches.remove", { term: s.term })}
                  className="btn-secondary"
                >
                  {t("admin.searches.removeShort")}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          synonyms.isSuccess && (
            <p className="text-sm text-stone-600">{t("admin.searches.noSynonyms")}</p>
          )
        )}
      </section>
    </div>
  );
}

function AddSynonym({ term, onAdded }: { term: string; onAdded: () => void }) {
  const { t } = useTranslation();
  const [words, setWords] = useState("");
  const add = useMutation({
    mutationFn: () =>
      withSession(() =>
        api.POST("/api/v1/admin/search-synonyms", {
          body: {
            term,
            expands_to: words
              .split(",")
              .map((w) => w.trim())
              .filter(Boolean),
          },
        }),
      ),
    onSuccess: () => {
      setWords("");
      onAdded();
    },
  });
  return (
    <form
      className="flex flex-wrap items-start gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (words.trim()) add.mutate();
      }}
    >
      <input
        value={words}
        onChange={(e) => setWords(e.target.value)}
        aria-label={t("admin.searches.alsoFindFor", { term })}
        placeholder={t("admin.searches.placeholder")}
        maxLength={300}
        className="field min-w-0 flex-1"
      />
      <button type="submit" disabled={add.isPending} className="btn-secondary">
        {t("admin.searches.add")}
      </button>
      {add.isError && (
        <span role="alert" className="basis-full text-sm text-red-700">
          {t(cartErrorKey(add.error))}
        </span>
      )}
    </form>
  );
}
