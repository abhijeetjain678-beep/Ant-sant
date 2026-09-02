import { getCurrentUser } from "@/lib/auth";
import { getUserApiKeys } from "@/lib/db/store";
import ApiKeysClient from "./ApiKeysClient";

export const dynamic = "force-dynamic";

export default async function ApiKeysPage() {
  const user = (await getCurrentUser())!;
  const keys = getUserApiKeys(user.id).map((k) => ({
    id: k.id,
    name: k.name,
    prefix: k.prefix,
    createdAt: k.createdAt,
    lastUsedAt: k.lastUsedAt,
  }));
  return <ApiKeysClient initial={keys} />;
}
