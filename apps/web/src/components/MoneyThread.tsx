import type { ReactNode } from "react";

export interface ThreadStep {
  key: string;
  label: ReactNode;
  detail?: ReactNode;
}

interface Props {
  steps: ThreadStep[];
  /** Index of the step reached; -1 when none is. Steps up to it are tied off in brass. */
  current: number;
  /** "dark" sits on the indigo shell, "light" on paper. */
  tone?: "dark" | "light";
  /** "vertical" stacks numbered knots with the label beside each; it only sits on the shell. */
  orientation?: "horizontal" | "vertical";
  /** An illustration of how orders go, not one order's state: no step is marked current. */
  example?: boolean;
  className?: string;
}

/**
 * The money thread: Cartmandu's one signature. A brass thread with a knot per step shows
 * how far an order (and the buyer's money) has travelled. The thread fills to the step
 * reached once, on arrival; reduced-motion users get the finished state.
 */
export function MoneyThread({
  steps,
  current,
  tone = "light",
  orientation = "horizontal",
  example = false,
  className = "",
}: Props) {
  if (orientation === "vertical") {
    return (
      <VerticalThread steps={steps} current={current} example={example} className={className} />
    );
  }
  const n = steps.length;
  const filled = n > 1 ? Math.max(0, Math.min(current, n - 1)) / (n - 1) : 0;
  const dark = tone === "dark";
  // Nothing reached yet means a preview of what will happen: read it at full strength.
  const preview = current < 0;
  // The thread runs between the first and last knot centres.
  const inset = `${50 / n}%`;

  return (
    <ol
      className={`relative grid gap-x-2 ${className}`}
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden="true"
        className={`absolute top-[7px] h-0.5 rounded-full ${
          dark ? "bg-brand-700" : preview ? "bg-brass-300" : "bg-stone-200"
        }`}
        style={{ left: inset, right: inset }}
      >
        {current >= 0 && (
          <span
            className="absolute inset-y-0 left-0 origin-left rounded-full bg-brass-400 motion-safe:animate-thread"
            style={{ width: `${filled * 100}%` }}
          />
        )}
      </span>
      {steps.map((step, index) => {
        const done = index <= current;
        const here = index === current;
        return (
          <li
            key={step.key}
            aria-current={here ? "step" : undefined}
            className="relative flex flex-col items-center text-center"
          >
            <span
              aria-hidden="true"
              className={`relative z-10 block h-4 w-4 rounded-full border-2 ${
                done
                  ? `border-brass-400 bg-brass-400 ${here ? "ring-4 ring-brass-400/25" : ""}`
                  : dark
                    ? "border-brand-600 bg-brand-900"
                    : preview
                      ? "border-brass-400 bg-white"
                      : "border-stone-300 bg-stone-50"
              }`}
            />
            <span
              className={`mt-2 block text-[0.8rem] leading-snug text-balance ${
                dark
                  ? done
                    ? "font-semibold text-white"
                    : "text-brand-200"
                  : done || preview
                    ? "font-semibold text-stone-900"
                    : "text-stone-500"
              }`}
            >
              {step.label}
            </span>
            {step.detail && (
              <span
                className={`mt-0.5 block text-xs leading-snug text-balance ${dark ? "text-brand-200" : "text-stone-700"}`}
              >
                {step.detail}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Milliseconds each segment of the vertical thread takes to fill; segments run one after another. */
const SEGMENT_MS = 420;

/**
 * The thread standing up: a numbered knot per step, the label and detail beside it, and the
 * brass running down from knot to knot, segment after segment, to the step reached.
 */
function VerticalThread({
  steps,
  current,
  example,
  className,
}: Omit<Props, "tone" | "orientation">) {
  return (
    <ol className={className}>
      {steps.map((step, index) => {
        const done = index <= current;
        const here = !example && index === current;
        const last = index === steps.length - 1;
        return (
          <li
            key={step.key}
            aria-current={here ? "step" : undefined}
            className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4"
          >
            <span aria-hidden="true" className="flex flex-col items-center">
              <span
                className={`money flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[0.95rem] font-semibold ${
                  done
                    ? `bg-brass-400 text-brand-950 ${here ? "ring-4 ring-brass-400/25" : ""}`
                    : "border-2 border-brand-600 text-brand-200"
                }`}
              >
                {index + 1}
              </span>
              {!last && (
                <span className="relative my-1 w-0.5 flex-1 overflow-hidden rounded-full bg-brand-700">
                  {index < current && (
                    <span
                      className="absolute inset-0 origin-top rounded-full bg-brass-400 motion-safe:animate-thread-down"
                      style={{ animationDelay: `${index * SEGMENT_MS}ms` }}
                    />
                  )}
                </span>
              )}
            </span>
            <span className={`block pt-1 ${last ? "" : "pb-5"}`}>
              <span
                className={`block text-[1.05rem] leading-snug font-semibold ${done ? "text-white" : "text-brand-100"}`}
              >
                {step.label}
              </span>
              {step.detail && (
                <span className="mt-0.5 block text-[0.95rem] leading-normal text-pretty text-brand-200">
                  {step.detail}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
