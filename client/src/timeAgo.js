const UNITS = [
    ["day", 24 * 60 * 60 * 1000],
    ["hour", 60 * 60 * 1000],
    ["minute", 60 * 1000],
];
const WEEK = 7 * 24 * 60 * 60 * 1000;
const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

// "2 hours ago", "yesterday", or the date if it's more than a week ago
export const timeAgo = (date, now = Date.now()) => {
    const age = now - new Date(date);
    if (age >= WEEK) return new Date(date).toLocaleDateString("en", { dateStyle: "medium" });
    const unit = UNITS.find(([, length]) => age >= length);
    if (!unit) return "just now";
    return format.format(-Math.floor(age / unit[1]), unit[0]);
};
