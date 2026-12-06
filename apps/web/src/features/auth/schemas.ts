import { z } from "zod";

// Mirrors the API's RegisterRequest / LoginRequest rules. Messages are i18n keys.
const email = z.string().trim().email("auth.validation.email");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "auth.validation.passwordRequired").max(128),
});

export const registerSchema = z
  .object({
    role: z.enum(["buyer", "seller"]),
    full_name: z.string().trim().min(2, "auth.validation.fullName").max(120),
    email,
    password: z
      .string()
      .min(8, "auth.validation.passwordLength")
      .max(128, "auth.validation.passwordLength"),
    business_name: z.string().trim().optional(),
    pan_vat_number: z.string().trim().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.role !== "seller") return;
    if (!value.business_name || value.business_name.length < 2) {
      ctx.addIssue({
        code: "custom",
        path: ["business_name"],
        message: "auth.validation.businessName",
      });
    }
    if (!/^\d{9}$/.test(value.pan_vat_number ?? "")) {
      ctx.addIssue({ code: "custom", path: ["pan_vat_number"], message: "auth.validation.pan" });
    }
  });

export type LoginForm = z.infer<typeof loginSchema>;
export type RegisterForm = z.infer<typeof registerSchema>;
export type FieldErrors<T> = Partial<Record<keyof T, string>>;

export function fieldErrors<T>(error: z.ZodError<T>): FieldErrors<T> {
  const result: FieldErrors<T> = {};
  for (const issue of error.issues) {
    const key = issue.path[0] as keyof T | undefined;
    if (key !== undefined && result[key] === undefined) result[key] = issue.message;
  }
  return result;
}
