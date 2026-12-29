import { queryOptions } from "@tanstack/react-query";
import { getCoreAdmin } from "@/lib/zai-core.functions";
export const coreAdminQuery = queryOptions({
  queryKey: ["zai-core-admin"],
  queryFn: () => getCoreAdmin(),
  staleTime: 15000,
});
export type CoreAdminData = Awaited<ReturnType<typeof getCoreAdmin>>;
