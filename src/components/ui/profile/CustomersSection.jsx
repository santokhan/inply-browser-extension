import useCustomerSession from "../../../hooks/useCustomerSession";
import CustomerSessionStatus from "../../shared/CustomerSessionStatus";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../shared/Tab";
import LtmForm from "../ltm/LtmForm";
import OpenFillLink from "../encrypt/actions/OpenFillLink";
import TestActions from "../test/TestActions";
import { CollectBusinessDetails } from "./CollectBusinessData";
import CustomerAccounts from "./CustomerAccounts";
import TenderBasket from "./tender-basket/Index";
import { CUSTOMER_DETAIL_FIELDS } from "../../../utils/customerProfile";
import NoticePreparationSection from "./NoticePreparationSection";

function LoggedInCustomer({ customer }) {
  if (CUSTOMER_DETAIL_FIELDS.every((field) => customer?.[field]?.trim())) {
    return (
      <Tabs key={customer.id || customer.email} defaultValue="ltm">
        <div className="flex items-center gap-3 px-3">
          <TabsList className="min-w-0 flex-1">
            <TabsTrigger value="ltm">LTM Form</TabsTrigger>
            <TabsTrigger value="notice">Notice</TabsTrigger>
            {import.meta.env.DEV && (
              <TabsTrigger value="test">Test</TabsTrigger>
            )}
          </TabsList>
          <div className="shrink-0">
            <OpenFillLink />
          </div>
        </div>

        <TabsContent value="ltm">
          <LtmForm />
        </TabsContent>
        <TabsContent value="notice">
          <NoticePreparationSection />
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

  return (
    <>
      <section
        aria-labelledby="customers-heading"
        className="mt-4 border-t border-gray-200 space-y-3 py-2"
      >
        {currentCustomer ? (
          <>
            <div className="mx-3 mb-3">
              <CustomerSessionStatus />
              {CUSTOMER_DETAIL_FIELDS.every((field) =>
                currentCustomer[field]?.trim(),
              ) && (
                <TenderBasket
                  key={currentCustomer.id || currentCustomer.email}
                  customer={currentCustomer}
                />
              )}
            </div>
            <LoggedInCustomer customer={currentCustomer} />
          </>
        ) : (
          <CustomerAccounts />
        )}
      </section>
    </>
  );
}
