import { z } from "zod";
import { latestRatesTo } from "services";
import { CURRENCY_CODES } from "shared";
import { authed } from "../auth-middleware.js";

const currencyCode = z
  .string()
  .refine((code) => (CURRENCY_CODES as readonly string[]).includes(code), {
    message: "Invalid currency code",
  });

export const fxProcedures = {
  /** Today's rates to one currency, for totals over tabs in several currencies. */
  rates: authed
    .input(z.object({ to: currencyCode, from: z.array(currencyCode).max(30) }))
    .handler(async ({ input }) => ({
      rates: await latestRatesTo(input.to, input.from),
    })),
};
