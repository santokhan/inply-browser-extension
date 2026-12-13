import { Router } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import AppProviders from "./app/AppProviders";
import ExtensionWorkspace from "./app/ExtensionWorkspace";

// Extension pages are static files, so routes live in the URL hash: navigation never reloads
// the panel, and the current route survives a panel reload.
export default function App() {
  return (
    <Router hook={useHashLocation}>
      <AppProviders>
        <ExtensionWorkspace />
      </AppProviders>
    </Router>
  );
}
