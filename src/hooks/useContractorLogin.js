import { useCallback, useRef, useState } from "react";
import { toast } from "react-toastify";
import { tenantAuth } from "../firebase/config";
import { CUSTOMER_LOGIN_ACTION } from "../utils/customerLogin";
import useCustomerSession from "./useCustomerSession";

/**
 * Logs a saved contractor in to eProcure and makes them the active customer.
 * Shared by the contractor list cards and the contractor profile page.
 *
 * `login(contractor)` resolves to:
 * - `{ status: "submitted", message }` when the login form was submitted and recorded,
 * - `{ status: "info", message }` when eProcure needs the user to finish (already toasted),
 * - `{ status: "error", message }` on failure (already toasted),
 * - `null` when another login is still running.
 */
export default function useContractorLogin() {
  const { recordCustomerLogin } = useCustomerSession();
  const [loggingInId, setLoggingInId] = useState(null);
  const pending = useRef(false);

  const login = useCallback(async (contractor) => {
    if (pending.current) return null;
    pending.current = true;
    setLoggingInId(contractor.id);
    try {
      const tenantUid = tenantAuth.currentUser?.uid;
      if (!tenantUid) throw new Error("Sign in again before logging in a customer.");
      const result = await chrome.runtime.sendMessage({
        action: CUSTOMER_LOGIN_ACTION,
        email: contractor.email,
        password: contractor.password,
      });
      if (!result?.ok) throw new Error(result?.message || "Could not start the customer login.");
      if (!result.submitted) {
        toast.info(result.message);
        return { status: "info", message: result.message };
      }
      if (tenantAuth.currentUser?.uid !== tenantUid) {
        throw new Error("Sign in again before selecting a customer.");
      }
      await recordCustomerLogin(contractor, result);
      return { status: "submitted", message: result.message };
    } catch (err) {
      const message = err.message || "Customer login failed. Try again.";
      toast.error(message);
      return { status: "error", message };
    } finally {
      pending.current = false;
      setLoggingInId(null);
    }
  }, [recordCustomerLogin]);

  return { login, loggingInId };
}
