import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import { EmptyState } from "../../components/EmptyState";
import { FormField } from "../../components/FormField";
import { Box, Loading } from "../../components/Skeletons";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useCurrentUser } from "../auth/api";
import { cartErrorKey } from "../cart/errors";
import { usePolicies } from "../site/policies";
import { complaintErrorKey, useFindComplaint, useMyComplaints } from "./api";
import { ComplaintCard } from "./ComplaintCard";
import { ComplaintForm } from "./ComplaintForm";

/** Complaints to Cartmandu (ADR 0047): with a number and a last day for the answer. */
export function ComplaintsPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const user = useCurrentUser();
  const days = usePolicies().data?.complaint_answer_days;
  usePageTitle(t("complaints.title"));

  if (user.isPending)
    return (
      <Loading className="mx-auto max-w-2xl space-y-6">
        <Box className="h-24 rounded-xl" />
        <Box className="h-96 rounded-xl" />
      </Loading>
    );
  if (user.data && user.data.role !== "buyer")
    return <EmptyState level={1} title={t("complaints.buyersOnly")} />;
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div className="space-y-1">
        <h1 className="text-3xl leading-tight font-semibold text-balance sm:text-4xl">
          {t("complaints.title")}
        </h1>
        {/* Keeps its height until the number of days is here. */}
        <p className="min-h-12 text-pretty text-stone-700">
          {days !== undefined && t("complaints.intro", { count: days })}
        </p>
      </div>
      <ComplaintForm signedIn={Boolean(user.data)} orderNumber={params.get("order") ?? ""} />
      {user.data ? <Mine /> : <ReadAnswer />}
    </div>
  );
}

function Mine() {
  const { t } = useTranslation();
  const complaints = useMyComplaints(true);
  if (complaints.isError)
    return (
      <p role="alert" className="text-red-700">
        {t(cartErrorKey(complaints.error))}
      </p>
    );
  if (!complaints.data?.length) return null;
  return (
    <section aria-labelledby="my-complaints" className="space-y-3">
      <h2 id="my-complaints" className="text-2xl font-semibold">
        {t("complaints.mine")}
      </h2>
      {complaints.data.map((complaint) => (
        <ComplaintCard key={complaint.number} complaint={complaint} />
      ))}
    </section>
  );
}

/** Without an account there is no list: the number and the contact open one complaint. */
function ReadAnswer() {
  const { t } = useTranslation();
  const [number, setNumber] = useState("");
  const [contact, setContact] = useState("");
  const [asked, setAsked] = useState(false);
  const find = useFindComplaint();

  function submit(event: FormEvent) {
    event.preventDefault();
    setAsked(true);
    if (number.trim() && contact.trim())
      find.mutate({ number: number.trim(), contact: contact.trim() });
  }

  return (
    <section aria-labelledby="read-answer" className="space-y-3">
      <h2 id="read-answer" className="text-2xl font-semibold">
        {t("complaints.read")}
      </h2>
      <form
        aria-labelledby="read-answer"
        noValidate
        onSubmit={submit}
        className="surface space-y-4 p-4 sm:p-6"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label={t("complaints.number")}
            hint={t("complaints.numberHint")}
            error={asked && !number.trim() ? t("complaints.numberMissing") : undefined}
            maxLength={40}
            autoComplete="off"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
          />
          <FormField
            label={t("complaints.contact")}
            error={asked && !contact.trim() ? t("complaints.contactMissing") : undefined}
            maxLength={254}
            value={contact}
            onChange={(e) => setContact(e.target.value)}
          />
        </div>
        <button type="submit" disabled={find.isPending} className="btn-secondary">
          {t("complaints.show")}
        </button>
        {find.isError && (
          <p role="alert" className="text-red-700">
            {t(complaintErrorKey(find.error))}
          </p>
        )}
      </form>
      {find.data && <ComplaintCard complaint={find.data} />}
    </section>
  );
}
