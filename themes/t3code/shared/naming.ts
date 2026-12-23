export const titleKey = "t3code.workspaceTitle";

export function namedRequest<
  T extends { title?: string | null; metadata?: Record<string, unknown> },
>(request: T) {
  const raw = request.metadata?.[titleKey];
  if (typeof raw !== "string") return;
  const metadata = { ...request.metadata };
  delete metadata[titleKey];
  const title = raw.trim();
  return { ...request, metadata, ...(title ? { title } : {}) };
}
