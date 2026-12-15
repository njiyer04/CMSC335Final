function pct(probability, digits = 0) {
  if (probability == null || Number.isNaN(probability)) return "–";
  if (digits === 0 && (probability < 0.01 || probability > 0.99)) digits = 1;
  return `${(probability * 100).toFixed(digits)}%`;
}

function money(amount) {
  if (!amount) return "$0";
  if (amount >= 1e9) return `$${(amount / 1e9).toFixed(1)}B`;
  if (amount >= 1e6) return `$${(amount / 1e6).toFixed(1)}M`;
  if (amount >= 1e3) return `$${(amount / 1e3).toFixed(0)}K`;
  return `$${Math.round(amount)}`;
}

function date(value) {
  if (!value) return "–";
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function dateTime(value) {
  if (!value) return "–";
  return (
    new Date(value).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    }) + " UTC"
  );
}

function score(value) {
  return value == null ? "–" : value.toFixed(3);
}

function signed(value) {
  if (value == null) return "–";
  return value > 0 ? `+${value}` : String(value);
}

function isYesNo(outcomes) {
  return Array.isArray(outcomes) && outcomes[0] === "Yes" && outcomes[1] === "No";
}

module.exports = { pct, money, date, dateTime, score, signed, isYesNo };
