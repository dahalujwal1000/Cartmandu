import { useQuery } from "@tanstack/react-query";

import { usePolicies } from "./policies";

const APK = "application/vnd.android.package-archive";

/** The address of the newest Android app, or null when it doesn't lie there: only the live shop has it
 * (infra/railway/app.sh, ADR 0053), and a download that isn't an app only confuses people. */
export function useAppFile() {
  const policies = usePolicies();
  const newest = policies.data?.app_newest_version;
  const file = useQuery({
    queryKey: ["site", "app", newest],
    enabled: newest !== undefined,
    queryFn: async () => {
      const address = `/downloads/cartmandu-${newest}.apk`;
      const answer = await fetch(address, { method: "HEAD" });
      return answer.ok && answer.headers.get("Content-Type") === APK ? address : null;
    },
  });
  return {
    address: file.data,
    failed: policies.isError || file.isError || file.data === null,
    retry: () => void (policies.isError ? policies.refetch() : file.refetch()),
  };
}
