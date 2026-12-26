/**
 * A refusal as someone on the site should read it. The database writes them for
 * every way in, so some end by naming the command to use next ("sessions_add로
 * 새로 추가해 주세요"); on the site that sentence is left out, unless it is all
 * there is.
 */
export function plainRefusal(message: string): string {
  const sentences = message.split(/(?<=[.!?])\s+/);
  const plain = sentences.filter((sentence) => !/\b[a-z]+(_[a-z]+)+\b/.test(sentence));
  return (plain.length ? plain : sentences).join(" ");
}
