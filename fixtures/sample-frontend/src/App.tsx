import { lazy, Suspense } from "react";

const Home = lazy(() => import("./pages/Home"));
const Hero = lazy(() => import("./shared/Hero"));
const Settings = lazy(() => import("./pages/Settings"));
const LazyPage = lazy(() => import("./pages/LazyPage"));

export default function App() {
  const path = window.location.pathname;

  if (path === "/settings") {
    return (
      <Suspense fallback={<div>Loading…</div>}>
        <Settings />
      </Suspense>
    );
  }

  if (path === "/lazy") {
    return (
      <Suspense fallback={<div>Loading…</div>}>
        <Home />
        <Hero />
        <LazyPage />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<div>Loading…</div>}>
      <Home />
      <Hero />
    </Suspense>
  );
}
