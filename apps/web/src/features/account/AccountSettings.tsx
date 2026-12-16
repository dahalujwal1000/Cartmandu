import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { ApiError, type User } from "../../api/client";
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
  children,
}: {
  id: string;
  anchor: string;
  title: string;
  intro?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={anchor} aria-labelledby={id} className="surface scroll-mt-24 space-y-4 p-5 sm:p-6">
      <div className="space-y-1">
        <h2 id={id} className="panel-title">
          {title}
        </h2>
        {intro && <p className="max-w-[68ch] text-sm text-pretty text-stone-600">{intro}</p>}
      </div>
      {children}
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

function Saved({ show, text }: { show: boolean; text: string }) {
  return show ? (
    <p role="status" className="text-sm font-medium text-juniper-700">
      {text}
    </p>
  ) : null;
}

export function ProfileSection({ user }: { user: User }) {
  const { t } = useTranslation();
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
    <Section id="profile-heading" anchor="profile" title={t("account.profile.title")}>
      <form noValidate onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
        <FormField
          label={t("auth.fields.fullName")}
          value={name}
          autoComplete="name"
          error={problem === "account.errors.name" ? t(problem) : undefined}
          onChange={(e) => setName(e.target.value)}
        />
        <FormField
          label={t("account.profile.phone")}
          value={phone}
          inputMode="numeric"
          autoComplete="tel-national"
          hint={t("account.profile.phoneHint")}
          error={problem === "account.errors.phone" ? t(problem) : undefined}
          onChange={(e) => setPhone(e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" disabled={save.isPending} className="btn-primary">
            {t("account.save")}
          </button>
          <Saved show={save.isSuccess} text={t("account.saved")} />
        </div>
        {save.error ? (
          <div className="sm:col-span-2">
            <Problem error={save.error} />
          </div>
        ) : null}
      </form>
    </Section>
  );
}

export function PasswordSection() {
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
      title={t("account.password.title")}
      intro={t("account.password.intro")}
    >
      <form noValidate onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
        <FormField
          label={t("account.password.current")}
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
        <FormField
          label={t("account.password.new")}
          type="password"
          autoComplete="new-password"
          value={next}
          hint={t("account.password.hint")}
          error={short ? t("account.password.hint") : undefined}
          onChange={(e) => setNext(e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" disabled={change.isPending} className="btn-primary">
            {t("account.password.submit")}
          </button>
          <Saved show={change.isSuccess} text={t("account.password.done")} />
        </div>
        {change.error ? (
          <div className="sm:col-span-2">
            <Problem error={change.error} />
          </div>
        ) : null}
      </form>
    </Section>
  );
}

export function NotificationsSection() {
  const { t } = useTranslation();
  const settings = useNotificationSettings();
  const save = useSaveNotificationSettings();

  return (
    <Section
      id="notify-heading"
      anchor="notifications"
      title={t("account.notifications.title")}
      intro={t("account.notifications.intro")}
    >
      {settings.isPending ? (
        <div aria-busy="true" className="h-24 animate-pulse rounded-lg bg-stone-200" />
      ) : settings.isError ? (
        <Problem error={settings.error} />
      ) : (
        <fieldset className="grid gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
          <legend className="sr-only">{t("account.notifications.title")}</legend>
          {settings.data.items.map((item) => (
            <label key={item.kind} className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                checked={item.outside_app}
                disabled={save.isPending}
                onChange={(e) =>
                  save.mutate({ items: [{ kind: item.kind, outside_app: e.target.checked }] })
                }
                className="h-5 w-5 accent-brand-700"
              />
              {t(`account.notifications.kinds.${item.kind}`, { defaultValue: item.kind })}
            </label>
          ))}
        </fieldset>
      )}
      {settings.data && <SmsUpdates settings={settings.data} save={save} />}
      <Problem error={save.error} />
    </Section>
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
    <div className="space-y-1 border-t border-stone-100 pt-3">
      <label className="flex min-h-11 items-center gap-3 font-medium">
        <input
          type="checkbox"
          checked={hasPhone && (settings.sms_updates ?? true)}
          disabled={!hasPhone || save.isPending}
          onChange={(e) => save.mutate({ items: [], sms_updates: e.target.checked })}
          aria-describedby="sms-updates-hint"
          className="h-5 w-5 accent-brand-700"
        />
        {t("account.notifications.sms")}
      </label>
      <p id="sms-updates-hint" className="text-sm text-stone-600">
        {hasPhone ? t("account.notifications.smsHint") : t("account.notifications.smsNoPhone")}
      </p>
    </div>
  );
}

export function PrivacySection({ user }: { user: User }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const exportData = useExportData();
  const remove = useDeleteAccount();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [word, setWord] = useState("");
  const staff = user.role === "admin" || user.role === "rider";

  return (
    <Section id="privacy-heading" anchor="privacy" title={t("account.privacy.title")}>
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
        <div className="space-y-3 border-t border-stone-100 pt-4">
          <h3 className="font-semibold text-stone-900">{t("account.privacy.deleteTitle")}</h3>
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
              className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4"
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
                <button type="button" onClick={() => setOpen(false)} className="btn-secondary">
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
