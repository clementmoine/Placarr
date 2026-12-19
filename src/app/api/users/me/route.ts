import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth/config";
import { prisma } from "@/lib/db/prisma";
import { createLog } from "@/lib/log";
import { internalServerError } from "@/lib/http/routeError";

const apiUsersLog = createLog("API Users");

export async function GET() {
  const session = await getServerSession(authOptions);

  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        role: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json(user);
  } catch (error) {
    return internalServerError(apiUsersLog, error, {
      context: "Error fetching user:",
      message: "Failed to fetch user",
    });
  }
}
