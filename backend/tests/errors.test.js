import { describe, it, expect } from "vitest";
import errors from "../services/errors";

const { ServiceError, toHttpError, validationError, notFoundError, conflictError } = errors;

describe("toHttpError", () => {
  it("passes ServiceError status and message through", () => {
    expect(toHttpError(validationError("Nama is required"))).toEqual({
      status: 400,
      message: "Nama is required",
      expected: true,
    });
    expect(toHttpError(notFoundError("Event not found")).status).toBe(404);
    expect(toHttpError(conflictError("x")).status).toBe(409);
    expect(new ServiceError("x", 418)).toBeInstanceOf(Error);
  });

  it("hides the message of unexpected errors behind a generic 500", () => {
    const r = toHttpError(new Error("connect ECONNREFUSED 10.0.0.1:5432 secret-detail"));
    expect(r).toEqual({ status: 500, message: "Server error.", expected: false });
    expect(toHttpError(undefined).status).toBe(500);
    expect(toHttpError("string error").status).toBe(500);
  });

  it("maps Prisma not-found and validation errors without leaking their text", () => {
    const p2025 = Object.assign(new Error("Record to delete does not exist. table=..."), { code: "P2025" });
    expect(toHttpError(p2025)).toEqual({ status: 404, message: "Data not found.", expected: false });

    const pv = new Error("Invalid `prisma.player.create()` invocation: Argument nama is missing");
    pv.name = "PrismaClientValidationError";
    expect(toHttpError(pv)).toEqual({ status: 400, message: "Invalid request data.", expected: false });
  });

  it("maps Prisma P2028 (transaction timeout / unable to start) to 503 busy", () => {
    const p2028 = Object.assign(
      new Error("Transaction API error: Unable to start a transaction in the given time. " + "pool=secret-detail"),
      { code: "P2028" },
    );
    expect(toHttpError(p2028)).toEqual({ status: 503, message: "Server is busy, please try again.", expected: false });
  });

  it("exports the interactive transaction options", () => {
    expect(errors.TX_OPTIONS).toEqual({ maxWait: 5000, timeout: 10000 });
    expect(Object.isFrozen(errors.TX_OPTIONS)).toBe(true);
  });
});
