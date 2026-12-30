import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { LastDay } from "../../components/LastDay";
import type { SellerReturn } from "../../api/client";
import { formatDay, kathmanduDayFromNow } from "../../lib/dates";
import { formatNpr } from "../../lib/money";
import type { Issue } from "../orders/CaseRecord";
import { type ReturnStep, useDecideReturn } from "./api";
import { ReturnFacts, caseErrorKey } from "./ReturnFacts";

const MAX_NOTE = 300;
/** The likely step first. An accepted return can only be refunded, or sent to Cartmandu. */
const NEW: ReturnStep[] = ["accept", "reject", "escalate", "refund"];
const ACCEPTED: ReturnStep[] = ["refund", "escalate"];

/** One return that waits for the seller: what happened, until when, and what they can do. */
export function ReturnRow({
  item,
  onNotice,
}: {
  item: SellerReturn;
  onNotice: (notice: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const [step, setStep] = useState<ReturnStep | null>(null);
  const steps = item.issue?.accepted_at ? ACCEPTED : NEW;

  /** An accepted return stays here and says so itself; the others leave the list. */
  function decided(decision: ReturnStep) {
    onNotice(
      decision === "accept"
        ? null
        : t(`seller.returns.decided.${decision}`, {
            number: item.number,
            amount: formatNpr(item.total_paisa, i18n.language),
          }),
    );
  }

  return (
    <li className="surface space-y-3 p-4 sm:p-5">
      <ReturnFacts item={item}>{item.issue && <AnswerBy issue={item.issue} />}</ReturnFacts>
      {step ? (
        <StepForm item={item} step={step} onDecided={decided} onClose={() => setStep(null)} />
      ) : (
        <div className="flex flex-wrap gap-2 max-sm:*:grow">
          {steps.map((choice, index) => (
            <button
              key={choice}
              type="button"
              className={index === 0 ? "btn-primary max-sm:basis-full" : "btn-secondary"}
              onClick={() => setStep(choice)}
            >
              {t(`seller.returns.${choice}`)}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

/** The seller's last day for the next step (ADR 0042). */
function AnswerBy({ issue }: { issue: Issue }) {
  const { t, i18n } = useTranslation();
  if (!issue.answer_by) return null;
  const step = issue.accepted_at ? "finish" : "answer";
  return (
    <LastDay urgent={issue.late || issue.answer_by <= kathmanduDayFromNow(1)}>
      {t(`seller.returns.by.${issue.late ? "over" : step}`, {
        date: formatDay(issue.answer_by, i18n.language),
      })}
    </LastDay>
  );
}

function StepForm({
  item,
  step,
  onDecided,
  onClose,
}: {
  item: SellerReturn;
  step: ReturnStep;
  onDecided: (decision: ReturnStep) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const decide = useDecideReturn(item.id, onDecided);
  const [note, setNote] = useState("");
  const needsNote = step !== "refund";

  function submit(event: FormEvent) {
    event.preventDefault();
    if (needsNote && !note.trim()) return;
    decide.mutate({ decision: step, note: needsNote ? note.trim() : null }, { onSuccess: onClose });
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
      {needsNote ? (
        <NoteField accept={step === "accept"} value={note} onChange={setNote} />
      ) : (
        <p className="font-medium text-pretty">
          {t("seller.returns.refundConfirm", {
            amount: formatNpr(item.total_paisa, i18n.language),
          })}
        </p>
      )}
      {decide.error && (
        <p role="alert" className="text-sm text-red-700">
          {t(caseErrorKey(decide.error))}
        </p>
      )}
      <div className="flex flex-wrap gap-2 max-sm:*:grow">
        <button type="submit" disabled={decide.isPending} className="btn-primary">
          {t(`seller.returns.confirm.${step}`)}
        </button>
        <button type="button" className="btn-secondary" onClick={onClose}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}

/** What the buyer reads: how the item goes back, or why the seller refuses. */
function NoteField({
  accept,
  value,
  onChange,
}: {
  accept: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="space-y-1 text-sm">
      <label htmlFor={id} className="block font-medium">
        {t(accept ? "seller.returns.acceptLabel" : "seller.returns.noteLabel")}
      </label>
      <textarea
        id={id}
        required
        value={value}
        maxLength={MAX_NOTE}
        rows={2}
        aria-describedby={accept ? `${id}-hint` : undefined}
        onChange={(event) => onChange(event.target.value)}
        className="field"
      />
      {accept && (
        <p id={`${id}-hint`} className="text-pretty text-stone-600">
          {t("seller.returns.acceptHint")}
        </p>
      )}
    </div>
  );
}
