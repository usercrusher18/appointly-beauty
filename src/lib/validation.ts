import { z } from "zod";

export const salonAssetUrlSchema = z.string().trim().url().max(2048).refine((value) => {
  try {
    const configuredUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!configuredUrl) return false;
    const configured = new URL(configuredUrl);
    const asset = new URL(value);
    return asset.protocol === "https:"
      && asset.origin === configured.origin
      && /^\/storage\/v1\/object\/public\/salon-assets\/[0-9a-f-]{36}\/(?:logos|covers|staff-avatars)\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/i.test(asset.pathname)
      && !asset.search
      && !asset.hash;
  } catch {
    return false;
  }
}, { message: "Image must be uploaded to the salon-assets bucket" });

export const salonAssetUrlSchemaForBusiness = (businessId: string) => salonAssetUrlSchema.refine((value) => {
  try {
    return new URL(value).pathname.split("/")[6]?.toLowerCase() === businessId.toLowerCase();
  } catch {
    return false;
  }
}, { message: "Image must belong to this salon" });

export const workingHourSchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    is_open: z.boolean(),
    open_time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/),
    close_time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/),
    break_start: z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/)
      .nullable()
      .optional(),
    break_end: z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/)
      .nullable()
      .optional(),
  })
  .refine((wh) => !wh.is_open || wh.close_time > wh.open_time, {
    message: "Close time must be after open time",
  })
  .refine(
    (wh) => {
      if (!wh.break_start && !wh.break_end) return true;
      if (!wh.break_start || !wh.break_end) return false;
      return (
        wh.break_end > wh.break_start &&
        wh.break_start >= wh.open_time &&
        wh.break_end <= wh.close_time
      );
    },
    { message: "Break must be inside working hours" }
  );

export const staffSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  display_name: z.string().trim().min(2).max(80),
  phone: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().email().nullable().optional().or(z.literal("")),
  bio: z.string().trim().max(500).nullable().optional(),
  avatar_url: salonAssetUrlSchema.nullable().optional().or(z.literal("")),
  is_active: z.boolean().default(true),
  display_order: z.number().int().min(0).max(999).default(0),
  working_hours: z
    .array(workingHourSchema)
    .length(7)
    .refine((arr) => new Set(arr.map((w) => w.weekday)).size === 7, {
      message: "All 7 unique weekdays (0-6) are required",
    })
    .optional(),
  service_ids: z.array(z.string().uuid()).optional(),
});

export const serviceSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).nullable().optional(),
  duration_minutes: z.number().int().min(5).max(480),
  price_minor: z.number().int().min(0).max(100_000_000),
  is_active: z.boolean().default(true),
  staff_ids: z.array(z.string().uuid()).optional(),
});

export const publicBookingSchema = z.object({
  idempotency_key: z.string().uuid(),
  business_slug: z.string().trim().min(2).max(100),
  service_id: z.string().uuid(),
  staff_id: z.string().uuid().nullable(),
  start_at: z.string().datetime().refine((value) => {
    const instant = new Date(value);
    return instant.getUTCSeconds() === 0 && instant.getUTCMilliseconds() === 0;
  }, { message: "Booking time must be minute-precision" }),
  customer_name: z.string().trim().min(2).max(120),
  customer_phone: z.string().trim().min(6).max(32),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const manualAppointmentSchema = z.object({
  service_id: z.string().uuid(),
  staff_id: z.string().uuid().nullable().optional(),
  customer_name: z.string().trim().min(2).max(120),
  customer_phone: z.string().trim().min(6).max(32),
  customer_email: z.string().trim().email().nullable().optional().or(z.literal("")),
  start_at: z.string().datetime().refine((value) => {
    const instant = new Date(value);
    return instant.getUTCSeconds() === 0 && instant.getUTCMilliseconds() === 0;
  }, { message: "Appointment time must be minute-precision" }),
  notes: z.string().trim().max(500).nullable().optional(),
});
