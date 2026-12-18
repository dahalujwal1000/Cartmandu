import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { ApiError, type User } from "../../api/client";
import { Icon, type IconName } from "../../components/icons";
import { FormField } from "../../components/FormField";
import { cartErrorKey } from "../cart/errors";
import {
  useChangePassword,
  useDeleteAccount,
  useExportData,
  useNotificationSettings,
  useSaveNotificationSettings,
  useUpdateProfile,
} from "./api";

const ERRORS: Record<string, string> = {
  wrong_password: "account.errors.wrongPassword",
  weak_password: "account.errors.weakPassword",
  no_password: "account.errors.noPassword",
  confirm_word: "account.errors.confirmWord",
  orders_in_progress: "account.errors.ordersInProgress",
  money_held: "account.errors.moneyHeld",
  staff_account: "account.errors.staff",
  rate_limited: "account.errors.rateLimited",
};

function errorKey(error: unknown): string {
  const code = error instanceof ApiError ? error.problem.code : "";
  return ERRORS[code] ?? cartErrorKey(error);
}

/** One settings card. `anchor` is its id in the page's section menu. */
function Section({
  id,
  anchor,
  title,
  intro,
  toggleIcon,
  children,
}: {
  id: string;
  anchor: string;
  title: string;
  intro?: string;
  toggleIcon?: IconName;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const { hash, key } = useLocation();
  useEffect(() => {
    if (toggleIcon && hash === "#" + anchor) setExpanded(true);
  }, [hash, key, anchor, toggleIcon]);
  if (toggleIcon) {
    return (
      <section id={anchor} aria-labelledby={id} className="md:surface">
        <h2 id={id}>
          <button
            type="button"
            className="flex min-h-14 w-full items-center gap-3 px-4 text-left font-sans text-[0.95rem] font-medium tracking-normal"
            aria-expanded={expanded}
            aria-controls={anchor + "-body"}
            onClick={() => setExpanded(!expanded)}
          >
            <Icon name={toggleIcon} className="size-[18px]" />
            {title}
            <Icon
              name="chevron"
              className={"ml-auto size-4 text-stone-600 " + (expanded ? "rotate-90" : "")}
            />
          </button>
        </h2>
        <div
          hidden={!expanded}
          id={anchor + "-body"}
          className="space-y-4 p-4 pt-0 md:border-t md:border-stone-100 md:p-6"
        >
          {intro && <p className="text-sm text-stone-600">{intro}</p>}
          {children}
        </div>
      </section>
    );
  }
  return (
    <section id={anchor} aria-labelledby={id} className="surface">
      <div className="space-y-1 border-b border-stone-100 px-4 py-3 md:px-6 md:py-5">
        <h2 id={id} className="panel-title">
          {title}
        </h2>
        {intro && <p className="text-sm text-stone-600">{intro}</p>}
      </div>
      <div className="space-y-4 p-4 md:p-6">{children}</div>
    </section>
  );
}

function Problem({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (!error) return null;
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
      {t(errorKey(error))}
    </p>
  );
}

const FORM_ACTIONS =
  "flex flex-wrap items-center justify-end gap-3 sm:col-span-2 md:-mx-6 md:-mb-6 md:rounded-b-xl md:border-t md:border-stone-100 md:bg-stone-50/40 md:px-6 md:py-4";

function Saved({ show, text }: { show: boolean; text: string }) {
  return show ? (
    <p role="status" className="text-sm font-medium text-juniper-700">
      {text}
    </p>
  ) : null;
}

export function ProfileSection({ user, compact = false }: { user: User; compact?: boolean }) {
  const { t } = useTranslation();
  const buyer = user.role === "buyer";
  const save = useUpdateProfile();
  const [name, setName] = useState(user.full_name);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [problem, setProblem] = useState<string | null>(null);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedPhone = phone.trim();
    if (name.trim().length < 2) return setProblem("account.errors.name");
    if (trimmedPhone && !/^9\d{9}$/.test(trimmedPhone)) return setProblem("account.errors.phone");
    setProblem(null);
    save.mutate({
      full_name: name.trim(),
      phone: trimmedPhone || null,
      clear_phone: !trimmedPhone,
    });
  }

  return (
    <Section
      id="profile-heading"
      anchor="profile"
      title={t(buyer ? "account.details" : "account.profile.title")}
      intro={buyer ? t(compact ? "account.detailsShort" : "account.detailsHint") : undefined}
    >
      <form
        noValidate
        onSubmit={onSubmit}
        onChange={() => {
          if (!save.isIdle) save.reset();
          setProblem(null);
        }}
        className="grid gap-3 sm:grid-cols-2 md:gap-x-6 md:gap-y-4"
      >
        <FormField
          label={t("auth.fields.fullName")}
          value={name}
          disabled={save.isPending}
          autoComplete="name"
          error={problem === "account.errors.name" ? t(problem) : undefined}
          onChange={(e) => setName(e.target.value)}
        />
        <FormField
          id="profile-phone"
          className="field scroll-mt-[calc(var(--section-offset)+2rem)] pl-[4.25rem]"
          leadingText="+977"
          placeholder="98XXXXXXXX"
          type="tel"
          label={t(buyer ? "account.mobile" : "account.profile.phone")}
          value={phone}
          disabled={save.isPending}
          inputMode="numeric"
          autoComplete="tel-national"
          hint={t("account.profile.phoneHint")}
          error={problem === "account.errors.phone" ? t(problem) : undefined}
          onChange={(e) => setPhone(e.target.value)}
        />
        {buyer && !compact && user.email && (
          <FormField
            label={t("auth.fields.email")}
            type="email"
            readOnly
            value={user.email}
            className="field bg-stone-50 text-stone-600"
          />
        )}
        {save.error ? (
          <div className="sm:col-span-full">
            <Problem error={save.error} />
          </div>
        ) : null}
        <div className={FORM_ACTIONS}>
          <Saved show={save.isSuccess} text={t("account.saved")} />
          {buyer && (
            <button
              type="button"
              className={
                "btn-secondary " +
                (name === user.full_name && phone === (user.phone ?? "") ? "max-md:hidden" : "")
              }
              disabled={save.isPending}
              onClick={() => {
                setName(user.full_name);
                setPhone(user.phone ?? "");
                setProblem(null);
                save.reset();
              }}
            >
              {t("common.cancel")}
            </button>
          )}
          <button type="submit" disabled={save.isPending} className="btn-primary max-md:flex-1">
            {t(buyer ? "account.saveChanges" : "account.save")}
          </button>
        </div>
      </form>
    </Section>
  );
}

export function PasswordSection({
  compact = false,
  collapsible = compact,
}: { compact?: boolean; collapsible?: boolean } = {}) {
  const { t } = useTranslation();
  const change = useChangePassword();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [short, setShort] = useState(false);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (next.length < 8) return setShort(true);
    setShort(false);
    change.mutate(
      { current_password: current, new_password: next },
      {
        onSuccess: () => {
          setCurrent("");
          setNext("");
        },
      },
    );
  }

  return (
    <Section
      id="password-heading"
      anchor="password"
      title={t(compact ? "account.security" : "account.password.title")}
      toggleIcon={collapsible ? "lock" : undefined}
      intro={t("account.password.intro")}
    >
      <form
        noValidate
        onSubmit={onSubmit}
        onChange={() => {
          if (!change.isIdle) change.reset();
          setShort(false);
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <FormField
          label={t("account.password.current")}
          type="password"
          autoComplete="current-password"
          value={current}
          disabled={change.isPending}
          onChange={(e) => setCurrent(e.target.value)}
        />
        <FormField
          label={t("account.password.new")}
          type="password"
          autoComplete="new-password"
          value={next}
          disabled={change.isPending}
          hint={t("account.password.hint")}
          error={short ? t("account.password.hint") : undefined}
          onChange={(e) => setNext(e.target.value)}
        />
        {change.error ? (
          <div className="sm:col-span-2">
            <Problem error={change.error} />
          </div>
        ) : null}
        <div className={FORM_ACTIONS}>
          <button type="submit" disabled={change.isPending} className="btn-primary">
            {t("account.password.submit")}
          </button>
          <Saved show={change.isSuccess} text={t("account.password.done")} />
        </div>
      </form>
    </Section>
  );
}

function notificationGroup(kind: string) {
  if (
    kind.startsWith("return_") ||
    kind.startsWith("dispute_") ||
    kind === "order_disputed" ||
    kind === "order_refunded"
  )
    return "returns";
  if (["price_drop", "back_in_stock", "question_answered", "new_question"].includes(kind))
    return "shopping";
  return "orders";
}

export function NotificationsSection({
  buyer,
  compact = false,
}: { buyer?: User; compact?: boolean } = {}) {
  const { t } = useTranslation();
  const settings = useNotificationSettings();
  const save = useSaveNotificationSettings();

  return (
    <Section
      toggleIcon={compact || buyer ? "bell" : undefined}
      id="notify-heading"
      anchor="notifications"
      title={t("account.notifications.title")}
      intro={buyer ? undefined : t("account.notifications.intro")}
    >
      {compact && (
        <Link
          to="/notifications"
          className="inline-flex min-h-11 items-center gap-2 font-semibold text-brand-700"
        >
          {t("account.inbox")}
          <Icon name="arrow" className="size-4" />
        </Link>
      )}
      {settings.isPending ? (
        <div aria-busy="true" className="h-24 animate-pulse rounded-lg bg-stone-200" />
      ) : settings.isError ? (
        <Problem error={settings.error} />
      ) : (
        <>
          {buyer && (
            <NotificationSummary email={!!buyer.email} settings={settings.data} save={save} />
          )}
          <details open={!buyer} className="group">
            <summary
              className={
                buyer ? "cursor-pointer py-3 text-sm font-semibold text-brand-700" : "hidden"
              }
            >
              {t("account.notifications.manage")}
            </summary>
            <div className="grid gap-x-6 gap-y-4 lg:grid-cols-3">
              {(["orders", "returns", "shopping"] as const).map((group) => {
                const items = settings.data.items.filter(
                  (item) => notificationGroup(item.kind) === group,
                );
                if (!items.length) return null;
                return (
                  <fieldset key={group} className="min-w-0">
                    <legend className="mb-1 text-[0.9375rem] font-semibold text-brand-900">
                      {t(`account.notifications.groups.${group}`)}
                    </legend>
                    {items.map((item) => (
                      <label
                        key={item.kind}
                        className="flex min-h-11 cursor-pointer items-center gap-3 py-1 text-[0.9375rem] text-stone-700"
                      >
                        <input
                          type="checkbox"
                          checked={item.outside_app}
                          disabled={save.isPending}
                          onChange={(e) =>
                            save.mutate({
                              items: [{ kind: item.kind, outside_app: e.target.checked }],
                            })
                          }
                          className="h-5 w-5 shrink-0 accent-brand-700"
                        />
                        {t(`account.notifications.kinds.${item.kind}`, { defaultValue: item.kind })}
                      </label>
                    ))}
                  </fieldset>
                );
              })}
            </div>
          </details>
        </>
      )}
      {!buyer && settings.isSuccess && <SmsUpdates settings={settings.data} save={save} />}
      <Problem error={save.error} />
    </Section>
  );
}

function NotificationSummary({
  email,
  settings,
  save,
}: {
  email: boolean;
  settings: NonNullable<ReturnType<typeof useNotificationSettings>["data"]>;
  save: ReturnType<typeof useSaveNotificationSettings>;
}) {
  const { t } = useTranslation();
  const orderItems = settings.items.filter((item) => notificationGroup(item.kind) === "orders");
  const prices = settings.items.filter((item) => item.kind === "price_drop");
  function row(items: typeof settings.items, title: string, hint: string) {
    if (!items.length) return null;
    const checked = items.every((item) => item.outside_app);
    const mixed = !checked && items.some((item) => item.outside_app);
    return (
      <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 py-3">
        <span>
          <span className="block font-medium">{title}</span>
          <span className="block text-sm text-stone-600">{hint}</span>
        </span>
        <input
          type="checkbox"
          aria-label={title}
          checked={checked}
          ref={(node) => {
            if (node) node.indeterminate = mixed;
          }}
          disabled={save.isPending}
          onChange={(event) =>
            save.mutate({
              items: items.map(({ kind }) => ({ kind, outside_app: event.target.checked })),
            })
          }
        />
      </label>
    );
  }
  return (
    <div className="-my-2 divide-y divide-stone-100">
      {email && <SmsUpdates settings={settings} save={save} />}
      {row(
        orderItems,
        t(email ? "account.notifications.orderEmail" : "account.notifications.sms"),
        t("account.notifications.orderHint"),
      )}
      {row(prices, t("account.notifications.price"), t("account.notifications.priceHint"))}
    </div>
  );
}

/** Key order updates by SMS as well as email (Nepal roadmap N7). Needs a phone number. */
function SmsUpdates({
  settings,
  save,
}: {
  settings: { sms_updates?: boolean; has_phone?: boolean };
  save: ReturnType<typeof useSaveNotificationSettings>;
}) {
  const { t } = useTranslation();
  const hasPhone = settings.has_phone ?? false;
  return (
    <div className="relative py-3 pr-10">
      <label className="flex min-h-6 cursor-pointer items-center font-medium after:absolute after:inset-0">
        <input
          type="checkbox"
          checked={hasPhone && (settings.sms_updates ?? true)}
          disabled={!hasPhone || save.isPending}
          onChange={(e) => save.mutate({ items: [], sms_updates: e.target.checked })}
          aria-describedby="sms-updates-hint"
          className="absolute top-1/2 right-0 -translate-y-1/2 accent-brand-700"
        />
        {t("account.notifications.sms")}
      </label>
      <p id="sms-updates-hint" className="text-sm text-stone-600">
        {hasPhone ? (
          t("account.notifications.smsHint")
        ) : (
          <a
            className="relative inline-flex min-h-11 items-center text-brand-700 underline"
            href="#profile-phone"
          >
            {t("account.notifications.smsNoPhone")}
          </a>
        )}
      </p>
    </div>
  );
}

export function PrivacySection({ user, compact = false }: { user: User; compact?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const exportData = useExportData();
  const remove = useDeleteAccount();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [word, setWord] = useState("");
  const staff = user.role === "admin" || user.role === "rider";

  return (
    <Section
      toggleIcon={compact || user.role === "buyer" ? "shield" : undefined}
      id="privacy-heading"
      anchor="privacy"
      title={t("account.privacy.title")}
    >
      <div className="space-y-2">
        <p className="text-sm text-stone-700">{t("account.privacy.exportIntro")}</p>
        <button
          type="button"
          disabled={exportData.isPending}
          onClick={() => exportData.mutate()}
          className="btn-secondary"
        >
          {t("account.privacy.export")}
        </button>
        <Problem error={exportData.error} />
      </div>
      {!staff && (
        <div className="-mx-4 -mb-4 space-y-3 rounded-b-xl border-t border-red-100 bg-red-50/60 p-4 md:-mx-6 md:-mb-6 md:p-6">
          <h3 className="font-semibold text-red-800">{t("account.privacy.deleteTitle")}</h3>
          <p className="text-sm text-pretty text-stone-700">{t("account.privacy.deleteIntro")}</p>
          {!open ? (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="btn-secondary text-red-800"
            >
              {t("account.privacy.delete")}
            </button>
          ) : (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                remove.mutate(
                  { password: password || null, confirm: word.trim() },
                  { onSuccess: () => navigate("/", { state: { accountDeleted: true } }) },
                );
              }}
              className="space-y-3"
            >
              <FormField
                label={t("account.privacy.password")}
                type="password"
                autoComplete="current-password"
                value={password}
                hint={t("account.privacy.passwordHint")}
                onChange={(e) => setPassword(e.target.value)}
              />
              <FormField
                label={t("account.privacy.typeDelete")}
                value={word}
                autoComplete="off"
                onChange={(e) => setWord(e.target.value)}
              />
              <Problem error={remove.error} />
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={remove.isPending || word.trim() !== "DELETE"}
                  className="btn-primary bg-red-700 hover:bg-red-800"
                >
                  {t("account.privacy.confirmDelete")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setPassword("");
                    setWord("");
                    remove.reset();
                  }}
                  disabled={remove.isPending}
                  className="btn-secondary"
                >
                  {t("common.cancel")}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </Section>
  );
}
