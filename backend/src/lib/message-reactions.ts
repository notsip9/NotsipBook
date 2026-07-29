export function resolveMessageReactionActive(existing: boolean, requestedActive?: boolean) {
  return requestedActive ?? !existing;
}
