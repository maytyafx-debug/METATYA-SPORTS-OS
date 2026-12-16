export type CompetitionScheduleSource = Readonly<{
  scheduleId: string;
  tenantId: string;
  eventId: string;
  sportKey: string;
  sourceKind: string;
  sourceId: string;
  startsAt: string;
  endsAt: string;
  timezoneName: string;
}>;

export type ScheduleContractResult =
  | Readonly<{ valid: true }>
  | Readonly<{ valid: false; reasons: readonly string[] }>;

const OFFSET_TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

function isValidOffsetTimestamp(value: string): boolean {
  if (!OFFSET_TIMESTAMP.test(value)) return false;
  const datePart = value.slice(0, 10);
  const [year, month, day] = datePart.split("-").map(Number);
  const daysInMonth = [
    31,
    year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
    31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
  ];
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1]) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed);
}

function isValidTimeZone(value: string): boolean {
  if (!value.trim()) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format(0);
    return true;
  } catch {
    return false;
  }
}

/** Validate an authoritative schedule interval before an adapter maps it to an official unit. */
export function validateCompetitionScheduleSource(
  source: CompetitionScheduleSource,
): ScheduleContractResult {
  const reasons: string[] = [];
  if (!source.scheduleId.trim()) reasons.push("شناسه زمان‌بندی الزامی است.");
  if (!source.tenantId.trim() || !source.eventId.trim()) {
    reasons.push("سازمان و رویداد مرجع باید مشخص باشند.");
  }
  if (!source.sportKey.trim()) reasons.push("شناسه استاندارد رشته الزامی است.");
  if (!source.sourceKind.trim() || !source.sourceId.trim()) {
    reasons.push("نوع و شناسه منبع بومی باید مشخص باشند.");
  }
  if (!isValidOffsetTimestamp(source.startsAt) || !isValidOffsetTimestamp(source.endsAt)) {
    reasons.push("زمان شروع و پایان باید timestamp معتبر با منطقه زمانی صریح باشند.");
  } else if (Date.parse(source.endsAt) <= Date.parse(source.startsAt)) {
    reasons.push("زمان پایان باید پس از زمان شروع باشد.");
  }
  if (!isValidTimeZone(source.timezoneName)) {
    reasons.push("نام منطقه زمانی باید یک شناسه معتبر IANA باشد.");
  }
  return reasons.length ? { valid: false, reasons } : { valid: true };
}

/** A native schedule row may map to one canonical unit only within its tenant. */
export function validateUniqueScheduleSourceMappings(
  sources: readonly Pick<CompetitionScheduleSource,
    "tenantId" | "sourceKind" | "sourceId">[],
): ScheduleContractResult {
  const seen = new Set<string>();
  for (const source of sources) {
    if (!source.tenantId.trim() || !source.sourceKind.trim() || !source.sourceId.trim()) {
      return { valid: false, reasons: ["کلید نگاشت منبع مسابقه ناقص است."] };
    }
    const key = JSON.stringify([source.tenantId, source.sourceKind, source.sourceId]);
    if (seen.has(key)) {
      return { valid: false, reasons: ["یک منبع زمان‌بندی نمی‌تواند بیش از یک واحد انتصاب متناظر داشته باشد."] };
    }
    seen.add(key);
  }
  return { valid: true };
}
