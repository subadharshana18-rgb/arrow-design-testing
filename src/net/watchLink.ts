const ROOM_CODE = /^[A-Z2-9]{4}$/i;

export function parseWatchCode(input: string): string | null {
  const value = input.trim();
  if (ROOM_CODE.test(value)) return value.toUpperCase();

  const match = value.match(/(?:\/watch\/|[?&]code=)([A-Z2-9]{4})(?:[/?&#]|$)/i);
  return match?.[1]?.toUpperCase() ?? null;
}
