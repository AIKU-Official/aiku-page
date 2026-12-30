import { useSyncExternalStore } from "react";

const never = () => () => {};

/** Whether this runs in the browser: false in the server's HTML, where there is no <body> to render into. */
export const useMounted = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
