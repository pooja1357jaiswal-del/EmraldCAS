"use server";

import { ObjectId } from "mongodb";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getMongoDatabase } from "@/lib/mongodb/connection";
import {
  clearSession,
  createSession,
  hashPassword,
  verifyPassword,
  type MongoUser,
} from "@/lib/auth/session";
import { getAuthenticatedUser } from "@/lib/auth/authorization";

export type AuthActionState = {
  error?: string;
  fieldErrors?: Record<string, string[]>;
  success?: string;
};

const loginSchema = z.object({
  email: z.email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

const signupSchema = z
  .object({
    fullName: z.string().trim().min(2, "Enter your full name."),
    email: z.email("Enter a valid email address."),
    organizationName: z
      .string()
      .trim()
      .min(2, "Enter an organization name."),
    phone: z.string().trim().max(30).optional(),
    password: z
      .string()
      .min(12, "Password must be at least 12 characters.")
      .regex(/[A-Z]/, "Password must include an uppercase letter.")
      .regex(/[a-z]/, "Password must include a lowercase letter.")
      .regex(/[0-9]/, "Password must include a number."),
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

function formValues(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export async function loginAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = loginSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const email = parsed.data.email.toLowerCase();
  let db;
  try {
    db = await getMongoDatabase();
  } catch {
    return {
      error: "The database is temporarily unavailable. Please try again shortly.",
    };
  }
  const cutoff = new Date(Date.now() - 15 * 60 * 1000);
  const attempts = await db.collection("login_attempts").countDocuments({
    email,
    attemptedAt: { $gt: cutoff },
  });
  if (attempts >= 10) {
    return { error: "Too many login attempts. Try again later." };
  }

  const user = await db.collection<MongoUser>("users").findOne({ email });
  await db.collection("login_attempts").insertOne({
    email,
    attemptedAt: new Date(),
  });

  if (
    !user ||
    user.status !== "active" ||
    !verifyPassword(parsed.data.password, user.passwordHash)
  ) {
    return { error: "Email or password is incorrect." };
  }

  await createSession(user._id.toHexString());
  await db.collection("login_attempts").deleteMany({ email });
  redirect("/");
}

export async function signupAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = signupSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const email = parsed.data.email.toLowerCase();
  let db;
  try {
    db = await getMongoDatabase();
  } catch {
    return {
      error: "The database is temporarily unavailable. Please try again shortly.",
    };
  }
  await db.collection<MongoUser>("users").createIndex(
    { email: 1 },
    { unique: true, name: "users_email_unique" },
  );
  await db.collection("organizations").createIndex(
    { slug: 1 },
    { unique: true, name: "organizations_slug_unique" },
  );
  await db.collection("organization_members").createIndex(
    { organizationId: 1, userId: 1 },
    { unique: true, name: "organization_members_unique" },
  );

  if (await db.collection("users").findOne({ email })) {
    return { error: "An account already exists for this email address." };
  }

  const now = new Date();
  const userId = new ObjectId();
  const organizationId = new ObjectId();
  const baseSlug = slugify(parsed.data.organizationName);
  let slug =
    baseSlug || `organization-${organizationId.toHexString().slice(0, 8)}`;
  if (await db.collection("organizations").findOne({ slug })) {
    slug = `${slug}-${organizationId.toHexString().slice(0, 6)}`;
  }

  await db.collection<MongoUser>("users").insertOne({
    _id: userId,
    email,
    name: parsed.data.fullName,
    phone: parsed.data.phone || null,
    passwordHash: hashPassword(parsed.data.password),
    status: "active",
    createdAt: now,
    updatedAt: now,
  } as MongoUser);

  await db.collection("organizations").insertOne({
    _id: organizationId,
    name: parsed.data.organizationName,
    slug,
    phone: parsed.data.phone || null,
    status: "active",
    createdAt: now,
    updatedAt: now,
  });
  await db.collection("organization_members").insertOne({
    organizationId: organizationId.toHexString(),
    userId: userId.toHexString(),
    role: "owner",
    status: "active",
    createdAt: now,
    updatedAt: now,
  });

  await createSession(userId.toHexString());
  redirect("/");
}

export async function forgotPasswordAction(
  _previousState: AuthActionState,
  _formData: FormData,
): Promise<AuthActionState> {
  void _previousState;
  void _formData;
  return {
    error:
      "Password reset is not configured yet. Contact an organization administrator.",
  };
}

export async function resetPasswordAction(
  _previousState: AuthActionState,
  _formData: FormData,
): Promise<AuthActionState> {
  void _previousState;
  void _formData;
  return { error: "Password reset is not configured yet." };
}

export async function onboardingAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const authenticated = await getAuthenticatedUser();
  if (!authenticated) return { error: "Authentication required." };

  const parsed = z
    .object({
      organizationName: z
        .string()
        .trim()
        .min(2, "Enter an organization name."),
      slug: z
        .string()
        .trim()
        .regex(
          /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
          "Enter a valid organization slug.",
        ),
      phone: z.string().trim().max(30).optional(),
    })
    .safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const db = await getMongoDatabase();
  await db.collection("organizations").createIndex(
    { slug: 1 },
    { unique: true, name: "organizations_slug_unique" },
  );
  if (await db.collection("organizations").findOne({ slug: parsed.data.slug })) {
    return {
      fieldErrors: { slug: ["This organization slug is already in use."] },
    };
  }

  const now = new Date();
  const organizationId = new ObjectId();
  await db.collection("organizations").insertOne({
    _id: organizationId,
    name: parsed.data.organizationName,
    slug: parsed.data.slug,
    phone: parsed.data.phone || null,
    status: "active",
    createdAt: now,
    updatedAt: now,
  });
  await db.collection("organization_members").insertOne({
    organizationId: organizationId.toHexString(),
    userId: authenticated.user.id,
    role: "owner",
    status: "active",
    createdAt: now,
    updatedAt: now,
  });

  redirect("/");
}

export async function logoutAction(): Promise<void> {
  await clearSession();
  redirect("/login");
}
