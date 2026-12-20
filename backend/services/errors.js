/**
 * Shared service errors.
 *
 * Services throw ServiceError for anything caused by the client (bad input,
 * missing record, conflict). Its message is meant for the user and is safe to
 * send back. Every other error is unexpected: toHttpError() turns it into a
 * generic message so internal details (Prisma messages, stack traces, SQL)
 * never reach the client. The caller is responsible for logging the original.
 */

class ServiceError extends Error {
  /**
   * @param {string} message safe to send to the client
   * @param {number} status HTTP status
   * @param {string} [code] optional machine-readable code, sent as { error, code }
   */
  constructor(message, status, code) {
    super(message);
    this.name = "ServiceError";
    this.status = status;
    if (code !== undefined) this.code = code;
  }
}

const validationError = (msg) => new ServiceError(msg, 400);
const notFoundError = (msg) => new ServiceError(msg, 404);
const conflictError = (msg) => new ServiceError(msg, 409);

const GENERIC_SERVER_ERROR = "Server error.";
const GENERIC_INVALID_INPUT = "Invalid request data.";
const GENERIC_NOT_FOUND = "Data not found.";
const GENERIC_BUSY = "Server is busy, please try again.";

/**
 * Options for interactive transactions ($transaction(fn, TX_OPTIONS)):
 * wait at most 5 s for a connection, run at most 10 s. When either limit is
 * hit Prisma throws P2028, which toHttpError maps to 503.
 */
const TX_OPTIONS = Object.freeze({ maxWait: 5000, timeout: 10000 });

/**
 * Maps any thrown value to a safe HTTP response.
 * @returns {{status:number, message:string, expected:boolean}}
 *   expected=false means the error should be logged in full on the server.
 */
function toHttpError(err) {
  if (err instanceof ServiceError) {
    const out = { status: err.status, message: err.message, expected: true };
    if (typeof err.code === "string") out.code = err.code;
    return out;
  }
  // Prisma: record to update/delete does not exist.
  if (err && err.code === "P2025") {
    return { status: 404, message: GENERIC_NOT_FOUND, expected: false };
  }
  // Prisma: interactive transaction could not start in time or timed out
  // (e.g. many requests waiting on the same event row lock). Retryable.
  if (err && err.code === "P2028") {
    return { status: 503, message: GENERIC_BUSY, expected: false };
  }
  // Prisma: query arguments failed validation (wrong type, missing field).
  // Caused by client input, but the Prisma message itself is not sent.
  if (err && err.name === "PrismaClientValidationError") {
    return { status: 400, message: GENERIC_INVALID_INPUT, expected: false };
  }
  return { status: 500, message: GENERIC_SERVER_ERROR, expected: false };
}

module.exports = {
  ServiceError,
  validationError,
  notFoundError,
  conflictError,
  toHttpError,
  GENERIC_SERVER_ERROR,
  GENERIC_INVALID_INPUT,
  GENERIC_NOT_FOUND,
  GENERIC_BUSY,
  TX_OPTIONS,
};
