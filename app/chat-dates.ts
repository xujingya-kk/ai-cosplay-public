// Use real timestamps, not display strings such as “刚刚” or “10:28”.
export function getChatDateDividers(messages: ReadonlyArray<{ created_at?: string }>): Array<string | null> {
  let previousDay = "";
  return messages.map(message => {
    if (!message.created_at) return null;
    const date = new Date(message.created_at);
    if (!Number.isFinite(date.getTime())) return null;
    const day = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
    if (day === previousDay) return null;
    previousDay = day;
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  });
}
