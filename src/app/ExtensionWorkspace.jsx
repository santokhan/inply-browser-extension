import { TenantProtected } from "../components/shared/TenantProtected";
import TenantAuthForm from "../components/form/TenantAuthForm";
import Header from "../components/ui/header/Index";
import AutoFillRules from "../components/ui/rule";
import CustomersSection from "../components/ui/profile/CustomersSection";
import ContractorProfilePage from "../components/ui/profile/ContractorProfilePage";
import ContractorEditPage from "../components/ui/profile/ContractorEditPage";
import { GroupProvider } from "../contexts/GroupContext";
import { RulesProvider } from "../contexts/RulesContext";
import { Route, Switch } from "wouter";

function HomePage() {
  return (
    <>
      <CustomersSection />
      <AutoFillRules />
    </>
  );
}

function AuthenticatedWorkspace() {
  return (
    <GroupProvider>
      <RulesProvider>
        <main>
          <Switch>
            <Route path="/contractors/:customerId/edit" component={ContractorEditPage} />
            <Route path="/contractors/:customerId" component={ContractorProfilePage} />
            {/* Home; also hosts nested routes such as #/notices/:noticeId. */}
            <Route component={HomePage} />
          </Switch>
        </main>
      </RulesProvider>
    </GroupProvider>
  );
}

/** Top-level extension layout and authenticated workspace boundary. */
export default function ExtensionWorkspace() {
  return (
    <>
      <Header />
      <TenantProtected fallback={<TenantAuthForm />}>
        <AuthenticatedWorkspace />
      </TenantProtected>
    </>
  );
}
