export function duration(minutes) {
  if (minutes === null || minutes === undefined) return "-";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} น.`;
  return rest ? `${hours} ชม. ${rest} น.` : `${hours} ชม.`;
}
