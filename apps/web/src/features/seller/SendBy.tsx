import { useTranslation } from "react-i18next";

import { LastDay } from "../../components/LastDay";
import { formatDay, kathmanduDayFromNow } from "../../lib/dates";

/** When an order must leave (ADR 0041). It stands out from the day before the last one. */
export function SendBy({ day }: { day: string }) {
  const { t, i18n } = useTranslation();
  const tomorrow = kathmanduDayFromNow(1);

  if (day > tomorrow) {
    return (
      <LastDay urgent={false}>
        {t("seller.sendBy.day", { date: formatDay(day, i18n.language) })}
      </LastDay>
    );
  }
  const when = day === tomorrow ? "tomorrow" : day === kathmanduDayFromNow(0) ? "today" : "over";
  return <LastDay urgent>{t(`seller.sendBy.${when}`)}</LastDay>;
}
