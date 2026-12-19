import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { UserRole } from "@/generated/prisma/browser";
import bcrypt from "bcryptjs";
import { getToken } from "next-auth/jwt";
import { z } from "zod";

import { authOptions } from "@/lib/auth/config";
import { prisma } from "@/lib/db/prisma";
import {
  MIN_PASSWORD_LENGTH,
  PASSWORD_HASH_ROUNDS,
} from "@/lib/auth/passwordPolicy";
import { readJsonBody } from "@/lib/http/requestBody";
import { createLog } from "@/lib/log";
import { internalServerError } from "@/lib/http/routeError";

const apiUsersLog = createLog("API Users");

const PASSWORD_TOO_SHORT = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;

const updatePasswordBody = z.object({
  password: z
    .string({ error: PASSWORD_TOO_SHORT })
    .min(MIN_PASSWORD_LENGTH, PASSWORD_TOO_SHORT),
});

/** Mono-user: only the unlock password can be changed here. */
export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const token = await getToken({ req });

  if (!session?.user?.email || !token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.user.role === UserRole.guest) {
    return NextResponse.json(
      { error: "Write access not allowed" },
      { status: 403 },
    );
  }

  try {
    const body = await readJsonBody(req, updatePasswordBody);
    if (body instanceof NextResponse) return body;

    const user = await prisma.user.update({
      where: { email: session.user.email },
      data: {
        password: await bcrypt.hash(body.password, PASSWORD_HASH_ROUNDS),
      },
      select: {
        id: true,
        email: true,
        role: true,
        updatedAt: true,
      },
    });

    return NextResponse.json(user);
  } catch (error) {
    return internalServerError(apiUsersLog, error, {
      context: "Error updating password:",
      message: "Failed to update password",
    });
  }
}
