import { useEffect } from "react";
import { useApp } from "../context/AppContext";

// For pages that need an account (Dashboard, Add listing): visitors are sent to the login page.
// Returns true when the page may be shown.
export function useRequireLogin() {
  const { loggedIn, go } = useApp();
  useEffect(() => { if (!loggedIn) go("login"); }, [loggedIn, go]);
  return loggedIn;
}
