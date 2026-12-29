import { useEffect, useState } from "react";
import { isLiveSiteHostname } from "@shared/deployment";
import { useNewsletterVisualPreview, NewsletterMeasurementDebug } from "./marketing/NewsletterVisualPreview";

export default function PreviewNotice() {
  const [preview, setPreview] = useState(false);
  const review = useNewsletterVisualPreview();
  useEffect(() => { setPreview(!isLiveSiteHostname(window.location.hostname)); }, []);
  if (!preview) return null;
  if (review.active) return <aside className={`fixed bottom-3 left-3 ${review.popup === "dialog" ? "z-[100]" : "z-[9999]"} max-w-[calc(100vw-1.5rem)] rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 shadow`} aria-label="DEV newsletter review">
    <strong>DEV · Newsletter preview</strong><span> · No real emails</span>
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
      {review.variant && <>
        <button type="button" className="underline underline-offset-2" onClick={() => document.getElementById("newsletter-preview")?.scrollIntoView({behavior: "smooth",block:"start"})}>View module</button>
        <button id="newsletter-review-open" type="button" className="underline underline-offset-2" onClick={review.openPopup}>Preview pop-up</button>
        {review.status !== "idle" && <button type="button" className="underline underline-offset-2" onClick={review.reset}>Reset simulation</button>}
      </>}
      <button type="button" className="underline underline-offset-2" onClick={review.exit}>Exit preview</button>
    </div>
    <NewsletterMeasurementDebug />
  </aside>;
  return <aside className="fixed bottom-3 left-3 z-[9999] max-w-[calc(100vw-1.5rem)] rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 shadow" role="status">
    <strong>DEV · Testes visuais</strong> · Sem reservas, pagamentos ou envios reais.{' '}
    <a className="underline" href="/pt/checkout/demo">Checkout de demonstração</a>
  </aside>;
}
