import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Calendar, Check, Loader2, Minus, Plus, User } from 'lucide-react';
import { trpc } from '@/lib/trpc';
import { pushDL } from '@/lib/datalayer';
import { isImplicitSubmitKey } from '@/lib/implicitSubmit';
import type { BookingSelection } from './BookingWidget';
import { formatEur, formatQuotedEur, formatStayEur, intlLocale, formatBookingDate, stayBreakdownEuros, keepSeparators } from '@/lib/format';
import { partnerCalendarView, partnerQuoteNotice, partnerRequestQuoteStatus } from '@/lib/partnerAvailability';
import { noPriceLabelKey } from '@/lib/partnerPriceLabel';
import AvailabilityCalendar from './AvailabilityCalendar';
import { useDateRangePicker } from './useDateRangePicker';
import PhoneInput from './PhoneInput';
import { ReserveCtaSlot, useBookingCardSlot, useHeaderReserveCount } from './bookingCardSlot';
import { keepRevealed, rangeOf, whenFooterOnScreen } from '@/lib/bookingCardReveal';

/**
 * Booking panel for partner (Tripwix) homes.
 *
 * Visually this IS the BookingWidget — same card, same 32px total, same date
 * box over the same AvailabilityCalendar, same guest stepper, same black CTA.
 * A guest moving through the portfolio should not be able to tell that some
 * homes are sourced differently, so anything that repeats is shared or copied
 * verbatim rather than re-invented.
 *
 * What genuinely differs is the transaction, and that is stated instead of
 * disguised: the supplier confirms every stay before we can, so this takes no
 * payment and promises no confirmation.
 *
 * Honesty about the total is the other difference, and it is the one that bit
 * us. The supplier quotes cleaning and a refundable deposit per booking and
 * exposes neither through their API; until those are filled in per house the
 * panel says the total is still to be confirmed. It previously claimed the
 * opposite — "no separate preparation or cleaning fee" — and a guest arrived
 * at the concierge with a screenshot of it against a quote EUR 1,194 higher.
 *
 * Nothing here reaches the supplier: the enquiry becomes a lead on our side.
 *
 * No <form> on purpose: GA4's form tracking and the GTM form_start/form_submit
 * triggers counted every keystroke and every click on the button as a lead,
 * failed sends included. The real lead is the generate_lead pushed after the
 * request is saved. Enter in a text field still sends, and the browser still
 * checks the required fields (reportValidity), as the <form> did.
 */
export function PartnerBookingPanel({
  partnerUid,
  propertyName,
  propertySlug,
  fromPrice,
  maxGuests,
  minNights,
  initialCheckIn,
  initialCheckOut,
  initialGuests,
  whatsappUrl,
  onSelectionChange,
}: {
  partnerUid: string;
  propertyName: string;
  propertySlug: string;
  fromPrice?: number | null;
  maxGuests: number;
  minNights?: number;
  initialCheckIn?: string;
  initialCheckOut?: string;
  initialGuests?: number;
  whatsappUrl: string;
  onSelectionChange?: (value: BookingSelection) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || 'en';

  const [checkIn, setCheckIn] = useState(initialCheckIn ?? '');
  const [checkOut, setCheckOut] = useState(initialCheckOut ?? '');
  const [guests, setGuests] = useState(initialGuests || 2);
  const datePicker = useDateRangePicker(!!checkIn);
  const showCalendar = datePicker.open;

  // The dates arrive from the URL when a guest clicks through from a dated
  // search (not there on the first render), and from the availability
  // calendar on the home's page: whenever the page hands down new initial
  // dates, adopt them. The panel's own dates coming back (it reports them to
  // the page, which passes them down again) change nothing.
  const adoptedDatesRef = useRef(`${initialCheckIn ?? ''}|${initialCheckOut ?? ''}`);
  useEffect(() => {
    const key = `${initialCheckIn ?? ''}|${initialCheckOut ?? ''}`;
    if (key === adoptedDatesRef.current) return;
    adoptedDatesRef.current = key;
    if (initialCheckIn !== undefined && initialCheckIn !== checkIn) setCheckIn(initialCheckIn);
    if (initialCheckOut !== undefined && initialCheckOut !== checkOut) setCheckOut(initialCheckOut);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCheckIn, initialCheckOut]);
  useEffect(() => {
    if (initialGuests) setGuests((v) => (v === 2 ? initialGuests : v));
  }, [initialGuests]);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const submitting = useRef(false);
  const [submitError, setSubmitError] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  const datesValid = !!checkIn && !!checkOut && checkOut > checkIn;

  // Same 12-month horizon the widget asks Guesty for.
  const calendarRange = useMemo(() => {
    const start = new Date();
    const end = new Date(start.getTime() + 365 * 86400000);
    return { startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) };
  }, []);

  // Also read once dates are set (a dated search): when a stay has no price,
  // the calendar says why — dates on request, or booked. One retry: the
  // answer comes from the server's memory (never Tripwix), and a single
  // failed read used to stay for the whole visit (15-min cache, no refetch).
  const {
    data: calendarDays, isLoading: calendarLoading, isError: calendarError, refetch: refetchCalendar,
  } = trpc.booking.partnerCalendar.useQuery(
    { partnerUid, ...calendarRange },
    { enabled: !!partnerUid && (showCalendar || datesValid), staleTime: 15 * 60 * 1000, retry: 1, refetchOnWindowFocus: false },
  );
  // What the calendar draws: a date it does not have is on request, never
  // free, except after the window on a home whose calendar runs to its end.
  const calendarView = useMemo(
    () => partnerCalendarView({ calendar: calendarDays, calendarError, windowEnd: calendarRange.endDate }),
    [calendarDays, calendarError, calendarRange.endDate],
  );

  // Set after the payment refused an out-of-date price: the next read skips
  // the edge cache, so the panel shows what the server would charge.
  const [quoteNonce, setQuoteNonce] = useState<number | undefined>(undefined);
  const { data: quote, isFetching, isError } = trpc.booking.partnerQuote.useQuery(
    { partnerUid, checkIn, checkOut, guests, ...(quoteNonce ? { fresh: quoteNonce } : {}) },
    { enabled: datesValid, staleTime: 15 * 60 * 1000, retry: false, refetchOnWindowFocus: false },
  );
  // The server says when this stay can be paid for now (partner-pay.ts): free,
  // priced for every night, read recently, and the payment switched on.
  // Otherwise this panel is the request it always was, with no payment.
  // payRefused: the server refused the payment for these dates (another guest
  // paid them and the home has not answered, or the switch went off). The
  // quote alone would keep saying "payable", so the panel remembers it and
  // offers the request with no payment; new dates clear it.
  const [payRefused, setPayRefused] = useState(false);
  useEffect(() => { setPayRefused(false); }, [checkIn, checkOut, guests]);

  // Back from the Stripe page: ?partner_session=cs_… Read after mount, so the
  // server render and the first client render agree.
  const [paySession, setPaySession] = useState('');
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('partner_session') ?? '';
    if (/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) setPaySession(id);
  }, []);
  const payStatus = trpc.booking.partnerPayStatus.useQuery(
    { sessionId: paySession },
    { enabled: !!paySession, staleTime: Infinity, retry: 1, refetchOnWindowFocus: false },
  );
  // 'held': the amount is on hold on the card and nothing is charged until
  // the home confirms. 'paid': the hold was captured (the guest came back to
  // this link later). Both mean this visit's payment is done.
  const paid = payStatus.data?.status === 'held' || payStatus.data?.status === 'paid' ? payStatus.data : null;
  const onHold = paid?.status === 'held';
  // Back from Stripe without a confirmed answer (the check failed, or Stripe
  // did not say "paid"): the guest very likely paid, so the panel never
  // offers the payment again on this visit.
  const payUnconfirmed = !!paySession && !paid && !payStatus.isLoading;
  const payable = !!quote?.available && !!(quote as { payable?: boolean }).payable && !payRefused && !paySession;
  const paidLogged = useRef(false);
  useEffect(() => {
    if (!paid || paidLogged.current) return;
    paidLogged.current = true;
    try {
      const key = `pa_partner_paid_${paySession.slice(-16)}`;
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, '1');
    } catch { /* storage blocked: the event may repeat on a reload */ }
    pushDL({ event: paid.status === 'held' ? 'partner_payment_held' : 'partner_payment_paid', property_id: propertySlug, value: Number(paid.total) || 0, currency: 'EUR' });
  }, [paid, paySession, propertySlug]);
  const quoteNotice = partnerQuoteNotice({
    checkIn, checkOut, quote, quoteFetching: isFetching, quoteError: isError,
    calendar: calendarDays, calendarError, windowEnd: calendarRange.endDate,
  });

  useEffect(() => {
    onSelectionChange?.({ checkIn, checkOut, guests, loading: isFetching,
      total: quote?.available && !isFetching ? quote.total : null, isPartial: !!quote && !quote.feesKnown });
  }, [checkIn, checkOut, guests, isFetching, quote?.available, quote?.total, quote?.feesKnown, onSelectionChange]);

  const createLead = trpc.leads.create.useMutation();
  const payStart = trpc.booking.partnerPayStart.useMutation();
  const [redirecting, setRedirecting] = useState(false);
  const busy = createLead.isPending || payStart.isPending || redirecting;
  // The browser's Back button can restore this page from its cache with the
  // button still saying "Opening secure payment…": a restored page starts over.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setRedirecting(false);
      submitting.current = false;
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  // Computador: o "Pedir estas datas" fica no rodapé fixo do cartão
  // (bookingCardSlot.tsx), que nunca tapa nada. Quando a cotação diz que há
  // noites ocupadas, que as datas são a pedido ou que o preço falhou, esse
  // aviso (data-booking-notice) fica à vista por cima do botão, também depois
  // do RESERVE do cabeçalho e quando o botão recebe o foco do teclado;
  // rola-se só o cartão, nunca a página (auditoria 29 out, P3). Observa o
  // painel inteiro (panelRef).
  const bookingCard = useBookingCardSlot();
  const headerReserves = useHeaderReserveCount(!!bookingCard);
  const panelRef = useRef<HTMLDivElement>(null);
  const requestFooterRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!bookingCard || !panel || isFetching) return;
    const notice = () => panel.querySelector('[data-booking-notice]');
    if (!notice()) return;
    return keepRevealed(bookingCard.scroller, () => {
      const el = notice();
      return el ? rangeOf(el) : null;
    }, {
      anchor: 'end',
      watch: [panel],
      ready: whenFooterOnScreen(() => requestFooterRef.current),
      focusWithin: requestFooterRef.current,
    });
  }, [bookingCard, quote, isFetching, isError, quoteNotice, headerReserves]);

  // Every figure below is already VAT-inclusive: the service adds the 6% before
  // anything leaves it, so a partner night and one of our own compare like for
  // like instead of one being quoted net.
  const shortStay = quote && minNights ? quote.nights < minNights : false;
  // The breakdown in whole euros adding up to the total as shown, as on our
  // own homes (decisão E07: cents only on the payment page and the receipt).
  const partnerRows = quote ? stayBreakdownEuros([quote.accommodation, quote.cleaningFee || 0], quote.total) : [0, 0];

  useEffect(() => {
    if (!quote) return;
    pushDL({
      event: quote.available ? 'quote' : 'quote_unavailable',
      property_id: propertySlug,
      checkin_date: checkIn,
      checkout_date: checkOut,
      guests_adults: guests,
      value: quote.total,
      currency: 'EUR',
    });
  }, [quote, propertySlug, checkIn, checkOut, guests]);

  const clearDates = () => {
    setSubmitError('');
  };

  async function submit(e?: React.SyntheticEvent) {
    e?.preventDefault();
    if (submitting.current || sent) return;
    // Paying asks for nothing here: the Stripe page takes the email, the
    // cardholder's name and the phone. The request (no payment) still needs
    // them, with the browser's own message on the first one missing.
    if (!(payable && quote)) {
      for (const field of [nameRef.current, emailRef.current]) {
        if (field && !field.reportValidity()) return;
      }
      if (!name.trim() || !email.trim()) return;
    }
    submitting.current = true;
    setSubmitError('');
    if (payable && quote) {
      // Pay now: the server prices the stay again and opens the Stripe page
      // only for the total shown here.
      pushDL({ event: 'partner_payment_start', property_id: propertySlug, value: quote.total, currency: 'EUR' });
      try {
        const { url } = await payStart.mutateAsync({
          name: name.trim() || undefined, email: email.trim() || undefined,
          phone: phone.trim() || undefined, message: message.trim() || undefined,
          property: propertySlug, checkin: checkIn, checkout: checkOut, guests,
          shownTotal: quote.total, locale: lang, returnPath: window.location.pathname,
        });
        setRedirecting(true);
        window.location.assign(url);
      } catch (err) {
        const code = (err as { message?: string })?.message ?? '';
        pushDL({ event: 'partner_payment_error', property_id: propertySlug, reason: code.slice(0, 40) });
        if (code === 'PARTNER_PRICE_CHANGED' || code === 'PARTNER_NOT_PAYABLE' || code === 'PARTNER_PAY_OFF') {
          setQuoteNonce(Date.now());
          if (code !== 'PARTNER_PRICE_CHANGED') setPayRefused(true);
          setSubmitError(code === 'PARTNER_PRICE_CHANGED'
            ? t('partnerBooking.payPriceChanged', 'The price for these dates has just been updated. Please check the new total above and continue.')
            : t('partnerBooking.payUnavailable', 'Online payment is not available for these dates right now. You can send the request instead and we will reply by email.'));
        } else {
          setSubmitError(t('partnerBooking.payError', 'We could not open the payment page. Nothing was charged. Please try again, or message the concierge.'));
        }
      } finally {
        submitting.current = false;
      }
      return;
    }
    pushDL({ event: 'partner_request_attempt', property_id: propertySlug });
    try {
      await createLead.mutateAsync({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        source: 'partner-home-request',
        message: message.trim() || undefined,
        metadata: {
          locale: lang,
          // No price at all (dates not open yet, or none chosen) is "unknown" for the team, not "unavailable".
          quoteStatus: partnerRequestQuoteStatus(quote),
          property: propertySlug,
          propertyName,
          checkin: checkIn || '—',
          checkout: checkOut || '—',
          guests: String(guests),
          nights: quote ? String(quote.nights) : '—',
          total: quote ? String(quote.total) : '—',
        },
      });
      pushDL({
        event: 'generate_lead',
        property_id: propertySlug,
        value: quote?.total ?? 0,
        currency: 'EUR',
      });
      setSent(true);
    } catch {
      pushDL({ event: 'partner_request_error', property_id: propertySlug });
      // Before this the rejection was swallowed: the guest clicked and nothing
      // happened at all.
      setSubmitError(
        t('partnerBooking.submitError', 'We could not send your request. Please try again, or message the concierge.'),
      );
    } finally {
      submitting.current = false;
    }
  }

  if (paySession && (paid || payStatus.isLoading)) {
    return (
      <div className="booking-widget bg-white border border-black/10 overflow-hidden shadow-sm">
        <div className="bg-black px-6 py-5 text-center">
          <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center mx-auto mb-3">
            {paid ? <Check className="w-6 h-6 text-white" /> : <Loader2 className="w-6 h-6 text-white animate-spin" />}
          </div>
          <p className="text-white text-[18px]" style={{ fontFamily: 'var(--font-display)' }}>
            {paid
              ? (onHold ? t('partnerBooking.heldTitle', 'Amount held on your card') : t('partnerBooking.paidTitle', 'Payment received'))
              : t('partnerBooking.payChecking', 'Checking your payment…')}
          </p>
        </div>
        {paid && (
          <div className="p-6 space-y-4">
            <p className="text-[15px] text-black/60 leading-relaxed">
              {onHold
                ? t('partnerBooking.heldBody', {
                    amount: formatQuotedEur(Number(paid.total) || 0, lang),
                    defaultValue: 'We have placed a hold of {{amount}} on your card. Nothing has been charged yet. We are confirming your stay with the home and will reply within 48 hours. If we confirm, the amount is charged; if we cannot confirm it, the hold is released and nothing is charged.',
                  })
                : t('partnerBooking.paidBody', {
                    amount: formatQuotedEur(Number(paid.total) || 0, lang),
                    defaultValue: 'We have received {{amount}} for your stay. We are confirming the booking with the home and will send you the confirmation with the details within 48 hours. If it cannot be confirmed, we refund you in full.',
                  })}
            </p>
            <div className="bg-black/[0.02] p-4 space-y-1">
              <p className="text-[12px] text-pa-stone uppercase tracking-wider mb-1">
                {t('partnerBooking.requestDetails', 'Request details')}
              </p>
              <p className="text-[13px] text-black">{paid.propertyName || propertyName}</p>
              {paid.checkin && paid.checkout && (
                <p className="text-[13px] text-pa-stone">
                  {formatBookingDate(paid.checkin, lang)} → {formatBookingDate(paid.checkout, lang)} · {paid.guests}{' '}
                  {t('booking.guestsLabel', 'guests')}
                </p>
              )}
              {paid.reference && <p className="text-[13px] text-pa-stone">{paid.reference}</p>}
            </div>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="pa-action w-full min-h-[52px] bg-black text-white text-xs font-medium tracking-[0.12em] uppercase px-8 flex items-center justify-center gap-2 hover:bg-black/85 transition-colors"
            >
              {t('property.talkConciergeMobile', 'TALK TO CONCIERGE')}
            </a>
          </div>
        )}
      </div>
    );
  }

  if (sent) {
    return (
      <div className="booking-widget bg-white border border-black/10 overflow-hidden shadow-sm">
        <div className="bg-black px-6 py-5 text-center">
          <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center mx-auto mb-3">
            <Check className="w-6 h-6 text-white" />
          </div>
          <p className="text-white text-[18px]" style={{ fontFamily: 'var(--font-display)' }}>
            {t('partnerBooking.sentTitle', 'Request received')}
          </p>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-[15px] text-black/60 leading-relaxed">
            {t(
              'partnerBooking.sentBody',
              'Your request has been saved. Our team will check availability and the final total with the home. This is not a confirmed reservation and no payment has been taken.',
            )}
          </p>
          <div className="bg-black/[0.02] p-4 space-y-1">
            <p className="text-[12px] text-pa-stone uppercase tracking-wider mb-1">
              {t('partnerBooking.requestDetails', 'Request details')}
            </p>
            <p className="text-[13px] text-black">{propertyName}</p>
            <p className="text-[13px] text-pa-stone">
              {formatBookingDate(checkIn, lang)} → {formatBookingDate(checkOut, lang)}
              {quote ? ` · ${quote.nights} ${t('bookingWidget.nightsLabel', 'nights')}` : ''} · {guests}{' '}
              {t('booking.guestsLabel', 'guests')}
            </p>
          </div>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="pa-action w-full min-h-[52px] bg-black text-white text-xs font-medium tracking-[0.12em] uppercase px-8 flex items-center justify-center gap-2 hover:bg-black/85 transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.174.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 0 0-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893A11.821 11.821 0 0 0 20.465 3.488" />
            </svg>
            {t('property.talkConciergeMobile', 'TALK TO CONCIERGE')}
          </a>
        </div>
      </div>
    );
  }

  return (
    <div ref={panelRef} className="booking-widget bg-white border border-black/10 overflow-hidden shadow-sm">
      {/* Price header — the widget's three states, same type ramp. */}
      <div className="px-5 pt-5 pb-3">
        {isFetching && datesValid ? (
          <div className="space-y-2 animate-pulse w-full">
            <div className="h-5 bg-black/5 rounded w-3/4" />
            <div className="h-4 bg-black/5 rounded w-1/2" />
          </div>
        ) : quote ? (
          <>
            <div className="flex items-baseline gap-2">
              <span className="text-[32px] font-light tracking-tight text-black tabular-nums">
                {formatStayEur(quote.total, lang)}
              </span>
              <span className="body-sm text-pa-stone font-normal">
                {quote.feesKnown
                  ? t('property.totalLabel')
                  : t('partnerBooking.soFarLabel', 'so far')}
              </span>
            </div>
            <p className="body-sm text-pa-stone mt-1 tracking-wide">
              {quote.nights} {t("bookingWidget.nightsLabel", "nights")}
            </p>
          </>
        ) : (
          <>
            {/* The same header as on our own homes (BookingWidget): a "from"
                rate in the 28 px serif with "per night" beside it; with no
                rate, the label in the body face. No "from" yet (undefined: the
                seed was missing and the query is in flight) reads as on the
                cards and the phone bar, "Select dates for price"; only none
                (null) is "on request". */}
            {fromPrice ? (
              /* "per night" at 12 px from 1024 to 1279 px (the card is 283-288
                  px): at 15 px it dropped to a line of its own in French and
                  Portuguese even at a three-digit price, and with the calendar
                  open the main button left the screen (13 px still missed by
                  1.6 px in Portuguese at 1279). */
              <div className="flex flex-wrap items-baseline gap-x-1">
                <span className="text-[28px] text-pa-dark font-display whitespace-nowrap">
                  {t('property.fromPerNight', { price: Math.round(fromPrice).toLocaleString(intlLocale(lang)) })}
                </span>
                <span className="body-sm lg:max-xl:text-[0.75rem] text-pa-stone whitespace-nowrap">{t('partnerBooking.perNight', 'per night')}</span>
              </div>
            ) : (
              <p className="body-md text-pa-dark">{t(noPriceLabelKey(true, fromPrice))}</p>
            )}
            {(minNights ?? 0) > 1 && (
              <p className="caption text-pa-stone mt-1.5 flex items-center gap-1.5">
                <Calendar className="w-3 h-3" />
                {t('bookingWidget.minNightMinimum', { count: minNights })}
              </p>
            )}
            <p className="caption text-pa-gold-aa mt-1.5">
              {/* No "from" at all (no calendar, or nothing open in 12 months),
                  or dates chosen that are on request: picking dates will not
                  produce a total, so do not promise one. */}
              {fromPrice === null || quoteNotice === 'on-request'
                ? t('partnerBooking.onRequestHint', 'Our concierge confirms availability and the price for your dates')
                : t('partnerBooking.pickDates', 'Pick your dates for the exact total')}
            </p>
          </>
        )}
      </div>

      <div
        id="partner-home-request"
        onKeyDown={(e) => {
          if (!isImplicitSubmitKey({ key: e.key, isComposing: e.nativeEvent.isComposing, defaultPrevented: e.isDefaultPrevented(), target: e.target })) return;
          e.preventDefault();
          void submit();
        }}
      >
        {/* Dates — the portfolio's own calendar, not a native picker. */}
        <div className="mx-5" ref={datePicker.containerRef}>
          <div
            className={`border overflow-hidden transition-colors ${
              showCalendar ? 'border-black rounded-t-lg' : 'border-black/15 hover:border-black/30 rounded-lg'
            }`}
          >
            <div className="grid grid-cols-2 divide-x divide-black/10">
              {(['check-in', 'check-out'] as const).map((field) => {
                const value = field === 'check-in' ? checkIn : checkOut;
                const label = t(field === 'check-in' ? 'bookingWidget.checkInLabel' : 'bookingWidget.checkOutLabel');
                const shown = value ? formatBookingDate(value, lang) : t('bookingWidget.selectDate', 'Select');
                const active = showCalendar && datePicker.phase === field;
                return (
                  <button
                    key={field}
                    type="button"
                    aria-expanded={showCalendar}
                    aria-label={`${label}: ${shown}`}
                    onClick={() => datePicker.openField(field)}
                    className={`text-left px-4 py-3 transition-colors focus-visible:outline-none focus-visible:bg-black/[0.04] ${
                      active ? 'bg-black/[0.04] shadow-[inset_0_-2px_0_var(--color-pa-dark)]' : 'hover:bg-black/[0.02]'
                    }`}
                  >
                    <span className="block eyebrow font-medium tracking-[0.15em] lg:max-xl:tracking-[0.06em] uppercase text-pa-stone mb-1">
                      {label}
                    </span>
                    <span className={`block body-sm text-inherit font-normal ${value ? 'text-black' : 'text-pa-stone'}`}>
                      {shown}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {showCalendar && (
            <div className="border border-black border-t-0 rounded-b-lg overflow-hidden shadow-[0_8px_24px_rgba(26,26,24,0.08)] bg-white">
              {calendarLoading ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="w-4 h-4 animate-spin text-pa-stone" />
                  <span className="ml-2 caption text-pa-stone">
                    {t('bookingWidget.loadingCalendar', 'Loading availability...')}
                  </span>
                </div>
              ) : (
                <AvailabilityCalendar
                  singleMonth
                  // A date the home has not published (or every date, with no
                  // calendar) is on request, never free.
                  days={calendarView.days}
                  missingStatus={calendarView.missing}
                  missingUntil={calendarView.missingUntil}
                  unknownNote={
                    <>
                      {t(calendarView.noteKey)}
                      {/* Its own line: buttons get a 44px touch target. */}
                      {calendarView.retry && (
                        <button
                          type="button"
                          onClick={() => { void refetchCalendar(); }}
                          className="flex items-center underline underline-offset-2 text-[#1A1A18] hover:text-black font-medium"
                        >
                          {t('bookingWidget.tryAgain', 'Try again')}
                        </button>
                      )}
                    </>
                  }
                  checkIn={checkIn}
                  checkOut={checkOut}
                  minNights={minNights}
                  phase={datePicker.phase}
                  onPhaseChange={datePicker.setPhase}
                  onClose={datePicker.close}
                  onSelectRange={({ checkIn: ci, checkOut: co, done }) => {
                    setCheckIn(ci);
                    setCheckOut(co);
                    clearDates();
                    if (done) datePicker.close();
                  }}
                />
              )}
            </div>
          )}

          {/* With a total in the header (or one on its way) the minimum goes
              under the dates, as on our own homes; without one the header
              says it. It vanished from the panel once a total showed. */}
          {(minNights ?? 0) > 1 && !shortStay && (quote || (isFetching && datesValid)) && (
            <p className="caption text-pa-stone mt-2 flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              {t('bookingWidget.minNightMinimum', { count: minNights })}
            </p>
          )}

          {shortStay && (
            <div className="rounded-lg flex items-start gap-2.5 p-3 mt-2 bg-amber-50/80 border border-amber-200/60">
              <span className="text-amber-600 body-sm text-inherit shrink-0 leading-none mt-0.5">!</span>
              <p className="caption text-inherit text-amber-800 font-medium leading-snug">
                {t('partnerBooking.minNights', 'This home has a {{min}}-night minimum.', { min: minNights })}
              </p>
            </div>
          )}

          {/* The same box as on our own homes (BookingWidget): 8 px corners,
              40 px buttons, 15 px figure. */}
          <div className="border border-black/15 rounded-lg mt-3 px-4 py-3">
            <p className="eyebrow font-medium tracking-[0.15em] uppercase text-pa-stone mb-2">
              {t('booking.guestsLabel')}
            </p>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setGuests((g) => Math.max(1, g - 1))}
                disabled={guests <= 1}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-black/15 text-pa-stone transition-colors hover:border-black hover:text-black disabled:opacity-20"
                aria-label={t('booking.decreaseGuests', 'Decrease guests')}
              >
                <Minus className="w-3 h-3" />
              </button>
              <span
                className="min-w-[3ch] text-center body-sm text-black tabular-nums font-normal"
                aria-live="polite"
                aria-atomic="true"
              >
                {guests}
              </span>
              <button
                type="button"
                onClick={() => setGuests((g) => Math.min(maxGuests > 0 ? maxGuests : 30, g + 1))}
                disabled={guests >= (maxGuests > 0 ? maxGuests : 30)}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-black/15 text-pa-stone transition-colors hover:border-black hover:text-black disabled:opacity-20"
                aria-label={t('booking.increaseGuests', 'Increase guests')}
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        <div className="px-5 pt-4 pb-5 space-y-3">
          {quoteNotice === 'error' && (
            <div data-booking-notice="" className="rounded-lg flex items-start gap-2 p-3 bg-red-50/70 border border-red-200/50" role="alert">
              <span className="text-red-500 mt-0.5 shrink-0 font-medium caption text-inherit">!</span>
              <p className="text-red-600 leading-snug caption text-inherit">
                {t('partnerBooking.quoteError', 'We could not price these dates just now. Send the request and the concierge will confirm the total.')}
              </p>
            </div>
          )}

          {/* Nights on request (not published, or no calendar on the page):
              not a fault, and not booked — the request goes to the concierge,
              who confirms both. Nothing here claims why the price is missing. */}
          {quoteNotice === 'on-request' && (
            <div data-booking-notice="" className="rounded-lg flex items-start gap-2.5 p-3 bg-[#F5F1EB] border border-[#E8E4DC]" role="status">
              <span className="text-[#806A48] body-sm text-inherit shrink-0 leading-none mt-0.5" aria-hidden="true">i</span>
              <p className="caption text-inherit text-[#1A1A18] leading-snug">
                {t('partnerBooking.onRequestDates', 'We cannot show a price online for these dates. Send the request and our concierge will confirm availability and the total.')}
              </p>
            </div>
          )}

          {quoteNotice === 'taken' && (
            <div data-booking-notice="" className="rounded-lg flex items-start gap-2.5 p-3 bg-amber-50/80 border border-amber-200/60" role="status">
              <span className="text-amber-600 body-sm text-inherit shrink-0 leading-none mt-0.5">!</span>
              <p className="caption text-inherit text-amber-800 font-medium leading-snug">
                {t('partnerBooking.someUnavailable', 'Some of these nights are taken. Send the request and we will propose the nearest dates.')}
              </p>
            </div>
          )}

          {quote && (
            <div className="bg-black/[0.02] border border-black/10 rounded-lg overflow-hidden">
              <div className="p-5 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="body-sm text-pa-stone">
                    {quote.nights} {t("bookingWidget.nightsLabel", "nights")}
                  </span>
                  <span className="body-sm text-black tabular-nums">
                    {formatEur(partnerRows[0], lang)}
                  </span>
                </div>

                {quote.cleaningFee > 0 && (
                  <div className="flex justify-between items-center">
                    <span className="body-sm text-pa-stone">{t('property.cleaningFee', 'Final cleaning')}</span>
                    <span className="body-sm text-black tabular-nums">{formatEur(partnerRows[1], lang)}</span>
                  </div>
                )}

                <div className="border-t border-black/10 pt-3 flex justify-between items-baseline">
                  <span className="body-sm font-medium text-black">
                    {quote.feesKnown
                      ? t('partnerBooking.total', 'Total')
                      : t('partnerBooking.totalSoFar', 'Total so far')}
                  </span>
                  <span className="text-[24px] font-light tabular-nums tracking-tight text-black">
                    {formatStayEur(quote.total, lang)}
                  </span>
                </div>

                {(!quote.feesKnown || quote.securityDeposit > 0) && (
                  <p className="text-[13px] text-pa-stone leading-snug">
                    {quote.feesKnown
                      ? t('partnerBooking.depositNote', { amount: formatStayEur(quote.securityDeposit, lang) })
                      : payable
                        ? t(
                            'partnerBooking.payFeesPending',
                            'This amount covers your stay. If this home adds a cleaning fee or a refundable security deposit, we tell you the amount when we confirm the home, before your arrival.',
                          )
                        : t(
                            'partnerBooking.feesPending',
                            'This property may add a cleaning fee and a refundable deposit. The concierge confirms the final total before anything is charged.',
                          )}
                  </p>
                )}
              </div>
            </div>
          )}

          {quote && !quote.available && (
            <div data-booking-notice="" className="rounded-lg flex items-start gap-2.5 p-3 bg-amber-50/80 border border-amber-200/60">
              <span className="text-amber-600 body-sm text-inherit shrink-0 leading-none mt-0.5">!</span>
              <p className="caption text-inherit text-amber-800 font-medium leading-snug">
                {t('partnerBooking.someUnavailable', 'Some of these nights are taken. Send the request and we will propose the nearest dates.')}
              </p>
            </div>
          )}

          {/* The details and the request only once there are dates: before
              that the panel was 857 px tall (four empty fields under a price
              nobody had asked for yet) and rolled inside the card. */}
          {checkIn && checkOut ? (<>
          {/* Pay now (18 Dec 2026): no details here, straight to the Stripe
              page, which asks for them. Hidden while the price loads too, so
              the form does not flash before a payable total arrives. */}
          {!payable && !isFetching && (<>
          <div className="flex items-center gap-2 pt-1">
            <div className="w-5 h-5 rounded-full bg-black flex items-center justify-center shrink-0">
              <User className="w-2.5 h-2.5 text-white" />
            </div>
            <p className="body-sm text-black font-medium">
              {t('partnerBooking.guestInfo', 'Your details')}
            </p>
          </div>

          <div className="space-y-2">
            <input
              ref={nameRef}
              type="text"
              required
              placeholder={t('partnerBooking.name', 'Full name *')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-[48px] rounded-lg border border-black/15 bg-white px-3 py-2 body-sm text-black placeholder:text-pa-stone focus:ring-1 focus:ring-black focus:border-black outline-none transition-colors"
            />
            <input
              ref={emailRef}
              type="email"
              required
              placeholder={t('partnerBooking.email', 'Email *')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full h-[48px] rounded-lg border border-black/15 bg-white px-3 py-2 body-sm text-black placeholder:text-pa-stone focus:ring-1 focus:ring-black focus:border-black outline-none transition-colors"
            />
            <PhoneInput
              value={phone}
              onChange={setPhone}
              placeholder={t('partnerBooking.phone', 'Phone number')}
              compact
            />
            <textarea
              rows={2}
              placeholder={t('partnerBooking.message', 'Anything we should know?')}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-lg border border-black/15 bg-white px-3 py-2 body-sm text-black placeholder:text-pa-stone focus:ring-1 focus:ring-black focus:border-black outline-none transition-colors"
            />
          </div>
          </>)}

          {/* No computador o botão, o erro do envio e a nota ficam no rodapé
              fixo do cartão; no HTML ficam aqui, logo a seguir aos campos (a
              ordem do Tab e do leitor de ecrã). */}
          <ReserveCtaSlot footerRef={requestFooterRef}>
          {submitError && (
            <div className="rounded-lg flex items-start gap-2 p-3 bg-red-50/70 border border-red-200/50" role="alert">
              <span className="text-red-500 mt-0.5 shrink-0 font-medium caption text-inherit">!</span>
              <p className="text-red-600 leading-snug caption text-inherit">{submitError}</p>
            </div>
          )}

          {payUnconfirmed && (
            <div className="rounded-lg flex items-start gap-2 p-3 bg-amber-50/80 border border-amber-200/60" role="status">
              <span className="text-amber-600 body-sm text-inherit shrink-0 leading-none mt-0.5">!</span>
              <p className="caption text-inherit text-amber-800 leading-snug">
                {t('partnerBooking.payNotConfirmed', 'We could not confirm your payment on this page. If you completed it, you will receive an email shortly: please do not pay again. If no email arrives, message the concierge.')}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={submit}
            disabled={busy || (datesValid && isFetching)}
            data-partner-cta={payable ? 'pay' : 'request'}
            className="pa-action pa-reserve-cta w-full min-h-[52px] px-8 text-xs font-medium tracking-[0.15em] uppercase bg-black text-white hover:bg-black/85 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            {busy ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                {payable ? t('partnerBooking.paying', 'Opening secure payment…') : t('partnerBooking.sending', 'Sending…')}
              </span>
            ) : payable && quote ? (
              keepSeparators(t('partnerBooking.payCta', { amount: formatStayEur(quote.total, lang), defaultValue: 'Reserve now · {{amount}}' }))
            ) : (
              t('partnerBooking.submit', 'Request these dates')
            )}
          </button>

          <p className="text-[13px] text-pa-stone text-center leading-relaxed">
            {payable
              ? t('partnerBooking.payNote', 'You pay now on a secure Stripe page. We confirm your booking by email within 48 hours; if the home cannot be confirmed, we refund you in full.')
              : t('partnerBooking.noCharge', 'No payment now — our concierge confirms availability and the final total first.')}
          </p>
          </ReserveCtaSlot>
          </>) : (
            <p className="text-[13px] text-pa-earth leading-relaxed pt-1">
              {t('partnerBooking.pickDatesFirst', 'Pick your dates above: we then ask for your details and send the request to the home.')}
            </p>
          )}

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 caption text-center text-pa-gold-aa hover:text-black transition-colors pt-2.5 mt-0.5 border-t border-black/[0.06]"
          >
            {t('property.needHelpConcierge', 'Need help? Talk to concierge')}
          </a>
        </div>
      </div>
    </div>
  );
}
