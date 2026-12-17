"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { GlobalLoader } from "./GlobalLoader";

function NavigationLoaderContent() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(false);
  }, [pathname, searchParams]);

  useEffect(() => {
    function handleNavigationStart() {
      setLoading(true);
    }

    window.addEventListener(
      "app:navigation-start",
      handleNavigationStart
    );

    return () => {
      window.removeEventListener(
        "app:navigation-start",
        handleNavigationStart
      );
    };
  }, []);

  if (!loading) return null;

  return <GlobalLoader />;
}

export function NavigationLoader() {
  return (
    <Suspense fallback={null}>
      <NavigationLoaderContent />
    </Suspense>
  );
}