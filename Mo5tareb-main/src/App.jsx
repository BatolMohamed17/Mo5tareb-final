import { AppProvider, useApp } from "./context/AppContext";
import { pages } from "./pages";
import ComingSoon from "./pages/ComingSoon";
import DialogHost from "./dialogs/DialogHost";

function Screen() {
  const { view, authReady } = useApp();
  if (!authReady) return null; // a saved login is being checked: show nothing for a moment instead of flashing the visitor pages
  const Page = pages[view] ?? ComingSoon;
  return <Page />;
}

export default function App() {
  return (
    <AppProvider>
      <Screen />
      <DialogHost />
    </AppProvider>
  );
}
