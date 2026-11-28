/**
 * Expected reply time (handbook §1): replies within 1 working day.
 * Working hours are Mon–Fri 09:00–18:00, Europe/Sofia. Outside them the clock starts
 * at the next opening.
 */

const TIME_ZONE = "Europe/Sofia";
const OPEN_HOUR = 9;
const CLOSE_HOUR = 18;
const WEEKDAYS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAYS_BG = ["понеделник", "вторник", "сряда", "четвъртък", "петък", "събота", "неделя"];

/** Weekday (1 = Monday … 7 = Sunday) and hour in Sofia time. */
function sofiaClock(date: Date): { weekday: number; hour: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const weekday = WEEKDAYS_EN.indexOf(parts.find((p) => p.type === "weekday")!.value) + 1;
  const hour = Number(parts.find((p) => p.type === "hour")!.value);
  return { weekday, hour };
}

const isWorkingDay = (weekday: number) => weekday <= 5;
const nextDay = (weekday: number) => (weekday % 7) + 1;

export interface ExpectedReply {
  /** Bulgarian text for the confirmation screen. */
  text: string;
  withinWorkingHours: boolean;
}

export function expectedReply(now: Date = new Date()): ExpectedReply {
  const { weekday, hour } = sofiaClock(now);

  if (isWorkingDay(weekday) && hour >= OPEN_HOUR && hour < CLOSE_HOUR) {
    return { text: "до 1 работен ден", withinWorkingHours: true };
  }

  if (isWorkingDay(weekday) && hour < OPEN_HOUR) {
    return { text: "до 1 работен ден, считано от днес в 09:00", withinWorkingHours: false };
  }

  let opening = nextDay(weekday);
  while (!isWorkingDay(opening)) opening = nextDay(opening);
  const when = opening === nextDay(weekday) ? "утре" : WEEKDAYS_BG[opening - 1];
  return { text: `до 1 работен ден, считано от ${when} в 09:00`, withinWorkingHours: false };
}
