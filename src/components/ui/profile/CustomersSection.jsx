import { Award, FileText, Megaphone, ShoppingBasket, Users } from "lucide-react";
import SectionTitle from "../../shared/SectionTitle";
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
  if (CUSTOMER_DETAIL_FIELDS.every((field) => customer?.[field]?.trim())) {
    return (
      <Tabs key={customer.id || customer.email} defaultValue="basket">
        <div className="flex items-center gap-3 px-3">
          <TabsList className="min-w-0 flex-1">
            <TabsTrigger
              value="basket"
              className="inline-flex items-center justify-center gap-1.5"
            >
              <ShoppingBasket size={16} aria-hidden="true" /> Tenders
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
            <TabsTrigger
              value="ltm"
              className="inline-flex items-center justify-center gap-1.5"
            >
              <FileText size={16} aria-hidden="true" /> LTM Form
            </TabsTrigger>
            {import.meta.env.DEV && (
              <TabsTrigger value="test">Test</TabsTrigger>
            )}
          </TabsList>
          <div className="shrink-0">
            <OpenFillLink />
          </div>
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
            <h3
              id="ltm-form-heading"
              className="px-3 text-sm font-semibold text-gray-800"
            >
              LTM Form
            </h3>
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
