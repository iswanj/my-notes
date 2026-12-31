function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  return String(error);
}

export function isUniqueConstraintError(error: unknown): boolean {
  const message = errorMessage(error);
  return /unique/i.test(message) || /constraint/i.test(message);
}

export function isRetryableWriteError(error: unknown): boolean {
  const message = errorMessage(error);
  return (
    isUniqueConstraintError(error) ||
    /sqlite_busy/i.test(message) ||
    /database is locked/i.test(message) ||
    /sql statements in progress/i.test(message)
  );
}
