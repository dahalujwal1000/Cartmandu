import { Link } from "react-router-dom";

type Props = {
  title: string;
  /** Under a page that already has its title. */
  level?: 1 | 2;
  hint?: string;
  action?: { to: string; label: string };
};

/** Nothing here: what is missing, one line on what to do and one way on (DESIGN.md). */
export function EmptyState({ title, level = 2, hint, action }: Props) {
  const Heading = `h${level}` as const;
  return (
    <div className="surface flex flex-col items-center gap-3 px-6 py-10 text-center">
      <Heading
        className={`text-balance wrap-anywhere font-semibold text-stone-900 ${level === 1 ? "text-3xl" : "text-xl"}`}
      >
        {title}
      </Heading>
      {hint && <p className="max-w-[45ch] text-pretty text-stone-700">{hint}</p>}
      {action && (
        <Link to={action.to} className="btn-primary mt-1">
          {action.label}
        </Link>
      )}
    </div>
  );
}
