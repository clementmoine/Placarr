import { prisma } from "@/lib/db/prisma";
import { readEnvFlag } from "@/lib/env";

/** Open only for bootstrap (no accounts yet) or when ALLOW_REGISTRATION is set. */
export async function isRegistrationOpen(): Promise<{
  open: boolean;
  bootstrap: boolean;
}> {
  const userCount = await prisma.user.count();
  const bootstrap = userCount === 0;
  const open = bootstrap || readEnvFlag("ALLOW_REGISTRATION", false);
  return { open, bootstrap };
}
