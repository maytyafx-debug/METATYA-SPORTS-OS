import type { SportOfficialPolicy } from "../types.ts";

/**
 * Adapter for the existing volleyball role codes.
 * Cardinality and eligibility thresholds are intentionally not guessed here;
 * they must be populated from the board's approved volleyball regulations.
 */
export const volleyballOfficialPolicy: SportOfficialPolicy = {
  sportKey: "volleyball",
  version: 1,
  requirePermittedSport: true,
  gradeRanks: {},
  roles: [
    { code: "first_referee", label: "داور اول" },
    { code: "second_referee", label: "داور دوم" },
    { code: "scorer", label: "ثبت‌کننده" },
    { code: "line_judge", label: "داور خط" },
  ],
};
