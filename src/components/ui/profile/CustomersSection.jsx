import {
  Award,
  ExternalLink,
  FileText,
  Megaphone,
  ShoppingBasket,
} from "lucide-react";
import { useEffect, useState } from "react";
import useCustomerSession from "../../../hooks/useCustomerSession";
import CustomerSessionStatus from "../../shared/CustomerSessionStatus";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../shared/Tab";
import LtmForm from "../ltm/LtmForm";
import EncryptActions, {
  useStoredEncryptPassword,
} from "../encrypt/EncryptActions";
import OpenFillLink from "../encrypt/actions/OpenFillLink";
import TestActions from "../test/TestActions";
import { CollectBusinessDetails } from "./CollectBusinessData";
import CustomerAccounts from "./CustomerAccounts";
import TenderBasket from "./tender-basket/Index";
import { CUSTOMER_DETAIL_FIELDS } from "../../../utils/customerProfile";
import NoticePreparationSection from "./NoticePreparationSection";
import AwardSection from "./AwardSection";
import { useLocation } from "wouter";
import { featureGuideUrl } from "../../../config/frontend";

const LTM_GUIDE_URL = featureGuideUrl("ltm");

function LtmEncryptActions() {
  const [password] = useStoredEncryptPassword();
  if (!password) {
    return (
      <p className="px-3 text-xs text-gray-500">
        Save an encrypt password to use the encrypt actions.
      </p>
    );
  }
  return <EncryptActions className="px-3" />;
}

function LoggedInCustomer({ customer }) {
  const [selectedTab, setSelectedTab] = useState("basket");

  useEffect(() => {
    let active = true;
    const selectLtmTab = (request) => {
      if (request?.formKey && active) setSelectedTab("ltm");
    };
    chrome.storage.local.get("pendingLtmFormEditor").then(({ pendingLtmFormEditor }) => {
      selectLtmTab(pendingLtmFormEditor);
    }).catch((error) => console.error("Could not read the requested LTM form:", error));
    const handleStorageChange = (changes, areaName) => {
      if (areaName === "local" && changes.pendingLtmFormEditor?.newValue) {
        selectLtmTab(changes.pendingLtmFormEditor.newValue);
      }
    };
    chrome.storage.onChanged.addListener(handleStorageChange);
    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(handleStorageChange);
    };
  }, []);

  if (CUSTOMER_DETAIL_FIELDS.every((field) => customer?.[field]?.trim())) {
    return (
      <Tabs key={customer.id || customer.email} value={selectedTab} onValueChange={setSelectedTab}>
        <div className="flex items-center gap-3 px-3">
          <TabsList className="min-w-0 flex-1">
            <TabsTrigger
              value="basket"
              className="inline-flex items-center justify-center gap-1.5"
            >
              <ShoppingBasket size={16} aria-hidden="true" /> Tenders
            </TabsTrigger>
            <TabsTrigger
              value="ltm"
              className="inline-flex items-center justify-center gap-1.5"
            >
              <FileText size={16} aria-hidden="true" /> LTM Form
            </TabsTrigger>
            <TabsTrigger
              value="notice"
              className="inline-flex items-center justify-center gap-1.5"
            >
              <Megaphone size={16} aria-hidden="true" /> Notice
            </TabsTrigger>
            <TabsTrigger
              value="award"
              className="inline-flex items-center justify-center gap-1.5"
            >
              <Award size={16} aria-hidden="true" /> Award
            </TabsTrigger>
            {import.meta.env.DEV && (
              <TabsTrigger value="test">Test</TabsTrigger>
            )}
          </TabsList>
        </div>

        <TabsContent value="notice">
          <NoticePreparationSection />
        </TabsContent>
        <TabsContent value="award">
          <AwardSection />
        </TabsContent>
        <TabsContent value="basket">
          <div className="px-3">
            <TenderBasket customer={customer} />
          </div>
        </TabsContent>
        <TabsContent value="ltm">
          <section
            aria-labelledby="ltm-form-heading"
            className="border-t border-gray-200 pt-3"
          >
            <div className="flex items-center gap-2 px-3">
              <div className="grow flex items-center gap-2 px-3">
                <h3
                  id="ltm-form-heading"
                  className="text-sm font-semibold text-gray-800"
                >
                  LTM Form
                </h3>
                <a
                  href={LTM_GUIDE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Learn how the LTM form works on the Tenddoo website"
                  className="inline-flex shrink-0 items-center rounded p-0.5 text-gray-500 transition-colors hover:text-gray-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-500"
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  <span className="sr-only">
                    How the LTM form works (opens in a new tab)
                  </span>
                </a>
              </div>
              <div className="">
                <OpenFillLink />
              </div>
            </div>
            <LtmForm />
            <LtmEncryptActions />
          </section>
        </TabsContent>
        {import.meta.env.DEV && (
          <TabsContent value="test">
            <TestActions />
          </TabsContent>
        )}
      </Tabs>
    );
  }

  return (
    <CollectBusinessDetails
      key={customer.id || customer.email}
      customer={customer}
    />
  );
}

export default function CustomersSection() {
  const { currentCustomer } = useCustomerSession();
  const [, navigate] = useLocation();

  return (
    <>
      <section aria-labelledby="customers-heading" className="space-y-3 pb-2">
        {currentCustomer ? (
          <>
            <CustomerSessionStatus
              onProfileClick={() =>
                navigate(
                  `/contractors/${encodeURIComponent(currentCustomer.id)}`,
                )
              }
            />
            <LoggedInCustomer customer={currentCustomer} />
          </>
        ) : (
          <CustomerAccounts />
        )}
      </section>
    </>
  );
}
