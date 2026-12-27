import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { Box, Loading } from "../../components/Skeletons";
import { formatNpr, formatNumber } from "../../lib/money";
import { MAX_PROOF_PHOTOS } from "../media/api";
import { type Policies, usePolicies } from "./policies";

/** A plain text page; every number comes from the API's settings (M5). */
function Page({
  name,
  children,
}: {
  name: "help" | "terms" | "privacy" | "returns" | "contact" | "adChoices";
  children: (p: Policies, lang: string) => React.ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const policies = usePolicies();
  return (
    <article className="mx-auto max-w-[70ch] space-y-5">
      <h1 className="text-3xl leading-tight font-semibold sm:text-4xl">
        {t(`site.${name}.title`)}
      </h1>
      {policies.isPending ? (
        <Loading className="space-y-8">
          {["h-30", "h-24", "h-24", "h-30"].map((height, i) => (
            <div key={i} className="space-y-3">
              <Box className="h-6 w-48 rounded" />
              <Box className={`rounded ${height}`} />
            </div>
          ))}
        </Loading>
      ) : policies.isError ? (
        <p role="alert" className="text-red-700">
          {t("site.unavailable")}
        </p>
      ) : (
        <div className="space-y-4 text-pretty text-stone-800 [&_h2]:pt-2 [&_h2]:font-sans [&_h2]:text-lg [&_h2]:font-semibold">
          {children(policies.data, i18n.language)}
        </div>
      )}
      <p className="border-t border-stone-200 pt-4 text-sm text-stone-600">
        {t("site.studentProject")}
      </p>
    </article>
  );
}

function Para({ k, values = {} }: { k: string; values?: Record<string, unknown> }) {
  const { t } = useTranslation();
  return <p>{t(k, values)}</p>;
}

export function HelpPage() {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  return (
    <Page name="help">
      {(p) => {
        const topics = [
          "buying",
          "cod",
          "payment",
          "late",
          "returns",
          "complaints",
          "delivery",
        ].map((key) => ({
          key,
          title: t("site.help." + key + "Title"),
          answer: t("site.help." + key, {
            minutes: p.payment_timeout_minutes,
            days: p.return_window_days,
            answerDays: p.complaint_answer_days,
          }),
        }));
        const term = query.trim().toLowerCase();
        const matching = topics.filter(
          (topic) =>
            (topic.title + " " + topic.answer).toLowerCase().includes(term) ||
            (topic.key === "delivery" &&
              p.delivery_zones.some((zone) =>
                t("site.zone." + zone.zone)
                  .toLowerCase()
                  .includes(term),
              )),
        );
        return (
          <>
            <nav className="flex flex-wrap gap-2">
              <Link className="btn-secondary" to="/orders">
                {t("orders.title")}
              </Link>
              <Link className="btn-secondary" to="/track">
                {t("track.link")}
              </Link>
              <a className="btn-secondary" href="#delivery-code" onClick={() => setQuery("")}>
                {t("site.help.codTitle")}
              </a>
              <Link className="btn-secondary" to="/returns-policy">
                {t("site.help.returnsTitle")}
              </Link>
            </nav>{" "}
            <input
              type="search"
              value={query}
              className="field w-full"
              aria-label={t("shopUI.help")}
              placeholder={t("shopUI.help")}
              onChange={(event) => setQuery(event.target.value)}
            />
            {!matching.length && (
              <p role="status">
                {t("shopUI.noHelp")}{" "}
                <Link to="/contact" className="underline">
                  {t("site.contact.title")}
                </Link>
              </p>
            )}
            {matching.map((topic) => (
              <section
                key={topic.key}
                id={topic.key === "cod" ? "delivery-code" : undefined}
                className="space-y-2 scroll-mt-36"
              >
                <h2>{topic.title}</h2>
                <p>
                  {topic.answer}{" "}
                  {topic.key === "returns" && (
                    <Link to="/returns-policy" className="underline">
                      {t("site.returns.title")}
                    </Link>
                  )}
                  {topic.key === "complaints" && (
                    <Link to="/complaints" className="underline">
                      {t("complaints.title")}
                    </Link>
                  )}
                </p>
                {topic.key === "delivery" && <DeliveryTable p={p} />}
              </section>
            ))}
          </>
        );
      }}
    </Page>
  );
}

function DeliveryTable({ p }: { p: Policies }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <table className="w-full text-left text-sm">
      <thead>
        <tr className="border-b border-stone-200">
          <th className="py-2 pr-3 font-semibold">{t("site.zone.name")}</th>
          <th className="py-2 pr-3 font-semibold">{t("site.zone.days")}</th>
          <th className="py-2 pr-3 font-semibold">{t("site.zone.fee")}</th>
          <th className="py-2 font-semibold">{t("site.zone.cod")}</th>
        </tr>
      </thead>
      <tbody>
        {p.delivery_zones.map((z) => (
          <tr key={z.zone} className="border-b border-stone-100">
            <td className="py-2 pr-3">{t(`site.zone.${z.zone}`)}</td>
            <td className="py-2 pr-3">
              {z.extra_days_max === 0
                ? t("site.zone.none")
                : z.extra_days_min === z.extra_days_max
                  ? t("site.zone.plusDays", { count: z.extra_days_max })
                  : t("site.zone.plusRange", {
                      min: formatNumber(z.extra_days_min, lang),
                      max: formatNumber(z.extra_days_max, lang),
                    })}
            </td>
            <td className="py-2 pr-3">
              {z.surcharge_paisa === 0
                ? t("site.zone.none")
                : `+ ${formatNpr(z.surcharge_paisa, lang)}`}
            </td>
            <td className="py-2">{z.cod_allowed ? t("site.zone.yes") : t("site.zone.no")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ReturnsPolicyPage() {
  const { t } = useTranslation();
  return (
    <Page name="returns">
      {(p, lang) => (
        <>
          <Para k="site.returns.window" values={{ days: p.return_window_days }} />
          <h2>{t("site.returns.doorTitle")}</h2>
          <Para k="site.returns.door" />
          <h2>{t("site.returns.reasonsTitle")}</h2>
          <Para k="site.returns.reasons" />
          <h2>{t("site.returns.howTitle")}</h2>
          <Para
            k="site.returns.how"
            values={{ answer: p.return_answer_days, collect: p.return_collect_days }}
          />
          <Para k="site.returns.photos" values={{ photos: MAX_PROOF_PHOTOS }} />
          <h2>{t("site.returns.moneyTitle")}</h2>
          <Para k="site.returns.money" />
          <h2>{t("site.returns.problemTitle")}</h2>
          <Para k="site.returns.problem" values={{ days: p.return_window_days }} />
          <p className="text-sm text-stone-600">
            {t("site.returns.deposit", {
              percent: formatNumber(p.cod_deposit_percent, lang),
              min: formatNpr(p.cod_deposit_min_paisa, lang),
            })}
          </p>
        </>
      )}
    </Page>
  );
}

export function TermsPage() {
  const { t } = useTranslation();
  return (
    <Page name="terms">
      {(p, lang) => (
        <>
          <Para k="site.terms.intro" />
          <h2>{t("site.terms.escrowTitle")}</h2>
          <Para k="site.terms.escrow" />
          <h2>{t("site.terms.sellersTitle")}</h2>
          <Para
            k="site.terms.sellers"
            values={{ percent: formatNumber(p.platform_commission_percent, lang) }}
          />
          <h2>{t("site.terms.reviewsTitle")}</h2>
          <Para k="site.terms.reviews" />
          <h2>{t("site.terms.moneyTitle")}</h2>
          <Para k="site.terms.money" />
        </>
      )}
    </Page>
  );
}

export function PrivacyPage() {
  const { t } = useTranslation();
  return (
    <Page name="privacy">
      {() => (
        <>
          <Para k="site.privacy.what" />
          <h2>{t("site.privacy.whoTitle")}</h2>
          <Para k="site.privacy.who" />
          <Para k="site.privacy.shops" />
          <h2>{t("site.privacy.rightsTitle")}</h2>
          <p>
            {t("site.privacy.rights")}{" "}
            <Link to="/account" className="underline">
              {t("account.title")}
            </Link>
          </p>
          <h2>{t("site.privacy.cookiesTitle")}</h2>
          <Para k="site.privacy.cookies" />
          <h2>{t("site.privacy.appTitle")}</h2>
          <Para k="site.privacy.app" />
        </>
      )}
    </Page>
  );
}

export function ContactPage() {
  const { t } = useTranslation();
  return (
    <Page name="contact">
      {(p) => (
        <>
          <Para k="site.contact.body" />
          <Para k="site.contact.complain" values={{ days: p.complaint_answer_days }} />
          <Link to="/complaints" className="btn-primary">
            {t("complaints.title")}
          </Link>
          <Para k="site.contact.orders" />
        </>
      )}
    </Page>
  );
}

/** How ads work here (ADR 0032): labelled, in fixed slots, never in search or checkout. */
export function AdChoicesPage() {
  const { t } = useTranslation();
  return (
    <Page name="adChoices">
      {() => (
        <>
          <Para k="site.adChoices.intro" />
          <h2>{t("site.adChoices.whereTitle")}</h2>
          <Para k="site.adChoices.where" />
          <h2>{t("site.adChoices.labelsTitle")}</h2>
          <Para k="site.adChoices.labels" />
          <h2>{t("site.adChoices.choiceTitle")}</h2>
          <Para k="site.adChoices.choice" />
          <h2>{t("site.adChoices.dataTitle")}</h2>
          <Para k="site.adChoices.data" />
        </>
      )}
    </Page>
  );
}
