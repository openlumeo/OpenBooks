export type ReadingOutcome<T> =
  | { status: "ok"; value: T }
  | { status: "cancelled" }
  | { status: "failed"; message: string };

export async function runReading<T>(
  controller: AbortController,
  read: (signal: AbortSignal) => Promise<T>,
): Promise<ReadingOutcome<T>> {
  try {
    return { status: "ok", value: await read(controller.signal) };
  } catch (error) {
    if (controller.signal.aborted) return { status: "cancelled" };
    return { status: "failed", message: error instanceof Error ? error.message : "Could not read this file." };
  }
}

export function readingKey(file: File, index: number): string {
  return `${index}:${file.name}:${file.size}:${file.lastModified}`;
}
