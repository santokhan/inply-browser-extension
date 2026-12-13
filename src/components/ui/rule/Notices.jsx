import { useEffect, useState } from "react";
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { ArrowLeft, ExternalLink, Wrench } from "lucide-react";
import { db, tenantAuth } from "../../../firebase/config";
import { normalizeTenderId } from "../../../utils/tenderBasket";
import NewNoticeForm from "./NewNoticeForm";
import NoticeDetails from "./NoticeDetails";
import NoticeList from "./NoticeList";
import { featureGuideUrl } from "../../../config/frontend";
import { useLocation, useRoute } from "wouter";

const NOTICE_GUIDE_URL = featureGuideUrl("notice");

function defaultNoticeName() {
  return `Tender Notice - ${new Date().getFullYear()}`;
}

export default function Notices() {
  const tenantUid = tenantAuth.currentUser?.uid;
  const [tenderIds, setTenderIds] = useState([""]);
  const [noticeName, setNoticeName] = useState(defaultNoticeName);
  const [activeNoticeId, setActiveNoticeId] = useState("");
  const [notices, setNotices] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [, navigate] = useLocation();
  const [, noticeRoute] = useRoute("/notices/:noticeId");
  const noticeRouteId = noticeRoute?.noticeId || "";

  useEffect(() => {
    if (!tenantUid) {
      setNotices([]);
      setLoading(false);
      return;
    }
    const noticesQuery = query(
      collection(db, "notices", tenantUid, "items"),
      orderBy("createdAt", "desc"),
    );
    return onSnapshot(
      noticesQuery,
      (snapshot) => {
        const loadedNotices = snapshot.docs.map((item) => ({
          id: item.id,
          ...item.data(),
        }));
        setNotices(loadedNotices);
        for (const notice of loadedNotices) {
          const legacyFields = {};
          for (const [tenderId, tender] of Object.entries(
            notice.tenders || {},
          )) {
            if (tender && Object.hasOwn(tender, "bankDraft")) {
              legacyFields[`tenders.${tenderId}.price`] =
                tender.price ?? tender.bankDraft;
              legacyFields[`tenders.${tenderId}.bankDraft`] = deleteField();
            }
          }
          if (Object.keys(legacyFields).length) {
            updateDoc(
              doc(db, "notices", tenantUid, "items", notice.id),
              legacyFields,
            ).catch((cleanupError) => {
              console.warn(
                `Could not remove stored page text and URL from notice ${notice.id}:`,
                cleanupError,
              );
            });
          }
        }
        setLoading(false);
        setError("");
      },
      (err) => {
        setLoading(false);
        setError(err.message || "Could not load notices.");
      },
    );
  }, [tenantUid]);

  async function saveTenderIdToNotice(noticeId, value) {
    if (!value?.trim()) return false;
    const notice = notices.find((item) => item.id === noticeId);
    if (!notice) {
      setError("Create or select a notice first.");
      return false;
    }
    try {
      const id = normalizeTenderId(value);
      if (Object.hasOwn(notice.tenders || {}, id)) return true;
      await updateDoc(doc(db, "notices", tenantUid, "items", noticeId), {
        [`tenders.${id}`]: {
          tenderID: id,
          procurementNature: "",
          title: "",
          ministry: "",
          division: "",
          organization: "",
          pe: "",
          procurementType: "",
          procurementMethod: "",
          publishingDate: "",
          closingDate: "",
        },
      });
      setError("");
      return true;
    } catch (err) {
      setError(err.message || "Could not add tender ID.");
      return false;
    }
  }

  async function saveTenderResults(noticeId, tenderId, collectedData) {
    if (!tenantUid || tenantAuth.currentUser?.uid !== tenantUid) {
      throw new Error("Sign in again to save tender results.");
    }
    const id = normalizeTenderId(tenderId);
    const row = collectedData.rows[0];
    if (!row) return;
    const tenderData = {
      tenderID: row.tenderID,
      procurementNature: row.procurementNature,
      title: row.title,
      ministry: row.ministry,
      division: row.division,
      organization: row.organization,
      pe: row.pe,
      procurementType: row.procurementType,
      procurementMethod: row.procurementMethod,
      publishingDate: row.publishingDate,
      closingDate: row.closingDate,
      security: row.security ?? null,
      price: row.price ?? null,
      credit: row.credit ?? null,
      estimatedCost: row.estimatedCost ?? null,
    };
    try {
      await updateDoc(doc(db, "notices", tenantUid, "items", noticeId), {
        [`tenders.${id}`]: tenderData,
      });
      setError("");
    } catch (err) {
      setError(err.message || "Could not save tender results.");
      throw err;
    }
  }

  async function createNotice() {
    if (!tenantUid || tenantAuth.currentUser?.uid !== tenantUid) {
      setError("Sign in again to create a notice.");
      return;
    }
    const name = noticeName.trim();
    if (!name || saving || activeNoticeId) return;
    setSaving(true);
    setError("");
    try {
      const noticeRef = doc(collection(db, "notices", tenantUid, "items"));
      await setDoc(noticeRef, {
        id: noticeRef.id,
        name,
        tenders: {},
        createdAt: serverTimestamp(),
      });
      setNotices((current) => [
        { id: noticeRef.id, name, tenders: {} },
        ...current,
      ]);
      setActiveNoticeId(noticeRef.id);
      setNoticeName("");
      setTenderIds([""]);
    } catch (err) {
      setError(err.message || "Could not create notice.");
    } finally {
      setSaving(false);
    }
  }

  async function removeNotice(id) {
    if (!tenantUid || tenantAuth.currentUser?.uid !== tenantUid) return;
    setError("");
    try {
      await deleteDoc(doc(db, "notices", tenantUid, "items", id));
      if (activeNoticeId === id) {
        setActiveNoticeId("");
        setTenderIds([""]);
      }
      if (noticeRouteId === id) navigate("/");
    } catch (err) {
      setError(err.message || "Could not delete notice.");
    }
  }

  async function removeTenderId(noticeId, tenderId) {
    if (!tenantUid || tenantAuth.currentUser?.uid !== tenantUid) return;
    setError("");
    try {
      await updateDoc(doc(db, "notices", tenantUid, "items", noticeId), {
        [`tenders.${tenderId}`]: deleteField(),
      });
      setNotices((current) =>
        current.map((notice) =>
          notice.id === noticeId
            ? {
                ...notice,
                tenders: Object.fromEntries(
                  Object.entries(notice.tenders || {}).filter(
                    ([id]) => id !== tenderId,
                  ),
                ),
              }
            : notice,
        ),
      );
    } catch (err) {
      setError(err.message || "Could not remove tender ID.");
    }
  }

  async function saveNoticeName(id, value) {
    const name = value.trim();
    if (!name) {
      setError("Enter a notice name.");
      return false;
    }
    setError("");
    try {
      await updateDoc(doc(db, "notices", tenantUid, "items", id), { name });
      setNotices((current) =>
        current.map((item) => (item.id === id ? { ...item, name } : item)),
      );
      return true;
    } catch (err) {
      setError(err.message || "Could not update notice.");
      return false;
    }
  }

  const activeNotice = notices.find((notice) => notice.id === activeNoticeId);
  const routeNotice = notices.find((notice) => notice.id === noticeRouteId);

  return (
    <section aria-labelledby="notices-heading" className="space-y-3">
      {noticeRouteId ? (
        <div>
          <button
            type="button"
            className="truncate font-semibold text-gray-800 flex items-center gap-2"
            onClick={() => navigate("/")}
          >
            <ArrowLeft size={14} /> {routeNotice?.name || "Tender Notice"}
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <h2
              id="notices-heading"
              className="text-sm font-semibold text-gray-800"
            >
              Manage Notices
            </h2>
            <a
              href={NOTICE_GUIDE_URL}
              target="_blank"
              rel="noopener noreferrer"
              title="Learn how notices work on the Tenddoo website"
              className="inline-flex shrink-0 items-center rounded p-0.5 text-gray-500 transition-colors hover:text-gray-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-500"
            >
              <ExternalLink size={13} aria-hidden="true" />
              <span className="sr-only">
                How notices work (opens in a new tab)
              </span>
            </a>
          </div>
          {!open && (
            <button
              type="button"
              aria-expanded={false}
              aria-controls="new-notice-form"
              onClick={() => setOpen(true)}
              className="secondary flex items-center gap-2"
            >
              <Wrench size={16} aria-hidden="true" /> New Notice
            </button>
          )}
        </div>
      )}
      {noticeRouteId ? (
        routeNotice ? (
          <NoticeDetails
            notice={routeNotice}
            onAddTender={saveTenderIdToNotice}
            onRemoveTender={removeTenderId}
            onSaveTenderResults={saveTenderResults}
            error={error}
          />
        ) : loading ? (
          <p className="text-xs text-gray-500">Loading notice...</p>
        ) : (
          <div className="space-y-2">
            <p role="status" className="text-xs text-gray-500">
              Notice not found.
            </p>
          </div>
        )
      ) : (
        <>
          <NewNoticeForm
            open={open}
            onClose={() => setOpen(false)}
            activeNotice={activeNotice}
            noticeName={noticeName}
            onNoticeNameChange={setNoticeName}
            onCreate={createNotice}
            tenderIds={tenderIds}
            onTenderIdChange={(index, value) =>
              setTenderIds((current) =>
                current.map((item, i) => (i === index ? value : item)),
              )
            }
            onSaveTenderId={(index) =>
              saveTenderIdToNotice(activeNoticeId, tenderIds[index])
            }
            onAddTenderField={() => setTenderIds((current) => [...current, ""])}
            onNewNotice={() => {
              setActiveNoticeId("");
              setNoticeName(defaultNoticeName());
              setTenderIds([""]);
            }}
            error={error}
            saving={saving}
          />
          {!open && error && (
            <p role="alert" className="text-xs text-red-600">
              {error}
            </p>
          )}
          <NoticeList
            notices={notices}
            loading={loading}
            onOpen={(id) => navigate(`/notices/${encodeURIComponent(id)}`)}
            onDelete={removeNotice}
            onRename={saveNoticeName}
          />
        </>
      )}
    </section>
  );
}
