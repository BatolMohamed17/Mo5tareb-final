import { useEffect, useState } from "react";
import { apiFile } from "../api";

// Loads a private file for display: { url, mime, loading, failed }. The temporary address is released when the component goes away.
export function useFileUrl(path) {
  const [state, setState] = useState({ url: "", mime: "", loading: true, failed: false });
  useEffect(() => {
    let alive = true;
    let made = "";
    setState({ url: "", mime: "", loading: true, failed: false });
    apiFile(path).then(
      (f) => { made = f.url; if (alive) setState({ ...f, loading: false, failed: false }); else URL.revokeObjectURL(f.url); },
      () => alive && setState({ url: "", mime: "", loading: false, failed: true }),
    );
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [path]);
  return state;
}
