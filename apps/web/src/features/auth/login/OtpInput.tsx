import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

export const CODE_LENGTH = 6;

/**
 * Six one-digit boxes for an SMS code. Typing moves on, Backspace on an empty box goes back,
 * arrows move, and a pasted or autofilled code fills every box from the current one. The first
 * box carries `autocomplete="one-time-code"` so phones can offer the code from the SMS.
 */
export function OtpInput({
  value,
  onChange,
  onComplete,
  invalid,
  labelledBy,
  describedBy,
  focusSignal,
  disabled,
}: {
  value: string[];
  onChange: (digits: string[]) => void;
  onComplete: (code: string) => void;
  invalid: boolean;
  labelledBy: string;
  describedBy?: string;
  /** Change it to move focus to the first box (a new code, or a wrong one). */
  focusSignal: number;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    boxes.current[0]?.focus();
  }, [focusSignal]);

  function fill(start: number, chars: string) {
    const next = [...value];
    let index = start;
    for (const char of chars) {
      if (index >= CODE_LENGTH) break;
      next[index++] = char;
    }
    onChange(next);
    boxes.current[Math.min(index, CODE_LENGTH - 1)]?.focus();
    if (next.every(Boolean)) onComplete(next.join(""));
  }

  function onInput(index: number, raw: string) {
    let digits = raw.replace(/\D/g, "");
    if (!digits) {
      const next = [...value];
      next[index] = "";
      onChange(next);
      return;
    }
    // One new digit typed next to the old one (the box was not selected): keep the new one.
    const old = value[index];
    if (digits.length === 2 && old && digits.includes(old)) {
      digits = digits[0] === old ? digits.slice(1) : digits.slice(0, 1);
    }
    fill(index, digits);
  }

  function onKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !value[index] && index > 0) {
      event.preventDefault();
      const next = [...value];
      next[index - 1] = "";
      onChange(next);
      boxes.current[index - 1]?.focus();
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      boxes.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < CODE_LENGTH - 1) {
      event.preventDefault();
      boxes.current[index + 1]?.focus();
    }
  }

  function onPaste(index: number, event: ClipboardEvent<HTMLInputElement>) {
    const digits = event.clipboardData.getData("text").replace(/\D/g, "");
    if (!digits) return;
    event.preventDefault();
    fill(index, digits);
  }

  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className="grid grid-cols-6 gap-2 sm:gap-2.5"
    >
      {Array.from({ length: CODE_LENGTH }, (_, index) => (
        <input
          key={index}
          ref={(el) => {
            boxes.current[index] = el;
          }}
          // No maxLength: it breaks SMS autofill, which types the whole code into one box.
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          aria-label={t("auth.panel.digit", { n: index + 1 })}
          aria-invalid={invalid || undefined}
          value={value[index] ?? ""}
          disabled={disabled}
          onChange={(e) => onInput(index, e.target.value)}
          onKeyDown={(e) => onKeyDown(index, e)}
          onPaste={(e) => onPaste(index, e)}
          onFocus={(e) => e.target.select()}
          className="h-14 w-full min-w-0 rounded-xl border-[1.5px] border-stone-500 bg-white text-center text-[1.375rem] font-semibold text-stone-900 tabular-nums focus:border-brand-700 focus:ring-[3px] focus:ring-brand-200 focus:outline-none disabled:bg-stone-50 aria-[invalid=true]:border-red-700"
        />
      ))}
    </div>
  );
}
