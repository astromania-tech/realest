import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseCoordinateInput,
  isValidCoordinatePairAfterUpdate,
  isZeroCoordinatePairAfterUpdate,
  propertyDraftSchema,
  propertyListingSchema,
  propertyListingUpdateSchema,
} from "../../lib/validations/property";
import { scoreEvalResults } from "./score";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const casesPath = join(root, "evals", "property-coordinates", "cases.json");
const spec = JSON.parse(readFileSync(casesPath, "utf8")) as {
  threshold: number;
  cases: Array<{ id: string; check: string }>;
};

const listing = {
  title: "Three bedroom flat in Victoria Island",
  description: "A bright three bedroom flat close to shops, transit, and the Victoria Island business district.",
  property_type: "apartment",
  listing_type: "for_rent",
  address: "12 Adeola Odeku",
  city: "Victoria Island",
  state: "Lagos",
  price: 2500000,
  latitude: 6.4281,
  longitude: 3.4219,
};
const draft = {
  title: "Draft flat",
  property_type: "apartment",
  listing_type: "for_rent",
  price: 0,
  address: "Draft address",
  city: "Lagos",
};

const checks: Record<string, () => boolean> = {
  blank_coordinate_rejected: () => {
    const parsed = parseCoordinateInput("");
    return parsed === undefined && !propertyListingSchema.safeParse({
      ...listing,
      latitude: parsed,
    }).success;
  },
  partial_number_rejected: () =>
    parseCoordinateInput("6.42north") === undefined &&
    !propertyListingSchema.safeParse({ ...listing, latitude: "6.42north" }).success,
  out_of_range_rejected: () =>
    !propertyListingSchema.safeParse({ ...listing, latitude: 90.01 }).success,
  zero_pair_rejected: () =>
    !propertyListingSchema.safeParse({ ...listing, latitude: 0, longitude: 0 }).success,
  zero_latitude_allowed: () =>
    propertyListingSchema.safeParse({ ...listing, latitude: 0, longitude: 3.4 }).success,
  zero_longitude_allowed: () =>
    propertyListingSchema.safeParse({ ...listing, latitude: 6.4, longitude: 0 }).success,
  coordinate_free_draft_allowed: () => propertyDraftSchema.safeParse(draft).success,
  partial_update_supported: () => propertyListingUpdateSchema.safeParse({ latitude: 0 }).success,
  zero_pair_update_rejected: () =>
    !propertyListingUpdateSchema.safeParse({ latitude: 0, longitude: 0 }).success,
  merged_zero_pair_update_rejected: () =>
    isZeroCoordinatePairAfterUpdate(
      { latitude: 0, longitude: 3.4 },
      { longitude: 0 },
    ),
  single_axis_zero_update_allowed: () =>
    !isZeroCoordinatePairAfterUpdate(
      { latitude: 6.4, longitude: 3.4 },
      { latitude: 0 },
    ),
  put_submit_requires_valid_pair: () =>
    !isValidCoordinatePairAfterUpdate({ latitude: null, longitude: null }, {}) &&
    isValidCoordinatePairAfterUpdate({ latitude: 6.4, longitude: 3.4 }, {}) &&
    !isValidCoordinatePairAfterUpdate(
      { latitude: 6.4, longitude: 3.4 },
      { latitude: 0, longitude: 0 },
    ),
  put_submission_uses_validated_status: () => {
    const route = readFileSync(
      join(root, "app", "api", "properties", "[id]", "route.ts"),
      "utf8",
    );
    const parsed = route.indexOf("const validatedPropertyData = updatePropertySchema.parse(body)");
    const submission = route.search(
      /const isSubmission =\s*validatedPropertyData\.status !== undefined\s*&&\s*validatedPropertyData\.status !== "draft"/,
    );
    return parsed >= 0 && submission > parsed && !route.includes("const isSubmission = body.status");
  },
  put_route_guards_merged_pair: () => {
    const route = readFileSync(
      join(root, "app", "api", "properties", "[id]", "route.ts"),
      "utf8",
    );
    const coordinateGuard = route.indexOf("const coordinatesChanged");
    const mergedPairCheck = route.indexOf("isZeroCoordinatePairAfterUpdate(", coordinateGuard);
    const submissionCheck = route.indexOf("isValidCoordinatePairAfterUpdate(", mergedPairCheck);
    const conditionalWrite = route.indexOf("prisma.properties.updateMany(");
    return (
      /latitude:\s*true,\s*longitude:\s*true/.test(route) &&
      /latitude:\s*property\.latitude,\s*longitude:\s*property\.longitude/.test(route) &&
      /coordinatesChanged \|\| isSubmission/.test(route) &&
      /status:\s*property\.status,\s*verification_status:\s*property\.verification_status/.test(route) &&
      /if \(result\.count === 0\)[\s\S]{0,240}status:\s*409/.test(route) &&
      coordinateGuard > 0 &&
      mergedPairCheck > coordinateGuard &&
      submissionCheck > mergedPairCheck &&
      conditionalWrite > submissionCheck
    );
  },
};

const results = spec.cases.map(({ id, check }) => {
  const passed = checks[check]?.() ?? false;
  console.log(`${passed ? "pass" : "FAIL"}  ${id}`);
  return passed;
});

const { passed, total, score } = scoreEvalResults(results);
console.log(`${passed}/${total} passed; score ${score} threshold ${spec.threshold}`);
if (score < spec.threshold) process.exit(1);
