import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { api, type BuyAgainResult, type OrderStatus } from "../../api/client";
import { cartKey, withSession } from "../cart/api";
import { cartErrorKey } from "../cart/errors";

const FINISHED: OrderStatus[] = ["COMPLETED", "CANCELLED", "REFUNDED"];

/** What the cart page shows after buy again (N2). Passed in router state, never stored. */
export interface BuyAgainNoticeState {
  number: string;
  added: number;
  unavailable: BuyAgainResult["unavailable"];
}

/** "Buy again" on a finished order: the items go back in the cart at today's offer. */
export function BuyAgainButton({
  order,
}: {
  order: { id: string; number: string; status: OrderStatus };
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const buyAgain = useMutation({
    mutationFn: () =>
      withSession(() =>
        api.POST("/api/v1/orders/{order_id}/buy-again", {
          params: { path: { order_id: order.id } },
        }),
      ),
    onSuccess: (result) => {
      queryClient.setQueryData(cartKey, result.cart);
      const notice: BuyAgainNoticeState = {
        number: order.number,
        added: result.added.reduce((n, line) => n + line.quantity, 0),
        unavailable: result.unavailable,
      };
      void navigate("/cart", { state: { buyAgain: notice } });
    },
  });
  if (!FINISHED.includes(order.status)) return null;
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        onClick={() => buyAgain.mutate()}
        disabled={buyAgain.isPending}
        className={
          order.status === "CANCELLED"
            ? "btn-ghost text-sm text-stone-600 underline"
            : "btn-secondary"
        }
      >
        {t("orders.buyAgain.button")}
      </button>
      {buyAgain.isError && (
        <span role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(buyAgain.error))}
        </span>
      )}
    </span>
  );
}
