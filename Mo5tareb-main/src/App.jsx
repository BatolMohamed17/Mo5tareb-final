import { AppProvider, useApp } from "./context/AppContext";
import { pages } from "./pages";
import ComingSoon from "./pages/ComingSoon";
import DialogHost from "./dialogs/DialogHost";

function DemoNotice() {
  const { lang } = useApp();
  if (import.meta.env.VITE_DEMO_MODE !== "yes") return null;
  return (
    <aside className="bg-violet-100 px-4 py-2 text-center text-xs font-bold text-violet-950" role="note">
      {lang === "ar" ? "نسخة تجريبية للعرض — استخدم بيانات ومستندات وهمية فقط." : "Demo for presentation — use fictional data and documents only."}
    </aside>
  );
}

function Screen() {
  const { view, authReady } = useApp();
  if (!authReady) return null; // a saved login is being checked: show nothing for a moment instead of flashing the visitor pages
  const Page = pages[view] ?? ComingSoon;
  return <Page />;
}

export default function App() {
  return (
    <AppProvider>
      <DemoNotice />
      <Screen />
      <DialogHost />
    </AppProvider>
  );
}
