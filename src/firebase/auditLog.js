import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db, tenantAuth } from "./config";
import { logsPath } from "../data/logPaths.js";

export async function logTenderAgreement({ tenantUid, customer, tenderId }) {
  await tenantAuth.authStateReady();
  if (!tenantUid || tenantAuth.currentUser?.uid !== tenantUid) {
    throw new Error("Sign in again before recording the tender agreement.");
  }

  return addDoc(collection(db, ...logsPath()), {
    action: "tender_enrollment",
    tenantUid,
    contractorId: customer?.id || null,
    contractorEmail: customer?.email?.trim() || null,
    tenderId: String(tenderId).trim(),
    createdAt: serverTimestamp(),
  });
}
