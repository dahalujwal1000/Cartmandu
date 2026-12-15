import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { useCurrentUser } from "../auth/api";
import { cartErrorKey } from "../cart/errors";
import { type StartBody, useStartThread } from "./api";

/** "Message the seller" for signed-in buyers: opens (or reopens) the conversation (N14). */
export function ChatButton({
  body,
  seller,
  className = "btn-secondary",
}: {
  body: StartBody;
  seller: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const user = useCurrentUser().data;
  const navigate = useNavigate();
  const start = useStartThread();
  if (!user || user.role !== "buyer" || user.is_guest) return null;
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        disabled={start.isPending}
        onClick={() =>
          start.mutate(body, { onSuccess: (thread) => navigate(`/messages/${thread.id}`) })
        }
        className={className}
      >
        {t("chat.message", { seller })}
      </button>
      {start.error && (
        <span role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(start.error))}
        </span>
      )}
    </span>
  );
}
