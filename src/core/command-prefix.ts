/** What may stand in front of a shell command without changing what it does, as a regex source. */
export const COMMAND_PREFIX = String.raw`(?:(?:[A-Za-z_]\w*=\S*|rtk(?:\s+proxy)?|sudo|env|command|nohup|time|timeout\s+\S+)\s+)*`;
