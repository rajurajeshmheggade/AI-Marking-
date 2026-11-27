/**
 * Customer code sent to every API call (CustCode / custcode / cust_code) and the only
 * customer allowed to log in. Set VITE_CUST_CODE in .env; one line switches the whole app.
 */
export const CUST_CODE: string = String(import.meta.env.VITE_CUST_CODE || "AIMARKING").trim();
