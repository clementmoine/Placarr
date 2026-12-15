import { hash } from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { UserRole } from "@/generated/prisma/browser";
import { prisma } from "@/lib/db/prisma";
import {
  MIN_PASSWORD_LENGTH,
  PASSWORD_HASH_ROUNDS,
} from "@/lib/auth/passwordPolicy";
import { isRegistrationOpen } from "@/lib/auth/registrationOpen";
import { clientIpFrom, consumeRateLimit } from "@/lib/http/rateLimit";
import { readJsonBody, requiredText } from "@/lib/http/requestBody";
import { createLog } from "@/lib/log";

const apiRegisterLog = createLog("API Register");

const MISSING_FIELDS = "Missing required fields";

const registerBody = z.object({
  name: requiredText(MISSING_FIELDS),
  // Stored lowercase: `A@b.com` and `a@b.com` are the same account, and the
  // uniqueness check is only meaningful on a normalized value.
  email: requiredText(MISSING_FIELDS)
    .toLowerCase()
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Invalid email"),
  password: z
    .string({ error: MISSING_FIELDS })
    .min(1, MISSING_FIELDS)
    .min(
      MIN_PASSWORD_LENGTH,
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    ),
});

export async function GET() {
  const status = await isRegistrationOpen();
  return NextResponse.json(status);
}

export async function POST(req: Request) {
  try {
    // Account creation is cheap for the caller and expensive for the host
    // (bcrypt, then a fresh collection to enrich). Per address, not per
    // account: the account does not exist yet.
    const throttle = consumeRateLimit(`register:${clientIpFrom(req.headers)}`, {
      limit: 5,
      windowMs: 60 * 60 * 1000,
    });
    if (!throttle.allowed) {
      return NextResponse.json(
        { message: "Too many attempts, try again later" },
        {
          status: 429,
          headers: { "Retry-After": String(throttle.retryAfterSeconds) },
        },
      );
    }

    const body = await readJsonBody(req, registerBody, {
      errorBody: (message) => ({ message }),
    });
    if (body instanceof NextResponse) return body;
    const { name, email, password } = body;

    // Mono-instance: registration stays closed after bootstrap unless
    // ALLOW_REGISTRATION reopens it (rare — usually seed/admin only).
    const { open, bootstrap } = await isRegistrationOpen();
    if (!open) {
      return NextResponse.json(
        { message: "Registration is closed" },
        { status: 403 },
      );
    }

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return NextResponse.json(
        { message: "User already exists" },
        { status: 400 },
      );
    }

    // Hash password
    const hashedPassword = await hash(password, PASSWORD_HASH_ROUNDS);

    // Create user
    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
        // The very first account owns the instance: a Docker install with
        // ENABLE_SEED=0 would otherwise have no way to obtain an admin, since
        // every registration below is a plain `user`.
        role: bootstrap ? UserRole.admin : UserRole.user,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json(
      { message: "User created successfully", user },
      { status: 201 },
    );
  } catch (error) {
    apiRegisterLog.error("Registration error:", error);
    return NextResponse.json(
      { message: "Something went wrong" },
      { status: 500 },
    );
  }
}
