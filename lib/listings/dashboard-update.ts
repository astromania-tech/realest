import { z } from "zod";

/**
 * Explicit client-editable scalar fields for the legacy dashboard listing API.
 * Unknown fields are stripped so clients cannot mass-assign ownership,
 * assignment, source, or verification columns into Prisma.
 */
export const dashboardPropertyUpdateSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  description: z.string().nullable().optional(),
  price: z.number().finite().nonnegative().optional(),
  property_type: z.string().min(1).optional(),
  listing_type: z.string().min(1).optional(),
  address: z.string().min(1).optional(),
  city: z.string().min(1).optional(),
  state: z.string().nullable().optional(),
  postal_code: z.string().nullable().optional(),
  country: z.string().min(2).optional(),
  latitude: z.number().finite().min(-90).max(90).nullable().optional(),
  longitude: z.number().finite().min(-180).max(180).nullable().optional(),
  bedrooms: z.number().int().min(0).nullable().optional(),
  bathrooms: z.number().finite().min(0).nullable().optional(),
  square_feet: z.number().finite().min(0).nullable().optional(),
  year_built: z.number().int().min(1800).nullable().optional(),
  price_frequency: z.string().min(1).optional(),
});

export function parseDashboardPropertyUpdate(value: unknown) {
  return dashboardPropertyUpdateSchema.safeParse(value);
}
