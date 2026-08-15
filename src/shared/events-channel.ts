export function isEventsChannel(channel: string): boolean {
  return channel.startsWith("events:");
}
