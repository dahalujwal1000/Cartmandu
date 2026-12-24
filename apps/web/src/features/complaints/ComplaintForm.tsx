import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { Complaint, ComplaintIn } from "../../api/client";
import { FormField } from "../../components/FormField";
import { formatDay } from "../../lib/dates";
import { complaintErrorKey, MAX_WORDS, MIN_WORDS, TOPICS, useComplain } from "./api";

type Props = { signedIn: boolean; orderNumber: string };

export function ComplaintForm({ signedIn, orderNumber }: Props) {
  const { t } = useTranslation();
  const send = useComplain();
  const [topic, setTopic] = useState<ComplaintIn["topic"] | "">("");
  const [order, setOrder] = useState(orderNumber);
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [asked, setAsked] = useState(false);

  if (send.data) return <Arrived complaint={send.data} signedIn={signedIn} />;

  const missing = {
    topic: !topic,
    message: message.trim().length < MIN_WORDS,
    contact: !signedIn && !contact.trim(),
  };
  const problem = (field: keyof typeof missing) =>
    asked && missing[field] ? t(`complaints.${field}Missing`) : undefined;

  function submit(event: FormEvent) {
    event.preventDefault();
    setAsked(true);
    if (!topic || missing.message || missing.contact) return;
    send.mutate({
      topic,
      message: message.trim(),
      order_number: order.trim() || null,
      ...(signedIn ? {} : { contact: contact.trim() }),
    });
  }

  return (
    <form
      aria-labelledby="complain-heading"
      noValidate
      onSubmit={submit}
      className="surface space-y-4 p-4 sm:p-6"
    >
      <h2 id="complain-heading" className="text-xl font-semibold">
        {t("complaints.write")}
      </h2>
      <p className="text-sm text-pretty text-stone-700">
        {t("complaints.parcel")}{" "}
        <Link to="/orders" className="font-medium text-brand-700 underline">
          {t("orders.title")}
        </Link>
      </p>
      <Labelled label={t("complaints.topic")} error={problem("topic")}>
        {(field) => (
          <select
            {...field}
            className="field"
            value={topic}
            onChange={(e) => setTopic(e.target.value as ComplaintIn["topic"])}
          >
            <option value="" disabled>
              {t("complaints.choose")}
            </option>
            {TOPICS.map((one) => (
              <option key={one} value={one}>
                {t(`complaints.topics.${one}`)}
              </option>
            ))}
          </select>
        )}
      </Labelled>
      <FormField
        label={t("complaints.order")}
        maxLength={24}
        autoComplete="off"
        value={order}
        onChange={(e) => setOrder(e.target.value)}
      />
      <Labelled label={t("complaints.message")} error={problem("message")}>
        {(field) => (
          <textarea
            {...field}
            rows={5}
            maxLength={MAX_WORDS}
            className="field block min-h-28 py-2"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        )}
      </Labelled>
      {!signedIn && (
        <FormField
          label={t("complaints.contact")}
          hint={t("complaints.contactHint")}
          error={problem("contact")}
          maxLength={254}
          value={contact}
          onChange={(e) => setContact(e.target.value)}
        />
      )}
      {send.isError && (
        <p role="alert" className="text-red-700">
          {t(complaintErrorKey(send.error))}
        </p>
      )}
      <button type="submit" disabled={send.isPending} className="btn-primary">
        {t(send.isPending ? "complaints.sending" : "complaints.send")}
      </button>
    </form>
  );
}

type Control = { id: string; "aria-invalid": true | undefined; "aria-describedby"?: string };

function Labelled({
  label,
  error,
  children,
}: {
  label: string;
  error: string | undefined;
  children: (control: Control) => ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error ? errorId : undefined,
      })}
      {error && (
        <p id={errorId} className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

function Arrived({ complaint, signedIn }: { complaint: Complaint; signedIn: boolean }) {
  const { t, i18n } = useTranslation();
  const panel = useRef<HTMLDivElement>(null);
  // The form it replaces had the focus.
  useEffect(() => panel.current?.focus(), []);
  return (
    <div
      ref={panel}
      role="status"
      tabIndex={-1}
      className="space-y-2 rounded-2xl bg-brand-900 px-5 py-5 text-white outline-none sm:px-7 sm:py-6"
    >
      <p className="font-display text-2xl font-semibold text-balance">
        <Trans
          i18nKey="complaints.arrived"
          values={{ number: complaint.number }}
          components={{ n: <span className="whitespace-nowrap" /> }}
        />
      </p>
      <p className="text-brand-100">
        {t("complaints.arrivedBy", {
          date: formatDay(complaint.answer_by, i18n.language, { bs: true }),
        })}
      </p>
      <p className="text-pretty text-brand-100">
        {t(signedIn ? "complaints.arrivedMine" : "complaints.arrivedGuest")}
      </p>
    </div>
  );
}
